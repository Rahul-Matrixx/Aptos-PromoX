from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from uuid import uuid4
from threading import RLock
import math
import secrets
import time
from typing import Literal

from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import and_, asc, desc, func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import (
    CORS_ORIGINS,
    PROMOTION_ADMIN_API_KEY,
    RULE_REFRESH_SECONDS,
    SEARCH_ACTION_LIMIT,
    SEARCH_NODE_LIMIT,
)
from app.db import Base, SessionLocal, engine, get_db
from app.models import (
    CartItem,
    Category,
    Order,
    OrderItem,
    OrderReturn,
    Product,
    Promotion,
    PublishLock,
    Quote,
    Redemption,
    RuleVersion,
    User,
)
from app.schemas import (
    CartItemAddIn,
    CartItemUpdateIn,
    CartOut,
    CategoryIn,
    CategoryOut,
    CategoryUpdateIn,
    CheckoutIn,
    OrderListOut,
    OrderOut,
    OrderReturnIn,
    OrderReturnOut,
    OrderStatusUpdateIn,
    ProductIn,
    ProductListOut,
    ProductOut,
    ProductUpdateIn,
    PromotionIn,
    QuoteRequest,
    RedemptionIn,
    TokenOut,
    UserLoginIn,
    UserOut,
    UserRegisterIn,
)
from app.services.auth import (
    bearer_scheme,
    create_access_token,
    get_current_user,
    get_user_from_token,
    hash_password,
    verify_password,
)
from app.services.orders import (
    build_cart_response,
    cancel_order,
    checkout_cart,
    evaluate_quote,
    process_partial_return,
)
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
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
_snapshot_lock = RLock()
_snapshot_cache: tuple[int, CompiledRuleSet] = (0, compile_rules([]))
_snapshot_checked_at = 0.0


def require_promotion_admin(x_api_key: str | None = Header(default=None, alias="X-API-Key")) -> None:
    if not PROMOTION_ADMIN_API_KEY:
        raise HTTPException(503, "promotion management API key is not configured")
    if x_api_key is None or not secrets.compare_digest(
        x_api_key.encode("utf-8"), PROMOTION_ADMIN_API_KEY.encode("utf-8")
    ):
        raise HTTPException(401, "invalid or missing API key", headers={"WWW-Authenticate": "ApiKey"})


def require_promotion_admin_access(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> None:
    if credentials and credentials.scheme.lower() == "bearer":
        user = get_user_from_token(credentials.credentials, db)
        if user.role != "admin":
            raise HTTPException(403, "admin role required")
        return
    require_promotion_admin(x_api_key=x_api_key)


auth_router = APIRouter(tags=["auth"])


@auth_router.post("/register", response_model=TokenOut, status_code=201)
def register_user(
    body: UserRegisterIn,
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    if body.role == "admin":
        require_promotion_admin_access(x_api_key=x_api_key, credentials=credentials, db=db)
    existing = db.scalar(select(User).where(User.email == body.email))
    if existing:
        raise HTTPException(409, "email already registered")
    user = User(
        id="U-" + uuid4().hex,
        email=body.email,
        full_name=body.full_name,
        password_hash=hash_password(body.password),
        role=body.role,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "email already registered") from exc
    db.refresh(user)
    token, expires_in = create_access_token(user)
    return TokenOut(access_token=token, expires_in=expires_in, user=user)


@auth_router.post("/login", response_model=TokenOut)
def login_user(body: UserLoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == body.email))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(401, "invalid email or password")
    if not user.is_active:
        raise HTTPException(403, "user account is inactive")
    token, expires_in = create_access_token(user)
    return TokenOut(access_token=token, expires_in=expires_in, user=user)


@auth_router.get("/me", response_model=UserOut)
def get_me(user: User = Depends(get_current_user)):
    return user


app.include_router(auth_router, prefix="/auth")
app.include_router(auth_router, prefix="/api/auth", include_in_schema=False)


def _has_valid_api_key(x_api_key: str | None) -> bool:
    return bool(
        PROMOTION_ADMIN_API_KEY
        and x_api_key is not None
        and secrets.compare_digest(x_api_key.encode("utf-8"), PROMOTION_ADMIN_API_KEY.encode("utf-8"))
    )


def require_catalog_admin(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> None:
    if credentials and credentials.scheme.lower() == "bearer":
        user = get_user_from_token(credentials.credentials, db)
        if user.role != "admin":
            raise HTTPException(403, "admin role required")
        return
    if _has_valid_api_key(x_api_key):
        return
    raise HTTPException(401, "admin authentication required", headers={"WWW-Authenticate": "Bearer"})


def _is_catalog_admin(
    x_api_key: str | None = Header(default=None, alias="X-API-Key"),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> bool:
    if credentials and credentials.scheme.lower() == "bearer":
        user = get_user_from_token(credentials.credentials, db)
        return user.role == "admin"
    if x_api_key is not None:
        if _has_valid_api_key(x_api_key):
            return True
        raise HTTPException(401, "invalid API key", headers={"WWW-Authenticate": "ApiKey"})
    return False


def _product_out(row: Product) -> ProductOut:
    return ProductOut(
        id=row.id,
        sku=row.sku,
        name=row.name,
        description=row.description,
        category_id=row.category_id,
        category_slug=row.category.slug,
        category_name=row.category.name,
        price_minor=row.price_minor,
        stock_quantity=row.stock_quantity,
        image_url=row.image_url,
        active=row.active,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _resolve_category(db: Session, category_id: str | None, category_slug: str | None) -> Category:
    category = None
    if category_id:
        category = db.get(Category, category_id)
    elif category_slug:
        category = db.scalar(select(Category).where(Category.slug == category_slug))
    if not category:
        raise HTTPException(404, "category not found")
    return category


catalog_router = APIRouter(tags=["catalog"])


@catalog_router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db)):
    return list(db.scalars(select(Category).order_by(asc(Category.name))))


@catalog_router.get("/categories/{category_ref}", response_model=CategoryOut)
def get_category(category_ref: str, db: Session = Depends(get_db)):
    row = db.scalar(select(Category).where(or_(Category.id == category_ref, Category.slug == category_ref)))
    if not row:
        raise HTTPException(404, "category not found")
    return row


@catalog_router.post(
    "/categories",
    response_model=CategoryOut,
    status_code=201,
    dependencies=[Depends(require_catalog_admin)],
)
def create_category(body: CategoryIn, db: Session = Depends(get_db)):
    duplicate = db.scalar(
        select(Category).where(or_(Category.name == body.name, Category.slug == body.slug))
    )
    if duplicate:
        raise HTTPException(409, "category name or slug already exists")
    row = Category(id="CAT-" + uuid4().hex, **body.model_dump())
    db.add(row)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "category name or slug already exists") from exc
    db.refresh(row)
    return row


@catalog_router.put(
    "/categories/{category_id}",
    response_model=CategoryOut,
    dependencies=[Depends(require_catalog_admin)],
)
def update_category(category_id: str, body: CategoryUpdateIn, db: Session = Depends(get_db)):
    row = db.get(Category, category_id)
    if not row:
        raise HTTPException(404, "category not found")
    updates = body.model_dump(exclude_unset=True)
    for key, value in updates.items():
        setattr(row, key, value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "category name or slug already exists") from exc
    db.refresh(row)
    return row


@catalog_router.delete(
    "/categories/{category_id}",
    status_code=204,
    dependencies=[Depends(require_catalog_admin)],
)
def delete_category(category_id: str, db: Session = Depends(get_db)):
    row = db.get(Category, category_id)
    if not row:
        raise HTTPException(404, "category not found")
    linked_product = db.scalar(select(Product.id).where(Product.category_id == category_id).limit(1))
    if linked_product:
        raise HTTPException(409, "category has associated products")
    db.delete(row)
    db.commit()
    return Response(status_code=204)


@catalog_router.get("/products", response_model=ProductListOut)
def list_products(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    min_price_minor: int | None = Query(default=None, ge=0),
    max_price_minor: int | None = Query(default=None, ge=0),
    in_stock: bool | None = Query(default=None),
    include_inactive: bool = Query(default=False),
    sort: Literal["newest", "price_asc", "price_desc", "name_asc"] = Query(default="newest"),
    is_admin: bool = Depends(_is_catalog_admin),
    db: Session = Depends(get_db),
):
    if include_inactive and not is_admin:
        raise HTTPException(403, "admin role required to view inactive products")
    filters = []
    if not include_inactive:
        filters.append(Product.active.is_(True))
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Product.name.ilike(pattern),
                Product.sku.ilike(pattern),
                Product.description.ilike(pattern),
            )
        )
    if category and category.strip():
        cat_key = category.strip()
        filters.append(or_(Category.slug == cat_key, Category.id == cat_key))
    if min_price_minor is not None:
        filters.append(Product.price_minor >= min_price_minor)
    if max_price_minor is not None:
        filters.append(Product.price_minor <= max_price_minor)
    if in_stock is True:
        filters.append(Product.stock_quantity > 0)
    elif in_stock is False:
        filters.append(Product.stock_quantity == 0)

    order_map = {
        "newest": (desc(Product.created_at), asc(Product.sku)),
        "price_asc": (asc(Product.price_minor), asc(Product.sku)),
        "price_desc": (desc(Product.price_minor), asc(Product.sku)),
        "name_asc": (asc(Product.name), asc(Product.sku)),
    }

    base_stmt = select(Product).join(Category, Product.category_id == Category.id)
    count_stmt = select(func.count(Product.id)).join(Category, Product.category_id == Category.id)
    if filters:
        base_stmt = base_stmt.where(*filters)
        count_stmt = count_stmt.where(*filters)

    total = db.scalar(count_stmt) or 0
    total_pages = math.ceil(total / page_size) if total else 0
    rows = db.scalars(
        base_stmt.order_by(*order_map[sort]).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return ProductListOut(
        items=[_product_out(row) for row in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@catalog_router.get("/products/{product_ref}", response_model=ProductOut)
def get_product(
    product_ref: str,
    is_admin: bool = Depends(_is_catalog_admin),
    db: Session = Depends(get_db),
):
    row = db.scalar(select(Product).where(or_(Product.id == product_ref, Product.sku == product_ref)))
    if not row or (not row.active and not is_admin):
        raise HTTPException(404, "product not found")
    return _product_out(row)


@catalog_router.post(
    "/products",
    response_model=ProductOut,
    status_code=201,
    dependencies=[Depends(require_catalog_admin)],
)
def create_product(body: ProductIn, db: Session = Depends(get_db)):
    if db.scalar(select(Product.id).where(Product.sku == body.sku)):
        raise HTTPException(409, "product sku already exists")
    category = _resolve_category(db, body.category_id, body.category_slug)
    row = Product(
        id="P-" + uuid4().hex,
        sku=body.sku,
        name=body.name,
        description=body.description,
        category_id=category.id,
        price_minor=body.price_minor,
        stock_quantity=body.stock_quantity,
        image_url=body.image_url,
        active=body.active,
    )
    db.add(row)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "product sku already exists") from exc
    db.refresh(row)
    return _product_out(row)


def _apply_product_update(product_id: str, body: ProductUpdateIn, db: Session) -> ProductOut:
    row = db.get(Product, product_id)
    if not row:
        raise HTTPException(404, "product not found")
    updates = body.model_dump(exclude_unset=True)
    cat_id = updates.pop("category_id", None)
    cat_slug = updates.pop("category_slug", None)
    if cat_id is not None or cat_slug is not None:
        category = _resolve_category(db, cat_id, cat_slug)
        row.category = category
    for key, value in updates.items():
        setattr(row, key, value)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "product sku already exists") from exc
    db.refresh(row)
    return _product_out(row)


@catalog_router.put(
    "/products/{product_id}",
    response_model=ProductOut,
    dependencies=[Depends(require_catalog_admin)],
)
def update_product(product_id: str, body: ProductUpdateIn, db: Session = Depends(get_db)):
    return _apply_product_update(product_id, body, db)


@catalog_router.patch(
    "/products/{product_id}",
    response_model=ProductOut,
    dependencies=[Depends(require_catalog_admin)],
)
def patch_product(product_id: str, body: ProductUpdateIn, db: Session = Depends(get_db)):
    return _apply_product_update(product_id, body, db)


@catalog_router.delete(
    "/products/{product_id}",
    status_code=204,
    dependencies=[Depends(require_catalog_admin)],
)
def delete_product(product_id: str, db: Session = Depends(get_db)):
    row = db.get(Product, product_id)
    if not row:
        raise HTTPException(404, "product not found")
    db.delete(row)
    db.commit()
    return Response(status_code=204)


app.include_router(catalog_router)
app.include_router(catalog_router, prefix="/api", include_in_schema=False)


def _order_out(row: Order) -> OrderOut:
    return OrderOut(
        id=row.id,
        order_number=row.order_number,
        user_id=row.user_id,
        quote_id=row.quote_id,
        rule_version=row.rule_version,
        status=row.status,
        original_total_minor=row.original_total_minor,
        total_discount_minor=row.total_discount_minor,
        final_total_minor=row.final_total_minor,
        refunded_total_minor=row.refunded_total_minor,
        applied_promotions=row.applied_promotions,
        rejected_promotions=row.rejected_promotions,
        shipping_address=row.shipping_address,
        notes=row.notes,
        cancelled_at=row.cancelled_at,
        created_at=row.created_at,
        updated_at=row.updated_at,
        items=row.items,
        returns=row.returns,
    )


def _get_accessible_order(db: Session, order_ref: str, user: User) -> Order:
    order = db.scalar(select(Order).where(or_(Order.id == order_ref, Order.order_number == order_ref)))
    if not order:
        raise HTTPException(404, "order not found")
    if order.user_id != user.id and user.role != "admin":
        raise HTTPException(403, "not authorized to access this order")
    return order


cart_router = APIRouter(tags=["cart"])


@cart_router.get("/cart", response_model=CartOut)
def get_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    version, rules = _active_snapshot(db)
    return build_cart_response(db, user, version, rules, compile_rules, persist_quote=False)


@cart_router.post("/cart/items", response_model=CartOut, status_code=201)
def add_cart_item(
    body: CartItemAddIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    product = None
    if body.product_id:
        product = db.get(Product, body.product_id)
    elif body.sku:
        product = db.scalar(select(Product).where(Product.sku == body.sku))
    if not product or not product.active:
        raise HTTPException(404, "active product not found")

    existing = db.scalar(
        select(CartItem).where(CartItem.user_id == user.id, CartItem.product_id == product.id)
    )
    new_qty = (existing.quantity if existing else 0) + body.quantity
    if new_qty > 10000:
        raise HTTPException(422, "quantity cannot exceed 10000")
    if new_qty > product.stock_quantity:
        raise HTTPException(
            409,
            f"insufficient stock for {product.sku}: requested {new_qty}, available {product.stock_quantity}",
        )
    if existing:
        existing.quantity = new_qty
    else:
        line_count = db.scalar(select(func.count(CartItem.id)).where(CartItem.user_id == user.id)) or 0
        if line_count >= 30:
            raise HTTPException(400, "cart cannot exceed 30 distinct line items")
        db.add(CartItem(id="CI-" + uuid4().hex, user_id=user.id, product_id=product.id, quantity=body.quantity))
    db.commit()
    version, rules = _active_snapshot(db)
    return build_cart_response(db, user, version, rules, compile_rules, persist_quote=False)


def _update_cart_item_qty(
    product_ref: str,
    body: CartItemUpdateIn,
    user: User,
    db: Session,
) -> CartOut:
    cart_item = db.scalar(
        select(CartItem)
        .join(Product, CartItem.product_id == Product.id)
        .where(
            CartItem.user_id == user.id,
            or_(Product.id == product_ref, Product.sku == product_ref),
        )
    )
    if not cart_item:
        raise HTTPException(404, "cart item not found")
    if body.quantity == 0:
        db.delete(cart_item)
    else:
        product = cart_item.product
        if not product.active:
            raise HTTPException(409, f"product {product.sku} is no longer active")
        if body.quantity > product.stock_quantity:
            raise HTTPException(
                409,
                f"insufficient stock for {product.sku}: requested {body.quantity}, available {product.stock_quantity}",
            )
        cart_item.quantity = body.quantity
    db.commit()
    version, rules = _active_snapshot(db)
    return build_cart_response(db, user, version, rules, compile_rules, persist_quote=False)


@cart_router.put("/cart/items/{product_ref}", response_model=CartOut)
def replace_cart_item(
    product_ref: str,
    body: CartItemUpdateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _update_cart_item_qty(product_ref, body, user, db)


@cart_router.patch("/cart/items/{product_ref}", response_model=CartOut)
def patch_cart_item(
    product_ref: str,
    body: CartItemUpdateIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _update_cart_item_qty(product_ref, body, user, db)


@cart_router.delete("/cart/items/{product_ref}", response_model=CartOut)
def remove_cart_item(
    product_ref: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    cart_item = db.scalar(
        select(CartItem)
        .join(Product, CartItem.product_id == Product.id)
        .where(
            CartItem.user_id == user.id,
            or_(Product.id == product_ref, Product.sku == product_ref),
        )
    )
    if not cart_item:
        raise HTTPException(404, "cart item not found")
    db.delete(cart_item)
    db.commit()
    version, rules = _active_snapshot(db)
    return build_cart_response(db, user, version, rules, compile_rules, persist_quote=False)


@cart_router.delete("/cart", status_code=204)
def clear_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = db.scalars(select(CartItem).where(CartItem.user_id == user.id)).all()
    for item in items:
        db.delete(item)
    db.commit()
    return Response(status_code=204)


@cart_router.post("/cart/quote", response_model=CartOut, status_code=201)
def quote_cart(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    version, rules = _active_snapshot(db)
    return build_cart_response(db, user, version, rules, compile_rules, persist_quote=True)


order_router = APIRouter(tags=["orders"])


@order_router.post("/checkout", response_model=OrderOut, status_code=201)
def checkout(
    body: CheckoutIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    version, rules = _active_snapshot(db)
    order = checkout_cart(
        db,
        user,
        body,
        version,
        rules,
        compile_rules,
        dialect_name=engine.dialect.name,
    )
    return _order_out(order)


@order_router.post("/orders", response_model=OrderOut, status_code=201, include_in_schema=False)
def create_order_alias(
    body: CheckoutIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    version, rules = _active_snapshot(db)
    order = checkout_cart(
        db,
        user,
        body,
        version,
        rules,
        compile_rules,
        dialect_name=engine.dialect.name,
    )
    return _order_out(order)


@order_router.get("/orders", response_model=OrderListOut)
def list_my_orders(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=12, ge=1, le=100),
    status: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    filters = [Order.user_id == user.id]
    if status and status.strip():
        filters.append(Order.status == status.strip())
    total = db.scalar(select(func.count(Order.id)).where(*filters)) or 0
    total_pages = math.ceil(total / page_size) if total else 0
    rows = db.scalars(
        select(Order)
        .where(*filters)
        .order_by(desc(Order.created_at), desc(Order.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return OrderListOut(
        items=[_order_out(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@order_router.get("/orders/{order_ref}", response_model=OrderOut)
def get_order_detail(
    order_ref: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return _order_out(_get_accessible_order(db, order_ref, user))


@order_router.post("/orders/{order_ref}/cancel", response_model=OrderOut)
def cancel_customer_order(
    order_ref: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = _get_accessible_order(db, order_ref, user)
    return _order_out(cancel_order(db, order))


@order_router.post("/orders/{order_ref}/returns", response_model=OrderReturnOut, status_code=201)
def return_order_items(
    order_ref: str,
    body: OrderReturnIn,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    order = _get_accessible_order(db, order_ref, user)
    return process_partial_return(db, order, user, body)


@order_router.get(
    "/admin/orders",
    response_model=OrderListOut,
    dependencies=[Depends(require_catalog_admin)],
)
def list_all_orders_admin(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    status: str | None = Query(default=None),
    user_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    filters = []
    if status and status.strip():
        filters.append(Order.status == status.strip())
    if user_id and user_id.strip():
        filters.append(Order.user_id == user_id.strip())
    count_stmt = select(func.count(Order.id))
    list_stmt = select(Order)
    if filters:
        count_stmt = count_stmt.where(*filters)
        list_stmt = list_stmt.where(*filters)
    total = db.scalar(count_stmt) or 0
    total_pages = math.ceil(total / page_size) if total else 0
    rows = db.scalars(
        list_stmt.order_by(desc(Order.created_at), desc(Order.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()
    return OrderListOut(
        items=[_order_out(r) for r in rows],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


@order_router.patch(
    "/admin/orders/{order_ref}/status",
    response_model=OrderOut,
    dependencies=[Depends(require_catalog_admin)],
)
def update_order_status_admin(
    order_ref: str,
    body: OrderStatusUpdateIn,
    db: Session = Depends(get_db),
):
    order = db.scalar(select(Order).where(or_(Order.id == order_ref, Order.order_number == order_ref)))
    if not order:
        raise HTTPException(404, "order not found")
    if body.status == "cancelled":
        return _order_out(cancel_order(db, order))
    if order.status in ("cancelled", "returned", "partially_returned"):
        raise HTTPException(409, f"cannot change status from '{order.status}' to '{body.status}'")
    order.status = body.status
    db.commit()
    db.refresh(order)
    return _order_out(order)


app.include_router(cart_router)
app.include_router(cart_router, prefix="/api", include_in_schema=False)
app.include_router(order_router)
app.include_router(order_router, prefix="/api", include_in_schema=False)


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


p3_router = APIRouter()


@p3_router.get("/health")
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        version, _ = _latest_rules(db)
        return {"status": "ok", "rule_version": version}
    except Exception as exc:
        raise HTTPException(503, "database unavailable") from exc


@p3_router.post("/promotions", status_code=201, dependencies=[Depends(require_promotion_admin_access)])
def create_promotion(body: PromotionIn, db: Session = Depends(get_db)):
    if db.get(Promotion, body.id):
        raise HTTPException(409, "promotion id already exists")
    row = Promotion(**body.model_dump())
    db.add(row)
    db.commit()
    db.refresh(row)
    return _promotion_out(row)


@p3_router.get("/promotions")
def list_promotions(db: Session = Depends(get_db)):
    return [_promotion_out(r) for r in db.scalars(select(Promotion).order_by(Promotion.id))]


@p3_router.get("/promotions/versions")
def list_versions(db: Session = Depends(get_db)):
    rows = db.scalars(select(RuleVersion).order_by(desc(RuleVersion.version))).all()
    return [{"version": r.version, "count": len(r.rules), "created_at": r.created_at} for r in rows]


@p3_router.get("/promotions/{promotion_id}")
def get_promotion(promotion_id: str, db: Session = Depends(get_db)):
    row = db.get(Promotion, promotion_id)
    if not row:
        raise HTTPException(404, "promotion not found")
    return _promotion_out(row)


@p3_router.put("/promotions/{promotion_id}", dependencies=[Depends(require_promotion_admin_access)])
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


@p3_router.delete("/promotions/{promotion_id}", status_code=204, dependencies=[Depends(require_promotion_admin_access)])
def delete_promotion(promotion_id: str, db: Session = Depends(get_db)):
    row = db.get(Promotion, promotion_id)
    if not row:
        raise HTTPException(404, "promotion not found")
    db.delete(row)
    db.commit()
    return Response(status_code=204)


@p3_router.post("/promotions/publish", status_code=201, dependencies=[Depends(require_promotion_admin_access)])
def publish_promotions(db: Session = Depends(get_db)):
    global _snapshot_cache, _snapshot_checked_at
    try:
        if engine.dialect.name == "postgresql":
            db.execute(text("SELECT pg_advisory_xact_lock(71342027)"))
        lock = db.scalar(select(PublishLock).where(PublishLock.id == 1).with_for_update())
        if lock is None:
            db.add(PublishLock(id=1))
            db.flush()
        rules = [_promotion_out(row) for row in db.scalars(
            select(Promotion).where(Promotion.active.is_(True)).order_by(Promotion.priority, Promotion.id)
        )]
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


@p3_router.get("/promotions/versions/{version}")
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


@p3_router.post("/pricing/quote", status_code=201)
def create_quote(body: QuoteRequest, db: Session = Depends(get_db)):
    version, rules = _active_snapshot(db)
    return evaluate_quote(db, body, version, rules, compile_rules, persist=True, commit=True)


@p3_router.get("/quotes/{quote_id}")
def get_quote(quote_id: str, db: Session = Depends(get_db)):
    row = db.get(Quote, quote_id)
    if not row:
        raise HTTPException(404, "quote not found")
    return row.response


@p3_router.get("/quotes/{quote_id}/replay")
def replay_quote(quote_id: str, db: Session = Depends(get_db)):
    quote = db.get(Quote, quote_id)
    if not quote:
        raise HTTPException(404, "quote not found")
    version_row = db.get(RuleVersion, quote.rule_version)
    if not version_row:
        raise HTTPException(500, "original rule version is missing")
    try:
        excluded = set(quote.request.get("_excluded_rule_ids", []))
        replay_rules = compile_rules([r for r in version_row.rules if r["id"] not in excluded])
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


@p3_router.post("/redemptions", status_code=201)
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


@p3_router.get("/redemptions/{customer_id}")
def list_redemptions(customer_id: str, db: Session = Depends(get_db)):
    rows = db.scalars(select(Redemption).where(Redemption.customer_id == customer_id).order_by(desc(Redemption.created_at)))
    return [{"id": r.id, "promotion_id": r.promotion_id, "branch_id": r.branch_id,
             "status": r.status, "created_at": r.created_at, "expires_at": r.expires_at} for r in rows]


app.include_router(p3_router)
app.include_router(p3_router, prefix="/api", include_in_schema=False)
