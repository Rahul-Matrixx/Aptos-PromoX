import secrets

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.db import Base
from app.seed import SAMPLE_CATEGORIES, SAMPLE_PRODUCTS, seed_catalog, seed_catalog_if_empty


@pytest.fixture
def catalog_client(monkeypatch):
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
            customer = client.post(
                "/auth/register",
                json={"email": "customer@example.com", "password": "Password123!", "full_name": "Customer"},
            ).json()
            admin = client.post(
                "/auth/register",
                json={
                    "email": "admin@example.com",
                    "password": "AdminPassword123!",
                    "full_name": "Admin",
                    "role": "admin",
                },
                headers={"X-API-Key": api_key},
            ).json()
            yield client, customer["access_token"], admin["access_token"], api_key, factory
    finally:
        main.app.dependency_overrides.clear()
        test_engine.dispose()


def test_category_crud_and_authorization(catalog_client):
    client, customer_token, admin_token, _, _ = catalog_client
    cust_headers = {"Authorization": f"Bearer {customer_token}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    payload = {"name": "Electronics", "slug": "electronics", "description": "Gadgets and audio"}

    assert client.post("/categories", json=payload).status_code == 401
    assert client.post("/categories", json=payload, headers=cust_headers).status_code == 403

    created = client.post("/categories", json=payload, headers=admin_headers)
    assert created.status_code == 201
    cat_id = created.json()["id"]
    assert created.json()["slug"] == "electronics"

    assert client.post("/categories", json=payload, headers=admin_headers).status_code == 409
    assert client.post("/categories", json={"name": "Bad Slug", "slug": "bad slug!"}, headers=admin_headers).status_code == 422

    # Public read access by list, id, slug, and /api prefix
    assert len(client.get("/categories").json()) == 1
    assert client.get(f"/categories/{cat_id}").json()["name"] == "Electronics"
    assert client.get("/api/categories/electronics").json()["id"] == cat_id

    assert client.put(f"/categories/{cat_id}", json={"description": "Updated"}, headers=cust_headers).status_code == 403
    updated = client.put(f"/categories/{cat_id}", json={"name": "Smart Electronics"}, headers=admin_headers)
    assert updated.status_code == 200
    assert updated.json()["name"] == "Smart Electronics"

    assert client.delete(f"/categories/{cat_id}", headers=cust_headers).status_code == 403
    assert client.delete(f"/categories/{cat_id}", headers=admin_headers).status_code == 204
    assert client.get(f"/categories/{cat_id}").status_code == 404


def test_product_crud_integer_paise_and_category_delete_protection(catalog_client):
    client, customer_token, admin_token, _, _ = catalog_client
    cust_headers = {"Authorization": f"Bearer {customer_token}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    cat_a = client.post(
        "/categories",
        json={"name": "Clothing", "slug": "clothing"},
        headers=admin_headers,
    ).json()
    cat_b = client.post(
        "/categories",
        json={"name": "Accessories", "slug": "accessories"},
        headers=admin_headers,
    ).json()

    product_payload = {
        "sku": "shirt-oxford-1",
        "name": "Oxford Shirt",
        "description": "100% cotton",
        "category_slug": "clothing",
        "price_minor": 149900,
        "stock_quantity": 25,
        "image_url": "https://example.com/shirt.png",
        "active": True,
    }

    assert client.post("/products", json=product_payload).status_code == 401
    assert client.post("/products", json=product_payload, headers=cust_headers).status_code == 403
    assert client.post(
        "/products",
        json={**product_payload, "price_minor": -100},
        headers=admin_headers,
    ).status_code == 422

    created = client.post("/api/products", json=product_payload, headers=admin_headers)
    assert created.status_code == 201
    prod = created.json()
    assert prod["price_minor"] == 149900
    assert isinstance(prod["price_minor"], int)
    assert prod["category_id"] == cat_a["id"]
    assert prod["category_slug"] == "clothing"

    assert client.post("/products", json=product_payload, headers=admin_headers).status_code == 409
    assert client.post(
        "/products",
        json={**product_payload, "sku": "other", "category_slug": "missing"},
        headers=admin_headers,
    ).status_code == 404

    # Category with linked products cannot be deleted
    assert client.delete(f"/categories/{cat_a['id']}", headers=admin_headers).status_code == 409

    # Public read by id and sku
    assert client.get(f"/products/{prod['id']}").json()["sku"] == "shirt-oxford-1"
    assert client.get("/api/products/shirt-oxford-1").json()["id"] == prod["id"]

    # Update category, price, and deactivate
    patched = client.patch(
        f"/products/{prod['id']}",
        json={"category_id": cat_b["id"], "price_minor": 129900, "active": False},
        headers=admin_headers,
    )
    assert patched.status_code == 200
    assert patched.json()["category_slug"] == "accessories"
    assert patched.json()["price_minor"] == 129900
    assert patched.json()["active"] is False

    # Inactive product is hidden from public and customers, visible to admin
    assert client.get(f"/products/{prod['id']}").status_code == 404
    assert client.get(f"/products/{prod['id']}", headers=cust_headers).status_code == 404
    assert client.get(f"/products/{prod['id']}", headers=admin_headers).status_code == 200

    assert client.delete(f"/products/{prod['id']}", headers=cust_headers).status_code == 403
    assert client.delete(f"/products/{prod['id']}", headers=admin_headers).status_code == 204
    assert client.delete(f"/categories/{cat_a['id']}", headers=admin_headers).status_code == 204


def test_product_listing_pagination_search_and_filters(catalog_client):
    client, customer_token, admin_token, _, factory = catalog_client
    cust_headers = {"Authorization": f"Bearer {customer_token}"}
    admin_headers = {"Authorization": f"Bearer {admin_token}"}

    with factory() as session:
        seed_catalog(session)

    # Create one inactive product to ensure public listing excludes it
    client.post(
        "/products",
        json={
            "sku": "hidden-archive-1",
            "name": "Archived Prototype",
            "category_slug": "electronics",
            "price_minor": 99900,
            "stock_quantity": 0,
            "active": False,
        },
        headers=admin_headers,
    )

    page1 = client.get("/api/products?page=1&page_size=4&sort=price_asc")
    assert page1.status_code == 200
    data1 = page1.json()
    assert data1["total"] == len(SAMPLE_PRODUCTS)
    assert data1["page"] == 1
    assert data1["page_size"] == 4
    assert data1["total_pages"] == 3
    assert len(data1["items"]) == 4
    prices1 = [item["price_minor"] for item in data1["items"]]
    assert prices1 == sorted(prices1)

    # Search and category filters
    search_res = client.get("/products?search=denim").json()
    assert search_res["total"] == 1
    assert search_res["items"][0]["sku"] == "jacket-indigo-denim"

    cat_res = client.get("/products?category=electronics&sort=price_desc").json()
    assert cat_res["total"] == 2
    assert cat_res["items"][0]["price_minor"] >= cat_res["items"][1]["price_minor"]

    price_res = client.get("/products?min_price_minor=100000&max_price_minor=300000&in_stock=true").json()
    assert all(100000 <= item["price_minor"] <= 300000 and item["stock_quantity"] > 0 for item in price_res["items"])

    # include_inactive requires admin auth
    assert client.get("/products?include_inactive=true").status_code == 403
    assert client.get("/products?include_inactive=true", headers=cust_headers).status_code == 403
    admin_all = client.get("/products?include_inactive=true&page_size=50", headers=admin_headers).json()
    assert admin_all["total"] == len(SAMPLE_PRODUCTS) + 1


def test_cors_allows_vite_origin(catalog_client):
    client, _, _, _, _ = catalog_client
    preflight = client.options(
        "/api/products",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert preflight.status_code == 200
    assert preflight.headers.get("access-control-allow-origin") == "http://localhost:5173"

    resp = client.get("/api/categories", headers={"Origin": "http://localhost:5173"})
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_seed_catalog_is_idempotent(catalog_client):
    _, _, _, _, factory = catalog_client
    with factory() as session:
        first = seed_catalog(session)
        second = seed_catalog(session)
        third = seed_catalog_if_empty(session)
    assert first == {"categories_created": len(SAMPLE_CATEGORIES), "products_created": len(SAMPLE_PRODUCTS)}
    assert second == {"categories_created": 0, "products_created": 0}
    assert third == {"categories_created": 0, "products_created": 0}


def test_seed_catalog_if_empty_seeds_once_and_skips_non_empty(catalog_client):
    client, _, admin_token, _, factory = catalog_client
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    with factory() as session:
        first = seed_catalog_if_empty(session)
        assert first == {"categories_created": len(SAMPLE_CATEGORIES), "products_created": len(SAMPLE_PRODUCTS)}

    # Delete one product; re-running seed_catalog_if_empty must preserve existing state without re-inserting
    products = client.get("/products?page_size=20").json()["items"]
    assert len(products) == len(SAMPLE_PRODUCTS)
    assert client.delete(f"/products/{products[0]['id']}", headers=admin_headers).status_code == 204

    with factory() as session:
        second = seed_catalog_if_empty(session)
    assert second == {"categories_created": 0, "products_created": 0}
    assert client.get("/products?page_size=20").json()["total"] == len(SAMPLE_PRODUCTS) - 1
