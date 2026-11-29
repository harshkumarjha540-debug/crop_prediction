"""Central configuration for AgriSense.

All paths, seeds, feature order, physical constraints and demonstration
perturbation settings live here so that training, API and UI stay aligned.
"""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
MODELS_DIR = ROOT / "models"
REPORTS_DIR = ROOT / "reports"
FIGURES_DIR = REPORTS_DIR / "figures"

TARGET = "label"
FEATURES = ["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]
SEED = 42
SPLIT_SIZES = (0.60, 0.20, 0.20)
CV_FOLDS = 5
CALIBRATION_CV_FOLDS = 3

MODEL_VERSION = "agrisense-1.0.0"
BUNDLE_FILENAME = "inference_bundle.joblib"

DATASET_SOURCE = {
    "name": "Crop Recommendation Dataset",
    "author": "Atharva Ingle",
    "url": "https://www.kaggle.com/datasets/atharvaingle/crop-recommendation-dataset",
    "license": "Apache 2.0 (as stated on the Kaggle dataset card)",
    "context": (
        "Dataset card: built by augmenting datasets of rainfall, climate and "
        "fertilizer data available for India. It contains crop labels, not "
        "measured yield, profit or field trial outcomes."
    ),
    "documented_fields": {
        "N": "ratio of Nitrogen content in soil (no absolute unit documented)",
        "P": "ratio of Phosphorous content in soil (no absolute unit documented)",
        "K": "ratio of Potassium content in soil (no absolute unit documented)",
        "temperature": "temperature in degree Celsius",
        "humidity": "relative humidity in %",
        "ph": "pH value of the soil",
        "rainfall": "rainfall in mm (measurement time period is not documented)",
    },
}

# Display metadata shared with the frontend through /api/metadata.
FEATURE_META = {
    "N": {
        "label": "Nitrogen",
        "unit": "dataset nutrient scale",
        "description": "Soil nitrogen ratio as supplied by the dataset (no absolute unit documented).",
    },
    "P": {
        "label": "Phosphorus",
        "unit": "dataset nutrient scale",
        "description": "Soil phosphorus ratio as supplied by the dataset (no absolute unit documented).",
    },
    "K": {
        "label": "Potassium",
        "unit": "dataset nutrient scale",
        "description": "Soil potassium ratio as supplied by the dataset (no absolute unit documented).",
    },
    "temperature": {
        "label": "Temperature",
        "unit": "°C",
        "description": "Air temperature in degrees Celsius (unit confirmed by dataset card).",
    },
    "humidity": {
        "label": "Humidity",
        "unit": "%",
        "description": "Relative humidity in percent (unit confirmed by dataset card).",
    },
    "ph": {
        "label": "Soil pH",
        "unit": "pH",
        "description": "Soil pH value as supplied by the dataset.",
    },
    "rainfall": {
        "label": "Rainfall",
        "unit": "mm",
        "description": (
            "Rainfall in mm (unit confirmed by dataset card; the measurement "
            "time period is not documented, so we do not call it daily/monthly/annual)."
        ),
    },
}

# Physical constraints used by API validation. Negative Celsius is allowed.
PHYSICAL_BOUNDS = {
    "N": (0.0, None),
    "P": (0.0, None),
    "K": (0.0, None),
    "temperature": (None, None),
    "humidity": (0.0, 100.0),
    "ph": (0.0, 14.0),
    "rainfall": (0.0, None),
}

# Illustrative measurement-variation settings, NOT sensor-error specifications
# and NOT future climate projections. relative deltas are fractions.
PERTURBATION_PRESETS = {
    "N": [{"delta": 0.05, "mode": "relative"}, {"delta": 0.10, "mode": "relative"}],
    "P": [{"delta": 0.05, "mode": "relative"}, {"delta": 0.10, "mode": "relative"}],
    "K": [{"delta": 0.05, "mode": "relative"}, {"delta": 0.10, "mode": "relative"}],
    "temperature": [
        {"delta": 1.0, "mode": "absolute"},
        {"delta": 2.0, "mode": "absolute"},
        {"delta": 3.0, "mode": "absolute"},
    ],
    "humidity": [
        {"delta": 3.0, "mode": "absolute"},
        {"delta": 5.0, "mode": "absolute"},
        {"delta": 10.0, "mode": "absolute"},
    ],
    "ph": [
        {"delta": 0.1, "mode": "absolute"},
        {"delta": 0.2, "mode": "absolute"},
        {"delta": 0.3, "mode": "absolute"},
    ],
    "rainfall": [
        {"delta": 0.05, "mode": "relative"},
        {"delta": 0.10, "mode": "relative"},
        {"delta": 0.20, "mode": "relative"},
    ],
}

SCENARIO_PRESETS = {
    "warmer": {
        "title": "Warmer conditions",
        "changes": {"temperature": 2.0},
        "modes": {"temperature": "absolute"},
    },
    "reduced_rainfall": {
        "title": "Reduced rainfall",
        "changes": {"rainfall": -0.20},
        "modes": {"rainfall": "relative"},
    },
    "higher_humidity": {
        "title": "Higher humidity",
        "changes": {"humidity": 5.0},
        "modes": {"humidity": "absolute"},
    },
    "warmer_drier": {
        "title": "Combined warmer and drier",
        "changes": {"temperature": 2.0, "rainfall": -0.20},
        "modes": {"temperature": "absolute", "rainfall": "relative"},
    },
}

DEFAULT_N_SIMULATIONS = 500
MAX_N_SIMULATIONS = 2000
DEFAULT_DECISION_STABILITY_SIMULATIONS = 32
SUPPORT_K_NEIGHBORS = 5
SUPPORT_QUANTILE_CANDIDATES = [0.75, 0.85, 0.90, 0.95, 0.99]


def dataset_path(explicit: str | None = None) -> Path:
    """Resolve the CSV path from an argument, env var, or known locations."""
    candidates: list[Path] = []
    if explicit:
        candidates.append(Path(explicit).expanduser())
    env_path = os.getenv("AGRISENSE_DATASET")
    if env_path:
        candidates.append(Path(env_path).expanduser())
    candidates.extend(
        [
            DATA_DIR / "Crop_recommendation.csv",
            ROOT.parent / "Crop_recommendation.csv",
            ROOT / "Crop_recommendation.csv",
        ]
    )
    for candidate in candidates:
        if candidate.is_file():
            return candidate.resolve()
    raise FileNotFoundError(
        "Crop_recommendation.csv was not found. Place the Kaggle CSV at "
        f"{DATA_DIR / 'Crop_recommendation.csv'} or set AGRISENSE_DATASET "
        "to its absolute path. No synthetic data is generated."
    )


def artifact_path(filename: str = BUNDLE_FILENAME) -> Path:
    override = os.getenv("AGRISENSE_MODEL_PATH")
    return Path(override).expanduser().resolve() if override else MODELS_DIR / filename


def ensure_dirs() -> None:
    for directory in (DATA_DIR, MODELS_DIR, REPORTS_DIR, FIGURES_DIR):
        directory.mkdir(parents=True, exist_ok=True)
