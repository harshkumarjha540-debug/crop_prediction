"""Typed Pydantic request and response models shared with the frontend."""

from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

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


class PredictionRequest(BaseModel):
    features: FeatureInput
    include_stability: bool = Field(
        default=True, description="Run small bounded perturbation test for the decision gate"
    )
    stability_simulations: int = Field(default=32, ge=1, le=200)

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values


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


class PerturbationSetting(BaseModel):
    feature: FEATURE_LITERAL
    delta: float = Field(gt=0, le=1000, description="Perturbation magnitude")
    mode: Literal["relative", "absolute"] = "relative"

    @field_validator("delta")
    @classmethod
    def finite_delta(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("delta must be finite")
        return value


class RobustnessRequest(BaseModel):
    features: FeatureInput
    settings: list[PerturbationSetting] = Field(default_factory=list, max_length=21)
    n_simulations: int = Field(default=500, ge=1, le=2000)
    seed: int = Field(default=42, ge=0)
    method: Literal["independent", "neighborhood"] = "independent"

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values


class RobustnessResponse(BaseModel):
    method: str
    n_simulations: int
    seed: int
    settings_applied: list[dict[str, Any]]
    result: dict[str, Any]
    disclaimer: str


class ScenarioRequest(BaseModel):
    features: FeatureInput
    scenario_keys: list[str] | None = None

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values


class ScenarioResponse(BaseModel):
    scenarios: list[dict[str, Any]]
    disclaimer: str


class TargetSearchRequest(BaseModel):
    features: FeatureInput
    target_crop: str = Field(min_length=1, description="Crop the user wants the model to predict")
    locked_features: list[FEATURE_LITERAL] = Field(default_factory=list)
    max_evaluations: int = Field(default=120, ge=1, le=300)
    seed: int = Field(default=42, ge=0)

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values

    @model_validator(mode="after")
    def unique_locks(self) -> "TargetSearchRequest":
        if len(set(self.locked_features)) != len(self.locked_features):
            raise ValueError("locked_features must not contain duplicates")
        return self


class ChangeItem(BaseModel):
    feature: FEATURE_LITERAL
    original: float
    proposed: float
    delta: float
    scaled_delta: float


class TargetSearchResponse(BaseModel):
    status: Literal["found", "no_supported_result"]
    target_crop: str
    original: dict[str, float]
    proposed: dict[str, float] | None
    change: dict[str, Any] | None
    search: dict[str, Any]
    best_attempt: dict[str, Any] | None
    prediction: PredictionResponse | None
    explanation: str
    disclaimer: str


class EvidenceRequest(BaseModel):
    features: FeatureInput
    k: int = Field(default=5, ge=1, le=10)

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values


class EvidenceResponse(BaseModel):
    base_top_crop: str
    base_top_probability: float
    examples: list[dict[str, Any]]
    label_counts: list[dict[str, Any]]
    neighbor_agreement: float
    mixed_labels: bool
    support: dict[str, Any]
    explanation: str
    distinction: str
    dataset_source: dict[str, Any]


class MeasurementRange(BaseModel):
    feature: FEATURE_LITERAL
    lower: float
    upper: float

    @field_validator("lower", "upper")
    @classmethod
    def finite_bounds(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Uncertainty bounds must be finite")
        return value

    @model_validator(mode="after")
    def ordered_bounds(self) -> "MeasurementRange":
        if self.lower > self.upper:
            raise ValueError("lower uncertainty bound must not exceed upper bound")
        return self


class MeasurementCheckRequest(BaseModel):
    features: FeatureInput
    ranges: list[MeasurementRange] = Field(default_factory=list, min_length=1, max_length=7)
    n_simulations: int = Field(default=120, ge=1, le=500)
    seed: int = Field(default=42, ge=0)

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values

    @model_validator(mode="after")
    def unique_features(self) -> "MeasurementCheckRequest":
        names = [setting.feature for setting in self.ranges]
        if len(set(names)) != len(names):
            raise ValueError("Each measurement may have only one uncertainty range")
        return self


class MeasurementCheckResponse(BaseModel):
    base_crop: str
    base_probability: float
    effects: list[dict[str, Any]]
    total_evaluated_samples: int
    explanation: str
    disclaimer: str
    settings: dict[str, Any]


class DemoExample(BaseModel):
    key: str
    title: str
    prompt: str
    tooltip: str
    features: dict[str, float]
    training_row_index: int
    source_partition: str


class DemoExamplesResponse(BaseModel):
    examples: list[DemoExample]
    dataset_source: dict[str, Any]
    note: str


class LocationRequest(BaseModel):
    pincode: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


class LocationResponse(BaseModel):
    pincode: str
    state: str
    district: str
    source: str
    note: str


class CropAssumption(BaseModel):
    yield_qtl_per_acre: float = Field(gt=0, le=1000, description="Farmer's expected yield")
    cost_per_acre: float = Field(ge=0, le=10_000_000, description="Farmer's expected cost")


class ProfitAdvisorRequest(BaseModel):
    features: FeatureInput
    state: str = Field(min_length=2, description="State for the live mandi price lookup")
    district: str | None = Field(default=None, description="Postal district, optional")
    pincode: str | None = Field(default=None, description="Optional source pincode for location")
    yield_qtl_per_acre: float = Field(gt=0, le=1000)
    cost_per_acre: float = Field(ge=0, le=10_000_000)
    overrides: dict[str, CropAssumption] = Field(default_factory=dict)

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values


class FertilizerRequest(BaseModel):
    features: FeatureInput
    crop: str = Field(min_length=1, description="Dataset crop class for the nutrient comparison")

    @model_validator(mode="before")
    @classmethod
    def allow_flat_features(cls, values: Any) -> Any:
        if isinstance(values, dict) and "features" not in values:
            flat = {key: values.pop(key) for key in FEATURES if key in values}
            if flat:
                values["features"] = flat
        return values


class NutrientComparison(BaseModel):
    nutrient: str
    label: str
    value: float
    crop_median: float
    crop_p25: float
    crop_p75: float
    percentile: float
    status: str
    interpretation: str


class FertilizerGuide(BaseModel):
    crop: str
    source_crop_rows: int
    nutrients: list[NutrientComparison]
    emphasis: str
    headline: str
    advice: list[str]
    caveats: list[str]
    disclaimer: str
    dataset_source: dict[str, Any] | None = None


class MarketPrice(BaseModel):
    modal_price_inr_per_quintal: float | None
    price_date: str | None
    age_days: int | None
    market_count: int
    sample_count: int
    district_filter_applied: bool


class ProfitCandidate(BaseModel):
    crop: str
    rank: int
    model_probability: float
    market_price: MarketPrice | None
    yield_qtl_per_acre: float
    cost_per_acre: float
    gross_income_inr: float | None
    gross_margin_inr: float | None
    model_weighted_margin_inr: float | None
    fertilizer_emphasis: str
    note: str | None = None


class ProfitAdvisorResponse(BaseModel):
    location: dict[str, Any]
    model_status: str
    recommended: ProfitCandidate | None
    candidates: list[ProfitCandidate]
    fertilizer_guide: FertilizerGuide | None
    price_source: dict[str, Any]
    explanation: str
    disclaimer: str
