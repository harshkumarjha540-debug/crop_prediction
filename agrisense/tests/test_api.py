"""FastAPI endpoint and validation tests."""

from __future__ import annotations

import copy

import pytest
from fastapi.testclient import TestClient

from backend.app import inference as inference_module
from backend.app.main import app
from backend.app.schemas import FeatureInput
from ml.config import FEATURES

VALID = {
    "N": 90,
    "P": 42,
    "K": 43,
    "temperature": 20.88,
    "humidity": 82.0,
    "ph": 6.5,
    "rainfall": 202.9,
}


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_health_endpoint(client):
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert "model_loaded" in payload
    assert payload["model_version"].startswith("agrisense")


def test_metadata_exposes_a_real_example_input(client):
    response = client.get("/api/metadata")
    assert response.status_code == 200
    example = response.json()["example_input"]
    assert set(example) == set(FEATURES)
    assert all(isinstance(value, (int, float)) for value in example.values())


def test_valid_prediction_request(client):
    response = client.post("/api/predict", json={"features": VALID, "include_stability": False})
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["decision_status"] in {
        "recommendation_available",
        "caution",
        "abstain",
    }
    assert len(payload["candidates"]) == 3
    assert payload["model_version"].startswith("agrisense")
    probabilities = list(payload["probabilities"].values())
    assert sum(probabilities) == pytest.approx(1.0, abs=1e-6)


def test_generated_figure_endpoint_serves_png(client):
    response = client.get("/api/figure/boxplots_by_crop.png")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("image/png")
    assert response.content[:8] == b"\x89PNG\r\n\x1a\n"


def test_unknown_figure_name_is_rejected(client):
    response = client.get("/api/figure/unknown.png")
    assert response.status_code == 404


def test_missing_features_return_422(client):
    payload = copy.deepcopy(VALID)
    del payload["humidity"]
    response = client.post("/api/predict", json={"features": payload})
    assert response.status_code == 422


def test_invalid_numeric_value_returns_422(client):
    payload = copy.deepcopy(VALID)
    payload["N"] = "not-a-number"
    response = client.post("/api/predict", json={"features": payload})
    assert response.status_code == 422


def test_invalid_humidity_and_ph_return_422(client):
    for key, value in (("humidity", 120), ("ph", 15)):
        payload = copy.deepcopy(VALID)
        payload[key] = value
        response = client.post("/api/predict", json={"features": payload})
        assert response.status_code == 422


def test_neighborhood_robustness_uses_saved_training_rows(client):
    response = client.post(
        "/api/robustness",
        json={"features": VALID, "n_simulations": 5, "seed": 7, "method": "neighborhood"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["method"] == "neighborhood"
    assert body["result"]["n_samples"] == 5


def test_negative_temperature_is_accepted(client):
    payload = copy.deepcopy(VALID)
    payload["temperature"] = -5.0
    response = client.post("/api/predict", json={"features": payload, "include_stability": False})
    assert response.status_code == 200


def test_out_of_distribution_input_is_flagged(client):
    payload = {
        "N": 10000,
        "P": 9500,
        "K": 9800,
        "temperature": 60,
        "humidity": 1,
        "ph": 1,
        "rainfall": 10000,
    }
    response = client.post("/api/predict", json={"features": payload, "include_stability": False})
    assert response.status_code == 200
    body = response.json()
    assert body["decision_status"] != "recommendation_available"
    assert body["reason_codes"]


def test_missing_model_artifact_returns_503(tmp_path, monkeypatch):
    monkeypatch.setattr(inference_module.settings, "model_path", str(tmp_path / "missing.joblib"))
    monkeypatch.setattr(inference_module.service, "_bundle", None)
    with TestClient(app) as test_client:
        response = test_client.post("/api/predict", json={"features": VALID})
    assert response.status_code == 503
    assert "model" in response.json()["detail"].lower()
    monkeypatch.setattr(inference_module.service, "_bundle", None)


def test_robustness_request_is_bounded(client):
    response = client.post(
        "/api/robustness",
        json={"features": VALID, "n_simulations": 2001, "settings": []},
    )
    assert response.status_code == 422


def test_feature_input_rejects_nan():
    payload = copy.deepcopy(VALID)
    payload["N"] = float("nan")
    with pytest.raises(ValueError):
        FeatureInput(**payload)
