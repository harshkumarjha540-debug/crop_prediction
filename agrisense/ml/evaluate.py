"""Stage 8: validation and frozen final-test evaluation metrics."""

from __future__ import annotations

from typing import Any

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
)
from .utils import write_json


def multiclass_brier(y_true, proba, classes) -> float:
    one_hot = np.zeros_like(proba, dtype=float)
    index = {label: i for i, label in enumerate(classes)}
    for row, label in enumerate(y_true):
        one_hot[row, index[label]] = 1.0
    return float(np.mean(np.sum((proba - one_hot) ** 2, axis=1)))


def evaluate_predictions(
    y_true,
    y_pred,
    proba,
    classes,
    top_k: int = 3,
) -> dict[str, Any]:
    labels = list(classes)
    y_true = np.asarray(y_true)
    y_pred = np.asarray(y_pred)
    proba = np.asarray(proba, dtype=float)
    top_indices = np.argsort(proba, axis=1)[:, -top_k:]
    top_k_accuracy = float(
        np.mean(
            [
                str(y_true[i]) in [labels[int(index)] for index in row]
                for i, row in enumerate(top_indices)
            ]
        )
    )
    return {
        "samples": int(len(y_true)),
        "accuracy": float(accuracy_score(y_true, y_pred)),
        "macro_precision": float(precision_score(y_true, y_pred, average="macro", zero_division=0)),
        "macro_recall": float(recall_score(y_true, y_pred, average="macro", zero_division=0)),
        "macro_f1": float(f1_score(y_true, y_pred, average="macro", zero_division=0)),
        f"top_{top_k}_accuracy": top_k_accuracy,
        "multiclass_log_loss": float(log_loss(y_true, proba, labels=labels)),
        "multiclass_brier": multiclass_brier(y_true, proba, labels),
        "classification_report": classification_report(
            y_true, y_pred, labels=labels, output_dict=True, zero_division=0
        ),
        "confusion_matrix": {
            "labels": labels,
            "matrix": confusion_matrix(y_true, y_pred, labels=labels).tolist(),
        },
    }


def save_evaluation(name: str, payload: dict[str, Any]) -> None:
    write_json(f"reports/{name}_metrics.json", payload)
