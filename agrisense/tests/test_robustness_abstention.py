"""Robustness simulation and abstention-policy tests."""

from __future__ import annotations

import joblib
import numpy as np
import pytest

from ml.config import FEATURES, PHYSICAL_BOUNDS, artifact_path
from ml.policy import DEFAULT_THRESHOLDS, apply_policy
from ml.robustness import (
    independent_samples,
    resolve_step,
    summarize_perturbations,
    training_scales,
)

BASE = {
    "N": 90,
    "P": 42,
    "K": 43,
    "temperature": 20.88,
    "humidity": 82.0,
    "ph": 6.5,
    "rainfall": 202.9,
}
SETTINGS = [
    {"feature": "N", "delta": 0.10, "mode": "relative"},
    {"feature": "temperature", "delta": 2.0, "mode": "absolute"},
    {"feature": "humidity", "delta": 5.0, "mode": "absolute"},
]


@pytest.fixture()
def artifact():
    path = artifact_path()
    if not path.is_file():
        pytest.skip("Run 'python -m ml.train' first.")
    return joblib.load(path)


def test_simulations_are_reproducible_with_fixed_seed():
    scales = {feature: 1.0 for feature in FEATURES}
    first = independent_samples(BASE, SETTINGS, 25, 42, scales)
    second = independent_samples(BASE, SETTINGS, 25, 42, scales)
    assert first == second
    assert len(first) == 25


def test_perturbation_bounds_and_zero_denominator_handling():
    scales = {"N": 12.0, "temperature": 5.0, "humidity": 10.0}
    assert resolve_step("N", 0.10, "relative", 0.0, scales) == pytest.approx(1.2)
    assert resolve_step("temperature", 2.0, "absolute", 0.0, scales) == 2.0
    extreme = dict(BASE, humidity=99.0, ph=13.9, N=0.0, rainfall=0.0)
    samples = independent_samples(
        extreme,
        [
            {"feature": "humidity", "delta": 10.0, "mode": "absolute"},
            {"feature": "ph", "delta": 0.3, "mode": "absolute"},
            {"feature": "N", "delta": 0.10, "mode": "relative"},
            {"feature": "rainfall", "delta": 0.20, "mode": "relative"},
        ],
        50,
        7,
        training_scales(__import__("pandas").DataFrame([BASE, extreme])[FEATURES]),
    )
    for sample in samples:
        assert 0 <= sample["humidity"] <= PHYSICAL_BOUNDS["humidity"][1]
        assert 0 <= sample["ph"] <= PHYSICAL_BOUNDS["ph"][1]
        assert sample["N"] >= 0
        assert sample["rainfall"] >= 0
        # No silent clipping into the training range: values may stay unsupported.
        assert len(sample) == len(FEATURES)


def test_stability_metrics_are_bounded(artifact):
    scales = training_scales(__import__("pandas").DataFrame([BASE])[FEATURES])
    samples = independent_samples(BASE, SETTINGS, 6, 3, scales)
    result = summarize_perturbations(
        BASE, samples, artifact["model"], artifact["support_detector"], artifact["classes"]
    )
    assert 0 <= result["label_retention_fraction"] <= 1
    assert result["crop_switch_fraction"] == pytest.approx(
        1 - result["label_retention_fraction"], abs=1e-9
    )
    assert 0 <= result["unsupported_fraction"] <= 1


def test_unsupported_perturbations_report_insufficient_support(artifact):
    extreme = dict(BASE, N=100000.0, P=100000.0, K=100000.0, temperature=90.0, rainfall=100000.0)
    samples = independent_samples(extreme, SETTINGS, 3, 1, {feature: 1.0 for feature in FEATURES})
    result = summarize_perturbations(
        extreme, samples, artifact["model"], artifact["support_detector"], artifact["classes"]
    )
    assert result["unsupported_fraction"] == pytest.approx(1.0)
    assert result["supported_perturbations"]["insufficient_support"] is True


def test_abstention_rules_are_applied():
    classes = ["rice", "maize", "wheat"]
    strong_support = {
        "supported": True,
        "out_of_range_features": [],
        "neighbors_within_threshold": 5,
        "neighbor_conflict": 0.0,
    }
    weak_support = {
        "supported": False,
        "out_of_range_features": ["temperature"],
        "neighbors_within_threshold": 0,
        "neighbor_conflict": 0.8,
    }
    clear = apply_policy(np.array([0.92, 0.05, 0.03]), classes, strong_support, 0.9, DEFAULT_THRESHOLDS)
    assert clear["status"] == "recommendation_available"
    assert clear["recommended_crop"] == "rice"

    ambiguous = apply_policy(np.array([0.35, 0.34, 0.31]), classes, strong_support, 0.9, DEFAULT_THRESHOLDS)
    assert ambiguous["status"] == "abstain"
    assert "AMBIGUOUS_TOP_TWO" in ambiguous["reason_codes"]
    assert ambiguous["recommended_crop"] is None

    unsupported = apply_policy(np.array([0.95, 0.03, 0.02]), classes, weak_support, 0.9, DEFAULT_THRESHOLDS)
    assert unsupported["status"] == "abstain"
    assert "LOW_DATA_SUPPORT" in unsupported["reason_codes"]

    unstable = apply_policy(np.array([0.9, 0.06, 0.04]), classes, strong_support, 0.2, DEFAULT_THRESHOLDS)
    assert unstable["status"] == "abstain"
    assert "UNSTABLE_UNDER_PERTURBATION" in unstable["reason_codes"]
