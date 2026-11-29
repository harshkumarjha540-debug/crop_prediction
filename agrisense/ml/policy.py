"""Stage 11: interpretable abstention policy chosen on validation data."""

from __future__ import annotations

from itertools import product
from typing import Any

import numpy as np
from sklearn.metrics import f1_score

from .utils import write_json

DEFAULT_THRESHOLDS = {
    "min_probability": 0.40,
    "min_margin": 0.10,
    "min_neighbors": 2,
    "max_neighbor_conflict": 0.60,
    "min_stability": 0.50,
}

THRESHOLD_GRID = {
    "min_probability": [0.30, 0.40, 0.50],
    "min_margin": [0.05, 0.10, 0.20],
    "min_neighbors": [2, 3],
    "max_neighbor_conflict": [0.50, 0.70],
    "min_stability": [0.40, 0.60],
}

PROVISIONAL_NOTE = (
    "Thresholds below are empirical decision gates fitted on the validation "
    "partition. They are neither agronomic thresholds nor measured risk levels."
)


def apply_policy(
    probabilities: np.ndarray,
    classes: list[str] | np.ndarray,
    support: dict[str, Any],
    stability: float | None,
    thresholds: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Combine model evidence and support evidence into a decision status."""
    thresholds = thresholds or DEFAULT_THRESHOLDS
    proba = np.asarray(probabilities, dtype=float)
    order = np.argsort(proba)[::-1]
    top_index = int(order[0])
    second_index = int(order[1]) if len(order) > 1 else top_index
    top_probability = float(proba[top_index])
    margin = float(proba[top_index] - proba[second_index])

    reason_codes: list[str] = []
    warnings: list[str] = []
    severe = False

    if support.get("out_of_range_features"):
        reason_codes.append("OUT_OF_TRAINING_RANGE")
        warnings.append(
            "At least one measurement lies outside the training range: "
            + ", ".join(support["out_of_range_features"])
            + "."
        )
    if not support.get("supported", True):
        reason_codes.append("LOW_DATA_SUPPORT")
        warnings.append("Few training examples resemble these measurements.")
        severe = True
    if int(support.get("neighbors_within_threshold", 0)) < int(thresholds["min_neighbors"]):
        reason_codes.append("SPARSE_LOCAL_NEIGHBORS")
        warnings.append("Nearby labelled training examples are sparse.")
        severe = True
    if float(support.get("neighbor_conflict", 0.0)) > float(thresholds["max_neighbor_conflict"]):
        reason_codes.append("CONFLICTING_LOCAL_LABELS")
        warnings.append("Nearby training examples disagree about the crop label.")
        severe = True
    if top_probability < float(thresholds["min_probability"]):
        reason_codes.append("LOW_MODEL_PROBABILITY")
        warnings.append("The model does not concentrate probability on one crop.")
        severe = True
    if margin < float(thresholds["min_margin"]):
        reason_codes.append("AMBIGUOUS_TOP_TWO")
        warnings.append("The model assigns similar probabilities to multiple crops.")
        severe = True
    if stability is not None and float(stability) < float(thresholds["min_stability"]):
        reason_codes.append("UNSTABLE_UNDER_PERTURBATION")
        warnings.append("Small measurement changes frequently alter the predicted crop.")
        severe = True

    if severe:
        status = "abstain"
    elif warnings:
        status = "caution"
    else:
        status = "recommendation_available"
    return {
        "status": status,
        "trusted": status != "abstain",
        "recommended_crop": None if status == "abstain" else str(classes[top_index]),
        "model_top_crop": str(classes[top_index]),
        "top_probability": top_probability,
        "top_two_margin": margin,
        "reason_codes": reason_codes,
        "warnings": warnings,
    }


def choose_thresholds(
    probabilities: np.ndarray,
    classes: list[str] | np.ndarray,
    y_true: np.ndarray,
    supports: list[dict[str, Any]],
    stabilities: np.ndarray,
) -> dict[str, Any]:
    """Grid-search validation thresholds; never uses the final test partition."""
    keys = list(THRESHOLD_GRID)
    combinations = list(product(*(THRESHOLD_GRID[k] for k in keys)))
    y_true = np.asarray(y_true)
    evaluated = []
    for values in combinations:
        candidate = dict(zip(keys, values))
        decisions = [
            apply_policy(p, classes, s, float(st), candidate)
            for p, s, st in zip(probabilities, supports, stabilities)
        ]
        accepted = np.array([d["status"] != "abstain" for d in decisions])
        coverage = float(accepted.mean())
        if accepted.any():
            accepted_truth = y_true[accepted]
            accepted_pred = np.array(
                [str(classes[int(np.argmax(p))]) for p, flag in zip(probabilities, accepted) if flag]
            )
            accepted_f1 = float(
                f1_score(accepted_truth, accepted_pred, average="macro", zero_division=0)
            )
            error = float((accepted_truth != accepted_pred).mean())
        else:
            accepted_f1, error = 0.0, None
        evaluated.append(
            {
                "thresholds": candidate,
                "coverage": coverage,
                "accepted_macro_f1": accepted_f1,
                "accepted_error": error,
            }
        )
    eligible = [row for row in evaluated if row["coverage"] >= 0.50]
    pool = eligible or evaluated
    chosen_row = max(pool, key=lambda row: (row["accepted_macro_f1"], row["coverage"]))
    payload = {
        "selection_partition": "validation",
        "metric": "macro F1 among accepted recommendations, coverage floor 0.50",
        "grid_size": len(combinations),
        "chosen_thresholds": chosen_row["thresholds"],
        "chosen_validation_coverage": chosen_row["coverage"],
        "chosen_validation_accepted_f1": chosen_row["accepted_macro_f1"],
        "chosen_validation_accepted_error": chosen_row["accepted_error"],
        "note": PROVISIONAL_NOTE,
        "evaluated_top": sorted(
            evaluated, key=lambda row: row["accepted_macro_f1"], reverse=True
        )[:5],
    }
    write_json("reports/abstention_policy.json", payload)
    return payload
