from __future__ import annotations

VALID = {
    "N": 90,
    "P": 42,
    "K": 43,
    "temperature": 20.88,
    "humidity": 82.0,
    "ph": 6.5,
    "rainfall": 202.9,
}


def register(client, name="Test User", email="user@example.com", password="password123"):
    return client.post("/api/auth/register", json={"name": name, "email": email, "password": password})


def login(client, email="user@example.com", password="password123"):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_register_login_me_and_logout_flow(client):
    reg = register(client)
    assert reg.status_code == 200
    body = reg.json()
    assert body["user"]["email"] == "user@example.com"
    assert "password" not in body["user"]

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["authenticated"] is True
    assert me.json()["user"]["email"] == "user@example.com"

    out = client.post("/api/auth/logout")
    assert out.status_code == 200

    me2 = client.get("/api/auth/me")
    assert me2.status_code == 200
    assert me2.json()["authenticated"] is False

    bad = login(client, password="wrongpass")
    assert bad.status_code == 401

    ok = login(client)
    assert ok.status_code == 200
    assert client.get("/api/auth/me").json()["authenticated"] is True


def test_recommendation_saved_to_history_and_isolated_per_user(client):
    # user 1
    r1 = register(client, name="User One", email="one@example.com")
    assert r1.status_code == 200
    pred = client.post("/api/predict", json={"features": VALID, "include_stability": False})
    assert pred.status_code == 200
    payload = pred.json()
    assert payload["record_id"] > 0

    hist1 = client.get("/api/recommendations/history")
    assert hist1.status_code == 200
    items1 = hist1.json()["items"]
    assert len(items1) == 1
    assert items1[0]["inputs"]["N"] == VALID["N"]
    assert items1[0]["predicted_crop"] == payload["recommended_crop"]

    client.post("/api/auth/logout")

    # user 2
    r2 = register(client, name="User Two", email="two@example.com")
    assert r2.status_code == 200
    hist2 = client.get("/api/recommendations/history")
    assert hist2.status_code == 200
    assert hist2.json()["items"] == []

    # user 2 cannot see user 1 records; history endpoint is scoped by session user
    pred2 = client.post("/api/predict", json={"features": {**VALID, "N": 91}, "include_stability": False})
    assert pred2.status_code == 200
    hist2b = client.get("/api/recommendations/history")
    assert len(hist2b.json()["items"]) == 1
    assert hist2b.json()["items"][0]["inputs"]["N"] == 91

    client.post("/api/auth/logout")
    login(client, email="one@example.com")
    hist1b = client.get("/api/recommendations/history")
    assert len(hist1b.json()["items"]) == 1
    assert hist1b.json()["items"][0]["inputs"]["N"] == VALID["N"]
