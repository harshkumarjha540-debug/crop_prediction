"""Stage 2-3: dataset loading, schema validation, profiling and splitting."""

from __future__ import annotations

from dataclasses import dataclass
from hashlib import sha256
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.model_selection import train_test_split

from .config import FEATURES, PHYSICAL_BOUNDS, SEED, SPLIT_SIZES, TARGET, dataset_path
from .utils import write_json

COLUMN_ALIASES = {
    "n": "N",
    "p": "P",
    "k": "K",
    "nitrogen": "N",
    "phosphorus": "P",
    "phosphorous": "P",
    "potassium": "K",
    "temperature": "temperature",
    "temp": "temperature",
    "humidity": "humidity",
    "ph": "ph",
    "soil_ph": "ph",
    "rainfall": "rainfall",
    "label": "label",
    "crop": "label",
    "crop_label": "label",
}


@dataclass
class DatasetBundle:
    raw: pd.DataFrame
    clean: pd.DataFrame
    report: dict[str, Any]
    path: Path


def _fingerprint(path: Path) -> dict[str, Any]:
    payload = path.read_bytes()
    return {
        "path": str(path),
        "bytes": len(payload),
        "sha256": sha256(payload).hexdigest(),
    }


def normalize_columns(df: pd.DataFrame) -> pd.DataFrame:
    renamed = {}
    for column in df.columns:
        key = str(column).strip().lower().replace(" ", "_").replace("-", "_")
        renamed[column] = COLUMN_ALIASES.get(key, key)
    return df.rename(columns=renamed)


def validate_schema(df: pd.DataFrame) -> None:
    required = set(FEATURES + [TARGET])
    missing = sorted(required - set(df.columns))
    if missing:
        raise ValueError(
            "Dataset schema is invalid. Missing required column(s): "
            + ", ".join(missing)
            + ". Expected columns: "
            + ", ".join(FEATURES + [TARGET])
        )


def _numeric_checks(df: pd.DataFrame) -> dict[str, Any]:
    details: dict[str, Any] = {}
    for feature in FEATURES:
        converted = pd.to_numeric(df[feature], errors="coerce")
        non_numeric = int((converted.isna() & df[feature].notna()).sum())
        infinite = int(np.isinf(converted.to_numpy(dtype=float, na_value=np.nan)).sum())
        details[feature] = {
            "non_numeric_count": non_numeric,
            "infinite_count": infinite,
        }
        df[feature] = converted
    return details


def _physical_invalid_mask(df: pd.DataFrame) -> pd.Series:
    invalid = pd.Series(False, index=df.index)
    for feature, (low, high) in PHYSICAL_BOUNDS.items():
        values = df[feature]
        if low is not None:
            invalid |= values < low
        if high is not None:
            invalid |= values > high
    return invalid.fillna(True)


def conflicting_feature_rows(df: pd.DataFrame) -> set[int]:
    """Row positions that share identical features but carry different labels."""
    grouped = df.groupby(FEATURES, dropna=False)[TARGET].nunique()
    conflict_keys = grouped[grouped > 1].index
    if len(conflict_keys) == 0:
        return set()
    masks = pd.Series(False, index=df.index)
    for key in conflict_keys:
        key_tuple = key if isinstance(key, tuple) else (key,)
        mask = pd.Series(True, index=df.index)
        for feature, value in zip(FEATURES, key_tuple):
            if pd.isna(value):
                mask &= df[feature].isna()
            else:
                mask &= df[feature] == value
        masks |= mask
    return set(df.index[masks].tolist())


def load_dataset(path: str | Path | None = None) -> DatasetBundle:
    """Load and validate the CSV; never substitutes synthetic observations."""
    csv_path = dataset_path(str(path) if path is not None else None)
    raw = pd.read_csv(csv_path)
    raw = normalize_columns(raw)
    validate_schema(raw)

    numeric_report = _numeric_checks(raw)
    raw[TARGET] = (
        raw[TARGET].astype("string").str.strip().str.lower().str.replace(r"\s+", "", regex=True)
    )
    missing_target = int(raw[TARGET].isna().sum())
    raw = raw[raw[TARGET].notna()].copy()

    invalid_mask = _physical_invalid_mask(raw)
    invalid_count = int(invalid_mask.sum())
    clean = raw[~invalid_mask].copy()

    conflict_positions = conflicting_feature_rows(clean)
    conflict_rows = len(conflict_positions)
    if conflict_rows:
        clean = clean.drop(index=list(conflict_positions))

    duplicates_before = int(clean.duplicated(subset=FEATURES + [TARGET]).sum())
    duplicates_features_only = int(clean.duplicated(subset=FEATURES).sum())
    clean = clean.drop_duplicates(subset=FEATURES + [TARGET], keep="first").copy()
    clean = clean.reset_index(drop=True)
    clean.insert(0, "_row_id", [f"row_{i}" for i in range(len(clean))])

    report = {
        "fingerprint": _fingerprint(csv_path),
        "source_columns": list(pd.read_csv(csv_path, nrows=0).columns),
        "normalized_columns": list(raw.columns),
        "rows_raw": int(len(pd.read_csv(csv_path))),
        "rows_after_target_cleaning": missing_target,
        "numeric_checks": numeric_report,
        "missing_values": {c: int(v) for c, v in raw[FEATURES].isna().sum().items()},
        "missing_target_rows_dropped": missing_target,
        "physically_invalid_rows_removed": invalid_count,
        "conflicting_label_feature_rows_removed": conflict_rows,
        "exact_duplicate_rows_removed": duplicates_before,
        "rows_with_same_features_different_label": conflict_rows,
        "duplicate_feature_rows_note": (
            "Exact feature+label duplicates are removed before splitting so they "
            "cannot leak across partitions."
        ),
        "rows_modeling": int(len(clean)),
    }
    return DatasetBundle(raw=raw, clean=clean, report=report, path=csv_path)


def profile_dataset(raw: pd.DataFrame) -> dict[str, Any]:
    """Profile the supplied CSV exactly as read (no cleaning applied)."""
    normalized = normalize_columns(raw)
    numeric = normalized.copy()
    for feature in FEATURES:
        numeric[feature] = pd.to_numeric(numeric[feature], errors="coerce")
    summary = numeric[FEATURES].describe(percentiles=[0.25, 0.5, 0.75]).T
    class_counts = (
        normalized[TARGET].astype("string").str.strip().str.lower().value_counts().sort_index()
    )
    corr = numeric[FEATURES].corr(method="pearson")
    return {
        "dimensions": {"rows": int(len(raw)), "columns": int(raw.shape[1])},
        "columns": list(raw.columns),
        "dtypes": {str(k): str(v) for k, v in raw.dtypes.items()},
        "missing_values": {str(k): int(v) for k, v in raw.isna().sum().items()},
        "duplicate_rows": int(raw.duplicated().sum()),
        "class_distribution": [
            {"crop": str(k), "count": int(v)} for k, v in class_counts.items()
        ],
        "feature_summary": {
            feature: {
                "count": int(summary.loc[feature, "count"]),
                "mean": float(summary.loc[feature, "mean"]),
                "std": float(summary.loc[feature, "std"]),
                "min": float(summary.loc[feature, "min"]),
                "q1": float(summary.loc[feature, "25%"]),
                "median": float(summary.loc[feature, "50%"]),
                "q3": float(summary.loc[feature, "75%"]),
                "max": float(summary.loc[feature, "max"]),
            }
            for feature in FEATURES
        },
        "feature_ranges": {
            feature: [float(summary.loc[feature, "min"]), float(summary.loc[feature, "max"])]
            for feature in FEATURES
        },
        "correlation": {
            "features": FEATURES,
            "matrix": corr.loc[FEATURES, FEATURES].values.tolist(),
        },
    }


def make_partitions(
    df: pd.DataFrame, seed: int = SEED
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """Reproducible stratified 60/20/20 split with row identifiers."""
    first_size = SPLIT_SIZES[0]
    relative_val = SPLIT_SIZES[1] / (SPLIT_SIZES[1] + SPLIT_SIZES[2])
    train_df, remainder = train_test_split(
        df, test_size=1.0 - first_size, random_state=seed, stratify=df[TARGET]
    )
    val_df, test_df = train_test_split(
        remainder,
        test_size=1.0 - relative_val,
        random_state=seed,
        stratify=remainder[TARGET],
    )
    splits = []
    for name, frame in (("train", train_df), ("validation", val_df), ("test", test_df)):
        part = frame.copy()
        part["split"] = name
        splits.append(part[["_row_id", "split", TARGET]])
    split_records = pd.concat(splits).sort_values("_row_id").reset_index(drop=True)
    return (
        train_df.reset_index(drop=True),
        val_df.reset_index(drop=True),
        test_df.reset_index(drop=True),
        split_records,
    )


def save_partition_evidence(split_records: pd.DataFrame) -> None:
    write_json(
        "reports/split_summary.json",
        {
            "strategy": "stratified 60% train / 20% validation / 20% test",
            "random_state": SEED,
            "exact_duplicates_removed_before_split": True,
            "row_counts": split_records["split"].value_counts().to_dict(),
            "policy": (
                "The validation partition is used for model, calibration and "
                "abstention-threshold decisions. The test partition is frozen "
                "until all choices are fixed."
            ),
        },
    )
    split_records.to_csv("data/splits.csv", index=False)
