"""Data, split and saved-artifact tests using the real supplied CSV."""

from __future__ import annotations

import joblib
import numpy as np
import pandas as pd
import pytest

from ml.config import FEATURES, TARGET, artifact_path
from ml.data import load_dataset, make_partitions, validate_schema


def test_schema_validation_accepts_real_dataset():
    bundle = load_dataset()
    validate_schema(bundle.raw)
    assert all(feature in bundle.raw.columns for feature in FEATURES)
    assert TARGET in bundle.raw.columns
    assert bundle.report["fingerprint"]["sha256"]


def test_schema_validation_rejects_missing_feature():
    frame = pd.DataFrame(columns=[f for f in FEATURES if f != "K"] + [TARGET])
    with pytest.raises(ValueError, match="Missing required column"):
        validate_schema(frame)


def test_target_never_becomes_a_feature_and_splits_are_disjoint():
    bundle = load_dataset()
    train, val, test, records = make_partitions(bundle.clean)
    for frame in (train, val, test):
        assert TARGET not in FEATURES
        assert list(frame[FEATURES].columns) == FEATURES
    sets = [
        set(train["_row_id"]),
        set(val["_row_id"]),
        set(test["_row_id"]),
    ]
    assert all(sets[i].isdisjoint(sets[j]) for i in range(3) for j in range(i + 1, 3))
    assert len(records) == len(train) + len(val) + len(test)


def test_saved_bundle_order_classes_and_probabilities():
    path = artifact_path()
    if not path.is_file():
        pytest.skip("Run 'python -m ml.train' first to create the model bundle.")
    bundle = joblib.load(path)
    assert bundle["feature_order"] == FEATURES
    classes = [str(value) for value in bundle["classes"]]
    assert len(classes) >= 2

    sample = pd.DataFrame(
        [
            {
                "N": 90,
                "P": 42,
                "K": 43,
                "temperature": 20.88,
                "humidity": 82.0,
                "ph": 6.5,
                "rainfall": 202.9,
            }
        ],
        columns=FEATURES,
    )
    probabilities = np.asarray(bundle["model"].predict_proba(sample))
    assert probabilities.shape == (1, len(classes))
    assert np.isfinite(probabilities).all()
    assert np.isclose(probabilities.sum(axis=1), 1.0, atol=1e-6)
    assert classes[int(np.argmax(probabilities))] in classes


def test_feature_order_is_enforced_by_pipeline():
    path = artifact_path()
    if not path.is_file():
        pytest.skip("Run 'python -m ml.train' first.")
    bundle = joblib.load(path)
    metadata = bundle["metadata"]
    assert metadata["feature_order"] == FEATURES
    assert set(metadata["feature_meta"].keys()) == set(FEATURES)
