"""HTTP integration checks against shared PostgreSQL-backed API replicas."""
import os
import uuid
from concurrent.futures import ThreadPoolExecutor

import httpx
import pytest


URLS = [url.rstrip("/") for url in os.getenv("TEST_API_URLS", "").split(",") if url]
ADMIN_KEY = os.getenv("PROMOTION_ADMIN_API_KEY", "")
ADMIN_HEADERS = {"X-API-Key": ADMIN_KEY}
pytestmark = pytest.mark.skipif(
    len(URLS) < 2 or not ADMIN_KEY,
    reason="set TEST_API_URLS and PROMOTION_ADMIN_API_KEY for two PostgreSQL-backed API replicas",
)


def test_concurrent_publishing_is_atomic_and_old_quotes_replay():
    suffix = uuid.uuid4().hex
    sku = "v-" + suffix
    promo = {"id": f"VERSION-{suffix}", "name": "Version integration",
             "promotion_type": "item_percentage", "eligibility": {"skus": [sku]},
             "discount": {"percent": 25}}
    assert httpx.post(URLS[0] + "/promotions", json=promo, headers=ADMIN_HEADERS, timeout=30).status_code == 201

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda i: httpx.post(URLS[i] + "/promotions/publish", headers=ADMIN_HEADERS, timeout=30), range(2)))
    assert [r.status_code for r in responses] == [201, 201]
    versions = [r.json()["version"] for r in responses]
    assert len(set(versions)) == 2

    quote = httpx.post(URLS[1] + "/pricing/quote", json={"lines":[
        {"sku":sku, "category":"version", "quantity":1, "unit_price_minor":1000}]}, timeout=30)
    assert quote.status_code == 201
    old_version = quote.json()["rule_version"]
    updated = promo | {"discount":{"percent":50}}
    assert httpx.put(URLS[0] + f"/promotions/{promo['id']}", json=updated, headers=ADMIN_HEADERS, timeout=30).status_code == 200
    assert httpx.post(URLS[0] + "/promotions/publish", headers=ADMIN_HEADERS, timeout=30).status_code == 201
    replay = httpx.get(URLS[1] + f"/quotes/{quote.json()['quote_id']}/replay", timeout=30)
    assert replay.status_code == 200
    assert replay.json()["rule_version"] == old_version
    assert replay.json()["final_total"] == 750
    assert replay.json()["applied"] == quote.json()["applied"]
    assert replay.json()["rejected"] == quote.json()["rejected"]
