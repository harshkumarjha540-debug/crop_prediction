"""Load the saved joblib bundle once and serve inference from it only."""

from __future__ import annotations

import sys
import threading
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.config import (  # noqa: E402
    BUNDLE_FILENAME,
    DEFAULT_DECISION_STABILITY_SIMULATIONS,
    FEATURES,
    FEATURE_META,
    MODELS_DIR,
    PERTURBATION_PRESETS,
    SCENARIO_PRESETS,
    artifact_path,
    dataset_path,
)
from ml.evidence import nearest_training_examples  # noqa: E402
from ml.fertilizer import fertilizer_focus, normalize_crop  # noqa: E402
from ml.measurement import rank_measurement_effects  # noqa: E402
from ml.policy import apply_policy  # noqa: E402
from ml.robustness import (  # noqa: E402
    independent_samples,
    neighborhood_samples,
    scenario_results,
    stability_fraction,
    summarize_perturbations,
)
from ml.search import search_target_inputs  # noqa: E402
from ml.utils import read_json  # noqa: E402

from .config import settings  # noqa: E402
from .market import fetch_prices  # noqa: E402


class ModelNotTrainedError(RuntimeError):
    """Raised when the trusted artifact bundle is absent or unusable."""

    def __init__(self) -> None:
        super().__init__(
            "The trained model is not available. Place "
            f"{MODELS_DIR / BUNDLE_FILENAME} in the project or run "
            "'python -m ml.train' from the agrisense directory."
        )


class InferenceService:
    def __init__(self) -> None:
        self._bundle: dict[str, Any] | None = None
        self._lock = threading.Lock()
        self._eda_cache: dict[str, Any] | None = None
        self._demo_cache: dict[str, Any] | None = None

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
                except Exception as exc:  # pragma: no cover - depends on corrupt artifact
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

    def robustness(
        self,
        features: dict[str, float],
        settings_applied: list[dict[str, Any]],
        n_simulations: int,
        seed: int,
        method: str,
    ) -> dict[str, Any]:
        bundle = self.load()
        model = bundle["model"]
        support_detector = bundle["support_detector"]
        classes = [str(value) for value in bundle["classes"]]
        n_simulations = min(int(n_simulations), int(settings.max_simulations))
        if method == "neighborhood":
            samples = self._neighborhood_from_rows(
                dict(features), support_detector, n_simulations, seed, bundle
            )
        else:
            if not settings_applied:
                settings_applied = [
                    {"feature": feature, **setting}
                    for feature, presets in PERTURBATION_PRESETS.items()
                    for setting in presets
                ]
            samples = independent_samples(
                dict(features),
                settings_applied,
                n_simulations,
                seed,
                bundle["training_scales"],
            )
        summary = summarize_perturbations(dict(features), samples, model, support_detector, classes)
        return {
            "method": method,
            "n_simulations": int(n_simulations),
            "seed": int(seed),
            "settings_applied": settings_applied,
            "result": summary,
            "disclaimer": (
                "Hypothetical sensitivity experiment only; label retention is "
                "not accuracy and does not forecast future climate."
            ),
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
        frame = pd.DataFrame(rows, columns=FEATURES).astype(float)
        return neighborhood_samples(
            dict(features), frame, support_detector, n_simulations, seed, bundle["training_scales"]
        )

    def scenarios(self, features: dict[str, float], scenario_keys: list[str] | None) -> dict[str, Any]:
        bundle = self.load()
        unknown = [key for key in (scenario_keys or []) if key not in SCENARIO_PRESETS]
        if unknown:
            raise ValueError("Unknown scenario key(s): " + ", ".join(unknown))
        results = []
        for scenario in scenario_results(
            dict(features),
            bundle["model"],
            bundle["support_detector"],
            [str(v) for v in bundle["classes"]],
            bundle["training_scales"],
            scenario_keys,
        ):
            results.append(scenario)
        return {
            "scenarios": results,
            "disclaimer": "Hypothetical sensitivity scenarios, not forecasts or ground truth.",
        }

    def target_search(
        self,
        features: dict[str, float],
        target_crop: str,
        locked_features: list[str],
        max_evaluations: int,
        seed: int,
    ) -> dict[str, Any]:
        """Bounded search, re-checked with the full prediction and abstention path."""
        bundle = self.load()
        payload = search_target_inputs(
            dict(features),
            target_crop,
            list(locked_features),
            bundle["model"],
            bundle["support_detector"],
            [str(value) for value in bundle["classes"]],
            bundle["training_scales"],
            bundle["policy_thresholds"],
            list(bundle["training_rows"]),
            max_evaluations,
            seed,
        )
        candidates = payload.pop("_accepted_candidates", [])
        confirmed: dict[str, Any] | None = None
        confirmed_prediction: dict[str, Any] | None = None
        for candidate in candidates:
            prediction = self.predict(
                candidate["features"],
                include_stability=True,
                stability_simulations=min(32, int(settings.max_simulations)),
            )
            if (
                prediction["recommended_crop"] == target_crop
                and prediction["decision_status"] != "abstain"
            ):
                confirmed = candidate
                confirmed_prediction = prediction
                break
        if confirmed is None:
            payload["status"] = "no_supported_result"
            payload["proposed"] = None
            payload["change"] = None
            payload["prediction"] = None
            payload["explanation"] += (
                " The full prediction check (including perturbation stability) did not "
                "confirm a non-abstaining recommendation for the candidates found."
            )
            if candidates:
                payload["best_attempt"] = {
                    "top_crop": candidates[0]["top_crop"],
                    "target_probability": candidates[0]["target_probability"],
                    "supported": candidates[0]["supported"],
                    "status": candidates[0]["status"],
                    "reason_codes": candidates[0]["reason_codes"],
                    "warnings": candidates[0]["warnings"],
                }
        else:
            payload["proposed"] = confirmed["features"]
            payload["change"] = confirmed["change"]
            payload["prediction"] = confirmed_prediction
        return payload

    def evidence(self, features: dict[str, float], k: int = 5) -> dict[str, Any]:
        bundle = self.load()
        payload = nearest_training_examples(
            dict(features),
            bundle["model"],
            bundle["support_detector"],
            list(bundle["training_rows"]),
            [str(value) for value in bundle["classes"]],
            bundle["training_scales"],
            k,
        )
        source = dict(bundle["metadata"]["dataset"]["source"])
        source.update(
            {
                "dataset_sha256": bundle["metadata"]["dataset"]["fingerprint"]["sha256"],
                "partition": "training partition saved inside the model bundle",
                "training_rows": len(bundle["training_rows"]),
                "row_index_note": (
                    "training_row_index is the zero-based position inside that saved "
                    "training partition, not a field measurement date."
                ),
            }
        )
        payload["dataset_source"] = source
        return payload

    def measurement_check(
        self,
        features: dict[str, float],
        ranges: list[dict[str, Any]],
        n_simulations: int,
        seed: int,
    ) -> dict[str, Any]:
        bundle = self.load()
        limits = {
            str(setting["feature"]): {
                "lower": float(setting["lower"]),
                "upper": float(setting["upper"]),
            }
            for setting in ranges
        }
        n_simulations = min(int(n_simulations), int(settings.max_simulations))
        payload = rank_measurement_effects(
            dict(features),
            limits,
            bundle["model"],
            bundle["support_detector"],
            [str(value) for value in bundle["classes"]],
            n_simulations,
            seed,
        )
        payload["settings"] = {
            "ranges": limits,
            "n_simulations_per_measurement": int(n_simulations),
            "total_evaluated_samples": int(payload["total_evaluated_samples"]),
            "seed": int(seed),
            "method": "independent uniform samples within each entered range",
            "limits": "physical input limits still enforced; training range not clipped",
        }
        return payload

    def fertilizer_guide(self, features: dict[str, float], crop: str) -> dict[str, Any]:
        """Nutrient emphasis derived only from recorded examples of the same crop."""

        bundle = self.load()
        crop_key = normalize_crop(crop)
        classes = [str(value) for value in bundle["classes"]]
        if crop_key not in classes:
            raise ValueError(f"Unknown crop: {crop}")
        labels = [str(value) for value in bundle["support_detector"].train_labels]
        payload = fertilizer_focus(dict(features), crop_key, bundle["training_rows"], labels)
        source = dict(bundle["metadata"]["dataset"]["source"])
        source.update(
            {
                "dataset_sha256": bundle["metadata"]["dataset"]["fingerprint"]["sha256"],
                "partition": "training partition saved inside the model bundle",
                "training_rows": len(bundle["training_rows"]),
            }
        )
        payload["dataset_source"] = source
        return payload

    def profit_advisor(
        self,
        features: dict[str, float],
        state: str,
        district: str | None,
        pincode: str | None,
        yield_qtl_per_acre: float,
        cost_per_acre: float,
        overrides: dict[str, Any],
    ) -> dict[str, Any]:
        """Rank crops by farmer-entered economics weighted by model preference."""

        bundle = self.load()
        prediction = self.predict(dict(features), include_stability=False)
        probabilities = {
            str(crop): float(value) for crop, value in prediction["probabilities"].items()
        }
        unknown = [crop for crop in overrides if crop not in probabilities]
        if unknown:
            raise ValueError("Unknown crop(s) in overrides: " + ", ".join(unknown))

        # A bounded shortlist keeps live API usage predictable and focuses on
        # crops the model actually considers for these measurements.
        shortlist = sorted(probabilities, key=lambda crop: probabilities[crop], reverse=True)[:8]
        market = fetch_prices(str(state), district, shortlist)
        labels = [str(value) for value in bundle["support_detector"].train_labels]

        candidates: list[dict[str, Any]] = []
        for crop in shortlist:
            override = overrides.get(crop) or {}
            if hasattr(override, "model_dump"):
                override = override.model_dump()
            crop_yield = float(override.get("yield_qtl_per_acre", yield_qtl_per_acre))
            crop_cost = float(override.get("cost_per_acre", cost_per_acre))
            price = market["prices"].get(crop) or {}
            price_value = price.get("modal_price_inr_per_quintal")
            gross_income = crop_yield * price_value if price_value is not None else None
            gross_margin = gross_income - crop_cost if gross_income is not None else None
            weighted_margin = (
                probabilities[crop] * gross_margin if gross_margin is not None else None
            )
            focus = fertilizer_focus(dict(features), crop, bundle["training_rows"], labels)

            note: str | None = None
            if price_value is None:
                note = "No live mandi price was found for this crop in the selected market."
            elif district and not price.get("district_filter_applied"):
                note = "No district-specific quote was found; state-level markets were used."

            candidates.append(
                {
                    "crop": crop,
                    "rank": 0,
                    "model_probability": round(probabilities[crop], 6),
                    "market_price": price or None,
                    "yield_qtl_per_acre": round(crop_yield, 3),
                    "cost_per_acre": round(crop_cost, 2),
                    "gross_income_inr": round(gross_income, 2) if gross_income is not None else None,
                    "gross_margin_inr": round(gross_margin, 2) if gross_margin is not None else None,
                    "model_weighted_margin_inr": (
                        round(weighted_margin, 2) if weighted_margin is not None else None
                    ),
                    "fertilizer_emphasis": str(focus["emphasis"]),
                    "note": note,
                }
            )

        def sort_key(row: dict[str, Any]) -> tuple[int, float, float]:
            score = row["model_weighted_margin_inr"]
            return (
                1 if score is not None else 0,
                float(score) if score is not None else 0.0,
                float(row["model_probability"]),
            )

        candidates.sort(key=sort_key, reverse=True)
        for index, row in enumerate(candidates, start=1):
            row["rank"] = index

        scored = next(
            (row for row in candidates if row["model_weighted_margin_inr"] is not None),
            None,
        )
        guide = (
            self.fertilizer_guide(dict(features), scored["crop"])
            if scored is not None
            else None
        )

        # The crop gate still applies: a low-support or unstable input must not
        # become a planting recommendation just because a price was found.
        model_status = str(prediction["decision_status"])
        recommended = scored if model_status != "abstain" else None

        if scored is None:
            explanation = (
                "No live mandi price was found for the model-preferred crops in this "
                "location. Check another nearby state or enter prices locally."
            )
        elif model_status == "abstain":
            explanation = (
                f"{scored['crop']} leads the price shortlist, but the crop model abstained "
                "for these measurements. The shortlist is exploratory, not a planting "
                "recommendation; improve measurements or consult a local expert."
            )
        elif model_status == "caution":
            explanation = (
                f"{scored['crop']} leads the price shortlist with caution flags from the "
                "crop model. Verify the measurements and the local price before acting."
            )
        else:
            explanation = (
                f"{scored['crop']} has the highest model-weighted margin among the "
                f"eight model-preferred crops with a live price. The model probability is "
                f"used only as a preference weight, not as a measured chance of crop survival."
            )

        return {
            "location": {
                "state": str(state),
                "district": district,
                "pincode": pincode,
                "source": "India Post pincode API" if pincode else "farmer-entered location",
            },
            "model_status": model_status,
            "recommended": recommended,
            "candidates": candidates,
            "fertilizer_guide": guide,
            "price_source": market["source"],
            "explanation": explanation,
            "disclaimer": (
                "Gross margin uses farmer-entered yield and cost plus a wholesale mandi "
                "modal price. It excludes transport, grading, labour, credit, risk and "
                "farm-gate differences. Model probability is a calibrated classifier "
                "output, not a yield or survival probability. This is decision support, "
                "not a profit guarantee or an agronomic prescription."
            ),
        }

    def demo_examples(self) -> dict[str, Any]:
        if self._demo_cache is not None:
            return self._demo_cache
        bundle = self.load()
        # A fixed, bounded subset keeps the demo endpoint responsive; rows are real.
        rows = list(bundle["training_rows"])[:400]
        labels = [str(value) for value in bundle["support_detector"].train_labels][:400]
        model = bundle["model"]
        detector = bundle["support_detector"]
        classes = [str(value) for value in bundle["classes"]]
        thresholds = bundle["policy_thresholds"]

        frame = pd.DataFrame(rows, columns=FEATURES).astype(float)
        probabilities = np.asarray(model.predict_proba(frame))
        supports = detector.assess(frame)["rows"]
        decisions = [
            apply_policy(p, classes, support, None, thresholds)
            for p, support in zip(probabilities, supports)
        ]
        margins = np.array([row["top_two_margin"] for row in decisions])

        supported_indices = [
            index
            for index, decision in enumerate(decisions)
            if decision["status"] == "recommendation_available"
            and supports[index]["supported"]
        ]
        primary_index = supported_indices[0] if supported_indices else 0
        primary_crop = classes[int(np.argmax(probabilities[primary_index]))]
        comparison_index = next(
            (
                index
                for index in supported_indices
                if classes[int(np.argmax(probabilities[index]))] != primary_crop
            ),
            primary_index,
        )
        low_support_index = next(
            (
                index
                for index, decision in enumerate(decisions)
                if "LOW_DATA_SUPPORT" in decision["reason_codes"]
            ),
            int(np.argmin(margins)),
        )

        def make_example(key: str, title: str, prompt: str, tooltip: str, index: int) -> dict[str, Any]:
            return {
                "key": key,
                "title": title,
                "prompt": prompt,
                "tooltip": tooltip,
                "features": rows[index],
                "training_row_index": int(index),
                "source_partition": "training partition saved inside the model bundle",
            }

        payload = {
            "examples": [
                make_example(
                    "supported",
                    "A supported prediction",
                    "Run the prediction on this real dataset row. What is the top model probability?",
                    "This row is from the supplied Crop Recommendation Dataset. The backend computes every number live.",
                    primary_index,
                ),
                make_example(
                    "unsupported",
                    "A low-support case",
                    "Predict this real row. Which support and abstention messages appear?",
                    "Same dataset and model. Support is a training-data diagnostic, not a field verdict.",
                    low_support_index,
                ),
                make_example(
                    "comparison_a",
                    "Compare input A",
                    "Predict input A, then advance to input B and compare the ranked crops.",
                    "Both inputs are real dataset rows; no values are invented for the walkthrough.",
                    primary_index,
                ),
                make_example(
                    "comparison_b",
                    "Compare input B",
                    "Predict this second real row and compare probabilities with input A.",
                    "The comparison uses two live backend predictions, not pre-written results.",
                    comparison_index,
                ),
            ],
            "dataset_source": {
                **bundle["metadata"]["dataset"]["source"],
                "dataset_sha256": bundle["metadata"]["dataset"]["fingerprint"]["sha256"],
                "row_indices": "zero-based positions in the saved training partition",
            },
            "note": "Every prediction, probability and support flag in this walkthrough is computed by the real backend from the real dataset rows below.",
        }
        self._demo_cache = payload
        return payload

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

    def eda(self) -> dict[str, Any]:
        if self._eda_cache is None:
            payload = read_json(MODELS_DIR / "eda.json")
            if payload is None:
                payload = read_json(Path(__file__).resolve().parents[2] / "reports" / "eda.json")
            self._eda_cache = payload or {
                "available": False,
                "detail": "EDA results are unavailable; run 'python -m ml.train'.",
            }
        return self._eda_cache


service = InferenceService()
