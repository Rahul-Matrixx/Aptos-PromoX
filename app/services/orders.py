"""Cart pricing, checkout, order lifecycle, and partial return services built on the P3 pricing engine."""
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import and_, asc, desc, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import SEARCH_ACTION_LIMIT, SEARCH_NODE_LIMIT
from app.models import CartItem, Order, OrderItem, OrderReturn, Product, Quote, Redemption, User
from app.schemas import (
    CartItemOut,
    CartOut,
    CartLine,
    CheckoutIn,
    OrderReturnIn,
    PromotionAppliedDetailOut,
    PromotionRejectedDetailOut,
    QuoteRequest,
)
from app.services.pricing import (
    CompiledRuleSet,
    SearchLimitExceeded,
    calculate_partial_return,
    compile_rules,
    price_cart,
)

CANCELLABLE_STATUSES = {"confirmed", "processing"}
RETURNABLE_STATUSES = {"confirmed", "processing", "delivered", "partially_returned"}


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def evaluate_quote(
    db: Session,
    body: QuoteRequest,
    version: int,
    rules: CompiledRuleSet,
    compile_fn=compile_rules,
    *,
    persist: bool = True,
    commit: bool = True,
) -> dict:
    """Price a QuoteRequest against the active rule snapshot, honoring once_per_30_days redemptions."""
    payload = body.model_dump(mode="json")
    excluded: set[str] = set()
    active_rules = rules
    if payload.get("customer_id"):
        once_rule_ids = {r["id"] for r in rules.rules if r["promotion_type"] == "once_per_30_days"}
        if once_rule_ids:
            now = datetime.now(timezone.utc)
            cutoff = now - timedelta(days=30)
            claimed = set(
                db.scalars(
                    select(Redemption.promotion_id).where(
                        Redemption.customer_id == payload["customer_id"],
                        Redemption.created_at >= cutoff,
                        or_(
                            Redemption.status == "redeemed",
                            and_(Redemption.status == "reserved", Redemption.expires_at > now),
                        ),
                    )
                ).all()
            )
            excluded = once_rule_ids.intersection(claimed)
        payload["_excluded_rule_ids"] = sorted(excluded)
        if excluded:
            active_rules = compile_fn([r for r in rules.rules if r["id"] not in excluded])
    try:
        result = price_cart(active_rules, payload, SEARCH_NODE_LIMIT, SEARCH_ACTION_LIMIT)
    except SearchLimitExceeded as exc:
        raise HTTPException(503, str(exc)) from exc
    result["rule_version"] = version
    result["quote_id"] = "Q-" + uuid4().hex
    if excluded:
        result["rejected"].extend({"rule": rule_id, "reason": "already_redeemed"} for rule_id in sorted(excluded))
    if persist:
        db.add(Quote(id=result["quote_id"], rule_version=version, request=payload, response=result))
        if commit:
            db.commit()
        else:
            db.flush()
    return result


def enrich_promotion_breakdown(
    quote_result: dict, rules: CompiledRuleSet
) -> tuple[list[PromotionAppliedDetailOut], list[PromotionRejectedDetailOut]]:
    """Attach human-readable rule name and promotion_type to applied/rejected entries."""
    rule_index = {r["id"]: r for r in rules.rules}
    applied = [
        PromotionAppliedDetailOut(
            rule=entry["rule"],
            name=rule_index.get(entry["rule"], {}).get("name"),
            promotion_type=rule_index.get(entry["rule"], {}).get("promotion_type"),
            units=list(entry.get("units", [])),
            saving=entry["saving"],
        )
        for entry in quote_result.get("applied", [])
    ]
    rejected = [
        PromotionRejectedDetailOut(
            rule=entry["rule"],
            name=rule_index.get(entry["rule"], {}).get("name"),
            promotion_type=rule_index.get(entry["rule"], {}).get("promotion_type"),
            reason=entry["reason"],
        )
        for entry in quote_result.get("rejected", [])
    ]
    return applied, rejected


def _load_cart_items(db: Session, user_id: str) -> list[CartItem]:
    return list(
        db.scalars(
            select(CartItem)
            .where(CartItem.user_id == user_id)
            .order_by(asc(CartItem.created_at), asc(CartItem.id))
        )
    )


def _quote_request_from_cart(user: User, cart_items: list[CartItem]) -> QuoteRequest:
    if len(cart_items) > 30:
        raise HTTPException(400, "cart cannot exceed 30 distinct line items")
    lines: list[CartLine] = []
    for item in cart_items:
        product = item.product
        if not product.active:
            raise HTTPException(409, f"product {product.sku} is no longer active")
        lines.append(
            CartLine(
                sku=product.sku,
                category=product.category.slug,
                quantity=item.quantity,
                unit_price_minor=product.price_minor,
            )
        )
    return QuoteRequest(
        customer_id=user.id,
        visit_number=user.visit_count + 1,
        lines=lines,
    )


def build_cart_response(
    db: Session,
    user: User,
    version: int,
    rules: CompiledRuleSet,
    compile_fn=compile_rules,
    *,
    persist_quote: bool = False,
) -> CartOut:
    """Return customer's persistent cart priced via the P3 optimizer."""
    cart_items = _load_cart_items(db, user.id)
    visit_number = user.visit_count + 1
    if not cart_items:
        if persist_quote:
            raise HTTPException(400, "cart is empty")
        return CartOut(
            quote_id=None,
            rule_version=version,
            visit_number=visit_number,
            items=[],
            original_total_minor=0,
            total_discount_minor=0,
            final_total_minor=0,
            applied=[],
            rejected=[],
            line_allocations=[],
        )

    quote_req = _quote_request_from_cart(user, cart_items)
    quote_result = evaluate_quote(
        db, quote_req, version, rules, compile_fn, persist=persist_quote, commit=persist_quote
    )
    applied, rejected = enrich_promotion_breakdown(quote_result, rules)
    alloc_by_line = {line["line"]: line for line in quote_result["line_allocations"]}

    item_outs: list[CartItemOut] = []
    for idx, cart_item in enumerate(cart_items, 1):
        prod = cart_item.product
        alloc = alloc_by_line[idx]
        item_outs.append(
            CartItemOut(
                id=cart_item.id,
                product_id=prod.id,
                sku=prod.sku,
                name=prod.name,
                category_slug=prod.category.slug,
                category_name=prod.category.name,
                image_url=prod.image_url,
                unit_price_minor=prod.price_minor,
                quantity=cart_item.quantity,
                stock_quantity=prod.stock_quantity,
                active=prod.active,
                line_number=idx,
                original_minor=alloc["original_minor"],
                discount_minor=alloc["discount_minor"],
                final_minor=alloc["final_minor"],
            )
        )

    return CartOut(
        quote_id=quote_result["quote_id"] if persist_quote else None,
        rule_version=version,
        visit_number=visit_number,
        items=item_outs,
        original_total_minor=quote_result["original_total"],
        total_discount_minor=quote_result["total_discount"],
        final_total_minor=quote_result["final_total"],
        applied=applied,
        rejected=rejected,
        line_allocations=quote_result["line_allocations"],
    )


def _claim_once_per_30_days(
    db: Session,
    customer_id: str,
    order_id: str,
    applied_entries: list[dict],
    rules: CompiledRuleSet,
    dialect_name: str,
) -> None:
    rule_map = {r["id"]: r for r in rules.rules}
    now = datetime.now(timezone.utc)
    cutoff = now - timedelta(days=30)
    window_key = str(int(now.timestamp()) // (30 * 24 * 60 * 60))

    for entry in applied_entries:
        rule = rule_map.get(entry["rule"])
        if not rule or rule["promotion_type"] != "once_per_30_days":
            continue
        promo_id = rule["id"]
        if dialect_name == "postgresql":
            key = f"{customer_id}:{promo_id}"
            db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": key})
        existing = db.scalar(
            select(Redemption)
            .where(
                Redemption.customer_id == customer_id,
                Redemption.promotion_id == promo_id,
                Redemption.created_at >= cutoff,
                Redemption.status.in_(["reserved", "redeemed"]),
            )
            .limit(1)
        )
        if existing and not (existing.status == "reserved" and _as_utc(existing.expires_at) <= now):
            raise HTTPException(409, f"promotion {promo_id} already claimed within 30 days")
        if existing:
            existing.status = "released"

        row = db.scalar(
            select(Redemption)
            .where(
                Redemption.customer_id == customer_id,
                Redemption.promotion_id == promo_id,
                Redemption.window_key == window_key,
            )
            .with_for_update()
        )
        if row and (row.status == "released" or (row.status == "reserved" and _as_utc(row.expires_at) <= now)):
            row.branch_id = order_id
            row.status = "redeemed"
            row.expires_at = now + timedelta(minutes=15)
            row.created_at = now
        elif row:
            raise HTTPException(409, f"promotion {promo_id} already claimed within 30 days")
        else:
            db.add(
                Redemption(
                    id=uuid4().hex,
                    customer_id=customer_id,
                    promotion_id=promo_id,
                    branch_id=order_id,
                    window_key=window_key,
                    status="redeemed",
                    expires_at=now + timedelta(minutes=15),
                    created_at=now,
                )
            )


def checkout_cart(
    db: Session,
    user: User,
    body: CheckoutIn,
    version: int,
    rules: CompiledRuleSet,
    compile_fn=compile_rules,
    dialect_name: str = "sqlite",
) -> Order:
    """Validate cart, stock, and quote; create order atomically and clear customer cart."""
    cart_items = _load_cart_items(db, user.id)
    if not cart_items:
        raise HTTPException(400, "cart is empty")

    # Lock / validate stock and active state in deterministic product order.
    # Lock only Product (of=Product) because Product.category uses lazy="joined"
    # (LEFT OUTER JOIN categories), and PostgreSQL rejects FOR UPDATE on outer-join nullable sides.
    locked_products: dict[str, Product] = {}
    for cart_item in sorted(cart_items, key=lambda item: item.product_id):
        product = db.scalar(
            select(Product)
            .where(Product.id == cart_item.product_id)
            .with_for_update(of=Product)
        )
        if not product or not product.active:
            raise HTTPException(409, f"product {cart_item.product.sku} is unavailable")
        if product.stock_quantity < cart_item.quantity:
            raise HTTPException(
                409,
                f"insufficient stock for {product.sku}: requested {cart_item.quantity}, available {product.stock_quantity}",
            )
        locked_products[product.id] = product

    quote_req = _quote_request_from_cart(user, cart_items)

    if body.quote_id:
        pinned_quote = db.get(Quote, body.quote_id)
        if not pinned_quote:
            raise HTTPException(404, "quote not found")
        if pinned_quote.request.get("customer_id") != user.id:
            raise HTTPException(403, "quote does not belong to current customer")
        if db.scalar(select(Order.id).where(Order.quote_id == pinned_quote.id)):
            raise HTTPException(409, "quote has already been used for an order")
        live_check = evaluate_quote(db, quote_req, version, rules, compile_fn, persist=False, commit=False)
        if (
            pinned_quote.rule_version != version
            or pinned_quote.request.get("lines") != quote_req.model_dump(mode="json")["lines"]
            or pinned_quote.response.get("final_total") != live_check["final_total"]
        ):
            raise HTTPException(409, "quote is stale; refresh cart pricing before checkout")
        quote_id = pinned_quote.id
        quote_result = pinned_quote.response
    else:
        quote_result = evaluate_quote(db, quote_req, version, rules, compile_fn, persist=True, commit=False)
        quote_id = quote_result["quote_id"]

    order_id = "ORD-" + uuid4().hex
    order_number = "APX-" + datetime.now(timezone.utc).strftime("%Y%m%d") + "-" + order_id[4:10].upper()

    _claim_once_per_30_days(db, user.id, order_id, quote_result.get("applied", []), rules, dialect_name)

    applied_out, rejected_out = enrich_promotion_breakdown(quote_result, rules)
    alloc_by_line = {line["line"]: line for line in quote_result["line_allocations"]}

    order = Order(
        id=order_id,
        order_number=order_number,
        user_id=user.id,
        quote_id=quote_id,
        rule_version=quote_result["rule_version"],
        status="confirmed",
        original_total_minor=quote_result["original_total"],
        total_discount_minor=quote_result["total_discount"],
        final_total_minor=quote_result["final_total"],
        refunded_total_minor=0,
        applied_promotions=[item.model_dump() for item in applied_out],
        rejected_promotions=[item.model_dump() for item in rejected_out],
        shipping_address=body.shipping_address.model_dump(),
        notes=body.notes.strip(),
    )
    db.add(order)

    for idx, cart_item in enumerate(cart_items, 1):
        product = locked_products[cart_item.product_id]
        product.stock_quantity -= cart_item.quantity
        alloc = alloc_by_line[idx]
        db.add(
            OrderItem(
                id="OI-" + uuid4().hex,
                order_id=order_id,
                product_id=product.id,
                line_number=idx,
                sku=product.sku,
                product_name=product.name,
                category_slug=product.category.slug,
                quantity=cart_item.quantity,
                returned_quantity=0,
                unit_price_minor=product.price_minor,
                original_minor=alloc["original_minor"],
                discount_minor=alloc["discount_minor"],
                final_minor=alloc["final_minor"],
                unit_allocations=alloc["units"],
            )
        )
        db.delete(cart_item)

    user_row = db.get(User, user.id)
    user_row.visit_count += 1

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "checkout conflict; please retry") from exc
    db.refresh(order)
    return order


def cancel_order(db: Session, order: Order) -> Order:
    """Cancel a confirmed/processing order, restoring stock, visit count, and 30-day redemptions."""
    if order.status not in CANCELLABLE_STATUSES:
        raise HTTPException(409, f"order in status '{order.status}' cannot be cancelled")

    for item in order.items:
        product = db.get(Product, item.product_id)
        if product:
            product.stock_quantity += item.quantity - item.returned_quantity

    redemptions = db.scalars(
        select(Redemption).where(
            Redemption.customer_id == order.user_id,
            Redemption.branch_id == order.id,
            Redemption.status == "redeemed",
        )
    ).all()
    for redemption in redemptions:
        redemption.status = "released"

    owner = db.get(User, order.user_id)
    if owner and owner.visit_count > 0:
        owner.visit_count -= 1

    order.status = "cancelled"
    order.cancelled_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(order)
    return order


def process_partial_return(db: Session, order: Order, actor: User, body: OrderReturnIn) -> OrderReturn:
    """Process a partial or full return using quote-time unit allocations via calculate_partial_return."""
    if order.status not in RETURNABLE_STATUSES:
        raise HTTPException(409, f"order in status '{order.status}' cannot be returned")

    quote = db.get(Quote, order.quote_id)
    if not quote:
        raise HTTPException(500, "order quote record is missing")

    items_by_line = {item.line_number: item for item in order.items}
    requested_by_line: dict[int, int] = {}
    for req in body.items:
        if req.line_number not in items_by_line:
            raise HTTPException(404, f"order line {req.line_number} not found")
        requested_by_line[req.line_number] = requested_by_line.get(req.line_number, 0) + req.quantity

    prev_cumulative = {item.line_number: item.returned_quantity for item in order.items}
    next_cumulative = dict(prev_cumulative)
    for line_no, add_qty in requested_by_line.items():
        item = items_by_line[line_no]
        remaining = item.quantity - item.returned_quantity
        if add_qty > remaining:
            raise HTTPException(
                409,
                f"cannot return {add_qty} units for line {line_no} ({item.sku}); only {remaining} returnable",
            )
        next_cumulative[line_no] = item.returned_quantity + add_qty

    try:
        prev_refund = calculate_partial_return(quote.response, prev_cumulative)
        next_refund = calculate_partial_return(quote.response, next_cumulative)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc

    refund_minor = next_refund - prev_refund

    return_lines_payload: list[dict] = []
    for line_no, add_qty in sorted(requested_by_line.items()):
        item = items_by_line[line_no]
        single_line_prev = calculate_partial_return(quote.response, {line_no: item.returned_quantity})
        single_line_next = calculate_partial_return(quote.response, {line_no: item.returned_quantity + add_qty})
        line_refund = single_line_next - single_line_prev

        item.returned_quantity += add_qty
        product = db.get(Product, item.product_id)
        if product:
            product.stock_quantity += add_qty
        return_lines_payload.append(
            {
                "line_number": line_no,
                "sku": item.sku,
                "quantity": add_qty,
                "refund_minor": line_refund,
            }
        )

    order_return = OrderReturn(
        id="RET-" + uuid4().hex,
        order_id=order.id,
        user_id=actor.id,
        reason=body.reason.strip(),
        items=return_lines_payload,
        refund_minor=refund_minor,
    )
    db.add(order_return)
    order.refunded_total_minor += refund_minor
    if all(i.returned_quantity == i.quantity for i in order.items):
        order.status = "returned"
    else:
        order.status = "partially_returned"

    db.commit()
    db.refresh(order_return)
    return order_return
