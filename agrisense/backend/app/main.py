"""AgriSense FastAPI service: read-only inference over saved artifacts."""

from __future__ import annotations

import json
import logging
import os
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from starlette.middleware.sessions import SessionMiddleware

from ml.config import MODEL_VERSION

from .auth import (
    authenticate_user,
    clear_session,
    get_current_user,
    get_optional_user,
    get_user_by_email,
    hash_password,
    set_session_user,
)
from .config import settings
from .db import Base, get_db
from . import db as db_module
from .db_models import Recommendation, User
from .fertilizer import explain_fertilizer
from .geo import (
    GeoDataUnavailableError,
    WeatherUnavailableError,
    district_crops,
    resolve_location,
    weather_for_location,
)
from .inference import ModelNotTrainedError, service
from .schemas import (
    AuthResponse,
    DistrictCropsRequest,
    FertilizerGuidanceRequest,
    FeaturesRequest,
    LocalExplanationResponse,
    LocationSearchRequest,
    LoginRequest,
    PredictionRequest,
    PredictionResponse,
    RecommendationHistoryResponse,
    RegisterRequest,
    RobustnessSuiteRequest,
    RobustnessSuiteResponse,
    UserResponse,
    WeatherRequest,
)

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("agrisense.api")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        Base.metadata.create_all(bind=db_module.engine)
        logger.info("Database tables verified")
    except SQLAlchemyError as exc:
        logger.error("Database initialization failed: %s", exc)
    try:
        service.load()
        logger.info("Model bundle loaded from %s", service.bundle_path)
    except ModelNotTrainedError:
        logger.warning("Model bundle missing; prediction endpoints will return 503")
    yield


app = FastAPI(
    title="AgriSense API",
    description=(
        "Crop classification with validation-selected decision gates, global "
        "feature importance, one-row model sensitivity and bounded robustness "
        "checks. Model probabilities are not field survival probabilities."
    ),
    version=MODEL_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    SessionMiddleware,
    secret_key=settings.session_secret,
    same_site="lax",
    https_only=settings.environment.lower() == "production",
    session_cookie="agrisense_session",
    max_age=60 * 60 * 24 * 7,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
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
    logger.info(
        json.dumps(
            {
                "method": request.method,
                "path": request.url.path,
                "status": response.status_code,
                "duration_ms": round((time.perf_counter() - started) * 1000, 2),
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


@app.exception_handler(GeoDataUnavailableError)
async def geo_data_error_handler(request: Request, exc: GeoDataUnavailableError):
    logger.error("Location data unavailable for %s: %s", request.url.path, exc)
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(WeatherUnavailableError)
async def weather_error_handler(request: Request, exc: WeatherUnavailableError):
    logger.warning("Weather lookup failed for %s: %s", request.url.path, exc)
    return JSONResponse(status_code=503, content={"detail": str(exc)})


@app.exception_handler(SQLAlchemyError)
async def db_error_handler(request: Request, exc: SQLAlchemyError):
    logger.error("Database error for %s: %s", request.url.path, exc)
    return JSONResponse(status_code=503, content={"detail": "Database is unavailable. Check MySQL configuration."})


def user_response(user: User) -> UserResponse:
    return UserResponse(id=user.id, name=user.name, email=user.email, created_at=user.created_at)


def recommendation_item(row: Recommendation) -> dict[str, Any]:
    return {
        "id": row.id,
        "created_at": row.created_at,
        "inputs": {
            "N": row.n,
            "P": row.p,
            "K": row.k,
            "temperature": row.temperature,
            "humidity": row.humidity,
            "ph": row.ph,
            "rainfall": row.rainfall,
        },
        "predicted_crop": row.predicted_crop,
        "decision_status": row.decision_status,
        "top_probability": row.top_probability,
    }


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


@app.post("/api/auth/register", response_model=AuthResponse, tags=["Auth"])
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    if get_user_by_email(db, payload.email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="An account with this email already exists.")

    user = User(name=payload.name, email=payload.email, password_hash=hash_password(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    set_session_user(request, user)
    return {"user": user_response(user)}


@app.post("/api/auth/login", response_model=AuthResponse, tags=["Auth"])
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    user = authenticate_user(db, payload.email, payload.password)
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password.")
    set_session_user(request, user)
    return {"user": user_response(user)}


@app.post("/api/auth/logout", tags=["Auth"])
def logout(request: Request) -> dict[str, bool]:
    clear_session(request)
    return {"ok": True}


@app.get("/api/auth/me", tags=["Auth"])
def me(user: User | None = Depends(get_optional_user), db: Session = Depends(get_db)) -> dict[str, Any]:
    if user is None:
        return {"authenticated": False, "user": None, "latest_recommendation": None}

    latest = db.execute(
        select(Recommendation)
        .where(Recommendation.user_id == user.id)
        .order_by(Recommendation.created_at.desc(), Recommendation.id.desc())
        .limit(1)
    ).scalar_one_or_none()

    return {
        "authenticated": True,
        "user": user_response(user),
        "latest_recommendation": recommendation_item(latest) if latest else None,
    }


@app.get("/api/recommendations/history", response_model=RecommendationHistoryResponse, tags=["Classifier"])
def recommendation_history(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> dict[str, Any]:
    rows = db.execute(
        select(Recommendation)
        .where(Recommendation.user_id == current_user.id)
        .order_by(Recommendation.created_at.desc(), Recommendation.id.desc())
    ).scalars().all()
    return {"items": [recommendation_item(row) for row in rows]}


@app.get("/api/metadata", tags=["Information"])
def metadata() -> dict[str, Any]:
    return service.metadata()


@app.get("/api/metrics", tags=["Information"])
def metrics() -> dict[str, Any]:
    return service.metrics()


@app.get("/api/feature-importance", tags=["Explanation"])
def feature_importance() -> dict[str, Any]:
    return service.feature_importance()


@app.post("/api/predict", response_model=PredictionResponse, tags=["Classifier"])
def predict(
    request: PredictionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    prediction = service.predict(
        request.features.model_dump(),
        include_stability=request.include_stability,
        stability_simulations=request.stability_simulations,
    )

    features = request.features.model_dump()
    top_probability = None
    candidates = prediction.get("candidates") or []
    if candidates:
        top_probability = float(candidates[0].get("probability", 0.0))

    record = Recommendation(
        user_id=current_user.id,
        n=float(features["N"]),
        p=float(features["P"]),
        k=float(features["K"]),
        temperature=float(features["temperature"]),
        humidity=float(features["humidity"]),
        ph=float(features["ph"]),
        rainfall=float(features["rainfall"]),
        predicted_crop=prediction.get("recommended_crop"),
        decision_status=str(prediction.get("decision_status", "abstain")),
        top_probability=top_probability,
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    prediction["record_id"] = record.id
    prediction["created_at"] = record.created_at.isoformat()
    return prediction


@app.post("/api/local-explanation", response_model=LocalExplanationResponse, tags=["Explanation"])
def local_explanation(request: FeaturesRequest) -> dict[str, Any]:
    return service.local_explanation(request.features.model_dump())


@app.post("/api/robustness-suite", response_model=RobustnessSuiteResponse, tags=["Robustness"])
def robustness_suite(request: RobustnessSuiteRequest) -> dict[str, Any]:
    return service.robustness_suite(
        request.features.model_dump(),
        request.n_simulations,
        request.seed,
        request.method,
    )


@app.post("/api/location/search", tags=["Farmer tools"])
def location_search(request: LocationSearchRequest) -> dict[str, Any]:
    """Resolve a PIN code or place name to district/state candidates."""
    return resolve_location(request.query)


@app.post("/api/location/crops", tags=["Farmer tools"])
def location_crops(request: DistrictCropsRequest) -> dict[str, Any]:
    """Return crops commonly grown in a district and season from published area data."""
    return district_crops(request.district_lgd, request.season)


@app.post("/api/location/weather", tags=["Farmer tools"])
def location_weather(request: WeatherRequest) -> dict[str, Any]:
    """Forecast context for fertilizer timing; never used as classifier rainfall."""
    return weather_for_location(request.district_lgd, request.state, request.district)


@app.post("/api/fertilizer-guidance", tags=["Farmer tools"])
def fertilizer_guidance(request: FertilizerGuidanceRequest) -> dict[str, Any]:
    return explain_fertilizer(request.model_dump())


# --- Optional single-origin frontend -----------------------------------------
# In production a built React bundle is copied to $AGRISENSE_FRONTEND_DIR so one
# service serves both the SPA and the API. Local development leaves this unset,
# and the separate Vite dev server keeps working unchanged.
_frontend_dir = os.environ.get("AGRISENSE_FRONTEND_DIR", "")
if _frontend_dir and os.path.isdir(_frontend_dir):
    _assets_dir = os.path.join(_frontend_dir, "assets")
    if os.path.isdir(_assets_dir):
        app.mount("/assets", StaticFiles(directory=_assets_dir), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_frontend(full_path: str) -> FileResponse:
        # Keep API, docs and health 404s instead of returning the SPA shell.
        if full_path.startswith(("api/", "docs", "openapi.json", "health")):
            raise HTTPException(status_code=404)
        candidate = os.path.join(_frontend_dir, full_path)
        if full_path and os.path.isfile(candidate):
            return FileResponse(candidate)
        return FileResponse(os.path.join(_frontend_dir, "index.html"))

