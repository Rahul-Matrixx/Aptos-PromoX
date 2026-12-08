"""Opt-in cross-worker/replica claim test against a running API endpoint."""
import os
import uuid
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest


@pytest.mark.skipif(
    not (os.getenv("TEST_API_URLS") or os.getenv("TEST_API_URL")) or not os.getenv("PROMOTION_ADMIN_API_KEY"),
    reason="set TEST_API_URLS and PROMOTION_ADMIN_API_KEY for two PostgreSQL-backed API replicas",
)
def test_200_concurrent_claims_have_exactly_one_winner():
    urls = [u.rstrip("/") for u in os.getenv("TEST_API_URLS", os.getenv("TEST_API_URL", "")).split(",") if u]
    assert len(urls) >= 2, "test must exercise two API replicas"
    base = urls[0]
    admin_headers = {"X-API-Key": os.environ["PROMOTION_ADMIN_API_KEY"]}
    customer = "concurrency-" + uuid.uuid4().hex
    promotion = "concurrency-offer-" + uuid.uuid4().hex
    created = httpx.post(base + "/promotions", json={"id": promotion, "name": "Concurrency probe",
        "promotion_type": "once_per_30_days", "discount": {"amount_minor": 1}}, headers=admin_headers, timeout=30)
    assert created.status_code == 201
    assert httpx.post(base + "/promotions/publish", headers=admin_headers, timeout=30).status_code == 201

    def attempt(index):
        response = httpx.post(urls[index % len(urls)] + "/redemptions", json={"customer_id": customer,
            "promotion_id": promotion, "branch_id": f"branch-{index}", "action": "reserve"}, timeout=30)
        return response.status_code

    with ThreadPoolExecutor(max_workers=200) as pool:
        statuses = list(pool.map(attempt, range(200)))
    assert statuses.count(201) == 1
    assert statuses.count(409) == 199
    rows = httpx.get(base + f"/redemptions/{customer}", timeout=30)
    assert rows.status_code == 200
    assert len(rows.json()) == 1
    assert rows.json()[0]["status"] == "reserved"
