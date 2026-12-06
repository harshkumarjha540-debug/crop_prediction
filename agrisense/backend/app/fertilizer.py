"""Published-guidance fertilizer explanations with explicit units and sources.

This service intentionally does not invent product rates. A nutrient dose is
returned only when the bundled, cited guidance covers the crop, the region and
the soil-test unit the farmer supplied.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
GUIDANCE_PATH = ROOT / "data" / "agronomy" / "fertilizer_guidance.json"

MODEL_CROP_ALIASES = {
    "blackgram": "blackgram",
    "black gram": "blackgram",
    "chickpea": "gram",
    "coffee": "coffee",
    "cotton": "cotton",
    "cowpea": "cowpea",
    "groundnut": "groundnut",
    "jute": "jute",
    "kidneybeans": "kidneybeans",
    "lentil": "lentil",
    "maize": "maize",
    "mango": "mango",
    "mothbeans": "mothbeans",
    "mungbean": "moong",
    "muskmelon": "muskmelon",
    "orange": "orange",
    "papaya": "papaya",
    "peas": "peas",
    "pigeonpeas": "tur",
    "pomegranate": "pomegranate",
    "rice": "rice",
    "ragi": "ragi",
    "finger millet": "ragi",
    "soybean": "soybean",
    "sugarcane": "sugarcane",
    "sunflower": "sunflower",
    "wheat": "wheat",
    "banana": "banana",
    "apple": "apple",
    "grapes": "grapes",
    "watermelon": "watermelon",
    "barley": "barley",
    "sorghum": "jowar",
    "pearl millet": "bajra",
}


def normalize(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value).casefold()).strip()


def crop_key(value: str) -> str:
    text = normalize(value)
    return MODEL_CROP_ALIASES.get(text, text.replace(" ", "_"))


def load_guidance() -> dict[str, Any]:
    try:
        return json.loads(GUIDANCE_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:  # pragma: no cover - bundled file
        raise RuntimeError(
            "Fertilizer guidance data is unavailable. Check data/agronomy/fertilizer_guidance.json."
        ) from exc


def _source_map(guidance: dict[str, Any]) -> dict[str, Any]:
    return {
        key: {
            "title": value["title"],
            "publisher": value["publisher"],
            "url": value["url"],
            "used_for": value.get("used_for", ""),
        }
        for key, value in guidance["sources"].items()
    }


def _rating(value: float, thresholds: dict[str, Any]) -> str:
    if value < float(thresholds["low_below"]):
        return "low"
    if value < float(thresholds["medium_below"]):
        return "medium"
    return "high"


def _region_key(state: str | None) -> tuple[str, bool]:
    if state and normalize(state) == "tamil nadu":
        return "tamil nadu", True
    return "national", bool(state)


def explain_fertilizer(request: dict[str, Any]) -> dict[str, Any]:
    guidance = load_guidance()
    sources = _source_map(guidance)
    soil = request.get("soil") or {}
    weather = request.get("weather") or {}
    key = crop_key(str(request.get("crop") or ""))
    region_key, state_known = _region_key(request.get("state"))
    unit = str(soil.get("unit") or "").strip().lower()
    next_steps: list[dict[str, Any]] = []

    if not key:
        return {
            "status": "insufficient",
            "message_code": "fert.crop_missing",
            "crop_key": None,
            "region": None,
            "nutrient_notes": [],
            "rate": None,
            "timing": [],
            "weather_timing": None,
            "next_steps": [{"code": "next_step.crop_missing"}],
            "sources": sources,
            "disclaimer_code": "fert.disclaimer",
        }

    if not state_known:
        next_steps.append({"code": "next_step.state_missing"})

    ratings: list[dict[str, Any]] = []
    if not unit:
        next_steps.append({"code": "next_step.soil_unit_missing"})
    elif unit != guidance["soil_test"]["supported_unit"]:
        next_steps.append(
            {
                "code": "next_step.soil_unit_unsupported",
                "params": {"unit": unit, "supported": guidance["soil_test"]["supported_unit"]},
            }
        )
    else:
        missing = [nutrient for nutrient in ("N", "P", "K") if soil.get(nutrient) is None]
        if missing:
            next_steps.append(
                {"code": "next_step.soil_values_missing", "params": {"nutrients": ", ".join(missing)}}
            )
        for nutrient in ("N", "P", "K"):
            raw = soil.get(nutrient)
            if raw is None:
                continue
            value = float(raw)
            thresholds = guidance["soil_test"]["rating"][nutrient]
            rating = _rating(value, thresholds)
            fertilizer_key = None
            if rating == "low":
                fertilizer_key = {
                    "N": "urea",
                    "P": "ssp",
                    "K": "mop",
                }[nutrient]
            ratings.append(
                {
                    "nutrient": nutrient,
                    "rating_code": rating,
                    "value": value,
                    "unit": unit,
                    "threshold": float(thresholds["low_below"]),
                    "fertilizer_key": fertilizer_key,
                    "source_id": "tnau_soil_rating",
                    "code": f"fert.rating.{rating}",
                }
            )

    ph = soil.get("ph")
    ph_note = None
    if ph is None:
        next_steps.append({"code": "next_step.ph_missing"})
    else:
        ph_value = float(ph)
        ideal = guidance["soil_test"]["ph_guidance"]
        if ph_value < ideal["ideal_min"] or ph_value > ideal["ideal_max"]:
            ph_note = {
                "code": "fert.ph_outside_ideal",
                "params": {"ph": ph_value, "min": ideal["ideal_min"], "max": ideal["ideal_max"]},
                "source_id": ideal["source"],
            }

    crop_guidance = guidance["crop_guidance"].get(f"{key}|{region_key}")
    if crop_guidance is None:
        next_steps.append(
            {
                "code": "next_step.guidance_unavailable",
                "params": {"crop": key, "region": region_key},
            }
        )

    rate = None
    if (
        crop_guidance is not None
        and unit == guidance["soil_test"]["supported_unit"]
        and all(soil.get(nutrient) is not None for nutrient in ("N", "P", "K"))
    ):
        rate = {
            "dose_kg_ha": crop_guidance["dose_kg_ha"],
            "note_code": "fert.blanket_dose_note",
            "products": [
                {
                    "key": product_key,
                    "nutrient": material["nutrient"],
                    "content_pct": material["content_pct"],
                    "source_id": material["source"],
                }
                for product_key, material in guidance["fertilizer_materials"].items()
            ],
            "source_ids": crop_guidance["source_ids"],
        }
    elif crop_guidance is not None:
        next_steps.append({"code": "next_step.rate_withheld"})

    timing = [
        {"text_code": "fert.timing.item", "params": {"text": item}, "source_id": source_id}
        for item in crop_guidance["timing"]
        for source_id in [crop_guidance["source_ids"][0]]
    ] if crop_guidance else []
    growth_stage = str(request.get("growth_stage") or "").strip().lower()
    if not growth_stage or growth_stage == "unknown":
        next_steps.append({"code": "next_step.growth_stage_missing"})

    weather_timing = None
    rain = weather.get("forecast_max_daily_rain_mm")
    if rain is None:
        next_steps.append({"code": "next_step.weather_missing"})
    else:
        rain_value = float(rain)
        for rule in guidance["weather_rules"]:
            expression = rule["condition"]
            if expression.startswith("forecast_max_daily_rain_mm >= "):
                matched = rain_value >= float(expression.split(">= ")[1])
            elif expression.startswith("10 <= ") and " < 50" in expression:
                matched = 10 <= rain_value < 50
            elif expression.startswith("0 < ") and " < 10" in expression:
                matched = 0 < rain_value < 10
            elif expression.endswith("== 0"):
                matched = rain_value == 0
            else:  # pragma: no cover - data invariant
                matched = False
            if matched:
                weather_timing = {
                    "code": f"weather.{rule['id']}",
                    "params": {"rain_mm": rain_value},
                    "source_id": rule["source"],
                }
                break

    has_ratings = bool(ratings) or ph_note is not None
    status = "guidance_available" if (crop_guidance is not None and (rate or has_ratings)) else "partial"
    if not crop_guidance and not ratings and ph_note is None:
        status = "insufficient"

    return {
        "status": status,
        "message_code": None if status == "guidance_available" else "fert.partial_guidance",
        "crop_key": key,
        "region": crop_guidance["region"] if crop_guidance else region_key,
        "growth_stage": growth_stage or None,
        "nutrient_notes": ratings,
        "ph_note": ph_note,
        "rate": rate,
        "timing": timing,
        "weather_timing": weather_timing,
        "next_steps": next_steps,
        "sources": sources,
        "disclaimer_code": "fert.disclaimer",
    }
