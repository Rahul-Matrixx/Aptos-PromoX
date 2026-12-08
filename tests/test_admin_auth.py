import secrets

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.db import Base


@pytest.fixture
def client(monkeypatch):
    api_key = secrets.token_urlsafe(32)
    test_engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(test_engine)
    factory = sessionmaker(bind=test_engine, expire_on_commit=False)
    monkeypatch.setattr(main, "engine", test_engine)
    monkeypatch.setattr(main, "SessionLocal", factory)
    monkeypatch.setattr(main, "PROMOTION_ADMIN_API_KEY", api_key)

    def get_db():
        session = factory()
        try:
            yield session
        finally:
            session.close()

    main.app.dependency_overrides[main.get_db] = get_db
    main._snapshot_cache = (0, main.compile_rules([]))
    main._snapshot_checked_at = 0
    try:
        with TestClient(main.app) as test_client:
            yield test_client, api_key
    finally:
        main.app.dependency_overrides.clear()
        test_engine.dispose()


def promotion():
    return {"id": "AUTH", "name": "Auth test", "promotion_type": "item_percentage",
            "discount": {"percent": 10}}


def test_management_mutations_require_correct_api_key(client):
    client, api_key = client
    headers = {"X-API-Key": api_key}
    bad_headers = {"X-API-Key": "invalid"}
    body = promotion()

    assert client.post("/promotions", json=body).status_code == 401
    assert client.post("/promotions", json=body, headers=bad_headers).status_code == 401
    assert client.post("/promotions", json=body, headers=headers).status_code == 201

    updated = body | {"name": "Updated"}
    assert client.put("/promotions/AUTH", json=updated).status_code == 401
    assert client.put("/promotions/AUTH", json=updated, headers=bad_headers).status_code == 401
    assert client.post("/promotions/publish").status_code == 401
    assert client.post("/promotions/publish", headers=bad_headers).status_code == 401
    assert client.delete("/promotions/AUTH").status_code == 401
    assert client.delete("/promotions/AUTH", headers=bad_headers).status_code == 401

    assert client.put("/promotions/AUTH", json=updated, headers=headers).status_code == 200
    assert client.post("/promotions/publish", headers=headers).status_code == 201
    assert client.delete("/promotions/AUTH", headers=headers).status_code == 204


def test_read_and_pricing_endpoints_remain_public(client):
    client, _ = client
    assert client.get("/health").status_code == 200
    assert client.get("/promotions").status_code == 200
    assert client.get("/promotions/versions").status_code == 200
    assert client.get("/promotions/missing").status_code == 404
    quote = client.post("/pricing/quote", json={"lines":[
        {"sku":"a", "category":"c", "quantity":1, "unit_price_minor":100}
    ]})
    assert quote.status_code == 201
    assert client.get(f"/quotes/{quote.json()['quote_id']}").status_code == 200


def test_missing_server_key_fails_management_closed(client, monkeypatch):
    client, _ = client
    monkeypatch.setattr(main, "PROMOTION_ADMIN_API_KEY", "")
    response = client.post("/promotions", json=promotion())
    assert response.status_code == 503
