"""Stage 12: bounded perturbation stress tests and hypothetical scenarios.

These are sensitivity experiments, not accuracy measurements: perturbed samples
have no newly observed ground-truth crop labels.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from .config import (
    FEATURES,
    FEATURE_META,
    PERTURBATION_PRESETS,
    PHYSICAL_BOUNDS,
    SCENARIO_PRESETS,
)
from .utils import write_json

EPS = 1e-9

STABILITY_SETTINGS = [
    {"feature": "N", "delta": 0.05, "mode": "relative"},
    {"feature": "P", "delta": 0.05, "mode": "relative"},
    {"feature": "K", "delta": 0.05, "mode": "relative"},
    {"feature": "temperature", "delta": 1.0, "mode": "absolute"},
    {"feature": "humidity", "delta": 3.0, "mode": "absolute"},
    {"feature": "ph", "delta": 0.1, "mode": "absolute"},
    {"feature": "rainfall", "delta": 0.05, "mode": "relative"},
]


def training_scales(X_train: pd.DataFrame) -> dict[str, float]:
    scales = {}
    for feature in FEATURES:
        std = float(pd.to_numeric(X_train[feature], errors="coerce").std())
        scales[feature] = std if np.isfinite(std) and std > EPS else 1.0
    return scales


def resolve_step(feature: str, delta: float, mode: str, base_value: float, scales: dict[str, float]) -> float:
    """Absolute magnitude of a perturbation.

    For zero/near-zero relative bases we use a documented absolute step based
    on the training-data scale instead of dividing by zero.
    """
    if mode == "relative":
        return abs(base_value) * abs(delta) if abs(base_value) > EPS else scales[feature] * abs(delta)
    return abs(delta)


def enforce_physical_limits(feature: str, value: float) -> float:
    low, high = PHYSICAL_BOUNDS[feature]
    if low is not None:
        value = max(low, value)
    if high is not None:
        value = min(high, value)
    # No clipping into the training range: unsupported values stay visible.
    return float(value)


def apply_delta(feature: str, value: float, delta: float, mode: str, scales: dict[str, float], sign: int = 1) -> float:
    step = resolve_step(feature, delta, mode, value, scales)
    return enforce_physical_limits(feature, value + sign * step)


def independent_samples(
    base: dict[str, float],
    settings: list[dict[str, Any]],
    n_simulations: int,
    seed: int,
    scales: dict[str, float],
) -> list[dict[str, float]]:
    """Independent bounded perturbations; may create off-manifold inputs."""
    grouped: dict[str, list[float]] = {}
    for setting in settings:
        feature = setting["feature"]
        if feature not in FEATURES:
            raise ValueError(f"Unknown feature in perturbation settings: {feature}")
        grouped.setdefault(feature, []).append(float(setting["delta"]))
    rng = np.random.default_rng(seed)
    samples = []
    for _ in range(int(n_simulations)):
        row = dict(base)
        for feature, deltas in grouped.items():
            delta = float(rng.choice(deltas))
            mode = next(s.get("mode", "relative") for s in settings if s["feature"] == feature)
            sign = int(rng.choice([-1, 1]))
            row[feature] = apply_delta(feature, float(base[feature]), delta, mode, scales, sign)
        samples.append(row)
    return samples


def neighborhood_samples(
    base: dict[str, float],
    X_train: pd.DataFrame,
    support_detector,
    n_simulations: int,
    seed: int,
    scales: dict[str, float],
) -> list[dict[str, float]]:
    """Perturb along directions to nearby observed training rows.

    This preserves feature relationships better than independent noise while
    still allowing the result to fall outside the training range.
    """
    rng = np.random.default_rng(seed)
    base_frame = pd.DataFrame([base], columns=FEATURES).astype(float)
    scaled = support_detector._matrix(base_frame)
    count = min(50, len(X_train))
    distances, indices = support_detector.neighbor_model.kneighbors(scaled, n_neighbors=count)
    pool = indices[0][1:] if len(indices[0]) > 1 else indices[0]
    samples = []
    for _ in range(int(n_simulations)):
        neighbor_index = int(rng.choice(pool))
        neighbor = X_train.iloc[neighbor_index][FEATURES].astype(float)
        alpha = float(rng.uniform(0.25, 1.0))
        row = {}
        for feature in FEATURES:
            noise = rng.normal(0.0, 0.01 * scales[feature])
            value = float(base[feature]) + alpha * (float(neighbor[feature]) - float(base[feature])) + noise
            row[feature] = enforce_physical_limits(feature, value)
        samples.append(row)
    return samples


def summarize_perturbations(
    base: dict[str, float],
    samples: list[dict[str, float]],
    model,
    support_detector,
    classes: list[str] | np.ndarray,
) -> dict[str, Any]:
    classes = list(classes)
    frame = pd.DataFrame(samples, columns=FEATURES).astype(float)
    base_frame = pd.DataFrame([base], columns=FEATURES).astype(float)
    base_proba = np.asarray(model.predict_proba(base_frame))[0]
    base_crop = classes[int(np.argmax(base_proba))]
    proba = np.asarray(model.predict_proba(frame))
    predicted = np.array([classes[int(i)] for i in np.argmax(proba, axis=1)])
    support_rows = support_detector.assess(frame)["rows"]
    supported = np.array([bool(row["supported"]) for row in support_rows])
    retained = predicted == base_crop
    switched = ~retained

    alternatives: dict[str, int] = {}
    for crop in predicted[switched]:
        alternatives[str(crop)] = alternatives.get(str(crop), 0) + 1
    top_class_proba = proba.max(axis=1)

    def distribution(values: np.ndarray) -> dict[str, float]:
        if len(values) == 0:
            return {"mean": None, "std": None, "p10": None, "median": None, "p90": None}
        return {
            "mean": float(values.mean()),
            "std": float(values.std()),
            "p10": float(np.quantile(values, 0.10)),
            "median": float(np.median(values)),
            "p90": float(np.quantile(values, 0.90)),
        }

    payload: dict[str, Any] = {
        "base_predicted_crop": base_crop,
        "base_probability": float(base_proba.max()),
        "n_samples": int(len(samples)),
        "label_retention_fraction": float(retained.mean()) if len(samples) else None,
        "crop_switch_fraction": float(switched.mean()) if len(samples) else None,
        "most_frequent_alternative_crops": sorted(
            alternatives.items(), key=lambda item: item[1], reverse=True
        )[:5],
        "top_class_probability_distribution": distribution(top_class_proba),
        "unsupported_fraction": float((~supported).mean()) if len(samples) else None,
        "mean_support_distance": float(
            np.mean([row["distance"] for row in support_rows])
        ) if len(samples) else None,
        "all_valid_perturbations": {
            "count": int(len(samples)),
            "label_retention_fraction": float(retained.mean()) if len(samples) else None,
        },
    }
    if supported.any():
        supported_retained = retained[supported]
        payload["supported_perturbations"] = {
            "count": int(supported.sum()),
            "label_retention_fraction": float(supported_retained.mean()),
            "crop_switch_fraction": float(1.0 - supported_retained.mean()),
            "most_frequent_alternative_crops": sorted(
                {
                    crop: int(((predicted == crop) & supported & switched).sum())
                    for crop in set(predicted[supported])
                }.items(),
                key=lambda item: item[1],
                reverse=True,
            )[:5],
        }
    else:
        payload["supported_perturbations"] = {
            "insufficient_support": True,
            "message": "No perturbed sample is supported by nearby training examples; stability is not reported.",
        }
    return payload


def stability_fraction(
    base: dict[str, float],
    model,
    support_detector,
    classes,
    scales: dict[str, float],
    n_simulations: int,
    seed: int,
) -> float:
    samples = independent_samples(base, STABILITY_SETTINGS, n_simulations, seed, scales)
    summary = summarize_perturbations(base, samples, model, support_detector, classes)
    return float(summary["label_retention_fraction"])


def stability_fractions_batch(
    rows: list[dict[str, float]],
    model,
    classes,
    scales: dict[str, float],
    n_simulations: int,
    seed: int,
) -> np.ndarray:
    """Vectorized label-retention fractions for many rows (same settings as API)."""
    classes = list(classes)
    all_samples: list[dict[str, float]] = []
    spans: list[tuple[int, int]] = []
    for index, row in enumerate(rows):
        start = len(all_samples)
        all_samples.extend(
            independent_samples(row, STABILITY_SETTINGS, n_simulations, seed + index, scales)
        )
        spans.append((start, len(all_samples)))
    base_proba = np.asarray(
        model.predict_proba(pd.DataFrame(rows, columns=FEATURES).astype(float))
    )
    base_crops = np.array([classes[int(i)] for i in np.argmax(base_proba, axis=1)])
    perturbed_proba = np.asarray(
        model.predict_proba(pd.DataFrame(all_samples, columns=FEATURES).astype(float))
    )
    perturbed_crops = np.array([classes[int(i)] for i in np.argmax(perturbed_proba, axis=1)])
    return np.array(
        [
            float((perturbed_crops[start:end] == base_crops[i]).mean())
            for i, (start, end) in enumerate(spans)
        ]
    )


def one_feature_sensitivity(
    base: dict[str, float],
    feature: str,
    model,
    support_detector,
    classes,
    scales: dict[str, float],
) -> list[dict[str, Any]]:
    rows = []
    for setting in PERTURBATION_PRESETS[feature]:
        for sign in (-1, 1):
            value = apply_delta(
                feature,
                float(base[feature]),
                float(setting["delta"]),
                setting["mode"],
                scales,
                sign,
            )
            sample = dict(base)
            sample[feature] = value
            frame = pd.DataFrame([sample], columns=FEATURES).astype(float)
            proba = np.asarray(model.predict_proba(frame))[0]
            crop = str(classes[int(np.argmax(proba))])
            support = support_detector.assess(frame)
            unit = FEATURE_META[feature]["unit"]
            rows.append(
                {
                    "feature": feature,
                    "delta": setting["delta"],
                    "mode": setting["mode"],
                    "direction": "increase" if sign > 0 else "decrease",
                    "applied_change": f"{'+' if sign > 0 else '-'}{setting['delta']} {'(relative)' if setting['mode'] == 'relative' else unit}",
                    "new_value": value,
                    "predicted_crop": crop,
                    "probability": float(proba.max()),
                    "supported": bool(support["supported"]),
                    "out_of_range_features": support["out_of_range_features"],
                }
            )
    return rows


def scenario_results(
    base: dict[str, float],
    model,
    support_detector,
    classes,
    scales: dict[str, float],
    scenario_keys: list[str] | None = None,
) -> list[dict[str, Any]]:
    keys = scenario_keys or list(SCENARIO_PRESETS)
    results = []
    for key in keys:
        preset = SCENARIO_PRESETS[key]
        sample = dict(base)
        changes = []
        for feature, delta in preset["changes"].items():
            mode = preset["modes"][feature]
            sample[feature] = apply_delta(feature, float(base[feature]), delta, mode, scales)
            unit = FEATURE_META[feature]["unit"]
            suffix = "relative" if mode == "relative" else unit
            changes.append(
                {
                    "feature": feature,
                    "delta": delta,
                    "mode": mode,
                    "display": f"{'+' if delta >= 0 else '-'}{abs(delta)} {suffix}",
                }
            )
        frame = pd.DataFrame([sample], columns=FEATURES).astype(float)
        proba = np.asarray(model.predict_proba(frame))[0]
        support = support_detector.assess(frame)
        results.append(
            {
                "scenario_key": key,
                "title": preset["title"],
                "hypothetical": True,
                "exact_changes": changes,
                "modified_input": sample,
                "predicted_crop": str(classes[int(np.argmax(proba))]),
                "probability": float(proba.max()),
                "supported": bool(support["supported"]),
                "out_of_range_features": support["out_of_range_features"],
            }
        )
    return results


def local_feature_sensitivity(
    base: dict[str, float],
    feature: str,
    model,
    support_detector,
    classes: list[str] | np.ndarray,
    scales: dict[str, float],
) -> dict[str, Any]:
    """Observed model response to small one-feature changes for one input row.

    This is a model-agnostic finite-difference sensitivity check, not SHAP and
    not a global importance estimate. Every value comes from predict_proba on
    a real perturbed row and from the fitted support detector.
    """
    classes = [str(value) for value in classes]
    base_frame = pd.DataFrame([base], columns=FEATURES).astype(float)
    base_proba = np.asarray(model.predict_proba(base_frame))[0]
    base_index = int(np.argmax(base_proba))
    base_crop = classes[base_index]
    base_top_probability = float(base_proba[base_index])

    changes = []
    for setting in PERTURBATION_PRESETS[feature]:
        for sign in (-1, 1):
            value = apply_delta(
                feature,
                float(base[feature]),
                float(setting["delta"]),
                setting["mode"],
                scales,
                sign,
            )
            sample = dict(base)
            sample[feature] = value
            frame = pd.DataFrame([sample], columns=FEATURES).astype(float)
            proba = np.asarray(model.predict_proba(frame))[0]
            support = support_detector.assess(frame)
            unit = FEATURE_META[feature]["unit"]
            suffix = "(relative)" if setting["mode"] == "relative" else unit
            changes.append(
                {
                    "direction": "increase" if sign > 0 else "decrease",
                    "applied_change": f"{'+' if sign > 0 else '-'}{setting['delta']} {suffix}",
                    "new_value": float(value),
                    "predicted_crop": classes[int(np.argmax(proba))],
                    "top_crop_probability": float(proba[base_index]),
                    "probability_change": float(proba[base_index] - base_top_probability),
                    "supported": bool(support["supported"]),
                }
            )
    return {
        "feature": feature,
        "label": FEATURE_META[feature]["label"],
        "unit": FEATURE_META[feature]["unit"],
        "base_value": float(base[feature]),
        "changes": changes,
        "max_abs_probability_change": float(
            max(abs(row["probability_change"]) for row in changes)
        ),
        "switches_crop": any(row["predicted_crop"] != base_crop for row in changes),
    }


def rank_feature_variations(
    base: dict[str, float],
    model,
    support_detector,
    classes: list[str] | np.ndarray,
    scales: dict[str, float],
    n_simulations: int,
    seed: int,
) -> list[dict[str, Any]]:
    """Per-feature switch rates from bounded independent simulations."""
    classes = [str(value) for value in classes]
    base_frame = pd.DataFrame([base], columns=FEATURES).astype(float)
    base_index = int(np.argmax(np.asarray(model.predict_proba(base_frame))[0]))
    base_top_probability = float(np.asarray(model.predict_proba(base_frame))[0][base_index])
    rows = []
    for offset, feature in enumerate(FEATURES):
        settings = [
            {"feature": feature, **preset} for preset in PERTURBATION_PRESETS[feature]
        ]
        samples = independent_samples(base, settings, n_simulations, seed + offset, scales)
        summary = summarize_perturbations(base, samples, model, support_detector, classes)
        frame = pd.DataFrame(samples, columns=FEATURES).astype(float)
        proba = np.asarray(model.predict_proba(frame))
        rows.append(
            {
                "feature": feature,
                "label": FEATURE_META[feature]["label"],
                "n_samples": int(len(samples)),
                "label_retention_fraction": float(summary["label_retention_fraction"] or 0.0),
                "crop_switch_fraction": float(summary["crop_switch_fraction"] or 0.0),
                "max_abs_probability_change": float(
                    np.max(np.abs(proba[:, base_index] - base_top_probability))
                )
                if len(samples)
                else 0.0,
                "supported_fraction": float(1.0 - (summary["unsupported_fraction"] or 0.0)),
            }
        )
    return rows


def boundary_cases(
    base: dict[str, float],
    training_ranges: dict[str, list[float]],
    model,
    support_detector,
    classes: list[str] | np.ndarray,
) -> list[dict[str, Any]]:
    """Model predictions at each feature's observed training minimum and maximum."""
    classes = [str(value) for value in classes]
    base_frame = pd.DataFrame([base], columns=FEATURES).astype(float)
    base_crop = classes[int(np.argmax(np.asarray(model.predict_proba(base_frame))[0]))]
    rows = []
    for feature in FEATURES:
        if feature not in training_ranges:
            continue
        low, high = (float(value) for value in training_ranges[feature])
        endpoints = []
        for value in (low, high):
            sample = dict(base)
            sample[feature] = value
            frame = pd.DataFrame([sample], columns=FEATURES).astype(float)
            proba = np.asarray(model.predict_proba(frame))[0]
            support = support_detector.assess(frame)
            endpoints.append(
                {
                    "value": value,
                    "prediction": classes[int(np.argmax(proba))],
                    "probability": float(proba.max()),
                    "supported": bool(support["supported"]),
                }
            )
        rows.append(
            {
                "feature": feature,
                "label": FEATURE_META[feature]["label"],
                "unit": FEATURE_META[feature]["unit"],
                "lower_value": endpoints[0]["value"],
                "lower_prediction": endpoints[0]["prediction"],
                "lower_supported": endpoints[0]["supported"],
                "upper_value": endpoints[1]["value"],
                "upper_prediction": endpoints[1]["prediction"],
                "upper_supported": endpoints[1]["supported"],
                "changes_from_base": any(
                    endpoint["prediction"] != base_crop for endpoint in endpoints
                ),
            }
        )
    return rows


def save_robustness_report(payload: dict[str, Any]) -> None:
    write_json("reports/robustness_report.json", payload)
