"""Load the saved joblib bundle once and serve the five supported analyses."""

from __future__ import annotations

import sys
import threading
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from pydantic import ValidationError

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.config import (  # noqa: E402
    BUNDLE_FILENAME,
    DEFAULT_DECISION_STABILITY_SIMULATIONS,
    FEATURES,
    MODELS_DIR,
    PERTURBATION_PRESETS,
    artifact_path,
)
from ml.policy import apply_policy  # noqa: E402
from ml.robustness import (  # noqa: E402
    boundary_cases,
    independent_samples,
    local_feature_sensitivity,
    rank_feature_variations,
    stability_fraction,
    summarize_perturbations,
)
from ml.utils import read_json  # noqa: E402

from .config import settings  # noqa: E402
from .schemas import FeatureInput  # noqa: E402


class ModelNotTrainedError(RuntimeError):
    """Raised when the trusted artifact bundle is absent or unusable."""

    def __init__(self) -> None:
        super().__init__(
            "The trained model is not available. Place "
            f"{MODELS_DIR / BUNDLE_FILENAME} in the project or run "
            "'python -m ml.train' from the agrisense directory."
        )


VALIDATION_CASES = [
    (
        "complete_input",
        "Complete input",
        "All seven required measurements are present and physically valid.",
    ),
    (
        "missing_rainfall",
        "Missing rainfall",
        "One required measurement is absent; inference is rejected before the model runs.",
    ),
    (
        "negative_nutrient",
        "Negative nitrogen",
        "Nitrogen below zero violates the physical constraint; inference is rejected.",
    ),
    (
        "humidity_above_100",
        "Humidity above 100%",
        "Relative humidity cannot exceed 100%; inference is rejected.",
    ),
    (
        "non_numeric_ph",
        "Non-numeric soil pH",
        "A textual pH value fails numeric coercion; inference is rejected.",
    ),
]


class InferenceService:
    def __init__(self) -> None:
        self._bundle: dict[str, Any] | None = None
        self._lock = threading.Lock()

    @property
    def bundle_path(self) -> Path:
        return Path(settings.model_path) if settings.model_path else artifact_path()

    def load(self) -> dict[str, Any]:
        if self._bundle is not None:
            return self._bundle
        with self._lock:
            if self._bundle is None:
                path = self.bundle_path
                if not path.is_file():
                    raise ModelNotTrainedError()
                try:
                    loaded = joblib.load(path)
                except Exception as exc:  # pragma: no cover - corrupt artifact
                    raise ModelNotTrainedError() from exc
                required = {
                    "model",
                    "support_detector",
                    "classes",
                    "feature_order",
                    "metadata",
                    "policy_thresholds",
                    "training_scales",
                }
                if not required.issubset(loaded):
                    raise ModelNotTrainedError()
                self._bundle = loaded
        return self._bundle

    def is_loaded(self) -> bool:
        try:
            self.load()
            return True
        except ModelNotTrainedError:
            return False

    @staticmethod
    def _frame(features: dict[str, float]) -> pd.DataFrame:
        return pd.DataFrame([features], columns=FEATURES).astype(float)

    def predict(
        self,
        features: dict[str, float],
        include_stability: bool = True,
        stability_simulations: int = DEFAULT_DECISION_STABILITY_SIMULATIONS,
        seed: int = 42,
    ) -> dict[str, Any]:
        bundle = self.load()
        model = bundle["model"]
        support_detector = bundle["support_detector"]
        classes = [str(value) for value in bundle["classes"]]
        feature_order = list(bundle["feature_order"])
        if feature_order != FEATURES:
            raise RuntimeError("Saved feature order does not match the API schema.")

        frame = self._frame({key: features[key] for key in feature_order})
        probabilities = np.asarray(model.predict_proba(frame))[0]
        support = support_detector.assess(frame)
        stability = None
        if include_stability:
            retention = stability_fraction(
                dict(features),
                model,
                support_detector,
                classes,
                bundle["training_scales"],
                stability_simulations,
                seed,
            )
            stability = {
                "label_retention_fraction": float(retention),
                "crop_switch_fraction": float(1.0 - retention),
                "simulations": int(stability_simulations),
                "method": "bounded independent measurement perturbations",
                "interpretation": (
                    "Hypothetical sensitivity test, not accuracy: perturbed "
                    "samples have no new ground-truth labels."
                ),
            }

        decision = apply_policy(
            probabilities,
            classes,
            support,
            None if stability is None else stability["label_retention_fraction"],
            bundle["policy_thresholds"],
        )
        order = np.argsort(probabilities)[::-1][:3]
        trusted = decision["trusted"]
        candidates = [
            {
                "crop": classes[int(index)],
                "probability": float(probabilities[int(index)]),
                "rank": rank,
                "trusted": trusted,
                "display_note": None if trusted else "Untrusted model output (abstention)",
            }
            for rank, index in enumerate(order, start=1)
        ]
        return {
            "decision_status": decision["status"],
            "recommended_crop": decision["recommended_crop"],
            "candidates": candidates,
            "probabilities": {
                crop: float(probabilities[index]) for index, crop in enumerate(classes)
            },
            "top_two_margin": float(decision["top_two_margin"]),
            "data_support": support,
            "stability": stability,
            "warnings": decision["warnings"],
            "reason_codes": decision["reason_codes"],
            "model_version": bundle["metadata"]["model_version"],
        }

    def local_explanation(self, features: dict[str, float]) -> dict[str, Any]:
        """One-row sensitivity explanation from the actual calibrated model."""
        bundle = self.load()
        model = bundle["model"]
        classes = [str(value) for value in bundle["classes"]]
        frame = self._frame(dict(features))
        probabilities = np.asarray(model.predict_proba(frame))[0]
        top_index = int(np.argmax(probabilities))
        rows = [
            local_feature_sensitivity(
                dict(features),
                feature,
                model,
                bundle["support_detector"],
                classes,
                bundle["training_scales"],
            )
            for feature in FEATURES
        ]
        return {
            "base_crop": classes[top_index],
            "base_probability": float(probabilities[top_index]),
            "method": "one-feature finite perturbation (model-agnostic sensitivity)",
            "note": (
                "Shows how the selected crop's model probability responds to small "
                "changes in one measurement while the others stay fixed. It is an "
                "explanation of this prediction, not a global ranking, an attribution "
                "method such as SHAP, or a causal agronomic effect."
            ),
            "rows": rows,
        }

    @staticmethod
    def _neighborhood_from_rows(
        features: dict[str, float], support_detector, n_simulations: int, seed: int, bundle
    ) -> list[dict[str, float]]:
        rows = bundle.get("training_rows")
        if rows is None:
            raise RuntimeError(
                "Neighborhood simulation requires saved training rows; retrain with this model version."
            )
        from ml.robustness import neighborhood_samples

        frame = pd.DataFrame(rows, columns=FEATURES).astype(float)
        return neighborhood_samples(
            dict(features), frame, support_detector, n_simulations, seed, bundle["training_scales"]
        )

    @staticmethod
    def _validation_cases(features: dict[str, float]) -> list[dict[str, Any]]:
        payloads: dict[str, dict[str, Any]] = {
            "complete_input": dict(features),
            "missing_rainfall": {key: value for key, value in features.items() if key != "rainfall"},
            "negative_nutrient": {**features, "N": -1.0},
            "humidity_above_100": {**features, "humidity": 120.0},
            "non_numeric_ph": {**features, "ph": "not a number"},
        }
        results = []
        for key, title, note in VALIDATION_CASES:
            payload = payloads[key]
            try:
                FeatureInput.model_validate(payload)
                accepted, errors = True, []
            except ValidationError as exc:
                accepted = False
                errors = [
                    f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
                    for error in exc.errors()
                ]
            results.append(
                {
                    "key": key,
                    "title": title,
                    "input": payload,
                    "accepted": accepted,
                    "errors": errors,
                    "note": note,
                }
            )
        return results

    def robustness_suite(
        self,
        features: dict[str, float],
        n_simulations: int,
        seed: int,
        method: str,
    ) -> dict[str, Any]:
        """Small variations, training-range boundaries and validation guards."""
        bundle = self.load()
        model = bundle["model"]
        support_detector = bundle["support_detector"]
        classes = [str(value) for value in bundle["classes"]]
        n_simulations = min(int(n_simulations), int(settings.max_simulations))
        base = self.predict(dict(features), include_stability=False)
        base_crop = base["candidates"][0]["crop"]

        settings_applied = [
            {"feature": feature, **preset}
            for feature, presets in PERTURBATION_PRESETS.items()
            for preset in presets
        ]
        if method == "neighborhood":
            samples = self._neighborhood_from_rows(
                dict(features), support_detector, n_simulations, seed, bundle
            )
            applied_for_summary: list[dict[str, Any]] = []
        else:
            samples = independent_samples(
                dict(features), settings_applied, n_simulations, seed, bundle["training_scales"]
            )
            applied_for_summary = settings_applied

        summary = summarize_perturbations(dict(features), samples, model, support_detector, classes)
        per_feature = rank_feature_variations(
            dict(features),
            model,
            support_detector,
            classes,
            bundle["training_scales"],
            n_simulations,
            seed,
        )
        thresholds = {
            **bundle["policy_thresholds"],
            "support_distance": float(support_detector.threshold),
            "source": "validation-selected decision gates; see reports/abstention_policy.json",
        }
        return {
            "base": {
                "crop": base_crop,
                "probability": float(base["candidates"][0]["probability"]),
                "decision_status": base["decision_status"],
                "recommended_crop": base["recommended_crop"],
            },
            "simulations": {
                "method": method,
                "n_simulations": int(n_simulations),
                "seed": int(seed),
                "settings": applied_for_summary,
                "summary": summary,
                "per_feature": per_feature,
            },
            "boundaries": boundary_cases(
                dict(features), support_detector.ranges, model, support_detector, classes
            ),
            "validation": self._validation_cases(dict(features)),
            "thresholds": thresholds,
            "disclaimer": (
                "Hypothetical sensitivity checks only. Perturbed and boundary rows "
                "have no new ground-truth labels, so retention is not accuracy and "
                "these results are not forecasts or agronomic suitability scores."
            ),
        }

    def metadata(self) -> dict[str, Any]:
        return self.load()["metadata"]

    def metrics(self) -> dict[str, Any]:
        metrics = read_json(MODELS_DIR / "metrics.json")
        if metrics is None:  # pragma: no cover - artifact written by training
            return {"available": False, "detail": "metrics.json was not generated."}
        return metrics

    def feature_importance(self) -> dict[str, Any]:
        payload = read_json(MODELS_DIR / "feature_importance.json")
        if payload is None:  # pragma: no cover
            return {"available": False, "detail": "feature_importance.json was not generated."}
        return payload


service = InferenceService()
