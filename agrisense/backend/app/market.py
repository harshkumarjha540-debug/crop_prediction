"""Live Indian mandi prices and pincode location lookup.

The keyless Mandi Price API mirrors the government data.gov.in / AGMARKNET daily
price dataset for five states. Every price is labelled with its arrival date so
the UI can show staleness instead of implying that a quote is from today.
"""

from __future__ import annotations

import os
import time
from datetime import date, datetime
from typing import Any
from urllib.parse import urlencode

import httpx
import numpy as np

PRICE_BASE = os.getenv("AGRISENSE_MARKET_API_BASE", "https://mandi-api.onrender.com/v1").rstrip("/")
LOCATION_BASE = os.getenv("AGRISENSE_LOCATION_API_BASE", "https://api.postalpincode.in/pincode").rstrip("/")
SUPPORTED_STATES = (
    "Maharashtra",
    "Uttar Pradesh",
    "Punjab",
    "Madhya Pradesh",
    "Karnataka",
)
CACHE_TTL_SECONDS = float(os.getenv("AGRISENSE_MARKET_CACHE_SECONDS", "1800"))
STALE_AFTER_DAYS = 14

PRICE_SOURCE_NAME = "Mandi Price API (data.gov.in / AGMARKNET mirror)"

# Dataset class names are snake_case; mandi commodity names are not.
COMMODITY_ALIASES: dict[str, tuple[str, ...]] = {
    "apple": ("Apple",),
    "banana": ("Banana",),
    "blackgram": ("Black Gram(Urd Beans)(Whole)",),
    "chickpea": ("Bengal Gram(Gram)(Whole)",),
    "coconut": ("Coconut", "Tender Coconut"),
    "coffee": ("Coffee",),
    "cotton": ("Cotton",),
    "grapes": ("Grapes",),
    "jute": ("Jute",),
    "kidneybeans": (),
    "lentil": ("Lentil(Masur)(Whole)",),
    "maize": ("Maize",),
    "mango": ("Mango",),
    "mothbeans": (),
    "mungbean": ("Green Gram(Moong)(Whole)",),
    "muskmelon": ("Karbuja(Musk Melon)", "Muskmelon"),
    "orange": ("Orange",),
    "papaya": ("Papaya",),
    "pigeonpeas": ("Red gram/Arhar/Tur(whole)",),
    "pomegranate": ("Pomegranate",),
    "rice": ("Rice", "Paddy(Common)"),
    "watermelon": ("Water Melon",),
}

_cache: dict[str, tuple[float, Any]] = {}


class MarketDataError(RuntimeError):
    """Raised when a live external data source cannot be used."""


def market_support() -> dict[str, Any]:
    """Describe the live data coverage without implying measured demand."""

    return {
        "supported_states": list(SUPPORTED_STATES),
        "source": PRICE_SOURCE_NAME,
        "url": PRICE_BASE,
        "unit": "INR per quintal (wholesale modal price)",
        "note": (
            "Live modal price and the number of quoting markets are a market signal, "
            "not measured crop demand, farm-gate price, arrival quantity or a forecast."
        ),
        "location_source": "India Post pincode API (api.postalpincode.in)",
    }


def _get_json(url: str, params: dict[str, str] | None = None) -> Any:
    query = params or {}
    key = f"{url}?{urlencode(sorted(query.items()))}"
    now = time.monotonic()
    cached = _cache.get(key)
    if cached is not None and now - cached[0] < CACHE_TTL_SECONDS:
        return cached[1]

    try:
        response = httpx.get(
            url,
            params=query,
            timeout=httpx.Timeout(10.0, connect=5.0),
            headers={"Accept": "application/json"},
        )
        response.raise_for_status()
        payload = response.json()
    except httpx.HTTPError as exc:
        raise MarketDataError(f"Live market service is unreachable: {exc}") from exc
    except ValueError as exc:
        raise MarketDataError("Live market service returned invalid JSON.") from exc

    if isinstance(payload, dict) and payload.get("success") is False:
        error = payload.get("error") or {}
        message = error.get("message") if isinstance(error, dict) else None
        raise MarketDataError(str(message or "Live market service rejected the request."))

    _cache[key] = (now, payload)
    return payload


def fetch_location(pincode: str) -> dict[str, Any]:
    """Resolve a six-digit Indian pincode to state and district."""

    digits = "".join(character for character in str(pincode) if character.isdigit())
    if len(digits) != 6:
        raise MarketDataError("Enter a valid six-digit pincode.")

    payload = _get_json(f"{LOCATION_BASE}/{digits}")
    if not isinstance(payload, list) or not payload:
        raise MarketDataError("Location service returned no result for this pincode.")
    first = payload[0]
    if first.get("Status") != "Success":
        raise MarketDataError("This pincode was not found in the location service.")

    offices = first.get("PostOffice") or []
    office = next(
        (item for item in offices if item.get("State") and item.get("District")),
        None,
    )
    if office is None:
        raise MarketDataError("The location service did not provide a state and district.")

    return {
        "pincode": digits,
        "state": str(office["State"]).strip(),
        "district": str(office["District"]).strip(),
        "source": "India Post pincode API (api.postalpincode.in)",
        "note": "Postal district is an approximation of your farming location; edit it if needed.",
    }


def _rows(payload: Any) -> list[dict[str, Any]]:
    if not isinstance(payload, dict):
        return []
    return [row for row in (payload.get("data") or []) if isinstance(row, dict)]


def _parse_date(value: Any) -> date | None:
    text = str(value or "").strip()
    for pattern in ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(text, pattern).date()
        except ValueError:
            continue
    return None


def _district_matches(row: dict[str, Any], district: str | None) -> bool:
    if not district:
        return False
    return str(row.get("district") or "").strip().lower() == district.strip().lower()


def _summarize(rows: list[dict[str, Any]], used_district: bool) -> dict[str, Any]:
    prices: list[float] = []
    dates: list[date] = []
    markets: set[str] = set()
    for row in rows:
        try:
            price = float(str(row.get("modal_price")).replace(",", "").strip())
        except (TypeError, ValueError):
            continue
        if price <= 0:
            continue
        prices.append(price)
        parsed = _parse_date(row.get("arrival_date"))
        if parsed is not None:
            dates.append(parsed)
        market = str(row.get("market") or "").strip()
        if market:
            markets.add(market)

    if not prices:
        return {
            "modal_price_inr_per_quintal": None,
            "price_date": None,
            "age_days": None,
            "market_count": 0,
            "sample_count": 0,
            "district_filter_applied": used_district,
        }

    latest = max(dates) if dates else None
    return {
        "modal_price_inr_per_quintal": round(float(np.median(prices)), 2),
        "price_date": latest.isoformat() if latest else None,
        "age_days": (date.today() - latest).days if latest else None,
        "market_count": len(markets),
        "sample_count": len(prices),
        "district_filter_applied": used_district,
    }


def fetch_prices(
    state: str,
    district: str | None,
    crops: list[str],
) -> dict[str, Any]:
    """Fetch median latest modal prices for the requested dataset crops."""

    clean_state = str(state).strip()
    if clean_state not in SUPPORTED_STATES:
        raise MarketDataError(
            "Live mandi prices currently cover: " + ", ".join(SUPPORTED_STATES) + "."
        )
    if not crops:
        raise MarketDataError("Select at least one crop to look up prices.")

    state_payload = _get_json(f"{PRICE_BASE}/prices", {"state": clean_state})
    state_rows = _rows(state_payload)
    if not state_rows:
        raise MarketDataError("Live market service returned no price rows for this state.")

    prices: dict[str, dict[str, Any] | None] = {}
    for crop in crops:
        aliases = tuple(
            alias.lower() for alias in COMMODITY_ALIASES.get(str(crop).lower(), ())
        )
        matched = [
            row for row in state_rows
            if str(row.get("commodity") or "").strip().lower() in aliases
        ]
        local = [row for row in matched if _district_matches(row, district)]
        if local:
            prices[crop] = _summarize(local, True)
            continue
        if matched:
            prices[crop] = _summarize(matched, False)
            continue

        # A state-wide response is capped by the upstream service; query the
        # specific commodity so less common crops are still covered.
        extra: list[dict[str, Any]] = []
        for alias in COMMODITY_ALIASES.get(str(crop).lower(), ()):
            payload = _get_json(
                f"{PRICE_BASE}/prices",
                {"state": clean_state, "commodity": alias},
            )
            extra.extend(_rows(payload))
        local = [row for row in extra if _district_matches(row, district)]
        prices[crop] = _summarize(local if local else extra, bool(local))

    unpriced = [crop for crop, info in prices.items() if info is None or info["modal_price_inr_per_quintal"] is None]
    meta = state_payload.get("meta") if isinstance(state_payload, dict) else {}
    stale_notice = None
    ages = [
        info["age_days"] for info in prices.values()
        if info and info.get("age_days") is not None
    ]
    if ages and max(ages) > STALE_AFTER_DAYS:
        stale_notice = (
            f"Some quotes are {max(ages)} days old. Confirm the current mandi rate "
            "before making a planting or selling decision."
        )

    return {
        "prices": prices,
        "source": {
            "name": PRICE_SOURCE_NAME,
            "url": PRICE_BASE,
            "supported_states": list(SUPPORTED_STATES),
            "state": clean_state,
            "district_requested": district,
            "latest_fetched_at": meta.get("latest_fetched_at") if isinstance(meta, dict) else None,
            "unpriced_crops": unpriced,
            "stale_notice": stale_notice,
            "unit": "INR per quintal (wholesale modal price)",
        },
    }
