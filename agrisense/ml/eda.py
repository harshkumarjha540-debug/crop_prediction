"""Stage 4: reproducible EDA payload and figures from the supplied CSV."""

from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from .config import FEATURES, FIGURES_DIR, SEED, TARGET
from .data import profile_dataset
from .utils import write_json

OBSERVATIONS = [
    "Statistics below are measured directly from the supplied CSV fingerprint.",
    "The supplied file has no missing values, exact duplicates or conflicting labels; checks are still reproducible in data.py.",
    "Class counts are used only to describe the dataset; stratified splits preserve the observed proportions.",
]

ASSUMPTIONS = [
    "Temperature is displayed in °C and humidity in % because the source data card states these units.",
    "N, P and K are shown on the dataset nutrient scale; the source does not document mg/kg or kg/ha units.",
    "Rainfall is shown in mm; the source does not document whether the figure is daily, monthly or annual.",
    "Ranges in this dataset are not proven optimal agronomic ranges, and correlations are not causal effects.",
]


def build_eda_payload(raw: pd.DataFrame, fingerprint: dict) -> dict:
    profile = profile_dataset(raw)
    numeric = raw[FEATURES].astype(float)
    labels = raw[TARGET].astype(str)
    histograms = {}
    for feature in FEATURES:
        counts, edges = np.histogram(numeric[feature].to_numpy(), bins=20)
        histograms[feature] = {
            "edges": [float(v) for v in edges],
            "counts": [int(v) for v in counts],
        }
    boxplots = {}
    for crop in sorted(labels.unique()):
        boxplots[crop] = {}
        for feature in FEATURES:
            values = numeric.loc[labels == crop, feature].to_numpy()
            q1, median, q3 = np.quantile(values, [0.25, 0.5, 0.75])
            iqr = q3 - q1
            boxplots[crop][feature] = {
                "q1": float(q1),
                "median": float(median),
                "q3": float(q3),
                "whislo": float(max(values.min(), q1 - 1.5 * iqr)),
                "whishi": float(min(values.max(), q3 + 1.5 * iqr)),
            }
    relationships = []
    for feature in FEATURES:
        means = numeric.groupby(labels)[feature].mean().sort_values(ascending=False)
        relationships.append(
            {
                "feature": feature,
                "by_crop": [{"crop": str(crop), "mean": float(value)} for crop, value in means.items()],
            }
        )
    return {
        **profile,
        "fingerprint": fingerprint,
        "histograms": histograms,
        "boxplots_by_crop": boxplots,
        "relationships": relationships,
        "observations": OBSERVATIONS,
        "assumptions": ASSUMPTIONS,
        "interpretation_note": (
            "Charts describe this sample only. Do not interpret correlation as "
            "causation or dataset boundaries as recommended farming ranges."
        ),
    }


def save_figures(raw: pd.DataFrame) -> list[str]:
    FIGURES_DIR.mkdir(parents=True, exist_ok=True)
    numeric = raw[FEATURES].astype(float)
    written: list[str] = []

    fig, axes = plt.subplots(4, 2, figsize=(12, 14))
    for ax, feature in zip(axes.ravel(), FEATURES):
        ax.hist(numeric[feature], bins=25, color="#2f6b4f", edgecolor="#0d2b20", alpha=0.85)
        ax.set_title(feature)
    fig.suptitle("Feature histograms (supplied dataset)")
    fig.tight_layout()
    path = FIGURES_DIR / "feature_histograms.png"
    fig.savefig(path, dpi=120)
    plt.close(fig)
    written.append(str(path))

    fig, ax = plt.subplots(figsize=(8, 6))
    corr = numeric.corr()
    image = ax.imshow(corr.values, cmap="YlGnBu", vmin=-1, vmax=1)
    ax.set_xticks(range(len(FEATURES)), FEATURES, rotation=45, ha="right")
    ax.set_yticks(range(len(FEATURES)), FEATURES)
    for i in range(len(FEATURES)):
        for j in range(len(FEATURES)):
            ax.text(j, i, f"{corr.values[i, j]:.2f}", ha="center", va="center", fontsize=7)
    fig.colorbar(image, ax=ax, fraction=0.046)
    ax.set_title("Pearson correlation (not causation)")
    fig.tight_layout()
    path = FIGURES_DIR / "correlation_heatmap.png"
    fig.savefig(path, dpi=120)
    plt.close(fig)
    written.append(str(path))

    fig, axes = plt.subplots(4, 2, figsize=(16, 16))
    for ax, feature in zip(axes.ravel(), FEATURES):
        groups = [numeric.loc[raw[TARGET].astype(str) == crop, feature].values for crop in sorted(raw[TARGET].astype(str).unique())]
        ax.boxplot(
            groups,
            tick_labels=sorted(raw[TARGET].astype(str).unique()),
            showfliers=False,
        )
        ax.set_title(f"{feature} by crop")
        ax.tick_params(axis="x", rotation=90, labelsize=6)
    fig.tight_layout()
    path = FIGURES_DIR / "boxplots_by_crop.png"
    fig.savefig(path, dpi=120)
    plt.close(fig)
    written.append(str(path))
    return written


def build_and_save(raw: pd.DataFrame, fingerprint: dict) -> dict:
    payload = build_eda_payload(raw, fingerprint)
    write_json("reports/eda.json", payload)
    payload["figures"] = save_figures(raw)
    write_json("reports/eda.json", payload)
    return payload
