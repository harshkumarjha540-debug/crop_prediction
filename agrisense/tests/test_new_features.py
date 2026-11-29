"""Focused tests for the upgraded experiment, evidence and notebook-facing APIs."""

from __future__ import annotations

import copy

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from ml.search import scaled_change, training_bounds

VALID = {
    "N": 95.0,
    "P": 39.0,
    "K": 29.0,
    "temperature": 27.35152643,
    "humidity": 55.99375012,
    "ph": 7.13411409,
    "rainfall": 148.98125249999995,
}


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_scaled_change_ignores_unchanged_features():
    base = {key: 10.0 for key in VALID}
    proposed = dict(base)
    proposed["ph"] = 10.5
    change = scaled_change(base, proposed, {key: 1.0 for key in VALID})
    assert change["changed_feature_count"] == 1
    assert change["changed_features"][0]["feature"] == "ph"
    assert change["scaled_distance"] == pytest.approx(0.5)


def test_training_bounds_are_bounded_by_physical_limits():
    from backend.app.inference import service

    detector = service.load()["support_detector"]
    bounds = training_bounds(detector)
    assert set(bounds) == set(VALID)
    assert bounds["humidity"][1] <= 100.0
    assert bounds["ph"][0] >= 0.0


def test_target_search_uses_real_prediction_and_respects_locks(client):
    response = client.post(
        "/api/target-search",
        json={
            "features": VALID,
            "target_crop": "rice",
            "locked_features": ["N", "P"],
            "max_evaluations": 40,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] in {"found", "no_supported_result"}
    assert body["search"]["evaluations"] <= 40
    assert body["disclaimer"].lower().startswith("model experiment")
    if body["status"] == "found":
        assert body["proposed"]["N"] == VALID["N"]
        assert body["proposed"]["P"] == VALID["P"]
        assert body["prediction"]["model_version"].startswith("agrisense")
        assert body["prediction"]["decision_status"] != "abstain"


def test_target_search_explains_no_supported_result(client):
    impossible = copy.deepcopy(VALID)
    impossible["N"] = 100000.0
    response = client.post(
        "/api/target-search",
        json={
            "features": impossible,
            "target_crop": "rice",
            "locked_features": ["N"],
            "max_evaluations": 20,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["status"] == "no_supported_result"
    assert body["proposed"] is None
    assert "not proof" in body["explanation"].lower()


def test_target_search_rejects_unknown_crop_and_oversized_budget(client):
    assert client.post(
        "/api/target-search",
        json={"features": VALID, "target_crop": "not_a_crop"},
    ).status_code == 400
    assert client.post(
        "/api/target-search",
        json={"features": VALID, "target_crop": "rice", "max_evaluations": 301},
    ).status_code == 422


def test_evidence_returns_five_real_labelled_training_rows(client):
    response = client.post("/api/evidence", json={"features": VALID, "k": 5})
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["examples"]) == 5
    assert [example["rank"] for example in body["examples"]] == [1, 2, 3, 4, 5]
    for example in body["examples"]:
        assert example["crop"]
        assert set(example["values"]) == set(VALID)
        assert "delta" in example["differences"]["ph"]
    distances = [example["scaled_distance"] for example in body["examples"]]
    assert distances == sorted(distances)
    assert "not proof" in body["distinction"].lower()
    assert body["dataset_source"]["dataset_sha256"]
    assert body["dataset_source"]["partition"] == "training partition saved inside the model bundle"


def test_measurement_check_ranks_real_samples_and_is_bounded(client):
    response = client.post(
        "/api/measurement-check",
        json={
            "features": VALID,
            "ranges": [
                {"feature": "ph", "lower": 6.5, "upper": 7.8},
                {"feature": "temperature", "lower": 25.0, "upper": 30.0},
            ],
            "n_simulations": 12,
            "seed": 7,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total_evaluated_samples"] == 24
    assert [effect["rank"] for effect in body["effects"]] == [1, 2]
    switches = [effect["switch_fraction"] for effect in body["effects"]]
    assert switches == sorted(switches, reverse=True)
    assert body["settings"]["seed"] == 7
    assert "not accuracy" in body["disclaimer"].lower()


def test_measurement_check_rejects_reversed_ranges(client):
    response = client.post(
        "/api/measurement-check",
        json={
            "features": VALID,
            "ranges": [{"feature": "ph", "lower": 8.0, "upper": 7.0}],
        },
    )
    assert response.status_code == 422


def test_demo_examples_come_from_the_real_dataset(client):
    response = client.get("/api/demo-examples")
    assert response.status_code == 200, response.text
    body = response.json()
    keys = {example["key"] for example in body["examples"]}
    assert {"supported", "unsupported", "comparison_a", "comparison_b"} <= keys
    for example in body["examples"]:
        assert set(example["features"]) == set(VALID)
        assert isinstance(example["training_row_index"], int)
        assert example["source_partition"]
    assert body["dataset_source"]["name"] == "Crop Recommendation Dataset"
    assert "real backend" in body["note"]
