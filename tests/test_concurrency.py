"""Opt-in cross-worker/replica claim test against a running API endpoint."""
import os
import uuid
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest


@pytest.mark.skipif(not os.getenv("TEST_API_URL"), reason="set TEST_API_URL to a PostgreSQL-backed API/load balancer")
def test_200_concurrent_claims_have_exactly_one_winner():
    base = os.environ["TEST_API_URL"].rstrip("/")
    customer = "concurrency-" + uuid.uuid4().hex
    promotion = "concurrency-offer-" + uuid.uuid4().hex
    created = httpx.post(base + "/promotions", json={"id": promotion, "name": "Concurrency probe",
        "promotion_type": "once_per_30_days", "discount": {"amount_minor": 1}}, timeout=30)
    assert created.status_code == 201
    assert httpx.post(base + "/promotions/publish", timeout=30).status_code == 201

    def attempt(index):
        response = httpx.post(base + "/redemptions", json={"customer_id": customer,
            "promotion_id": promotion, "branch_id": f"branch-{index}", "action": "reserve"}, timeout=30)
        return response.status_code

    with ThreadPoolExecutor(max_workers=200) as pool:
        statuses = list(pool.map(attempt, range(200)))
    assert statuses.count(201) == 1
    assert statuses.count(409) == 199
