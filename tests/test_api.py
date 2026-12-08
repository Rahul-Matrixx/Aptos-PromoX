import secrets

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base
from app import main


def test_published_versions_quote_replay_and_redemption(monkeypatch):
    test_engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(test_engine)
    factory = sessionmaker(bind=test_engine, expire_on_commit=False)
    monkeypatch.setattr(main, "engine", test_engine)
    monkeypatch.setattr(main, "SessionLocal", factory)
    test_api_key = secrets.token_urlsafe(32)
    monkeypatch.setattr(main, "PROMOTION_ADMIN_API_KEY", test_api_key)
    redemption_selects = []
    def capture_redemption_select(_conn, _cursor, sql, *_):
        if "from redemptions" in sql.lower():
            redemption_selects.append(sql)
    event.listen(test_engine, "before_cursor_execute", capture_redemption_select)
    original_compile = main.compile_rules
    compile_calls = []
    monkeypatch.setattr(main, "compile_rules", lambda rules: (compile_calls.append(1), original_compile(rules))[1])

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
        with TestClient(main.app, headers={"X-API-Key": test_api_key}) as client:
            create = client.post("/promotions", json={"id":"PCT","name":"Forty","promotion_type":"item_percentage",
                "priority":1,"eligibility":{"skus":["a"]},"discount":{"percent":40}})
            assert create.status_code == 201
            inactive = create.json() | {"id":"INACTIVE","active":False}
            assert client.post("/promotions", json=inactive).status_code == 201
            published = client.post("/promotions/publish")
            assert published.status_code == 201 and published.json()["version"] == 1
            assert client.get("/promotions/versions").json()[0]["version"] == 1
            version_one = client.get("/promotions/versions/1")
            assert version_one.status_code == 200
            assert [rule["id"] for rule in version_one.json()["rules"]] == ["PCT"]
            body = {"customer_id":"c1","lines":[{"sku":"a","category":"c","quantity":1,"unit_price_minor":1000}]}
            compile_calls.clear()
            redemption_selects.clear()
            quote = client.post("/pricing/quote", json=body)
            assert quote.status_code == 201
            assert quote.json()["final_total"] == 600
            assert not compile_calls
            assert not redemption_selects

            edited = create.json() | {"discount":{"percent":10}}
            assert client.put("/promotions/PCT", json=edited).status_code == 200
            assert client.post("/promotions/publish").json()["version"] == 2
            once = {"id":"ONCE","name":"Once","promotion_type":"once_per_30_days",
                    "eligibility":{"skus":["a"]},"discount":{"amount_minor":300}}
            assert client.post("/promotions", json=once).status_code == 201
            assert client.post("/promotions/publish").json()["version"] == 3
            replay = client.get(f"/quotes/{quote.json()['quote_id']}/replay")
            assert replay.status_code == 200
            assert replay.json()["rule_version"] == 1
            assert replay.json()["final_total"] == 600
            assert replay.json()["rejected"] == quote.json()["rejected"]

            claim = {"customer_id":"c1","promotion_id":"ONCE","branch_id":"A","action":"reserve"}
            assert client.post("/redemptions", json=claim).status_code == 201
            claim["branch_id"] = "B"
            assert client.post("/redemptions", json=claim).status_code == 409
            assert len(client.get("/redemptions/c1").json()) == 1

            once_claim = {"customer_id":"c1","promotion_id":"ONCE","branch_id":"A","action":"reserve"}
            assert client.post("/redemptions", json=once_claim).status_code == 409
            once_quote = client.post("/pricing/quote", json=body)
            assert once_quote.status_code == 201 and once_quote.json()["final_total"] == 900
            assert {x["reason"] for x in once_quote.json()["rejected"] if x["rule"] == "ONCE"} == {"already_redeemed"}
            replay_once = client.get(f"/quotes/{once_quote.json()['quote_id']}/replay")
            assert replay_once.status_code == 200 and replay_once.json()["final_total"] == 900
    finally:
        main.app.dependency_overrides.clear()
        event.remove(test_engine, "before_cursor_execute", capture_redemption_select)
        test_engine.dispose()
