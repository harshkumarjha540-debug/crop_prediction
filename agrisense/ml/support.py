"""Stage 10: training-only multivariate data-support detector.

Range checks alone are insufficient. This detector combines feature-wise
training ranges with k-nearest-neighbour distances in a scaled feature space,
plus the label mix of nearby training examples.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import StandardScaler

from .config import FEATURES, SUPPORT_K_NEIGHBORS, SUPPORT_QUANTILE_CANDIDATES
from .utils import write_json


class SupportDetector:
    def __init__(self, k: int = SUPPORT_K_NEIGHBORS, threshold: float | None = None):
        self.k = k
        self.threshold = threshold
        self.scaler = StandardScaler()
        self.neighbor_model = NearestNeighbors(n_neighbors=k + 1, metric="euclidean")
        self.feature_order = list(FEATURES)
        self.ranges: dict[str, list[float]] = {}
        self.train_labels: np.ndarray | None = None
        self.loo_distances: np.ndarray | None = None

    def fit(self, X: pd.DataFrame, y: pd.Series | np.ndarray) -> "SupportDetector":
        frame = pd.DataFrame(X, columns=self.feature_order).astype(float)
        self.ranges = {
            feature: [float(frame[feature].min()), float(frame[feature].max())]
            for feature in self.feature_order
        }
        scaled = self.scaler.fit_transform(frame)
        self.neighbor_model.fit(scaled)
        self.train_labels = np.asarray(y)
        distances, indices = self.neighbor_model.kneighbors(scaled)
        # Column 0 is the point itself; column k is the k-th other training row.
        self.loo_distances = distances[:, self.k]
        if self.threshold is None:
            self.threshold = float(np.quantile(self.loo_distances, 0.95))
        return self

    def set_threshold(self, threshold: float) -> None:
        self.threshold = float(threshold)

    def _matrix(self, X: pd.DataFrame | np.ndarray) -> np.ndarray:
        if isinstance(X, pd.DataFrame):
            frame = X[self.feature_order].astype(float)
        else:
            frame = pd.DataFrame(np.asarray(X, dtype=float), columns=self.feature_order)
        return self.scaler.transform(frame)

    def assess(self, X: pd.DataFrame | np.ndarray) -> dict[str, Any]:
        frame = pd.DataFrame(X, columns=self.feature_order).astype(float) if not isinstance(
            X, pd.DataFrame
        ) else X[self.feature_order].astype(float)
        scaled = self._matrix(frame)
        distances, indices = self.neighbor_model.kneighbors(scaled, n_neighbors=self.k)
        assert self.train_labels is not None and self.threshold is not None
        labels = self.train_labels[indices]
        counts = np.array(
            [np.unique(row, return_counts=True)[1].max() / self.k for row in labels]
        )
        nearest = np.array([np.unique(row)[np.argmax(np.unique(row, return_counts=True)[1])] for row in labels])
        ranges = np.array(
            [
                [
                    (float(row[feature]) < self.ranges[feature][0])
                    or (float(row[feature]) > self.ranges[feature][1])
                    for feature in self.feature_order
                ]
                for _, row in frame.iterrows()
            ]
        )
        n_within = (distances <= self.threshold).sum(axis=1)
        supported = (distances[:, -1] <= self.threshold) & (n_within >= 2)
        rows = []
        for i in range(len(frame)):
            rows.append(
                {
                    "supported": bool(supported[i]),
                    "distance": float(distances[i, -1]),
                    "threshold": float(self.threshold),
                    "neighbors_within_threshold": int(n_within[i]),
                    "neighbor_labels": [str(v) for v in labels[i]],
                    "neighbor_agreement": float(counts[i]),
                    "neighbor_conflict": float(1.0 - counts[i]),
                    "nearest_training_crop": str(nearest[i]),
                    "out_of_range_features": [
                        feature
                        for feature, flag in zip(self.feature_order, ranges[i])
                        if bool(flag)
                    ],
                }
            )
        if len(rows) == 1:
            return rows[0]
        return {"rows": rows}

    def choose_threshold(
        self,
        X_val: pd.DataFrame,
        y_val: pd.Series | np.ndarray,
        predictions: np.ndarray,
        baseline_error: float,
    ) -> dict[str, Any]:
        """Pick a support threshold using validation data only."""
        scaled = self._matrix(X_val)
        distances, _ = self.neighbor_model.kneighbors(scaled, n_neighbors=self.k)
        kth = distances[:, -1]
        correct = np.asarray(predictions) == np.asarray(y_val)
        candidates = []
        for quantile in SUPPORT_QUANTILE_CANDIDATES:
            threshold = float(np.quantile(self.loo_distances, quantile))
            mask = kth <= threshold
            coverage = float(mask.mean())
            error = float(1.0 - correct[mask].mean()) if mask.any() else None
            candidates.append(
                {
                    "quantile": quantile,
                    "threshold": threshold,
                    "validation_coverage": coverage,
                    "validation_error_supported": error,
                }
            )
        acceptable = [
            c
            for c in candidates
            if c["validation_error_supported"] is not None
            and c["validation_error_supported"] <= baseline_error + 0.02
            and c["validation_coverage"] >= 0.60
        ]
        chosen = max(acceptable, key=lambda c: c["validation_coverage"]) if acceptable else next(
            c for c in candidates if c["quantile"] == 0.95
        )
        self.set_threshold(chosen["threshold"])
        payload = {
            "method": "95th-percentile leave-one-out distance candidate, validated on validation partition",
            "k": self.k,
            "loo_distance_summary": {
                "min": float(np.min(self.loo_distances)),
                "median": float(np.median(self.loo_distances)),
                "p90": float(np.quantile(self.loo_distances, 0.90)),
                "p95": float(np.quantile(self.loo_distances, 0.95)),
                "max": float(np.max(self.loo_distances)),
            },
            "validation_baseline_error": float(baseline_error),
            "candidates": candidates,
            "chosen": chosen,
            "note": (
                "Support is a diagnostic based on the training sample only. It "
                "cannot guarantee correctness or detect every novel condition."
            ),
        }
        write_json("reports/support_report.json", payload)
        return payload
