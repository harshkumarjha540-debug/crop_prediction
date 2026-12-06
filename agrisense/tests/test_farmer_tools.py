"""Contract and safety tests for the farmer-facing location and fertilizer tools."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.app import geo as geo_module
from backend.app.main import app


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


def search(client: TestClient, query: str):
    return client.post("/api/location/search", json={"query": query})


def crops(client: TestClient, district_lgd: int, season: str):
    return client.post("/api/location/crops", json={"district_lgd": district_lgd, "season": season})


def fertilizer(client: TestClient, **overrides):
    payload = {
        "crop": "rice",
        "state": "Tamil Nadu",
        "district": "Coimbatore",
        "growth_stage": "tillering",
        "soil": {"unit": "kg/ha", "N": 100, "P": 10, "K": 100, "ph": 6.5},
        "weather": {"forecast_max_daily_rain_mm": 0},
    }
    payload.update(overrides)
    return client.post("/api/fertilizer-guidance", json=payload)


def step_codes(body: dict) -> list[str]:
    return [step["code"] for step in body["next_steps"]]


# --- Location search -------------------------------------------------------


def test_six_digit_pin_maps_to_district_and_state(client):
    response = search(client, "110001")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "matched"
    assert body["kind"] == "pincode"
    assert body["matches"][0]["district"] == "New Delhi"
    assert body["matches"][0]["state"] == "Delhi"
    assert body["matches"][0]["pincodes"] == ["110001"]
    assert body["message_code"] is None
    assert set(body["sources"]) == {"postal", "upag_apy", "open_meteo"}


def test_pin_search_and_crop_lookup_keep_the_same_district(client):
    """The UPAG district code is not the postal LGD code; both must resolve together."""
    match = search(client, "517001").json()["matches"][0]
    assert match["district"] == "Chittoor"
    body = crops(client, match["district_lgd"], "Kharif").json()
    assert body["status"] == "ready"
    assert body["district"]["district_lgd"] == match["district_lgd"]
    assert body["district"]["district"] == match["district"]
    assert body["district"]["state"] == match["state"]


def test_ambiguous_pincode_lists_every_district_without_choosing_one(client):
    body = search(client, "110003").json()
    assert body["status"] == "ambiguous"
    assert body["message_code"] == "location.ambiguous"
    assert len(body["matches"]) >= 2
    assert len({row["district_lgd"] for row in body["matches"]}) == len(body["matches"])


def test_invalid_pin_length_returns_pincode_message(client):
    for query in ("12345", "1100011"):
        body = search(client, query).json()
        assert body["status"] == "not_found"
        assert body["kind"] == "pincode"
        assert body["matches"] == []
        assert body["message_code"] == "location.pincode_unknown"

    non_numeric = search(client, "abcdef").json()
    assert non_numeric["kind"] == "place"
    assert non_numeric["message_code"] == "location.unsupported_region"


def test_short_place_query_asks_for_more_characters(client):
    body = search(client, "ab").json()
    assert body["status"] == "not_found"
    assert body["message_code"] == "location.query_too_short"


def test_unknown_place_reports_unsupported_region(client):
    body = search(client, "zzzznotaplace").json()
    assert body["status"] == "not_found"
    assert body["kind"] == "place"
    assert body["message_code"] == "location.unsupported_region"


def test_place_query_can_be_ambiguous(client):
    body = search(client, "delhi").json()
    assert body["status"] == "ambiguous"
    assert body["message_code"] == "location.ambiguous"
    assert all(match["state"] == "Delhi" for match in body["matches"])


def test_empty_search_query_is_rejected_by_schema(client):
    assert client.post("/api/location/search", json={"query": ""}).status_code == 422


# --- District crop statistics ---------------------------------------------


def test_district_crops_are_labelled_as_commonly_grown_not_predictions(client):
    body = crops(client, 554, "Kharif").json()
    assert body["status"] == "ready"
    assert body["district"]["district"] == "Chittoor"
    assert body["season"] == "Kharif"
    assert body["result_label_code"] == "location.commonly_grown"
    assert body["note_code"] == "location.not_model_prediction"
    assert body["crops"]
    first = body["crops"][0]
    assert first["reason_code"] == "location.commonly_grown_reason"
    assert first["source_id"] == "upag_apy"
    assert first["params"]["season"] == "Kharif"
    assert 0 < first["share_pct"] <= 100
    assert set(body["sources"]) >= {"upag_apy", "postal"}


def test_season_alias_is_canonicalized(client):
    body = crops(client, 554, "zaid").json()
    assert body["season"] == "Summer"
    assert body["status"] == "no_data"


def test_invalid_season_does_not_return_crops(client):
    body = crops(client, 554, "monsoon").json()
    assert body["status"] == "invalid_season"
    assert body["message_code"] == "location.invalid_season"
    assert body["season"] is None
    assert body["crops"] == []


def test_unsupported_district_has_no_fabricated_crops(client):
    body = crops(client, 999999, "Rabi").json()
    assert body["status"] == "unsupported_region"
    assert body["message_code"] == "location.no_crop_data"
    assert body["district"] is None
    assert body["crops"] == []


def test_missing_season_rows_are_reported(client):
    body = crops(client, 554, "Summer").json()
    assert body["status"] == "no_data"
    assert body["message_code"] == "location.no_season_data"
    assert body["crops"] == []


# --- Location weather ------------------------------------------------------


def test_weather_outage_returns_503_with_manual_fallback(client, monkeypatch):
    geo_module.clear_weather_cache()

    def unavailable(*_args, **_kwargs):
        raise geo_module.WeatherUnavailableError(
            "Location weather is temporarily unavailable. Enter the weather conditions manually."
        )

    monkeypatch.setattr(geo_module, "_geocode", unavailable)
    response = client.post(
        "/api/location/weather",
        json={"district_lgd": 94, "district": "New Delhi", "state": "Delhi"},
    )
    assert response.status_code == 503
    assert "manually" in response.json()["detail"]
    assert "ml.train" not in response.json()["detail"]


def test_geocoding_ambiguity_requires_manual_weather(client, monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "results": [
                    {"name": "Singapore", "country_code": "SG", "admin1": "", "latitude": 1, "longitude": 1},
                    {"name": "New Delhi", "country_code": "IN", "admin1": "Delhi", "latitude": 28, "longitude": 77},
                    {"name": "New Delhi", "country_code": "IN", "admin1": "Delhi", "latitude": 28.1, "longitude": 77.1},
                ]
            }

    import httpx

    monkeypatch.setattr(httpx, "get", lambda *_args, **_kwargs: FakeResponse())
    with pytest.raises(geo_module.WeatherUnavailableError, match="uniquely"):
        geo_module._geocode("New Delhi", "Delhi")


# --- Fertilizer guidance ---------------------------------------------------


def test_supported_crop_region_and_units_return_cited_rate(client):
    response = fertilizer(client)
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "guidance_available"
    assert body["message_code"] is None
    assert body["crop_key"] == "rice"
    assert body["region"].casefold() == "tamil nadu"
    assert body["rate"]["dose_kg_ha"]
    assert body["rate"]["products"]
    assert body["rate"]["source_ids"]
    assert body["timing"]
    assert body["sources"][body["rate"]["source_ids"][0]]["url"].startswith("https://")
    assert body["disclaimer_code"] == "fert.disclaimer"


def test_unsupported_crop_region_withholds_rate_and_explains_next_step(client):
    body = fertilizer(client, crop="pomegranate", state="Maharashtra").json()
    assert body["status"] == "partial"
    assert body["rate"] is None
    assert "next_step.guidance_unavailable" in step_codes(body)
    assert body["next_steps"][0]["params"]["region"] == "national"


def test_missing_soil_unit_withholds_rate_and_names_the_check(client):
    body = fertilizer(client, soil={"N": 100, "P": 10, "K": 100, "ph": 6.5}).json()
    assert body["rate"] is None
    assert "next_step.soil_unit_missing" in step_codes(body)
    assert body["nutrient_notes"] == []


def test_unsupported_soil_unit_is_not_silently_coerced(client):
    body = fertilizer(
        client,
        soil={"unit": "mg/kg", "N": 100, "P": 10, "K": 100, "ph": 6.5},
    ).json()
    assert body["rate"] is None
    step = next(step for step in body["next_steps"] if step["code"] == "next_step.soil_unit_unsupported")
    assert step["params"] == {"unit": "mg/kg", "supported": "kg/ha"}
    assert body["nutrient_notes"] == []


def test_missing_soil_values_name_exact_nutrients(client):
    body = fertilizer(
        client,
        soil={"unit": "kg/ha", "N": 100, "ph": 6.5},
    ).json()
    assert body["rate"] is None
    step = next(step for step in body["next_steps"] if step["code"] == "next_step.soil_values_missing")
    assert step["params"]["nutrients"] == "P, K"
    assert [note["nutrient"] for note in body["nutrient_notes"]] == ["N"]


def test_missing_ph_and_out_of_range_ph_are_reported(client):
    missing = fertilizer(
        client,
        soil={"unit": "kg/ha", "N": 100, "P": 10, "K": 100},
    ).json()
    assert "next_step.ph_missing" in step_codes(missing)
    assert missing["ph_note"] is None

    acidic = fertilizer(client, soil={"unit": "kg/ha", "N": 100, "P": 10, "K": 100, "ph": 5.1}).json()
    assert acidic["ph_note"]["code"] == "fert.ph_outside_ideal"
    assert acidic["ph_note"]["params"]["ph"] == 5.1
    assert acidic["ph_note"]["source_id"] == "tnau_soil_rating"


def test_missing_crop_and_growth_stage_list_their_own_next_steps(client):
    no_crop = fertilizer(client, crop="   ").json()
    assert no_crop["status"] == "insufficient"
    assert step_codes(no_crop) == ["next_step.crop_missing"]

    no_stage = fertilizer(client, growth_stage="unknown").json()
    assert "next_step.growth_stage_missing" in step_codes(no_stage)


def test_missing_weather_uses_manual_fallback_without_inventing_rain(client):
    body = fertilizer(client, weather={}).json()
    assert body["weather_timing"] is None
    assert "next_step.weather_missing" in step_codes(body)


@pytest.mark.parametrize(
    "rain,code",
    [
        (0.0, "weather.dry_spell"),
        (2.5, "weather.light_rain"),
        (20.0, "weather.moderate_rain"),
        (80.0, "weather.heavy_rain"),
    ],
)
def test_published_weather_rules_select_one_cited_timing_note(client, rain, code):
    body = fertilizer(client, weather={"forecast_max_daily_rain_mm": rain}).json()
    assert body["weather_timing"]["code"] == code
    assert body["weather_timing"]["source_id"] == "tnau_weather"


def test_fertilizer_request_rejects_unsupported_units_and_out_of_range_values(client):
    response = client.post(
        "/api/fertilizer-guidance",
        json={
            "crop": "rice",
            "soil": {"unit": "kg/ha", "ph": 15},
            "unexpected": 1,
        },
    )
    assert response.status_code == 422


def test_low_confidence_prediction_stays_separate_from_farmer_tools(client):
    prediction = client.post(
        "/api/predict",
        json={
            "features": {
                "N": 10000,
                "P": 9500,
                "K": 9800,
                "temperature": 60,
                "humidity": 1,
                "ph": 1,
                "rainfall": 10000,
            },
            "include_stability": False,
        },
    ).json()
    assert prediction["decision_status"] == "abstain"
    assert prediction["recommended_crop"] is None
    assert all(not row["trusted"] for row in prediction["candidates"])

    location = crops(client, 554, "Kharif").json()
    assert location["result_label_code"] == "location.commonly_grown"
    assert location["note_code"] == "location.not_model_prediction"
    assert {"recommended_crop", "probabilities", "reason_codes"}.isdisjoint(location)
