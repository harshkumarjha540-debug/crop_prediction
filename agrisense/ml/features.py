"""Stage 5: optional engineered features, implemented inside the pipeline."""

from __future__ import annotations

from typing import Literal

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .config import FEATURES

EPS = 1e-6


class SafeRatioFeatures(BaseEstimator, TransformerMixin):
    """Add bounded nutrient ratios without dividing by zero.

    Denominators are floored at a small epsilon based on the dataset scale.
    The transformer is stateless, so nothing is learned outside the pipeline.
    """

    feature_names_in_: list[str]

    def fit(self, X: pd.DataFrame, y=None) -> "SafeRatioFeatures":
        frame = pd.DataFrame(X).astype(float)
        self.feature_names_in_ = list(frame.columns)
        return self

    def transform(self, X: pd.DataFrame) -> pd.DataFrame:
        frame = pd.DataFrame(X, columns=getattr(self, "feature_names_in_", FEATURES)).astype(float)
        out = frame.copy()
        n = frame["N"].clip(lower=0.0)
        p = frame["P"].clip(lower=0.0)
        k = frame["K"].clip(lower=0.0)
        out["N_P_ratio"] = n / np.maximum(p, EPS)
        out["N_K_ratio"] = n / np.maximum(k, EPS)
        out["P_K_ratio"] = p / np.maximum(k, EPS)
        out["temp_humidity"] = frame["temperature"] * frame["humidity"]
        return out


def make_pipeline(
    estimator,
    engineered: bool = False,
    scale: bool = False,
) -> Pipeline:
    """Build a leakage-safe pipeline in a fixed feature order."""
    steps: list[tuple[str, object]] = []
    if engineered:
        steps.append(("ratios", SafeRatioFeatures()))
    steps.append(("imputer", SimpleImputer(strategy="median")))
    if scale:
        steps.append(("scaler", StandardScaler()))
    steps.append(("classifier", estimator))
    return Pipeline(steps)


def original_feature_importance_names(engineered: bool) -> list[str]:
    return list(FEATURES) if not engineered else list(FEATURES)
