"""AgriSense FastAPI service: read-only inference over saved artifacts."""

from __future__ import annotations

import json
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from ml.config import MODEL_VERSION

from .config import settings
from .inference import ModelNotTrainedError, service
from .market import MarketDataError, fetch_location, market_support
from .schemas import (
    DemoExamplesResponse,
    EvidenceRequest,
    EvidenceResponse,
    FertilizerGuide,
    FertilizerRequest,
    LocationRequest,
    LocationResponse,
    MeasurementCheckRequest,
    MeasurementCheckResponse,
    PredictionRequest,
    PredictionResponse,
    ProfitAdvisorRequest,
    ProfitAdvisorResponse,
    RobustnessRequest,
    RobustnessResponse,
    ScenarioRequest,
    ScenarioResponse,
    TargetSearchRequest,
    TargetSearchResponse,
)

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("agrisense.api")
FIGURES_DIR = Path(__file__).resolve().parents[2] / "reports" / "figures"
ALLOWED_FIGURES = {
    "feature_histograms.png",
    "correlation_heatmap.png",
    "boxplots_by_crop.png",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        service.load()
        logger.info("Model bundle loaded from %s", service.bundle_path)
    except ModelNotTrainedError:
        logger.warning("Model bundle missing; prediction endpoints will return 503")
    yield


app = FastAPI(
    title="AgriSense API",
    description=(
        "Crop suitability classification with model probability, data-support "
        "checks, abstention and bounded robustness experiments. All model "
        "probabilities are model outputs, not field survival probabilities."
    ),
    version=MODEL_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.middleware("http")
async def request_limits_and_logging(request: Request, call_next):
    started = time.perf_counter()
    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > settings.max_request_bytes:
                return JSONResponse(
                    status_code=413,
                    content={"detail": "Request body is too large."},
                )
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length."})
    response = await call_next(request)
    duration_ms = round((time.perf_counter() - started) * 1000, 2)
    logger.info(
        json.dumps(
            {
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": duration_ms,
            }
        )
    )
    return response


@app.exception_handler(ModelNotTrainedError)
async def model_not_trained_handler(request: Request, exc: ModelNotTrainedError):
    logger.error("Model artifact unavailable for %s: %s", request.url.path, exc)
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(ValueError)
async def value_error_handler(request: Request, exc: ValueError):
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(MarketDataError)
async def market_data_error_handler(request: Request, exc: MarketDataError):
    logger.warning("External market data unavailable for %s: %s", request.url.path, exc)
    return JSONResponse(status_code=502, content={"detail": str(exc)})


@app.get("/health", tags=["Operations"])
def health() -> dict[str, Any]:
    loaded = service.is_loaded()
    payload: dict[str, Any] = {
        "status": "ok" if loaded else "model_missing",
        "model_loaded": loaded,
        "model_version": MODEL_VERSION,
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
    }
    if loaded:
        payload["dataset_fingerprint"] = service.metadata()["dataset"]["fingerprint"]["sha256"]
        payload["artifact"] = str(service.bundle_path)
    return payload


@app.get("/api/metadata", tags=["Information"])
def metadata() -> dict[str, Any]:
    return service.metadata()


@app.get("/api/metrics", tags=["Information"])
def metrics() -> dict[str, Any]:
    return service.metrics()


@app.get("/api/feature-importance", tags=["Information"])
def feature_importance() -> dict[str, Any]:
    return service.feature_importance()


@app.get("/api/eda", tags=["Information"])
def eda() -> dict[str, Any]:
    return service.eda()


@app.get("/api/figure/{filename}", tags=["Information"])
def figure(filename: str):
    """Serve only generated EDA figures; no arbitrary filesystem access."""
    if filename not in ALLOWED_FIGURES:
        raise HTTPException(status_code=404, detail="Unknown figure.")
    path = FIGURES_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Figure not generated; run 'python -m ml.train'.")
    return FileResponse(path, media_type="image/png")


@app.post("/api/predict", response_model=PredictionResponse, tags=["Inference"])
def predict(request: PredictionRequest) -> dict[str, Any]:
    return service.predict(
        request.features.model_dump(),
        include_stability=request.include_stability,
        stability_simulations=request.stability_simulations,
    )


@app.post("/api/robustness", response_model=RobustnessResponse, tags=["Robustness"])
def robustness(request: RobustnessRequest) -> dict[str, Any]:
    return service.robustness(
        request.features.model_dump(),
        [setting.model_dump() for setting in request.settings],
        request.n_simulations,
        request.seed,
        request.method,
    )


@app.post("/api/scenarios", response_model=ScenarioResponse, tags=["Robustness"])
def scenarios(request: ScenarioRequest) -> dict[str, Any]:
    return service.scenarios(request.features.model_dump(), request.scenario_keys)


@app.post("/api/target-search", response_model=TargetSearchResponse, tags=["Experiments"])
def target_search(request: TargetSearchRequest) -> dict[str, Any]:
    return service.target_search(
        request.features.model_dump(),
        request.target_crop,
        request.locked_features,
        request.max_evaluations,
        request.seed,
    )


@app.post("/api/evidence", response_model=EvidenceResponse, tags=["Experiments"])
def evidence(request: EvidenceRequest) -> dict[str, Any]:
    return service.evidence(request.features.model_dump(), request.k)


@app.post("/api/measurement-check", response_model=MeasurementCheckResponse, tags=["Experiments"])
def measurement_check(request: MeasurementCheckRequest) -> dict[str, Any]:
    return service.measurement_check(
        request.features.model_dump(),
        [setting.model_dump() for setting in request.ranges],
        request.n_simulations,
        request.seed,
    )


@app.get("/api/demo-examples", response_model=DemoExamplesResponse, tags=["Experiments"])
def demo_examples() -> dict[str, Any]:
    return service.demo_examples()


@app.get("/api/market-support", tags=["Farmer tools"])
def get_market_support() -> dict[str, Any]:
    return market_support()


@app.post("/api/location", response_model=LocationResponse, tags=["Farmer tools"])
def location(request: LocationRequest) -> dict[str, Any]:
    """Resolve a pincode to an editable state and district."""

    return fetch_location(request.pincode)


@app.post("/api/fertilizer-guide", response_model=FertilizerGuide, tags=["Farmer tools"])
def fertilizer_guide(request: FertilizerRequest) -> dict[str, Any]:
    return service.fertilizer_guide(request.features.model_dump(), request.crop)


@app.post("/api/profit-advisor", response_model=ProfitAdvisorResponse, tags=["Farmer tools"])
def profit_advisor(request: ProfitAdvisorRequest) -> dict[str, Any]:
    return service.profit_advisor(
        request.features.model_dump(),
        request.state,
        request.district,
        request.pincode,
        request.yield_qtl_per_acre,
        request.cost_per_acre,
        request.overrides,
    )
