from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from threading import RLock
import time

from fastapi import Depends, FastAPI, HTTPException, Response
from sqlalchemy import desc, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import RULE_REFRESH_SECONDS, SEARCH_ACTION_LIMIT, SEARCH_NODE_LIMIT
from app.db import Base, SessionLocal, engine, get_db
from app.models import Promotion, PublishLock, Quote, Redemption, RuleVersion
from app.schemas import PromotionIn, QuoteRequest, RedemptionIn
from app.services.pricing import CompiledRuleSet, SearchLimitExceeded, compile_rules, price_cart


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as session:
        if engine.dialect.name == "postgresql":
            session.execute(text("INSERT INTO publish_lock (id) VALUES (1) ON CONFLICT (id) DO NOTHING"))
            session.commit()
        elif session.get(PublishLock, 1) is None:
            session.add(PublishLock(id=1))
            session.commit()
    yield


app = FastAPI(title="Aptos Promotion and Pricing Engine", version="1.0.0", lifespan=lifespan)
_snapshot_lock = RLock()
_snapshot_cache: tuple[int, CompiledRuleSet] = (0, compile_rules([]))
_snapshot_checked_at = 0.0


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _promotion_out(row: Promotion):
    return row.snapshot()


def _latest_rules(db: Session):
    version = db.scalar(select(RuleVersion).order_by(desc(RuleVersion.version)).limit(1))
    if version:
        return version.version, version.rules
    return 0, []


def _active_snapshot(db: Session):
    global _snapshot_cache, _snapshot_checked_at
    now = time.monotonic()
    if now - _snapshot_checked_at >= RULE_REFRESH_SECONDS:
        with _snapshot_lock:
            now = time.monotonic()
            if now - _snapshot_checked_at >= RULE_REFRESH_SECONDS:
                version, rules = _latest_rules(db)
                _snapshot_cache = (version, compile_rules(rules))
                _snapshot_checked_at = now
    with _snapshot_lock:
        return _snapshot_cache


@app.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        version, _ = _latest_rules(db)
        return {"status": "ok", "rule_version": version}
    except Exception as exc:
        raise HTTPException(503, "database unavailable") from exc


@app.post("/promotions", status_code=201)
def create_promotion(body: PromotionIn, db: Session = Depends(get_db)):
    if db.get(Promotion, body.id):
        raise HTTPException(409, "promotion id already exists")
    row = Promotion(**body.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return _promotion_out(row)


@app.get("/promotions")
def list_promotions(db: Session = Depends(get_db)):
    return [_promotion_out(r) for r in db.scalars(select(Promotion).order_by(Promotion.id))]


@app.get("/promotions/versions")
def list_versions(db: Session = Depends(get_db)):
    rows = db.scalars(select(RuleVersion).order_by(desc(RuleVersion.version))).all()
    return [{"version": r.version, "count": len(r.rules), "created_at": r.created_at} for r in rows]


@app.get("/promotions/{promotion_id}")
def get_promotion(promotion_id: str, db: Session = Depends(get_db)):
    row = db.get(Promotion, promotion_id)
    if not row:
        raise HTTPException(404, "promotion not found")
    return _promotion_out(row)


@app.put("/promotions/{promotion_id}")
def update_promotion(promotion_id: str, body: PromotionIn, db: Session = Depends(get_db)):
    if promotion_id != body.id:
        raise HTTPException(422, "path id must match body id")
    row = db.get(Promotion, promotion_id)
    if not row:
        raise HTTPException(404, "promotion not found")
    for key, value in body.model_dump().items():
        setattr(row, key, value)
    db.commit()
    db.refresh(row)
    return _promotion_out(row)


@app.delete("/promotions/{promotion_id}", status_code=204)
def delete_promotion(promotion_id: str, db: Session = Depends(get_db)):
    row = db.get(Promotion, promotion_id)
    if not row:
        raise HTTPException(404, "promotion not found")
    db.delete(row)
    db.commit()
    return Response(status_code=204)


@app.post("/promotions/publish", status_code=201)
def publish_promotions(db: Session = Depends(get_db)):
    global _snapshot_cache, _snapshot_checked_at
    try:
        if engine.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(71342027)"))
        lock = db.scalar(select(PublishLock).where(PublishLock.id == 1).with_for_update())
        if lock is None:
            db.add(PublishLock(id=1))
            db.flush()
        rules = [_promotion_out(row) for row in db.scalars(select(Promotion).order_by(Promotion.priority, Promotion.id))]
        version = (db.scalar(select(RuleVersion.version).order_by(desc(RuleVersion.version)).limit(1)) or 0) + 1
        row = RuleVersion(version=version, rules=rules)
        db.add(row)
        db.commit()
        with _snapshot_lock:
            _snapshot_cache = (version, compile_rules(rules))
            _snapshot_checked_at = time.monotonic()
        return {"version": version, "count": len(rules), "created_at": row.created_at}
    except Exception:
        db.rollback()
        raise


@app.get("/promotions/versions/{version}")
def get_version(version: int, db: Session = Depends(get_db)):
    row = db.get(RuleVersion, version)
    if not row:
        raise HTTPException(404, "rule version not found")
    return {"version": row.version, "rules": row.rules, "created_at": row.created_at}


def _price_request(request: dict, version: int, rules: list[dict] | CompiledRuleSet):
    result = price_cart(rules, request, SEARCH_NODE_LIMIT, SEARCH_ACTION_LIMIT)
    result["rule_version"] = version
    result["quote_id"] = "Q-" + uuid4().hex
    return result


@app.post("/pricing/quote", status_code=201)
def create_quote(body: QuoteRequest, db: Session = Depends(get_db)):
    version, rules = _active_snapshot(db)
    payload = body.model_dump(mode="json")
    if payload.get("customer_id"):
        cutoff = datetime.now(timezone.utc) - timedelta(days=30)
        claimed = set(db.scalars(select(Redemption.promotion_id).where(
            Redemption.customer_id == payload["customer_id"], Redemption.created_at >= cutoff,
            Redemption.status == "redeemed")).all())
        claimed.update(db.scalars(select(Redemption.promotion_id).where(
            Redemption.customer_id == payload["customer_id"], Redemption.created_at >= cutoff,
            Redemption.status == "reserved", Redemption.expires_at > datetime.now(timezone.utc))).all())
        excluded = {r["id"] for r in rules.rules if r["promotion_type"] == "once_per_30_days" and r["id"] in claimed}
        payload["_excluded_rule_ids"] = sorted(excluded)
        rules = compile_rules([r for r in rules.rules if not (r["promotion_type"] == "once_per_30_days" and r["id"] in claimed)])
    try:
        result = _price_request(payload, version, rules)
    except SearchLimitExceeded as exc:
        raise HTTPException(503, str(exc)) from exc
    if excluded:
        result["rejected"].extend({"rule": rule_id, "reason": "already_redeemed"} for rule_id in sorted(excluded))
    db.add(Quote(id=result["quote_id"], rule_version=version, request=payload, response=result))
    db.commit()
    return result


@app.get("/quotes/{quote_id}")
def get_quote(quote_id: str, db: Session = Depends(get_db)):
    row = db.get(Quote, quote_id)
    if not row:
        raise HTTPException(404, "quote not found")
    return row.response


@app.get("/quotes/{quote_id}/replay")
def replay_quote(quote_id: str, db: Session = Depends(get_db)):
    quote = db.get(Quote, quote_id)
    if not quote:
        raise HTTPException(404, "quote not found")
    version_row = db.get(RuleVersion, quote.rule_version)
    if not version_row:
        raise HTTPException(500, "original rule version is missing")
    try:
        excluded = set(quote.request.get("_excluded_rule_ids", []))
        replay_rules = [r for r in version_row.rules if r["id"] not in excluded]
        result = _price_request(quote.request, version_row.version, replay_rules)
        if excluded:
            result["rejected"].extend({"rule": rule_id, "reason": "already_redeemed"} for rule_id in sorted(excluded))
    except SearchLimitExceeded as exc:
        raise HTTPException(503, str(exc)) from exc
    # Replay identity is stable: return the original id and verify stored trace remains identical.
    result["quote_id"] = quote.id
    if {k: v for k, v in result.items() if k != "search_nodes"} != {k: v for k, v in quote.response.items() if k != "search_nodes"}:
        raise HTTPException(500, "quote replay did not reproduce its stored result")
    return result


@app.post("/redemptions", status_code=201)
def redemption(body: RedemptionIn, db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    _, published_rules = _latest_rules(db)
    published = next((r for r in published_rules if r["id"] == body.promotion_id), None)
    if not published or published["promotion_type"] != "once_per_30_days":
        raise HTTPException(404, "once-per-30-days promotion not found in published rules")
    if engine.dialect.name == "postgresql":
        key = f"{body.customer_id}:{body.promotion_id}"
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": key})
    if body.action == "reserve":
        cutoff = now - timedelta(days=30)
        window_key = str(int(now.timestamp()) // (30 * 24 * 60 * 60))
        existing = db.scalar(select(Redemption).where(
            Redemption.customer_id == body.customer_id,
            Redemption.promotion_id == body.promotion_id,
            Redemption.created_at >= cutoff,
            Redemption.status.in_(["reserved", "redeemed"])).limit(1))
        if existing and not (existing.status == "reserved" and _as_utc(existing.expires_at) <= now):
            db.rollback()
            raise HTTPException(409, "promotion already claimed within 30 days")
        if existing:
            existing.status = "released"
        row = db.scalar(select(Redemption).where(
            Redemption.customer_id == body.customer_id,
            Redemption.promotion_id == body.promotion_id,
            Redemption.window_key == window_key).with_for_update())
        if row and row.status == "released":
            row.branch_id = body.branch_id
            row.status = "reserved"
            row.expires_at = now + timedelta(minutes=15)
            row.created_at = now
        elif row and row.status == "reserved" and _as_utc(row.expires_at) <= now:
            row.branch_id = body.branch_id
            row.status = "reserved"
            row.expires_at = now + timedelta(minutes=15)
            row.created_at = now
        elif row:
            db.rollback()
            raise HTTPException(409, "promotion already claimed within 30 days")
        else:
            row = Redemption(id=uuid4().hex, customer_id=body.customer_id, promotion_id=body.promotion_id,
                             branch_id=body.branch_id, window_key=window_key, status="reserved",
                             expires_at=now + timedelta(minutes=15), created_at=now)
            db.add(row)
    else:
        row = db.scalar(select(Redemption).where(
            Redemption.customer_id == body.customer_id,
            Redemption.promotion_id == body.promotion_id,
            Redemption.branch_id == body.branch_id,
            Redemption.status == "reserved").order_by(desc(Redemption.created_at)).limit(1).with_for_update())
        if not row or _as_utc(row.expires_at) < now:
            db.rollback()
            raise HTTPException(404, "active redemption reservation not found")
        if body.action == "redeem":
            row.status = "redeemed"
        else:
            row.status = "released"
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "promotion already claimed within 30 days") from exc
    return {"id": row.id, "customer_id": row.customer_id, "promotion_id": row.promotion_id,
            "branch_id": row.branch_id, "status": row.status, "expires_at": row.expires_at}


@app.get("/redemptions/{customer_id}")
def list_redemptions(customer_id: str, db: Session = Depends(get_db)):
    rows = db.scalars(select(Redemption).where(Redemption.customer_id == customer_id).order_by(desc(Redemption.created_at)))
    return [{"id": r.id, "promotion_id": r.promotion_id, "branch_id": r.branch_id,
             "status": r.status, "created_at": r.created_at, "expires_at": r.expires_at} for r in rows]
