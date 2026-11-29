"""Tests for the fertilizer focus, location lookup and profit advisor."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import backend.app.main as main_module
from backend.app.inference import service
from backend.app.market import MarketDataError
from ml.config import FEATURES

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
    with TestClient(main_module.app) as test_client:
        yield test_client


def test_market_support_describes_live_coverage(client):
    response = client.get("/api/market-support")
    assert response.status_code == 200
    body = response.json()
    assert "Maharashtra" in body["supported_states"]
    assert "not measured crop demand" in body["note"]


def test_location_endpoint_uses_the_lookup_service(client, monkeypatch):
    monkeypatch.setattr(
        main_module,
        "fetch_location",
        lambda pincode: {
            "pincode": pincode,
            "state": "Maharashtra",
            "district": "Pune",
            "source": "test lookup",
            "note": "Postal district is an approximation.",
        },
    )
    response = client.post("/api/location", json={"pincode": "411001"})
    assert response.status_code == 200
    assert response.json()["district"] == "Pune"
    assert client.post("/api/location", json={"pincode": "123"}).status_code == 422


def test_fertilizer_guide_compares_the_crop_without_inventing_a_dose(client):
    response = client.post(
        "/api/fertilizer-guide",
        json={"features": VALID, "crop": "rice"},
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["crop"] == "rice"
    assert body["source_crop_rows"] > 0
    assert [row["nutrient"] for row in body["nutrients"]] == ["N", "P", "K"]
    assert body["emphasis"]
    assert body["headline"]
    assert any("extension officer" in item for item in body["advice"])
    assert "not a fertilizer product" in body["disclaimer"].lower()
    assert "kg/ha" in body["disclaimer"]
    assert "application schedule" not in " ".join(body["advice"]).lower()
    assert body["dataset_source"]["dataset_sha256"]


def test_fertilizer_guide_rejects_unknown_crop(client):
    response = client.post(
        "/api/fertilizer-guide",
        json={"features": VALID, "crop": "not_a_crop"},
    )
    assert response.status_code == 400


def _fake_prices(crops: list[str]) -> dict:
    return {
        "prices": {
            crop: {
                "modal_price_inr_per_quintal": 3000.0,
                "price_date": "2026-11-25",
                "age_days": 2,
                "market_count": 4,
                "sample_count": 12,
                "district_filter_applied": False,
            }
            for crop in crops
        },
        "source": {
            "name": "Test Mandi API",
            "url": "https://example.test/v1",
            "supported_states": ["Maharashtra"],
            "state": "Maharashtra",
            "district_requested": "Pune",
            "latest_fetched_at": "2026-11-25T00:00:00Z",
            "unpriced_crops": [],
            "stale_notice": None,
            "unit": "INR per quintal (wholesale modal price)",
        },
    }


def _patch_prediction(monkeypatch, status: str) -> None:
    classes = [str(value) for value in service.load()["classes"]]
    probabilities = {crop: 0.01 for crop in classes}
    probabilities["rice"] = 0.70
    probabilities["maize"] = 0.15

    def fake_predict(features, include_stability=True, stability_simulations=32):
        return {
            "decision_status": status,
            "recommended_crop": "rice" if status != "abstain" else None,
            "probabilities": probabilities,
        }

    monkeypatch.setattr(service, "predict", fake_predict)
    monkeypatch.setattr(
        "backend.app.inference.fetch_prices",
        lambda state, district, crops: _fake_prices(crops),
    )


def test_profit_advisor_ranks_priced_crops_and_adds_nutrient_focus(client, monkeypatch):
    _patch_prediction(monkeypatch, "recommendation_available")
    response = client.post(
        "/api/profit-advisor",
        json={
            "features": VALID,
            "state": "Maharashtra",
            "district": "Pune",
            "yield_qtl_per_acre": 20,
            "cost_per_acre": 25000,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["model_status"] == "recommendation_available"
    assert body["recommended"]["crop"] == "rice"
    assert body["recommended"]["gross_margin_inr"] == 35000.0
    assert body["recommended"]["model_weighted_margin_inr"] == pytest.approx(24500.0)
    assert [row["rank"] for row in body["candidates"]] == list(
        range(1, len(body["candidates"]) + 1)
    )
    assert body["fertilizer_guide"]["crop"] == "rice"
    assert "not a profit guarantee" in body["disclaimer"].lower()
    assert "demand" not in body["explanation"].lower()


def test_profit_advisor_does_not_recommend_when_model_abstains(client, monkeypatch):
    _patch_prediction(monkeypatch, "abstain")
    response = client.post(
        "/api/profit-advisor",
        json={
            "features": VALID,
            "state": "Maharashtra",
            "yield_qtl_per_acre": 20,
            "cost_per_acre": 25000,
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["model_status"] == "abstain"
    assert body["recommended"] is None
    assert body["fertilizer_guide"]["crop"] == "rice"
    assert "abstained" in body["explanation"].lower()
    assert "not a planting recommendation" in body["explanation"].lower()


def test_profit_advisor_reports_live_market_failure(client, monkeypatch):
    classes = [str(value) for value in service.load()["classes"]]
    probabilities = {crop: 0.01 for crop in classes}

    def fake_predict(features, include_stability=True, stability_simulations=32):
        return {"decision_status": "recommendation_available", "probabilities": probabilities}

    def fail_prices(state, district, crops):
        raise MarketDataError("Live market service is unreachable: test")

    monkeypatch.setattr(service, "predict", fake_predict)
    monkeypatch.setattr("backend.app.inference.fetch_prices", fail_prices)
    response = client.post(
        "/api/profit-advisor",
        json={
            "features": VALID,
            "state": "Maharashtra",
            "yield_qtl_per_acre": 20,
            "cost_per_acre": 25000,
        },
    )
    assert response.status_code == 502
    assert "unreachable" in response.json()["detail"]


def test_profit_advisor_uses_farmer_override_and_flat_features(client, monkeypatch):
    _patch_prediction(monkeypatch, "recommendation_available")
    payload = dict(VALID)
    payload.update(
        {
            "state": "Maharashtra",
            "yield_qtl_per_acre": 20,
            "cost_per_acre": 25000,
            "overrides": {
                "rice": {"yield_qtl_per_acre": 30, "cost_per_acre": 40000},
            },
        }
    )
    response = client.post("/api/profit-advisor", json=payload)
    assert response.status_code == 200, response.text
    body = response.json()
    rice = next(row for row in body["candidates"] if row["crop"] == "rice")
    assert rice["yield_qtl_per_acre"] == 30
    assert rice["cost_per_acre"] == 40000
    assert rice["gross_margin_inr"] == 50000
    assert set(FEATURES) <= set(payload)
