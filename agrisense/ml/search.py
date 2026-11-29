"""Bounded model experiments that search for inputs predicting a target crop.

This module is deliberately a *search*, not an optimisation proof. It explores a
finite, training-supported domain and reports the smallest change it happened to
find. It never claims that change is the mathematical global minimum.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

from .config import FEATURES, PHYSICAL_BOUNDS
from .policy import apply_policy
from .robustness import enforce_physical_limits


def training_bounds(support_detector: Any) -> dict[str, list[float]]:
    """Training-observed bounds, intersected with physical input validation."""
    bounds: dict[str, list[float]] = {}
    for feature in FEATURES:
        low, high = (float(value) for value in support_detector.ranges[feature])
        physical_low, physical_high = PHYSICAL_BOUNDS[feature]
        if physical_low is not None:
            low = max(low, float(physical_low))
        if physical_high is not None:
            high = min(high, float(physical_high))
        bounds[feature] = [low, high]
    return bounds


def scaled_change(
    original: dict[str, float],
    proposed: dict[str, float],
    scales: dict[str, float],
) -> dict[str, Any]:
    """Describe the change in original units and in training-scale units."""
    changes: list[dict[str, Any]] = []
    squared = 0.0
    for feature in FEATURES:
        delta = float(proposed[feature]) - float(original[feature])
        if abs(delta) <= 1e-9:
            continue
        scaled = abs(delta) / max(float(scales[feature]), 1e-9)
        squared += scaled * scaled
        changes.append(
            {
                "feature": feature,
                "original": float(original[feature]),
                "proposed": float(proposed[feature]),
                "delta": delta,
                "scaled_delta": scaled,
            }
        )
    return {
        "changed_features": changes,
        "changed_feature_count": len(changes),
        "scaled_distance": float(np.sqrt(squared)),
    }


def _frame(rows: list[dict[str, float]]) -> pd.DataFrame:
    return pd.DataFrame(rows, columns=FEATURES).astype(float)


def _evaluate_batch(
    rows: list[dict[str, float]],
    target_crop: str,
    model: Any,
    support_detector: Any,
    classes: list[str],
    thresholds: dict[str, Any],
) -> list[dict[str, Any]]:
    """Evaluate a bounded batch with the model and the existing checks."""
    if not rows:
        return []
    frame = _frame(rows)
    probabilities = np.asarray(model.predict_proba(frame))
    assessment = support_detector.assess(frame)
    supports = assessment["rows"] if len(rows) > 1 else [assessment]
    evaluated: list[dict[str, Any]] = []
    for row, row_probabilities, support in zip(rows, probabilities, supports):
        top_index = int(np.argmax(row_probabilities))
        top_crop = classes[top_index]
        decision = apply_policy(row_probabilities, classes, support, None, thresholds)
        evaluated.append(
            {
                "features": row,
                "top_crop": top_crop,
                "target_probability": float(row_probabilities[classes.index(target_crop)]),
                "target_is_top": top_crop == target_crop,
                "supported": bool(support["supported"]),
                "out_of_range_features": list(support["out_of_range_features"]),
                "status": decision["status"],
                "reason_codes": list(decision["reason_codes"]),
                "warnings": list(decision["warnings"]),
            }
        )
    return evaluated


def _acceptable(evaluation: dict[str, Any]) -> bool:
    return bool(
        evaluation["target_is_top"]
        and evaluation["supported"]
        and not evaluation["out_of_range_features"]
        and evaluation["status"] != "abstain"
    )


def _rank_key(change: dict[str, Any]) -> tuple[int, float]:
    return (int(change["changed_feature_count"]), float(change["scaled_distance"]))


def search_target_inputs(
    base: dict[str, float],
    target_crop: str,
    locked_features: list[str],
    model: Any,
    support_detector: Any,
    classes: list[str],
    scales: dict[str, float],
    thresholds: dict[str, Any],
    training_rows: list[dict[str, float]],
    max_evaluations: int = 120,
    seed: int = 42,
) -> dict[str, Any]:
    """Search a bounded domain for inputs the model maps to ``target_crop``.

    The search uses real training rows labelled with the target crop as anchors,
    then refines locally. Every evaluated row passes through the saved model, the
    training-only support detector and the validation-derived abstention gates.
    """
    if target_crop not in classes:
        raise ValueError(f"Unknown target crop: {target_crop}")
    unknown_locked = [feature for feature in locked_features if feature not in FEATURES]
    if unknown_locked:
        raise ValueError("Unknown locked feature(s): " + ", ".join(unknown_locked))
    if not 1 <= int(max_evaluations) <= 300:
        raise ValueError("max_evaluations must be between 1 and 300")

    rng = np.random.default_rng(int(seed))
    bounds = training_bounds(support_detector)
    locked = set(locked_features)
    unlocked = [feature for feature in FEATURES if feature not in locked]
    original = {feature: float(base[feature]) for feature in FEATURES}

    if any(bounds[feature][0] > bounds[feature][1] for feature in FEATURES):
        raise ValueError("Saved training bounds conflict with physical input limits.")

    evaluated_count = 0
    seen: set[tuple[float, ...]] = set()
    best_accepted: dict[str, Any] | None = None
    accepted: list[dict[str, Any]] = []
    best_attempt: dict[str, Any] | None = None

    def key(row: dict[str, float]) -> tuple[float, ...]:
        return tuple(round(float(row[feature]), 6) for feature in FEATURES)

    def consider(rows: list[dict[str, float]]) -> None:
        nonlocal evaluated_count, best_accepted, best_attempt
        unique: list[dict[str, float]] = []
        for row in rows:
            marker = key(row)
            if marker in seen:
                continue
            seen.add(marker)
            unique.append(row)
        if not unique:
            return
        for evaluation in _evaluate_batch(
            unique, target_crop, model, support_detector, classes, thresholds
        ):
            evaluated_count += 1
            row = evaluation["features"]
            if _acceptable(evaluation):
                change = scaled_change(original, row, scales)
                accepted.append({**evaluation, "change": change})
                if best_accepted is None or _rank_key(change) < _rank_key(
                    best_accepted["change"]
                ):
                    best_accepted = {**evaluation, "change": change}
            if best_attempt is None or evaluation["target_probability"] > best_attempt[
                "target_probability"
            ]:
                candidate_change = scaled_change(original, row, scales)
                best_attempt = {
                    **evaluation,
                    "change": candidate_change,
                }
            if evaluated_count >= max_evaluations:
                break

    def clamp(row: dict[str, float]) -> dict[str, float]:
        result = dict(row)
        for feature in unlocked:
            low, high = bounds[feature]
            result[feature] = float(np.clip(result[feature], low, high))
        for feature in locked:
            result[feature] = original[feature]
        return result

    base_evaluation = _evaluate_batch(
        [original], target_crop, model, support_detector, classes, thresholds
    )[0]
    evaluated_count += 1
    seen.add(key(original))
    if _acceptable(base_evaluation):
        base_change = scaled_change(original, original, scales)
        base_accepted = {**base_evaluation, "change": base_change}
        best_accepted = base_accepted
        accepted.append(base_accepted)
    if best_attempt is None:
        best_attempt = {**base_evaluation, "change": scaled_change(original, original, scales)}

    if best_accepted is None and unlocked and evaluated_count < max_evaluations:
        labels = [str(value) for value in support_detector.train_labels]
        target_rows = [
            row for row, label in zip(training_rows, labels) if label == target_crop
        ]

        def anchor_distance(row: dict[str, float]) -> float:
            differences = [
                (float(row[feature]) - original[feature]) / max(scales[feature], 1e-9)
                for feature in unlocked
            ]
            return float(np.sqrt(np.sum(np.square(differences))))

        target_rows.sort(key=anchor_distance)
        anchors = target_rows[:8]
        interpolation_rows: list[dict[str, float]] = []
        for anchor in anchors:
            for alpha in (0.25, 0.50, 0.75, 1.0):
                if evaluated_count + len(interpolation_rows) >= max_evaluations:
                    break
                row = dict(original)
                for feature in unlocked:
                    row[feature] = (
                        original[feature] + alpha * (float(anchor[feature]) - original[feature])
                    )
                interpolation_rows.append(clamp(row))
        consider(interpolation_rows)

    if unlocked and evaluated_count < max_evaluations:
        focus = best_accepted["features"] if best_accepted is not None else best_attempt["features"]
        refinement_rows: list[dict[str, float]] = []
        while evaluated_count + len(refinement_rows) < max_evaluations:
            row = dict(focus)
            count = int(rng.integers(1, min(3, len(unlocked)) + 1))
            selected = list(rng.choice(unlocked, size=count, replace=False))
            magnitude = float(rng.choice([0.75, 0.40, 0.20, 0.10]))
            for feature in selected:
                low, high = bounds[feature]
                step = max(float(scales[feature]), 1e-9) * magnitude
                row[feature] = float(row[feature]) + float(rng.choice([-1, 1])) * step
            refinement_rows.append(clamp(row))
        consider(refinement_rows)

    if best_accepted is not None:
        explanation = (
            f"A bounded search found inputs that the saved model maps to {target_crop} "
            "while passing the support and abstention checks. The reported change is the "
            "smallest found by this finite search, not a mathematically proven minimum."
        )
    else:
        explanation = (
            f"No {target_crop}-predicting input passed both the training-support and "
            "abstention checks within the searched range. Locked measurements may be "
            "incompatible with the target, or the target may lie outside the explored "
            "neighbourhood. This is not proof that no such input exists."
        )

    return {
        "status": "found" if best_accepted is not None else "no_supported_result",
        "original": original,
        "proposed": None if best_accepted is None else best_accepted["features"],
        "target_crop": target_crop,
        "change": None
        if best_accepted is None
        else {
            **best_accepted["change"],
            "proposed_prediction": {
                "decision_status": best_accepted["status"],
                "target_probability": best_accepted["target_probability"],
                "reason_codes": best_accepted["reason_codes"],
                "warnings": best_accepted["warnings"],
            },
        },
        "_accepted_candidates": sorted(
            accepted, key=lambda row: _rank_key(row["change"])
        )[:10],
        "search": {
            "evaluations": int(evaluated_count),
            "max_evaluations": int(max_evaluations),
            "method": "training-row anchors plus bounded local refinement",
            "seed": int(seed),
            "locked_features": sorted(locked),
            "training_bounds": bounds,
        },
        "best_attempt": None
        if best_attempt is None
        else {
            "top_crop": best_attempt["top_crop"],
            "target_probability": best_attempt["target_probability"],
            "supported": best_attempt["supported"],
            "status": best_attempt["status"],
            "reason_codes": best_attempt["reason_codes"],
            "warnings": best_attempt["warnings"],
        },
        "explanation": explanation,
        "disclaimer": (
            "Model experiment only. These hypothetical inputs are not fertilizer, "
            "farming or field-management advice."
        ),
    }
