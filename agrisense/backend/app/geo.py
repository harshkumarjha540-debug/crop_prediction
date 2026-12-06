"""Offline location lookup and documented district-crop summaries.

The API never passes location-only searches through the trained crop classifier.
Location results are labelled "Commonly grown here" and come from published
district crop-area statistics, joined to postal pincodes by district LGD code.
"""

from __future__ import annotations

import json
import re
import threading
import time
from functools import lru_cache
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
GEO_DIR = ROOT / "data" / "geo"
PLACE_INDEX_PATH = GEO_DIR / "place_index.json"
DISTRICT_SUMMARY_PATH = GEO_DIR / "district_crop_summary.json"

SEASON_ALIASES = {
    "kharif": "Kharif",
    "rabi": "Rabi",
    "summer": "Summer",
    "zaid": "Summer",
}
PINCODE_RE = re.compile(r"^\d{6}$")


class GeoDataUnavailableError(RuntimeError):
    """Raised when bundled lookup files are missing or malformed."""


class WeatherUnavailableError(RuntimeError):
    """Raised when location weather cannot be retrieved or is ambiguous."""


@lru_cache(maxsize=1)
def load_place_index() -> dict[str, Any]:
    try:
        return json.loads(PLACE_INDEX_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise GeoDataUnavailableError(
            "The bundled India location index is unavailable. Re-run scripts/build_geo_data.py."
        ) from exc


@lru_cache(maxsize=1)
def load_district_summary() -> dict[str, Any]:
    try:
        return json.loads(DISTRICT_SUMMARY_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise GeoDataUnavailableError(
            "The bundled district crop summary is unavailable. Re-run scripts/build_geo_data.py."
        ) from exc


def normalize_text(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value).casefold()).strip()


def source_bundle() -> dict[str, dict[str, Any]]:
    places = load_place_index()["source"]
    crops = load_district_summary()["source"]
    weather = {
        "title": "Open-Meteo Forecast API (geocoding + forecast)",
        "publisher": "OpenMeteo GmbH",
        "url": "https://open-meteo.com/en/docs",
        "license": "CC BY 4.0; free non-commercial use, no API key required",
        "note": (
            "Forecast values are shown only for fertilizer application timing. "
            "They are never used as the model's rainfall input, whose time period "
            "is undocumented."
        ),
    }
    return {
        "postal": places,
        "upag_apy": crops,
        "open_meteo": weather,
    }


def _match_from_record(
    record: dict[str, Any], match_type: str, query: str, pincodes: list[str] | None = None
) -> dict[str, Any]:
    code = int(record["district_lgd"])
    summary = load_district_summary()["districts"].get(str(code))
    return {
        "district_lgd": code,
        "district": record["district"],
        "state": record["state"],
        "pincodes": pincodes if pincodes is not None else list(record.get("places") or [])[:6],
        "match_type": match_type,
        "matched_text": query,
        "crop_data_available": summary is not None,
    }


def resolve_location(query: str) -> dict[str, Any]:
    """Resolve a six-digit PIN code or a village/town/district/state name."""
    cleaned = " ".join(str(query).strip().split())
    index = load_place_index()
    sources = source_bundle()

    if PINCODE_RE.fullmatch(cleaned):
        records = index["pincodes"].get(cleaned, [])
        if not records:
            return {
                "status": "not_found",
                "kind": "pincode",
                "query": cleaned,
                "matches": [],
                "message_code": "location.pincode_unknown",
                "sources": sources,
            }
        matches = [
            _match_from_record(record, "pincode", cleaned, [cleaned]) for record in records
        ]
        return {
            "status": "ambiguous" if len(matches) > 1 else "matched",
            "kind": "pincode",
            "query": cleaned,
            "matches": matches,
            "message_code": None if len(matches) == 1 else "location.ambiguous",
            "sources": sources,
        }

    if cleaned.isdigit():
        return {
            "status": "not_found",
            "kind": "pincode",
            "query": cleaned,
            "matches": [],
            "message_code": "location.pincode_unknown",
            "sources": sources,
        }

    target = normalize_text(cleaned)
    if len(target) < 3:
        return {
            "status": "not_found",
            "kind": "place",
            "query": cleaned,
            "matches": [],
            "message_code": "location.query_too_short",
            "sources": sources,
        }

    scored: dict[tuple[str, int, str, str], tuple[int, dict[str, Any]]] = {}
    for place in index["places"]:
        name = normalize_text(place["name"])
        district = normalize_text(place["district"])
        state = normalize_text(place["state"])
        if name == target:
            score = 0 if name == target else 1
        elif name.startswith(target):
            score = 2
        elif target in name:
            score = 3
        elif district == target:
            score = 4
        elif district.startswith(target):
            score = 5
        elif state == target:
            score = 6
        else:
            continue
        key = (place["state"], place["district_lgd"], place["state"], place["name"])
        candidate = _match_from_record(place, "place", cleaned)
        candidate["pincodes"] = (place.get("pincodes") or [])[:6]
        current = scored.get(key)
        if current is None or score < current[0]:
            scored[key] = (score, candidate)

    ranked = sorted(scored.values(), key=lambda item: (item[0], item[1]["state"], item[1]["district"]))
    matches = [item[1] for item in ranked[:12]]
    if not matches:
        return {
            "status": "not_found",
            "kind": "place",
            "query": cleaned,
            "matches": [],
            "message_code": "location.unsupported_region",
            "sources": sources,
        }
    best_score = ranked[0][0]
    return {
        "status": "matched" if len(matches) == 1 and best_score <= 1 else "ambiguous",
        "kind": "place",
        "query": cleaned,
        "matches": matches,
        "message_code": "location.ambiguous" if len(matches) > 1 else None,
        "sources": sources,
    }


CROP_KEYS = {
    "bajra": "bajra",
    "barley": "barley",
    "castorseed": "castorseed",
    "cotton": "cotton",
    "gram": "gram",
    "groundnut": "groundnut",
    "guarseed": "guarseed",
    "jowar": "jowar",
    "jute": "jute",
    "lentil": "lentil",
    "linseed": "linseed",
    "maize": "maize",
    "mesta": "mesta",
    "moong": "moong",
    "nigerseed": "nigerseed",
    "other pulses": "other_pulses",
    "ragi": "ragi",
    "rapeseed mustard": "rapeseed_mustard",
    "rice": "rice",
    "safflower": "safflower",
    "sannhemp": "sannhemp",
    "sesamum": "sesamum",
    "small millets": "small_millets",
    "soybean": "soybean",
    "sugarcane": "sugarcane",
    "sunflower": "sunflower",
    "tobacco": "tobacco",
    "tur": "tur",
    "urad": "urad",
    "wheat": "wheat",
}


def crop_key(name: str) -> str:
    normalized = normalize_text(name)
    return CROP_KEYS.get(normalized, normalized.replace(" ", "_"))


def district_crops(district_lgd: int, season: str) -> dict[str, Any]:
    canonical = SEASON_ALIASES.get(normalize_text(season), None)
    summary = load_district_summary()
    sources = source_bundle()
    district = summary["districts"].get(str(int(district_lgd)))
    if district is None:
        return {
            "status": "unsupported_region",
            "message_code": "location.no_crop_data",
            "district": None,
            "season": canonical,
            "crops": [],
            "sources": sources,
        }
    if canonical is None:
        return {
            "status": "invalid_season",
            "message_code": "location.invalid_season",
            "district": {"district_lgd": int(district_lgd), **district},
            "season": None,
            "crops": [],
            "sources": sources,
        }
    rows = district["seasons"].get(canonical, [])
    return {
        "status": "ready" if rows else "no_data",
        "message_code": None if rows else "location.no_season_data",
        "district": {"district_lgd": int(district_lgd), **district},
        "season": canonical,
        "result_label_code": "location.commonly_grown",
        "crops": [
            {
                "crop_key": crop_key(row["crop"]),
                "crop_name": row["crop"],
                "area_ha_per_year": row["area_ha_per_year"],
                "share_pct": row["share_pct"],
                "reason_code": "location.commonly_grown_reason",
                "params": {
                    "crop": row["crop"],
                    "area_ha": row["area_ha_per_year"],
                    "share_pct": row["share_pct"],
                    "district": district["district"],
                    "season": canonical,
                },
                "source_id": "upag_apy",
            }
            for row in rows
        ],
        "note_code": "location.not_model_prediction",
        "sources": sources,
    }


# Weather responses are cached briefly; forecasts change slowly and the free API
# has rate limits. Tests can clear this cache directly.
_weather_cache: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}
_weather_lock = threading.Lock()
WEATHER_TTL_SECONDS = 30 * 60
GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"


def _state_alias(value: str) -> str:
    text = normalize_text(value)
    for prefix in ("nct of ", "state of "):
        if text.startswith(prefix):
            text = text[len(prefix) :]
    return text


def _geocode(district: str, state: str):
    import httpx

    try:
        response = httpx.get(
            GEOCODE_URL,
            params={
                "name": district,
                "count": 10,
                "language": "en",
                "format": "json",
                "countryCode": "IN",
            },
            timeout=8.0,
        )
        response.raise_for_status()
        results = response.json().get("results") or []
    except Exception as exc:  # noqa: BLE001 - network/DNS/JSON all surface as unavailable
        raise WeatherUnavailableError(
            "Location weather is temporarily unavailable. Enter the weather conditions manually."
        ) from exc

    wanted = _state_alias(state)
    candidates = [
        row
        for row in results
        if str(row.get("country_code", "")).upper() == "IN"
        and (
            _state_alias(str(row.get("admin1", ""))) == wanted
            or normalize_text(str(row.get("name", ""))) == normalize_text(district)
        )
    ]
    if len(candidates) != 1:
        raise WeatherUnavailableError(
            "The weather service could not match this district uniquely. Enter the weather conditions manually."
        )
    return candidates[0]


def weather_for_location(district_lgd: int, state: str, district: str) -> dict[str, Any]:
    """Fetch a short-range forecast for timing context, never for model input."""
    key = (str(district_lgd), normalize_text(district))
    now = time.monotonic()
    with _weather_lock:
        cached = _weather_cache.get(key)
        if cached and now - cached[0] < WEATHER_TTL_SECONDS:
            return cached[1]

    import httpx

    place = _geocode(district, state)
    try:
        response = httpx.get(
            FORECAST_URL,
            params={
                "latitude": place["latitude"],
                "longitude": place["longitude"],
                "current": "temperature_2m,relative_humidity_2m",
                "daily": "precipitation_sum",
                "timezone": "Asia/Kolkata",
                "forecast_days": 3,
            },
            timeout=8.0,
        )
        response.raise_for_status()
        body = response.json()
        daily = body["daily"]
        current = body["current"]
        rain_values = [float(value) for value in daily["precipitation_sum"][:3]]
    except Exception as exc:  # noqa: BLE001
        raise WeatherUnavailableError(
            "Location weather is temporarily unavailable. Enter the weather conditions manually."
        ) from exc

    payload = {
        "status": "available",
        "location": {
            "name": str(place.get("name", district)),
            "admin1": str(place.get("admin1", state)),
            "latitude": float(place["latitude"]),
            "longitude": float(place["longitude"]),
        },
        "observed_at": str(current.get("time", "")),
        "temperature_c": current.get("temperature_2m"),
        "humidity_pct": current.get("relative_humidity_2m"),
        "forecast_max_daily_rain_mm": max(rain_values) if rain_values else None,
        "rain_by_day": [
            {"date": str(date), "rain_mm": value}
            for date, value in zip(daily["time"][:3], rain_values)
        ],
        "source_id": "open_meteo",
        "sources": source_bundle(),
    }
    with _weather_lock:
        _weather_cache[key] = (now, payload)
    return payload


def clear_weather_cache() -> None:
    with _weather_lock:
        _weather_cache.clear()
