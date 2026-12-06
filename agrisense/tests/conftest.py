"""Make project modules importable and provide isolated DB/auth test setup."""

from __future__ import annotations

import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ.setdefault("AGRISENSE_DATABASE_URL", "sqlite+pysqlite:///:memory:")
os.environ.setdefault("AGRISENSE_SESSION_SECRET", "test-session-secret")
os.environ.setdefault("AGRISENSE_ENVIRONMENT", "test")

from backend.app import db as app_db  # noqa: E402
from backend.app.config import settings  # noqa: E402
from backend.app.main import app  # noqa: E402


@pytest.fixture()
def db_session(monkeypatch):
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    TestingSessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)
    monkeypatch.setattr(app_db, "engine", engine)
    monkeypatch.setattr(app_db, "SessionLocal", TestingSessionLocal)
    monkeypatch.setattr(settings, "database_url", "sqlite+pysqlite:///:memory:")
    app_db.Base.metadata.create_all(bind=engine)
    try:
        yield TestingSessionLocal
    finally:
        app_db.Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session):
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def auth_client(client):
    payload = {"name": "Test User", "email": "user@example.com", "password": "password123"}
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 200, response.text
    return client
