"""Contract and safety tests for the five user-facing analyses."""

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
def client(db_session):
    with TestClient(app) as test_client:
        yield test_client


def test_health_reports_the_loaded_artifact(client):
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.json()
    assert payload["model_loaded"] is True
    assert payload["model_version"].startswith("agrisense")
    assert payload["dataset_fingerprint"]


def test_metadata_and_metrics_come_from_saved_artifacts(client):
    metadata = client.get("/api/metadata").json()
    assert set(metadata["feature_order"]) == set(FEATURES)
    assert set(metadata["example_input"]) == set(FEATURES)
    assert metadata["abstention_thresholds"]["min_probability"] == pytest.approx(0.3)

    metrics = client.get("/api/metrics").json()
    assert metrics["test"]["macro_f1"] > 0.9
    assert 0 < metrics["abstention_test"]["coverage"] <= 1


def test_global_importance_is_the_saved_permutation_ranking(client):
    response = client.get("/api/feature-importance")
    assert response.status_code == 200
    body = response.json()
    assert body["pipeline_level"] is True
    assert [row["feature"] for row in body["ranked_features"]] == FEATURES or set(
        row["feature"] for row in body["ranked_features"]
    ) == set(FEATURES)
    assert all(row["importance_mean"] >= 0 for row in body["ranked_features"])
    assert "SHAP" not in body["method"]


def test_predict_requires_authentication(client):
    response = client.post("/api/predict", json={"features": VALID, "include_stability": False})
    assert response.status_code == 401


def test_valid_prediction_contains_only_declared_outputs(auth_client):
    response = auth_client.post("/api/predict", json={"features": VALID, "include_stability": False})
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["decision_status"] in {"recommendation_available", "caution", "abstain"}
    assert len(payload["candidates"]) == 3
    assert sum(payload["probabilities"].values()) == pytest.approx(1.0, abs=1e-6)
    assert payload["stability"] is None
    assert payload["record_id"] > 0
    assert {"advice", "profit", "market", "fertilizer"}.isdisjoint(payload)


def test_prediction_with_stability_uses_a_bounded_simulation(auth_client):
    response = auth_client.post(
        "/api/predict",
        json={"features": VALID, "stability_simulations": 8},
    )
    assert response.status_code == 200, response.text
    stability = response.json()["stability"]
    assert stability["simulations"] == 8
    assert 0 <= stability["label_retention_fraction"] <= 1
    assert "not accuracy" in stability["interpretation"].lower()
    assert auth_client.post(
        "/api/predict", json={"features": VALID, "stability_simulations": 201}
    ).status_code == 422


def test_local_explanation_reports_observed_finite_differences(auth_client):
    response = auth_client.post("/api/local-explanation", json={"features": VALID})
    assert response.status_code == 200, response.text
    body = response.json()
    assert [row["feature"] for row in body["rows"]] == FEATURES
    assert body["base_crop"]
    assert 0 <= body["base_probability"] <= 1
    for row in body["rows"]:
        assert len(row["changes"]) >= 2
        assert all(-1 <= change["probability_change"] <= 1 for change in row["changes"])
        assert all(isinstance(change["supported"], bool) for change in row["changes"])
    assert "not a global ranking" in body["note"].lower()


def test_robustness_suite_combines_variations_boundaries_and_validation(auth_client):
    response = auth_client.post(
        "/api/robustness-suite",
        json={"features": VALID, "n_simulations": 5, "seed": 7, "method": "independent"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["simulations"]["n_simulations"] == 5
    assert body["simulations"]["summary"]["n_samples"] > 0
    assert len(body["simulations"]["per_feature"]) == len(FEATURES)
    assert len(body["boundaries"]) == len(FEATURES)
    assert [row["key"] for row in body["validation"]] == [
        "complete_input",
        "missing_rainfall",
        "negative_nutrient",
        "humidity_above_100",
        "non_numeric_ph",
    ]
    assert body["validation"][0]["accepted"] is True
    assert all(row["accepted"] is False for row in body["validation"][1:])
    assert "not accuracy" in body["disclaimer"].lower()


def test_neighborhood_method_uses_saved_training_rows(auth_client):
    response = auth_client.post(
        "/api/robustness-suite",
        json={"features": VALID, "n_simulations": 5, "seed": 7, "method": "neighborhood"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["simulations"]["method"] == "neighborhood"
    assert body["simulations"]["summary"]["n_samples"] == 5
    assert len(body["simulations"]["per_feature"]) == len(FEATURES)


@pytest.mark.parametrize(
    "key,value",
    [
        ("humidity", 120),
        ("ph", 15),
        ("N", -1),
        ("N", "not-a-number"),
    ],
)
def test_physically_invalid_inputs_return_422(auth_client, key, value):
    payload = copy.deepcopy(VALID)
    payload[key] = value
    response = auth_client.post("/api/predict", json={"features": payload})
    assert response.status_code == 422


def test_missing_and_unknown_features_return_422(auth_client):
    missing = copy.deepcopy(VALID)
    del missing["humidity"]
    assert auth_client.post("/api/predict", json={"features": missing}).status_code == 422

    extra = {**VALID, "profit": 100}
    assert auth_client.post("/api/predict", json={"features": extra}).status_code == 422


def test_negative_temperature_is_accepted_but_flagged_as_unfamiliar(auth_client):
    payload = {**VALID, "temperature": -5.0}
    response = auth_client.post("/api/predict", json={"features": payload, "include_stability": False})
    assert response.status_code == 200
    body = response.json()
    assert "temperature" in body["data_support"]["out_of_range_features"]
    assert body["decision_status"] != "recommendation_available"


def test_out_of_distribution_input_is_not_given_a_recommendation(auth_client):
    payload = {
        "N": 10000,
        "P": 9500,
        "K": 9800,
        "temperature": 60,
        "humidity": 1,
        "ph": 1,
        "rainfall": 10000,
    }
    response = auth_client.post("/api/predict", json={"features": payload, "include_stability": False})
    assert response.status_code == 200
    body = response.json()
    assert body["decision_status"] == "abstain"
    assert body["recommended_crop"] is None
    assert body["reason_codes"]
    assert all(candidate["trusted"] is False for candidate in body["candidates"])


def test_robustness_request_is_bounded(auth_client):
    assert auth_client.post(
        "/api/robustness-suite",
        json={"features": VALID, "n_simulations": 2001},
    ).status_code == 422


def test_missing_model_artifact_returns_503(tmp_path, monkeypatch, db_session):
    monkeypatch.setattr(inference_module.settings, "model_path", str(tmp_path / "missing.joblib"))
    monkeypatch.setattr(inference_module.service, "_bundle", None)
    try:
        with TestClient(app) as test_client:
            reg = test_client.post('/api/auth/register', json={'name':'Test User','email':'t@example.com','password':'password123'})
            assert reg.status_code == 200
            response = test_client.post("/api/predict", json={"features": VALID})
        assert response.status_code == 503
        assert "not available" in response.json()["detail"].lower()
    finally:
        monkeypatch.setattr(inference_module.service, "_bundle", None)


def test_feature_input_rejects_nan():
    payload = copy.deepcopy(VALID)
    payload["N"] = float("nan")
    with pytest.raises(ValueError):
        FeatureInput(**payload)


@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/api/figure/boxplots_by_crop.png"),
        ("get", "/api/eda"),
        ("get", "/api/demo-examples"),
        ("get", "/api/market-support"),
        ("post", "/api/robustness"),
        ("post", "/api/scenarios"),
        ("post", "/api/target-search"),
        ("post", "/api/evidence"),
        ("post", "/api/measurement-check"),
        ("post", "/api/location"),
        ("post", "/api/fertilizer-guide"),
        ("post", "/api/profit-advisor"),
    ],
)
def test_removed_outputs_are_not_served(client, method, path):
    response = client.get(path) if method == "get" else client.post(path, json={})
    assert response.status_code == 404
