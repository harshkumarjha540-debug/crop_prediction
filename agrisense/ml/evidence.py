"""Nearest training examples for an individual model prediction.

Similarity here means closeness in the training-only scaled feature space. It is
not proof of field suitability, yield or agronomic validity.
"""

from __future__ import annotations

from collections import Counter
from typing import Any

import numpy as np
import pandas as pd

from .config import FEATURES


def nearest_training_examples(
    features: dict[str, float],
    model: Any,
    support_detector: Any,
    training_rows: list[dict[str, float]],
    classes: list[str],
    scales: dict[str, float],
    k: int = 5,
) -> dict[str, Any]:
    """Return the k nearest labelled training rows and their differences."""
    if not 1 <= int(k) <= 10:
        raise ValueError("k must be between 1 and 10")
    if not training_rows:
        raise RuntimeError("Training rows are not available in the saved bundle.")

    frame = pd.DataFrame([features], columns=FEATURES).astype(float)
    scaled = support_detector._matrix(frame)
    count = min(int(k), len(training_rows))
    distances, indices = support_detector.neighbor_model.kneighbors(scaled, n_neighbors=count)
    labels = [str(value) for value in support_detector.train_labels[indices[0]]]

    probabilities = np.asarray(model.predict_proba(frame))[0]
    top_crop = str(classes[int(np.argmax(probabilities))])
    support = support_detector.assess(frame)

    examples: list[dict[str, Any]] = []
    for rank, (index, distance, label) in enumerate(
        zip(indices[0], distances[0], labels), start=1
    ):
        row = {feature: float(training_rows[int(index)][feature]) for feature in FEATURES}
        differences: dict[str, dict[str, float]] = {}
        for feature in FEATURES:
            delta = row[feature] - float(features[feature])
            differences[feature] = {
                "delta": delta,
                "absolute_delta": abs(delta),
                "scaled_absolute_delta": abs(delta) / max(float(scales[feature]), 1e-9),
            }
        examples.append(
            {
                "rank": rank,
                "training_row_index": int(index),
                "crop": label,
                "values": row,
                "scaled_distance": float(distance),
                "differences": differences,
                "matches_model_top_crop": label == top_crop,
            }
        )

    counts = Counter(labels)
    label_counts = [
        {"crop": crop, "count": int(count)} for crop, count in sorted(counts.items())
    ]
    agreement = max(counts.values()) / count
    mixed = len(counts) > 1
    if mixed:
        label_summary = ", ".join(
            f"{entry['count']} labelled {entry['crop']}" for entry in label_counts
        )
        explanation = (
            f"Among the {count} nearest training examples, {label_summary}. "
            "Nearby labels are mixed, so dataset similarity does not settle which "
            "crop is appropriate."
        )
    else:
        explanation = (
            f"All {count} nearest training examples are labelled {labels[0]}. "
            "That is agreement within this dataset only, not proof of field suitability."
        )

    return {
        "base_top_crop": top_crop,
        "base_top_probability": float(probabilities.max()),
        "examples": examples,
        "label_counts": label_counts,
        "neighbor_agreement": float(agreement),
        "mixed_labels": bool(mixed),
        "support": support,
        "explanation": explanation,
        "distinction": (
            "These are historical training rows with recorded crop labels. Similarity "
            "to a row is dataset evidence, not proof that a crop will suit a real field."
        ),
    }
