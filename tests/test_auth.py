import secrets
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient
from jose import jwt
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.config import JWT_ALGORITHM, JWT_SECRET_KEY
from app.db import Base
from app.models import User
from app.services.auth import create_access_token, hash_password, verify_password


@pytest.fixture
def auth_client(monkeypatch):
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
        with TestClient(main.app) as client:
            yield client, api_key, factory
    finally:
        main.app.dependency_overrides.clear()
        test_engine.dispose()


def test_password_hashing_uses_unique_salts_and_verifies():
    h1 = hash_password("StrongPass123!")
    h2 = hash_password("StrongPass123!")
    assert h1 != h2
    assert h1.startswith("scrypt$")
    assert verify_password("StrongPass123!", h1) is True
    assert verify_password("WrongPass123!", h1) is False
    assert verify_password("StrongPass123!", "invalid-hash-format") is False


def test_customer_register_login_and_me(auth_client):
    client, _, _ = auth_client
    reg = client.post(
        "/auth/register",
        json={"email": "  Alice@Example.com ", "password": "Password123!", "full_name": "Alice Kumar"},
    )
    assert reg.status_code == 201
    body = reg.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == "alice@example.com"
    assert body["user"]["role"] == "customer"
    assert body["user"]["visit_count"] == 0
    assert "password_hash" not in body["user"]

    me = client.get("/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["email"] == "alice@example.com"
    assert me.json()["role"] == "customer"

    # /api/auth prefix parity for frontend clients
    me_api = client.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me_api.status_code == 200
    assert me_api.json()["id"] == me.json()["id"]

    login = client.post("/auth/login", json={"email": "ALICE@example.com", "password": "Password123!"})
    assert login.status_code == 200
    assert login.json()["user"]["id"] == body["user"]["id"]


def test_register_validation_and_duplicate_email(auth_client):
    client, _, _ = auth_client
    assert client.post(
        "/auth/register",
        json={"email": "not-an-email", "password": "Password123!", "full_name": "Bob"},
    ).status_code == 422
    assert client.post(
        "/auth/register",
        json={"email": "bob@example.com", "password": "short", "full_name": "Bob"},
    ).status_code == 422
    assert client.post(
        "/auth/register",
        json={"email": "bob@example.com", "password": "Password123!", "full_name": "   "},
    ).status_code == 422

    first = client.post(
        "/auth/register",
        json={"email": "bob@example.com", "password": "Password123!", "full_name": "Bob"},
    )
    assert first.status_code == 201
    dup = client.post(
        "/auth/register",
        json={"email": "BOB@example.com", "password": "Password123!", "full_name": "Bob Two"},
    )
    assert dup.status_code == 409


def test_admin_registration_requires_admin_authorization(auth_client):
    client, api_key, _ = auth_client
    payload = {
        "email": "admin@example.com",
        "password": "AdminPassword123!",
        "full_name": "Platform Admin",
        "role": "admin",
    }
    assert client.post("/auth/register", json=payload).status_code == 401

    cust = client.post(
        "/auth/register",
        json={"email": "cust@example.com", "password": "Password123!", "full_name": "Customer"},
    ).json()
    assert client.post(
        "/auth/register",
        json=payload,
        headers={"Authorization": f"Bearer {cust['access_token']}"},
    ).status_code == 403

    created = client.post("/auth/register", json=payload, headers={"X-API-Key": api_key})
    assert created.status_code == 201
    assert created.json()["user"]["role"] == "admin"

    second_admin = client.post(
        "/auth/register",
        json={**payload, "email": "admin2@example.com"},
        headers={"Authorization": f"Bearer {created.json()['access_token']}"},
    )
    assert second_admin.status_code == 201
    assert second_admin.json()["user"]["role"] == "admin"


def test_login_failures_and_token_validation(auth_client):
    client, _, factory = auth_client
    reg = client.post(
        "/auth/register",
        json={"email": "user@example.com", "password": "Password123!", "full_name": "User"},
    ).json()

    assert client.post("/auth/login", json={"email": "user@example.com", "password": "wrong"}).status_code == 401
    assert client.post("/auth/login", json={"email": "missing@example.com", "password": "Password123!"}).status_code == 401

    assert client.get("/auth/me").status_code == 401
    assert client.get("/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code == 401

    expired = jwt.encode(
        {
            "sub": reg["user"]["id"],
            "email": "user@example.com",
            "role": "customer",
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

    with factory() as session:
        user = session.get(User, reg["user"]["id"])
        user.is_active = False
        session.commit()

    assert client.post("/auth/login", json={"email": "user@example.com", "password": "Password123!"}).status_code == 403
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {reg['access_token']}"}).status_code == 403


def test_admin_jwt_and_customer_jwt_on_promotion_management(auth_client):
    client, api_key, _ = auth_client
    cust = client.post(
        "/auth/register",
        json={"email": "shopper@example.com", "password": "Password123!", "full_name": "Shopper"},
    ).json()
    admin = client.post(
        "/auth/register",
        json={
            "email": "manager@example.com",
            "password": "AdminPassword123!",
            "full_name": "Manager",
            "role": "admin",
        },
        headers={"X-API-Key": api_key},
    ).json()

    promo = {"id": "JWT10", "name": "10% off", "promotion_type": "item_percentage", "discount": {"percent": 10}}

    # Customer JWT is forbidden on admin promotion mutations
    assert client.post(
        "/promotions",
        json=promo,
        headers={"Authorization": f"Bearer {cust['access_token']}"},
    ).status_code == 403

    # Admin JWT can create, update, publish, and delete without X-API-Key
    admin_headers = {"Authorization": f"Bearer {admin['access_token']}"}
    assert client.post("/promotions", json=promo, headers=admin_headers).status_code == 201
    assert client.put("/promotions/JWT10", json=promo | {"name": "Updated"}, headers=admin_headers).status_code == 200
    assert client.post("/promotions/publish", headers=admin_headers).status_code == 201
    assert client.delete("/promotions/JWT10", headers=admin_headers).status_code == 204
