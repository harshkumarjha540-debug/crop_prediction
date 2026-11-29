"""Stage 9: training-only hyperparameter search and probability calibration."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss, f1_score
from sklearn.model_selection import GridSearchCV, StratifiedKFold
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

from .config import CALIBRATION_CV_FOLDS, CV_FOLDS, SEED
from .features import make_pipeline
from .utils import write_json

SEARCH_SPACES: dict[str, dict[str, list[Any]]] = {
    "random_forest": {
        "classifier__n_estimators": [200, 400],
        "classifier__max_depth": [None, 12, 20],
        "classifier__min_samples_leaf": [1, 2],
        "classifier__max_features": ["sqrt", 0.5],
    },
    "svc": {
        "classifier__C": [1, 10, 100],
        "classifier__gamma": ["scale", 0.01, 0.1],
    },
    "logistic_regression": {
        "classifier__C": [0.1, 1.0, 10.0],
        "classifier__max_iter": [2000],
    },
    "knn": {
        "classifier__n_neighbors": [3, 5, 7, 9],
        "classifier__weights": ["uniform", "distance"],
    },
    "decision_tree": {
        "classifier__max_depth": [None, 5, 10, 20],
        "classifier__min_samples_leaf": [1, 2, 5],
    },
    "gaussian_naive_bayes": {"classifier__var_smoothing": [1e-9, 1e-8, 1e-7]},
}

FRESH_ESTIMATORS = {
    "random_forest": lambda: RandomForestClassifier(random_state=SEED, n_jobs=1),
    "svc": lambda: SVC(random_state=SEED),
    "logistic_regression": lambda: LogisticRegression(random_state=SEED),
    "knn": lambda: KNeighborsClassifier(),
    "decision_tree": lambda: DecisionTreeClassifier(random_state=SEED),
    "gaussian_naive_bayes": lambda: GaussianNB(),
}


def multiclass_brier(y_true, proba, classes) -> float:
    one_hot = np.zeros_like(proba, dtype=float)
    index = {label: i for i, label in enumerate(classes)}
    for row, label in enumerate(y_true):
        one_hot[row, index[label]] = 1.0
    return float(np.mean(np.sum((proba - one_hot) ** 2, axis=1)))


def tune_and_calibrate(
    X_train: pd.DataFrame,
    y_train: pd.Series,
    X_val: pd.DataFrame,
    y_val: pd.Series,
    comparison: dict[str, Any],
    scaled_models: set[str],
) -> dict[str, Any]:
    """Tune top models; choose raw or sigmoid-calibrated final model on validation."""
    chosen = comparison["chosen"]
    engineered = chosen["feature_set"] == "engineered"
    cv = StratifiedKFold(n_splits=CV_FOLDS, shuffle=True, random_state=SEED)
    ranked = sorted(
        [r for r in comparison["results"] if r["model"] != "dummy_stratified"],
        key=lambda r: r["cv_f1_macro_mean"],
        reverse=True,
    )
    # Diverse shortlist: best overall plus up to two different algorithms.
    shortlist: list[dict[str, Any]] = []
    seen_models: set[str] = set()
    for row in ranked:
        if row["model"] not in seen_models:
            shortlist.append(row)
            seen_models.add(row["model"])
        if len(shortlist) == 3:
            break

    search_reports: list[dict[str, Any]] = []
    best_overall = None
    for row in shortlist:
        name = row["model"]
        if name not in SEARCH_SPACES:
            continue
        feature_set_engineered = row["feature_set"] == "engineered"
        pipeline = make_pipeline(
            FRESH_ESTIMATORS[name](),
            engineered=feature_set_engineered,
            scale=name in scaled_models,
        )
        search = GridSearchCV(
            pipeline,
            SEARCH_SPACES[name],
            scoring="f1_macro",
            cv=cv,
            refit=True,
            n_jobs=1,
            return_train_score=True,
        )
        search.fit(X_train, y_train)
        best_index = int(search.best_index_)
        record = {
            "model": name,
            "feature_set": "engineered" if feature_set_engineered else "original",
            "search_space": {k: [str(v) for v in vals] for k, vals in SEARCH_SPACES[name].items()},
            "combinations": int(len(search.cv_results_["params"])),
            "before_tuning_cv_f1": float(row["cv_f1_macro_mean"]),
            "after_tuning_cv_f1": float(search.best_score_),
            "gain": float(search.best_score_ - row["cv_f1_macro_mean"]),
            "cv_f1_std_at_best": float(search.cv_results_["std_test_score"][best_index]),
            "best_params": {k: str(v) for k, v in search.best_params_.items()},
        }
        search_reports.append(record)
        if best_overall is None or search.best_score_ > best_overall[0]:
            best_overall = (float(search.best_score_), name, search.best_estimator_)

    if best_overall is None:
        raise RuntimeError("No tunable model was available in the comparison results.")
    best_score, best_name, raw_pipeline = best_overall
    raw_val_proba = raw_pipeline.predict_proba(X_val)
    raw_val_pred = raw_pipeline.predict(X_val)
    raw_brier = multiclass_brier(y_val, raw_val_proba, raw_pipeline.classes_)
    raw_logloss = float(log_loss(y_val, raw_val_proba, labels=raw_pipeline.classes_))

    calibrate_cv = StratifiedKFold(
        n_splits=CALIBRATION_CV_FOLDS, shuffle=True, random_state=SEED
    )
    calibrated = CalibratedClassifierCV(
        estimator=raw_pipeline, method="sigmoid", cv=calibrate_cv
    )
    calibrated.fit(X_train, y_train)
    cal_val_proba = calibrated.predict_proba(X_val)
    cal_val_pred = calibrated.predict(X_val)
    cal_brier = multiclass_brier(y_val, cal_val_proba, calibrated.classes_)
    cal_logloss = float(log_loss(y_val, cal_val_proba, labels=calibrated.classes_))

    use_calibrated = cal_brier < raw_brier
    final_model = calibrated if use_calibrated else raw_pipeline
    final_proba = cal_val_proba if use_calibrated else raw_val_proba
    final_pred = cal_val_pred if use_calibrated else raw_val_pred

    bins = np.linspace(0.0, 1.0, 11)
    top_confidence = final_proba.max(axis=1)
    correct = final_pred == np.asarray(y_val)
    reliability = []
    for i in range(len(bins) - 1):
        mask = (top_confidence >= bins[i]) & (top_confidence < bins[i + 1])
        reliability.append(
            {
                "bin": f"[{bins[i]:.1f}, {bins[i + 1]:.1f})",
                "count": int(mask.sum()),
                "mean_confidence": float(top_confidence[mask].mean()) if mask.any() else None,
                "observed_accuracy": float(correct[mask].mean()) if mask.any() else None,
            }
        )

    payload = {
        "selection": {
            "tuning_metric": "macro F1 (training cross-validation)",
            "shortlist": [r["model"] for r in shortlist],
            "best_model": best_name,
            "best_cv_f1": best_score,
            "feature_set": "engineered" if engineered else "original",
        },
        "searches": search_reports,
        "calibration": {
            "method": "sigmoid (Platt scaling) with 3-fold CV inside training partition",
            "raw_validation_brier": raw_brier,
            "calibrated_validation_brier": cal_brier,
            "raw_validation_log_loss": raw_logloss,
            "calibrated_validation_log_loss": cal_logloss,
            "raw_validation_f1_macro": float(f1_score(y_val, raw_val_pred, average="macro")),
            "calibrated_validation_f1_macro": float(f1_score(y_val, cal_val_pred, average="macro")),
            "chosen": "sigmoid_calibrated" if use_calibrated else "uncalibrated",
            "reason": (
                "Sigmoid calibration reduced validation multiclass Brier score."
                if use_calibrated
                else "Sigmoid calibration did not improve validation Brier score."
            ),
            "reliability_validation": reliability,
        },
    }
    write_json("reports/tuning_and_calibration.json", payload)
    return {"model": final_model, "report": payload, "classes": raw_pipeline.classes_}
