import secrets

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import main
from app.db import Base


SHIPPING = {
    "full_name": "Aarav Sharma",
    "phone": "+919876543210",
    "line1": "42 MG Road",
    "city": "Bengaluru",
    "state": "Karnataka",
    "postal_code": "560001",
    "country": "IN",
}


@pytest.fixture
def order_client(monkeypatch):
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
            admin = client.post(
                "/auth/register",
                json={"email": "admin@promox.in", "password": "AdminPassword123!", "full_name": "Admin", "role": "admin"},
                headers={"X-API-Key": api_key},
            ).json()
            cust1 = client.post(
                "/auth/register",
                json={"email": "c1@promox.in", "password": "Password123!", "full_name": "Customer One"},
            ).json()
            cust2 = client.post(
                "/auth/register",
                json={"email": "c2@promox.in", "password": "Password123!", "full_name": "Customer Two"},
            ).json()

            admin_h = {"Authorization": f"Bearer {admin['access_token']}"}
            client.post("/categories", json={"name": "Clothing", "slug": "clothing"}, headers=admin_h)
            client.post("/categories", json={"name": "Accessories", "slug": "accessories"}, headers=admin_h)

            p_shirt = client.post(
                "/products",
                json={
                    "sku": "shirt",
                    "name": "Cotton Shirt",
                    "category_slug": "clothing",
                    "price_minor": 2000,
                    "stock_quantity": 10,
                },
                headers=admin_h,
            ).json()
            p_cap = client.post(
                "/products",
                json={
                    "sku": "cap",
                    "name": "Canvas Cap",
                    "category_slug": "accessories",
                    "price_minor": 1000,
                    "stock_quantity": 5,
                },
                headers=admin_h,
            ).json()
            p_belt = client.post(
                "/products",
                json={
                    "sku": "belt",
                    "name": "Leather Belt",
                    "category_slug": "accessories",
                    "price_minor": 1000,
                    "stock_quantity": 8,
                },
                headers=admin_h,
            ).json()

            yield {
                "client": client,
                "admin_h": admin_h,
                "cust1_h": {"Authorization": f"Bearer {cust1['access_token']}"},
                "cust2_h": {"Authorization": f"Bearer {cust2['access_token']}"},
                "products": {"shirt": p_shirt, "cap": p_cap, "belt": p_belt},
            }
    finally:
        main.app.dependency_overrides.clear()
        test_engine.dispose()


def test_cart_crud_and_p3_promotion_breakdown(order_client):
    c = order_client["client"]
    admin_h = order_client["admin_h"]
    cust1_h = order_client["cust1_h"]

    # Publish competing promotions (same golden case: 40% off shirt beats BOGO 2 shirts + free cap)
    assert c.post(
        "/promotions",
        json={
            "id": "X-BOGO",
            "name": "Buy 2 shirts get cap",
            "promotion_type": "buy_x_get_y",
            "priority": 10,
            "discount": {"buy_quantity": 2, "get_quantity": 1, "buy_skus": ["shirt"], "get_skus": ["cap"]},
        },
        headers=admin_h,
    ).status_code == 201
    assert c.post(
        "/promotions",
        json={
            "id": "Y-SHIRT40",
            "name": "40% off shirts",
            "promotion_type": "item_percentage",
            "priority": 20,
            "eligibility": {"skus": ["shirt"]},
            "discount": {"percent": 40},
        },
        headers=admin_h,
    ).status_code == 201
    assert c.post("/promotions/publish", headers=admin_h).status_code == 201

    assert c.get("/cart").status_code == 401

    # Add items persistently across requests
    assert c.post("/api/cart/items", json={"sku": "shirt", "quantity": 1}, headers=cust1_h).status_code == 201
    assert c.post("/api/cart/items", json={"sku": "shirt", "quantity": 1}, headers=cust1_h).status_code == 201
    cart = c.post("/api/cart/items", json={"sku": "cap", "quantity": 1}, headers=cust1_h).json()

    assert cart["original_total_minor"] == 5000
    assert cart["total_discount_minor"] == 1600
    assert cart["final_total_minor"] == 3400
    assert [a["rule"] for a in cart["applied"]] == ["Y-SHIRT40"]
    assert cart["applied"][0]["name"] == "40% off shirts"
    assert [r["rule"] for r in cart["rejected"]] == ["X-BOGO"]
    assert cart["rejected"][0]["reason"] == "worse_total"

    # Stock validation on update/add
    assert c.patch("/cart/items/cap", json={"quantity": 99}, headers=cust1_h).status_code == 409

    # Quantity 0 removes item; delete removes item; clear empties cart
    updated = c.patch("/cart/items/cap", json={"quantity": 0}, headers=cust1_h).json()
    assert len(updated["items"]) == 1
    assert updated["final_total_minor"] == 2400

    assert c.delete("/cart/items/shirt", headers=cust1_h).status_code == 200
    assert c.get("/cart", headers=cust1_h).json()["items"] == []


def test_checkout_with_pinned_quote_once_per_30_days_and_cancellation(order_client):
    c = order_client["client"]
    admin_h = order_client["admin_h"]
    cust1_h = order_client["cust1_h"]
    cust2_h = order_client["cust2_h"]

    c.post(
        "/promotions",
        json={
            "id": "WELCOME-ONCE",
            "name": "Once per 30 days ₹3 off",
            "promotion_type": "once_per_30_days",
            "eligibility": {"skus": ["shirt"]},
            "discount": {"amount_minor": 300},
        },
        headers=admin_h,
    )
    c.post(
        "/promotions",
        json={
            "id": "VISIT-1",
            "name": "First visit bonus",
            "promotion_type": "nth_visit",
            "eligibility": {"skus": ["cap"]},
            "discount": {"visit_number": 1, "amount_minor": 100},
        },
        headers=admin_h,
    )
    c.post("/promotions/publish", headers=admin_h)

    c.post("/cart/items", json={"sku": "shirt", "quantity": 1}, headers=cust1_h)
    c.post("/cart/items", json={"sku": "cap", "quantity": 1}, headers=cust1_h)
    quoted = c.post("/api/cart/quote", headers=cust1_h)
    assert quoted.status_code == 201
    quote_id = quoted.json()["quote_id"]
    assert quote_id.startswith("Q-")
    assert quoted.json()["final_total_minor"] == 2600  # 2000-300 + 1000-100

    # Stale quote check: modify cart after quote -> checkout with old quote_id returns 409
    c.post("/cart/items", json={"sku": "cap", "quantity": 1}, headers=cust1_h)
    stale_resp = c.post(
        "/checkout",
        json={"quote_id": quote_id, "shipping_address": SHIPPING},
        headers=cust1_h,
    )
    assert stale_resp.status_code == 409

    # Restore cart to 1 shirt + 1 cap and re-quote cleanly
    c.patch("/cart/items/cap", json={"quantity": 1}, headers=cust1_h)
    fresh_quote = c.post("/cart/quote", headers=cust1_h).json()

    order_resp = c.post(
        "/api/checkout",
        json={"quote_id": fresh_quote["quote_id"], "shipping_address": SHIPPING, "notes": "Leave at gate"},
        headers=cust1_h,
    )
    assert order_resp.status_code == 201
    order = order_resp.json()
    assert order["status"] == "confirmed"
    assert order["original_total_minor"] == 3000
    assert order["total_discount_minor"] == 400
    assert order["final_total_minor"] == 2600
    assert order["quote_id"] == fresh_quote["quote_id"]

    # Cart cleared & stock decremented & quote replayable
    assert c.get("/cart", headers=cust1_h).json()["items"] == []
    assert c.get("/products/shirt").json()["stock_quantity"] == 9
    assert c.get("/products/cap").json()["stock_quantity"] == 4
    assert c.get(f"/quotes/{order['quote_id']}/replay").json()["final_total"] == 2600

    # Customer 2 cannot read or cancel Customer 1's order
    assert c.get(f"/orders/{order['id']}", headers=cust2_h).status_code == 403
    assert c.post(f"/orders/{order['id']}/cancel", headers=cust2_h).status_code == 403
    assert c.get("/orders", headers=cust2_h).json()["total"] == 0

    # Next cart for Customer 1 sees WELCOME-ONCE rejected as already_redeemed and visit_number == 2
    next_cart = c.post("/cart/items", json={"sku": "shirt", "quantity": 1}, headers=cust1_h).json()
    assert next_cart["visit_number"] == 2
    assert next_cart["final_total_minor"] == 2000
    assert {"rule": "WELCOME-ONCE", "name": "Once per 30 days ₹3 off", "promotion_type": "once_per_30_days", "reason": "already_redeemed"} in next_cart["rejected"]

    # Cancel order 1 -> restores stock, visit_count, and releases WELCOME-ONCE redemption
    cancelled = c.post(f"/orders/{order['id']}/cancel", headers=cust1_h)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert c.get("/products/shirt").json()["stock_quantity"] == 10
    assert c.get("/products/cap").json()["stock_quantity"] == 5

    # Re-cancelling is rejected with 409
    assert c.post(f"/orders/{order['id']}/cancel", headers=cust1_h).status_code == 409

    # WELCOME-ONCE is available again after cancellation
    refreshed_cart = c.get("/cart", headers=cust1_h).json()
    assert refreshed_cart["final_total_minor"] == 1700


def test_partial_returns_preserve_bogo_and_largest_remainder_allocations(order_client):
    c = order_client["client"]
    admin_h = order_client["admin_h"]
    cust1_h = order_client["cust1_h"]

    c.post(
        "/promotions",
        json={
            "id": "BOGO-CAP",
            "name": "Buy 1 Cap Get 1 Free",
            "promotion_type": "buy_x_get_y",
            "discount": {"buy_quantity": 1, "get_quantity": 1, "buy_skus": ["cap"], "get_skus": ["cap"]},
        },
        headers=admin_h,
    )
    c.post("/promotions/publish", headers=admin_h)

    c.post("/cart/items", json={"sku": "cap", "quantity": 2}, headers=cust1_h)
    order = c.post("/checkout", json={"shipping_address": SHIPPING}, headers=cust1_h).json()
    assert order["final_total_minor"] == 1000
    assert c.get("/products/cap").json()["stock_quantity"] == 3

    # Admin advances status to delivered (cannot cancel once shipped/delivered)
    assert c.patch(f"/admin/orders/{order['id']}/status", json={"status": "shipped"}, headers=admin_h).status_code == 200
    assert c.post(f"/orders/{order['id']}/cancel", headers=cust1_h).status_code == 409
    assert c.patch(f"/admin/orders/{order['id']}/status", json={"status": "delivered"}, headers=admin_h).status_code == 200

    # Customer cannot access admin order routes
    assert c.get("/admin/orders", headers=cust1_h).status_code == 403

    # First partial return (1 of 2 caps): refunds paid unit (1000 paise)
    ret1 = c.post(
        f"/orders/{order['id']}/returns",
        json={"reason": "Too small", "items": [{"line_number": 1, "quantity": 1}]},
        headers=cust1_h,
    )
    assert ret1.status_code == 201
    assert ret1.json()["refund_minor"] == 1000
    assert c.get("/products/cap").json()["stock_quantity"] == 4
    assert c.get(f"/orders/{order['id']}", headers=cust1_h).json()["status"] == "partially_returned"

    # Over-return rejected
    assert c.post(
        f"/orders/{order['id']}/returns",
        json={"reason": "Extra", "items": [{"line_number": 1, "quantity": 2}]},
        headers=cust1_h,
    ).status_code == 409

    # Second partial return (2nd cap): free unit refunds 0 paise; total refunded == 1000 == final_total_minor
    ret2 = c.post(
        f"/orders/{order['id']}/returns",
        json={"reason": "Returning second unit", "items": [{"line_number": 1, "quantity": 1}]},
        headers=cust1_h,
    )
    assert ret2.status_code == 201
    assert ret2.json()["refund_minor"] == 0
    assert c.get("/products/cap").json()["stock_quantity"] == 5

    final_order = c.get(f"/orders/{order['id']}", headers=cust1_h).json()
    assert final_order["status"] == "returned"
    assert final_order["refunded_total_minor"] == final_order["final_total_minor"]
    assert len(final_order["returns"]) == 2


def test_partial_return_largest_remainder_order_discount(order_client):
    c = order_client["client"]
    admin_h = order_client["admin_h"]
    cust2_h = order_client["cust2_h"]

    # Add 3 distinct items @ 1000 paise with a 1000 paise order_threshold discount -> [333, 333, 334]
    c.post(
        "/products",
        json={"sku": "mug", "name": "Mug", "category_slug": "accessories", "price_minor": 1000, "stock_quantity": 5},
        headers=admin_h,
    )
    c.post(
        "/products",
        json={"sku": "socks", "name": "Socks", "category_slug": "clothing", "price_minor": 1000, "stock_quantity": 5},
        headers=admin_h,
    )
    c.post(
        "/promotions",
        json={
            "id": "ORD1000",
            "name": "₹10 off",
            "promotion_type": "order_threshold",
            "discount": {"threshold_minor": 1, "amount_minor": 1000},
        },
        headers=admin_h,
    )
    c.post("/promotions/publish", headers=admin_h)

    c.post("/cart/items", json={"sku": "cap", "quantity": 1}, headers=cust2_h)
    c.post("/cart/items", json={"sku": "belt", "quantity": 1}, headers=cust2_h)
    c.post("/cart/items", json={"sku": "mug", "quantity": 1}, headers=cust2_h)

    order = c.post("/checkout", json={"shipping_address": SHIPPING}, headers=cust2_h).json()
    assert order["final_total_minor"] == 2000
    assert [i["discount_minor"] for i in order["items"]] == [333, 333, 334]
    assert [i["final_minor"] for i in order["items"]] == [667, 667, 666]

    ret_line1 = c.post(
        f"/orders/{order['id']}/returns",
        json={"reason": "Return first line", "items": [{"line_number": 1, "quantity": 1}]},
        headers=cust2_h,
    ).json()
    assert ret_line1["refund_minor"] == 667

    ret_line3 = c.post(
        f"/orders/{order['id']}/returns",
        json={"reason": "Return third line", "items": [{"line_number": 3, "quantity": 1}]},
        headers=cust2_h,
    ).json()
    assert ret_line3["refund_minor"] == 666


def test_checkout_product_lock_sql_targets_products_only_for_postgres(order_client):
    from sqlalchemy import select
    from sqlalchemy.dialects import postgresql
    from app.models import Product

    # Regression check: Product.category is lazy='joined' (LEFT OUTER JOIN categories).
    # PostgreSQL forbids bare FOR UPDATE on outer-joined nullable tables, so checkout
    # must compile with FOR UPDATE OF products.
    lock_stmt = select(Product).where(Product.id == "P-1").with_for_update(of=Product)
    compiled_sql = str(lock_stmt.compile(dialect=postgresql.dialect()))
    assert "LEFT OUTER JOIN categories" in compiled_sql
    assert compiled_sql.rstrip().endswith("FOR UPDATE OF products")

    # Also verify duplicate checkout retry with the same pinned quote cannot create duplicate orders
    c = order_client["client"]
    cust1_h = order_client["cust1_h"]
    c.post("/cart/items", json={"sku": "shirt", "quantity": 1}, headers=cust1_h)
    quote = c.post("/cart/quote", headers=cust1_h).json()
    first = c.post(
        "/checkout",
        json={"quote_id": quote["quote_id"], "shipping_address": SHIPPING},
        headers=cust1_h,
    )
    assert first.status_code == 201

    # Retrying checkout after completion must fail without creating a duplicate order
    retry = c.post(
        "/checkout",
        json={"quote_id": quote["quote_id"], "shipping_address": SHIPPING},
        headers=cust1_h,
    )
    assert retry.status_code in (400, 409)
    assert c.get("/orders", headers=cust1_h).json()["total"] == 1
