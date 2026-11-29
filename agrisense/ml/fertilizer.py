"""Dataset-derived nutrient emphasis for a chosen crop.

This module deliberately does **not** produce fertilizer products, kg/ha doses or
application schedules. The supplied dataset contains crop labels and seven
measurements, not field trials or locally validated agronomy. The output is a
transparent comparison of the farmer's N/P/K with recorded examples of the same
crop, so a local extension worker has a starting point for a real recommendation.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from .config import FEATURES

NUTRIENTS = ("N", "P", "K")
NUTRIENT_NAMES = {
    "N": "Nitrogen",
    "P": "Phosphorus",
    "K": "Potassium",
}

DISCLAIMER = (
    "Dataset-based nutrient emphasis only. This is not a fertilizer product, dose "
    "(kg/ha), timing or application schedule, and it is not a measured yield or "
    "profit forecast. Confirm all fertilizer decisions with a local extension "
    "officer or agronomist using a current soil test and locally approved guidance."
)


def normalize_crop(crop: str) -> str:
    """Match dataset class spelling, e.g. 'Black Gram' -> 'blackgram' is NOT attempted."""

    return str(crop).strip().lower().replace(" ", "_")


def fertilizer_focus(
    features: dict[str, float],
    crop: str,
    training_rows: Any,
    training_labels: Any,
) -> dict[str, Any]:
    """Compare one input row with recorded examples labelled with the same crop."""

    crop_key = normalize_crop(crop)
    labels = np.asarray(
        [str(value).strip().lower().replace(" ", "_") for value in training_labels]
    )

    # The saved bundle stores training rows as dictionaries. Accept arrays too
    # so a future bundle format does not silently break the comparison.
    if isinstance(training_rows, pd.DataFrame):
        frame = training_rows.loc[:, list(FEATURES)].astype(float)
    else:
        rows = list(training_rows)
        if rows and isinstance(rows[0], dict):
            frame = pd.DataFrame(rows, columns=list(FEATURES)).astype(float)
        else:
            values = np.asarray(rows, dtype=float)
            if values.ndim == 1:
                values = values.reshape(1, -1)
            frame = pd.DataFrame(values[:, : len(FEATURES)], columns=list(FEATURES))

    mask = labels == crop_key
    crop_frame = frame.loc[mask]
    caveats = [
        "Nutrient values stay on the documented dataset scale; no mg/kg or kg/ha units are assumed.",
        "The comparison uses historical dataset labels, not field trials or measured yield outcomes.",
        "Rainfall has no documented time period in the source data, so irrigation timing is not inferred.",
    ]

    if crop_frame.shape[0] == 0:
        return {
            "crop": crop_key,
            "source_crop_rows": 0,
            "nutrients": [],
            "emphasis": "unavailable",
            "headline": f"No recorded {crop_key} examples are available in the saved training partition.",
            "advice": [
                "Choose a crop present in the dataset before using this nutrient comparison.",
            ],
            "caveats": caveats,
            "disclaimer": DISCLAIMER,
        }

    comparisons: list[dict[str, Any]] = []
    for nutrient in NUTRIENTS:
        values = crop_frame[nutrient].astype(float).to_numpy()
        value = float(features[nutrient])
        p25, p50, p75 = (round(float(v), 3) for v in np.percentile(values, [25, 50, 75]))
        percentile = round(float(np.mean(values <= value)), 3)
        if percentile <= 0.25:
            status = "low"
            interpretation = (
                f"Only {percentile * 100:.0f}% of recorded {crop_key} examples have "
                f"{nutrient} this low or lower; the median is {p50:g}."
            )
        elif percentile >= 0.75:
            status = "high"
            interpretation = (
                f"{percentile * 100:.0f}% of recorded {crop_key} examples have "
                f"{nutrient} at or below your value; the median is {p50:g}."
            )
        else:
            status = "typical"
            interpretation = (
                f"Your {nutrient} is in the middle half of recorded {crop_key} examples "
                f"(median {p50:g})."
            )
        comparisons.append(
            {
                "nutrient": nutrient,
                "label": NUTRIENT_NAMES[nutrient],
                "value": round(value, 3),
                "crop_median": p50,
                "crop_p25": p25,
                "crop_p75": p75,
                "percentile": percentile,
                "status": status,
                "interpretation": interpretation,
            }
        )

    low = [row["nutrient"] for row in comparisons if row["status"] == "low"]
    high = [row["nutrient"] for row in comparisons if row["status"] == "high"]
    names = ", ".join(NUTRIENT_NAMES[key] for key in low)

    if low:
        emphasis = f"{low[0].lower()}_focused" if len(low) == 1 else "multi_nutrient_focus"
        headline = (
            f"{NUTRIENT_NAMES[low[0]]} is the main nutrient gap relative to recorded "
            f"{crop_key} examples." if len(low) == 1 else
            f"Several nutrients are low relative to recorded {crop_key} examples."
        )
    elif high:
        emphasis = "no_extra_nutrient_indicated"
        headline = (
            f"Your {', '.join(NUTRIENT_NAMES[key] for key in high)} level is already high "
            f"relative to recorded {crop_key} examples."
            if len(high) == 1 else
            f"Several nutrient levels are already high relative to recorded {crop_key} examples."
        )
    else:
        emphasis = "balanced_npk"
        headline = (
            f"Nitrogen, phosphorus and potassium are all in the middle half of recorded "
            f"{crop_key} examples; a balanced NPK emphasis fits this comparison."
        )

    advice: list[str] = []
    if low:
        advice.append(
            f"Discuss a {names}-focused fertilizer plan with a local extension officer; "
            "this tool does not choose a product or dose."
        )
    if high:
        high_names = ", ".join(NUTRIENT_NAMES[key] for key in high)
        advice.append(
            f"Do not add more {high_names} based on this comparison alone; confirm with a "
            "fresh soil test before changing the plan."
        )
    if not low and not high:
        advice.append(
            "A balanced NPK emphasis fits the dataset comparison; local rates still depend "
            "on soil texture, irrigation, crop stage and approved practice."
        )
    advice.append(
        "Fertilizer product, kg/ha, split timing and application method are not produced "
        "by this model and are absent from the dataset."
    )

    return {
        "crop": crop_key,
        "source_crop_rows": int(crop_frame.shape[0]),
        "nutrients": comparisons,
        "emphasis": emphasis,
        "headline": headline,
        "advice": advice,
        "caveats": caveats,
        "disclaimer": DISCLAIMER,
    }
