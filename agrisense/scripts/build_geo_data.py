"""Build compact, offline location and district-crop lookup files.

Inputs are downloaded from two documented public sources:

1. District/season/crop area statistics (DES via UPAG, India Data Portal)
2. India postal pincode -> district LGD mapping (MIT licensed)

The generated JSON files are used by the FastAPI location service. No API key is
required. Re-run this script when refreshing the bundled data.

Usage:
    python scripts/build_geo_data.py
"""

from __future__ import annotations

import json
import re
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
GEO_DIR = ROOT / "data" / "geo"

UPAG_URL = (
    "https://ckandev.indiadataportal.com/dataset/"
    "f2bbc28c-6c7c-462b-9064-ea4c4213d466/resource/"
    "6f70d961-3a4f-4caa-b08f-f72f708791e1/download/"
    "cropwise-area-production-yield-upag.csv"
)
POSTAL_URL = (
    "https://raw.githubusercontent.com/bilal-webdev/india-postal-pincode-dataset/"
    "main/csv/india-postal-lgd-mapping.csv"
)

POSTAL_RAW = GEO_DIR / "india-postal-lgd-mapping.csv"
UPAG_RAW = GEO_DIR / "upag_district_crop_area_raw.csv"
DISTRICT_SUMMARY = GEO_DIR / "district_crop_summary.json"
PLACE_INDEX = GEO_DIR / "place_index.json"

RECENT_YEARS = {"2021-2022", "2022-2023", "2023-2024", "2024-2025"}
SEASONS = ("Kharif", "Rabi", "Summer")
TOP_CROPS_PER_SEASON = 6


def ensure_input(url: str, path: Path) -> None:
    if path.exists() and path.stat().st_size > 0:
        return
    GEO_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {url}")
    urllib.request.urlretrieve(url, path)


def title_case(value: str) -> str:
    return " ".join(word.capitalize() for word in value.strip().split())


def normalize_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value).casefold()).strip()


def state_key(value: str) -> str:
    text = normalize_key(value)
    for prefix in ("nct of ", "state of "):
        if text.startswith(prefix):
            text = text[len(prefix):]
    return text


def postal_codes_by_name(postal: pd.DataFrame) -> dict[tuple[str, str], int]:
    """Map postal (state, district) names to their true district LGD code."""
    result: dict[tuple[str, str], set[int]] = defaultdict(set)
    for state, district, raw_code in zip(postal["state"], postal["district"], postal["district_lgd"]):
        code = pd.to_numeric(raw_code, errors="coerce")
        if pd.isna(code) or int(code) <= 0:
            continue
        key = (state_key(str(state)), normalize_key(str(district)))
        if key[0] and key[1]:
            result[key].add(int(code))
    return {key: min(codes) for key, codes in result.items() if len(codes) == 1}


def build_district_summary(upag: pd.DataFrame, postal: pd.DataFrame) -> dict[str, Any]:
    frame = upag.copy()
    frame["district_code"] = pd.to_numeric(frame["district_code"], errors="coerce")
    frame["area"] = pd.to_numeric(frame["area"], errors="coerce")
    frame = frame[frame["year"].isin(RECENT_YEARS)]
    frame = frame[frame["district_code"].notna()]
    frame = frame[frame["area"].fillna(0) > 0]
    frame = frame[frame["crop_name"].notna()]
    frame = frame[frame["season"].isin(SEASONS)]

    lgd_by_name = postal_codes_by_name(postal)
    grouped: dict[tuple[int, str], dict[str, float]] = defaultdict(dict)
    names: dict[int, tuple[str, str]] = {}
    skipped = 0
    for row in frame.itertuples(index=False):
        name_key = (state_key(str(row.state_name)), normalize_key(str(row.district_name)))
        code = lgd_by_name.get(name_key)
        if code is None:
            skipped += 1
            continue
        names[code] = (title_case(str(row.state_name)), title_case(str(row.district_name)))
        crop = title_case(str(row.crop_name))
        key = (code, str(row.season))
        grouped[key][crop] = grouped[key].get(crop, 0.0) + float(row.area)
    if skipped:
        print(f"Skipped {skipped} UPAG rows without a unique postal district LGD match")

    districts: dict[str, Any] = {}
    for (code, season), crops in grouped.items():
        total = sum(crops.values())
        ranked = sorted(crops.items(), key=lambda item: (-item[1], item[0]))[
            :TOP_CROPS_PER_SEASON
        ]
        state, district = names[code]
        entry = districts.setdefault(
            str(code),
            {"state": state, "district": district, "seasons": {}},
        )
        entry["seasons"][season] = [
            {
                "crop": crop,
                "area_ha_per_year": round(area / len(RECENT_YEARS), 1),
                "share_pct": round(100.0 * area / total, 1),
            }
            for crop, area in ranked
        ]

    return {
        "source": {
            "title": "Crop-wise Area, Production & Yield (UPAG)",
            "publisher": "Directorate of Economics & Statistics, Ministry of Agriculture & Farmers Welfare, Government of India",
            "portal": "India Data Portal",
            "url": UPAG_URL,
            "dataset_page": "https://ckandev.indiadataportal.com/dataset/area-production-yield-apy",
            "license": "Open Data Commons Attribution License",
            "years": sorted(RECENT_YEARS),
            "unit": "hectares",
            "method": (
                "For each district and season, average reported crop area across "
                f"{len(RECENT_YEARS)} recent agricultural years, then keep the "
                f"top {TOP_CROPS_PER_SEASON} crops by average area. These are crops "
                "commonly grown in the district, not a model prediction or a "
                "validated agronomic suitability ranking."
            ),
        },
        "districts": districts,
    }


def build_place_index(postal: pd.DataFrame) -> dict[str, Any]:
    frame = postal.copy()
    for column in ("pincode", "state", "district", "state_lgd", "district_lgd", "blocks"):
        frame[column] = frame[column].fillna("").astype(str).str.strip()
    frame["code"] = pd.to_numeric(frame["district_lgd"], errors="coerce")

    pincodes: dict[str, list[dict[str, Any]]] = defaultdict(list)
    places: dict[tuple[str, int], dict[str, Any]] = {}
    for row in frame.itertuples(index=False):
        if not row.pincode or pd.isna(row.code):
            continue
        code = int(row.code)
        if code == 0:
            continue
        state = title_case(row.state)
        district = title_case(row.district)
        try:
            blocks = json.loads(row.blocks) if row.blocks else []
        except json.JSONDecodeError:
            blocks = []
        block_names = sorted(
            {
                title_case(str(block))
                for block in blocks
                if str(block).strip() and str(block).strip().upper() != "NA"
            }
        )
        record = {
            "state": state,
            "district": district,
            "district_lgd": code,
            "places": block_names[:8],
        }
        bucket = pincodes[row.pincode]
        if record not in bucket:
            bucket.append(record)

        for name in block_names + [district, state]:
            key = (name, code)
            entry = places.setdefault(
                key,
                {
                    "name": name,
                    "state": state,
                    "district": district,
                    "district_lgd": code,
                    "pincodes": [],
                },
            )
            if row.pincode not in entry["pincodes"] and len(entry["pincodes"]) < 6:
                entry["pincodes"].append(row.pincode)

    # Keep every postal place so a valid PIN/place still resolves to its district
    # even when UPAG has no crop-area row for it. The API then reports missing
    # crop data explicitly instead of pretending the location does not exist.
    place_list = list(places.values())
    place_list.sort(key=lambda item: (item["name"].casefold(), item["state"], item["district"]))

    return {
        "source": {
            "title": "India Postal Pincode Dataset",
            "publisher": "Bilal Shaikh",
            "url": "https://github.com/bilal-webdev/india-postal-pincode-dataset",
            "license": "MIT",
            "columns": "pincode, state, district, blocks, state_lgd, district_lgd",
            "method": (
                "Postal pincodes and block names are joined to district crop data "
                "using the Local Government Directory district code. Village/town "
                "matches use postal block names; a village may share a block name "
                "with other villages, so ambiguous matches are shown for confirmation."
            ),
        },
        "pincodes": dict(sorted(pincodes.items())),
        "places": place_list,
    }


def main() -> None:
    ensure_input(POSTAL_URL, POSTAL_RAW)
    ensure_input(UPAG_URL, UPAG_RAW)
    postal = pd.read_csv(POSTAL_RAW, dtype=str)
    upag = pd.read_csv(UPAG_RAW)
    summary = build_district_summary(upag, postal)
    place_index = build_place_index(postal)
    DISTRICT_SUMMARY.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    PLACE_INDEX.write_text(json.dumps(place_index, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {DISTRICT_SUMMARY.relative_to(ROOT)} ({len(summary['districts'])} districts)")
    print(f"Wrote {PLACE_INDEX.relative_to(ROOT)} ({len(place_index['places'])} place records)")


if __name__ == "__main__":
    main()
