"""Stage 6: fair seven-model comparison on identical stratified CV folds."""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_validate
from sklearn.naive_bayes import GaussianNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.tree import DecisionTreeClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import SVC

from .config import CV_FOLDS, SEED
from .features import make_pipeline
from .utils import write_json

SCALED_MODELS = {"logistic_regression", "knn", "svc"}


def make_cv(folds: int = CV_FOLDS) -> StratifiedKFold:
    return StratifiedKFold(n_splits=folds, shuffle=True, random_state=SEED)


def candidate_models() -> dict[str, Any]:
    return {
        "dummy_stratified": DummyClassifier(strategy="stratified", random_state=SEED),
        "logistic_regression": LogisticRegression(max_iter=2000, random_state=SEED),
        "knn": KNeighborsClassifier(n_neighbors=5),
        "decision_tree": DecisionTreeClassifier(random_state=SEED),
        "random_forest": RandomForestClassifier(
            n_estimators=300, random_state=SEED, n_jobs=1
        ),
        "svc": SVC(kernel="rbf", random_state=SEED),
        "gaussian_naive_bayes": GaussianNB(),
    }


def compare_models(X_train: pd.DataFrame, y_train: pd.Series) -> dict[str, Any]:
    """Compare original vs engineered features with the same CV folds."""
    cv = make_cv()
    rows: list[dict[str, Any]] = []
    for engineered in (False, True):
        for name, estimator in candidate_models().items():
            pipeline = make_pipeline(estimator, engineered=engineered, scale=name in SCALED_MODELS)
            scores = cross_validate(
                pipeline,
                X_train,
                y_train,
                cv=cv,
                scoring={"f1": "f1_macro", "accuracy": "accuracy"},
                n_jobs=1,
                error_score="raise",
            )
            rows.append(
                {
                    "model": name,
                    "feature_set": "engineered" if engineered else "original",
                    "cv_f1_macro_mean": float(np.mean(scores["test_f1"])),
                    "cv_f1_macro_std": float(np.std(scores["test_f1"])),
                    "cv_accuracy_mean": float(np.mean(scores["test_accuracy"])),
                    "cv_accuracy_std": float(np.std(scores["test_accuracy"])),
                    "training_time_seconds": float(np.mean(scores["fit_time"])),
                    "settings": str(estimator.get_params(deep=False)),
                }
            )
    original_best = max(
        (r for r in rows if r["feature_set"] == "original"),
        key=lambda r: r["cv_f1_macro_mean"],
    )
    engineered_best = max(
        (r for r in rows if r["feature_set"] == "engineered"),
        key=lambda r: r["cv_f1_macro_mean"],
    )
    gain = engineered_best["cv_f1_macro_mean"] - original_best["cv_f1_macro_mean"]
    keep_engineered = gain > 0.001
    chosen = engineered_best if keep_engineered else original_best
    payload = {
        "cv": {
            "folds": CV_FOLDS,
            "shuffle": True,
            "random_state": SEED,
            "partition": "training only",
        },
        "results": rows,
        "best_original": original_best,
        "best_engineered": engineered_best,
        "engineered_feature_gain": float(gain),
        "keep_engineered_features": keep_engineered,
        "decision_note": (
            "Engineered nutrient ratios are retained only when mean CV macro F1 "
            "improves by more than 0.001; otherwise the seven original inputs "
            "are kept for interpretability."
        ),
        "chosen": chosen,
    }
    write_json("reports/model_comparison.json", payload)
    return payload
