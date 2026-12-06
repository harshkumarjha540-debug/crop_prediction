"""Typed Pydantic contracts for the five user-facing analyses and user accounts."""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from ml.config import FEATURES

FEATURE_LITERAL = Literal["N", "P", "K", "temperature", "humidity", "ph", "rainfall"]
STATUS_LITERAL = Literal["recommendation_available", "caution", "abstain"]


class FeatureInput(BaseModel):
    """Seven measurements with physical (not distributional) validation."""

    model_config = ConfigDict(extra="forbid")

    N: float = Field(ge=0, description="Nitrogen on the dataset nutrient scale")
    P: float = Field(ge=0, description="Phosphorus on the dataset nutrient scale")
    K: float = Field(ge=0, description="Potassium on the dataset nutrient scale")
    temperature: float = Field(description="Temperature in °C; negative values are allowed")
    humidity: float = Field(ge=0, le=100, description="Relative humidity in %")
    ph: float = Field(ge=0, le=14, description="Soil pH")
    rainfall: float = Field(ge=0, description="Rainfall in mm")

    @field_validator("*")
    @classmethod
    def finite_values(cls, value: float, info) -> float:
        if not math.isfinite(value):
            raise ValueError(f"{info.field_name} must be a finite numeric value")
        return value


class FeaturesRequest(BaseModel):
    features: FeatureInput

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values[key] for key in FEATURES if key in values}
            if flat:
                remaining = {key: value for key, value in values.items() if key not in flat}
                return {**remaining, "features": flat}
        return values


class PredictionRequest(FeaturesRequest):
    include_stability: bool = Field(
        default=True, description="Run the bounded perturbation test used by the decision gate"
    )
    stability_simulations: int = Field(default=32, ge=1, le=200)


class Candidate(BaseModel):
    crop: str
    probability: float
    rank: int
    trusted: bool
    display_note: str | None = None


class PredictionResponse(BaseModel):
    decision_status: STATUS_LITERAL
    recommended_crop: str | None
    candidates: list[Candidate]
    probabilities: dict[str, float]
    top_two_margin: float
    data_support: dict[str, Any]
    stability: dict[str, Any] | None
    warnings: list[str]
    reason_codes: list[str]
    model_version: str
    record_id: int | None = None
    created_at: datetime | None = None


class LocalChange(BaseModel):
    direction: Literal["increase", "decrease"]
    applied_change: str
    new_value: float
    predicted_crop: str
    top_crop_probability: float
    probability_change: float
    supported: bool


class LocalFeatureEffect(BaseModel):
    feature: FEATURE_LITERAL
    label: str
    unit: str
    base_value: float
    changes: list[LocalChange]
    max_abs_probability_change: float
    switches_crop: bool


class LocalExplanationResponse(BaseModel):
    base_crop: str
    base_probability: float
    method: str
    note: str
    rows: list[LocalFeatureEffect]


class RobustnessSuiteRequest(FeaturesRequest):
    n_simulations: int = Field(default=300, ge=1, le=2000)
    seed: int = Field(default=42, ge=0)
    method: Literal["independent", "neighborhood"] = "independent"


class RobustnessSuiteResponse(BaseModel):
    base: dict[str, Any]
    simulations: dict[str, Any]
    boundaries: list[dict[str, Any]]
    validation: list[dict[str, Any]]
    thresholds: dict[str, Any]
    disclaimer: str


class LocationSearchRequest(BaseModel):
    """A village, town, district, state, or six-digit Indian PIN code."""

    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=80, description="Place name or six-digit PIN code")


class DistrictCropsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    district_lgd: int = Field(gt=0, description="Local Government Directory district code")
    season: str = Field(min_length=2, max_length=20, description="Kharif, Rabi or Summer")


class WeatherRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    district_lgd: int = Field(gt=0)
    district: str = Field(min_length=1, max_length=80)
    state: str = Field(min_length=1, max_length=80)


def _optional_finite(value: Any) -> float | None:
    if value is None or value == "":
        return None
    number = float(value)
    if not math.isfinite(number):
        raise ValueError("value must be finite")
    return number


class SoilTestInput(BaseModel):
    """Soil-test values with an explicit laboratory unit.

    AgriSense model N/P/K use a dataset-specific scale and are never treated as
    soil-test kg/ha or mg/kg values here.
    """

    model_config = ConfigDict(extra="forbid")

    unit: str | None = Field(default=None, max_length=20)
    N: float | None = None
    P: float | None = None
    K: float | None = None
    ph: float | None = Field(default=None, ge=0, le=14)

    @field_validator("N", "P", "K", "ph", mode="before")
    @classmethod
    def coerce_optional(cls, value: Any) -> float | None:
        return _optional_finite(value)


class WeatherInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    temperature_c: float | None = None
    humidity_pct: float | None = Field(default=None, ge=0, le=100)
    forecast_max_daily_rain_mm: float | None = Field(default=None, ge=0)

    @field_validator("temperature_c", "humidity_pct", "forecast_max_daily_rain_mm", mode="before")
    @classmethod
    def coerce_optional(cls, value: Any) -> float | None:
        return _optional_finite(value)


class FertilizerGuidanceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    crop: str = Field(min_length=1, max_length=80)
    state: str | None = Field(default=None, max_length=80)
    district: str | None = Field(default=None, max_length=80)
    growth_stage: str | None = Field(default=None, max_length=40)
    soil: SoilTestInput = Field(default_factory=SoilTestInput)
    weather: WeatherInput = Field(default_factory=WeatherInput)


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = " ".join(value.split())
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 characters.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        return str(value).strip().lower()


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    created_at: datetime


class AuthResponse(BaseModel):
    user: UserResponse


class RecommendationHistoryItem(BaseModel):
    id: int
    created_at: datetime
    inputs: FeatureInput
    predicted_crop: str | None
    decision_status: STATUS_LITERAL
    top_probability: float | None


class RecommendationHistoryResponse(BaseModel):
    items: list[RecommendationHistoryItem]
