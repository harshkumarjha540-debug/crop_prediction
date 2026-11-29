"""Measurement uncertainty ranking built on the existing robustness engine."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from .config import FEATURES
from .robustness import enforce_physical_limits, summarize_perturbations


def bounded_range_samples(
    base: dict[str, float],
    ranges: dict[str, dict[str, float]],
    n_simulations: int,
    seed: int,
) -> list[dict[str, float]]:
    """Sample one measurement uniformly inside a user-entered uncertainty range.

    Physical limits from the robustness engine are still enforced; training-range
    limits are deliberately not clipped so support warnings remain visible.
    """
    rng = np.random.default_rng(int(seed))
    samples: list[dict[str, float]] = []
    for _ in range(int(n_simulations)):
        row = {feature: float(base[feature]) for feature in FEATURES}
        for feature, limits in ranges.items():
            low = float(limits["lower"])
            high = float(limits["upper"])
            row[feature] = enforce_physical_limits(
                feature, float(rng.uniform(low, high))
            )
        samples.append(row)
    return samples


def rank_measurement_effects(
    base: dict[str, float],
    ranges: dict[str, dict[str, float]],
    model: Any,
    support_detector: Any,
    classes: list[str],
    n_simulations: int,
    seed: int,
) -> dict[str, Any]:
    """Rank measurements by observed label changes within their uncertainty ranges."""
    unknown = [feature for feature in ranges if feature not in FEATURES]
    if unknown:
        raise ValueError("Unknown measurement(s): " + ", ".join(unknown))
    if not ranges:
        raise ValueError("At least one uncertainty range is required.")
    if not 1 <= int(n_simulations) <= 500:
        raise ValueError("n_simulations must be between 1 and 500 per measurement")

    base_frame = pd.DataFrame([base], columns=FEATURES).astype(float)
    base_probabilities = np.asarray(model.predict_proba(base_frame))[0]
    base_crop = str(classes[int(np.argmax(base_probabilities))])

    effects: list[dict[str, Any]] = []
    for feature, limits in ranges.items():
        samples = bounded_range_samples(base, {feature: limits}, n_simulations, seed)
        summary = summarize_perturbations(base, samples, model, support_detector, classes)
        frame = pd.DataFrame(samples, columns=FEATURES).astype(float)
        probabilities = np.asarray(model.predict_proba(frame))
        mean_probability_change = float(
            np.mean(np.abs(probabilities[:, int(np.argmax(base_probabilities))] - base_probabilities.max()))
        )
        effects.append(
            {
                "feature": feature,
                "lower": float(limits["lower"]),
                "upper": float(limits["upper"]),
                "n_samples": int(len(samples)),
                "switch_fraction": float(summary["crop_switch_fraction"]),
                "retention_fraction": float(summary["label_retention_fraction"]),
                "mean_top_probability_change": mean_probability_change,
                "unsupported_fraction": float(summary["unsupported_fraction"]),
                "supported_perturbations": summary["supported_perturbations"],
                "most_frequent_alternative_crops": summary[
                    "most_frequent_alternative_crops"
                ],
            }
        )

    effects.sort(
        key=lambda row: (
            -float(row["switch_fraction"]),
            -float(row["mean_top_probability_change"]),
            row["feature"],
        )
    )
    for rank, row in enumerate(effects, start=1):
        row["rank"] = rank

    if len(effects) >= 2:
        first, second = effects[0], effects[1]
        if first["switch_fraction"] > second["switch_fraction"]:
            explanation = (
                f"Within your selected uncertainty range, {first['feature']} changes the "
                f"prediction more often than {second['feature']} "
                f"({first['switch_fraction'] * 100:.0f}% versus "
                f"{second['switch_fraction'] * 100:.0f}% of evaluated samples)."
            )
        else:
            explanation = (
                f"Within your selected uncertainty range, {first['feature']} and "
                f"{second['feature']} changed the prediction at a similar rate "
                f"({first['switch_fraction'] * 100:.0f}% of samples each)."
            )
    else:
        row = effects[0]
        explanation = (
            f"Within your selected uncertainty range, {row['feature']} changed the "
            f"model's top crop in {row['switch_fraction'] * 100:.0f}% of samples."
        )

    return {
        "base_crop": base_crop,
        "base_probability": float(base_probabilities.max()),
        "effects": effects,
        "total_evaluated_samples": int(sum(row["n_samples"] for row in effects)),
        "explanation": explanation,
        "disclaimer": (
            "Sensitivity describes how often the model output changed in this "
            "experiment. It is not accuracy, and it does not guarantee that "
            "remeasurement will improve a real prediction."
        ),
    }
