from datetime import datetime
import re
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class PromotionIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=200)
    promotion_type: Literal["item_percentage", "item_fixed", "category_percentage", "category_fixed", "buy_x_get_y", "bundle", "order_threshold", "nth_visit", "once_per_30_days"]
    priority: int = 100
    exclusivity_group: str | None = None
    eligibility: dict[str, Any] = Field(default_factory=dict)
    discount: dict[str, Any] = Field(default_factory=dict)
    active: bool = True
    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @model_validator(mode="after")
    def validate_rule(self):
        if self.starts_at and self.ends_at and self.starts_at >= self.ends_at:
            raise ValueError("starts_at must be earlier than ends_at")
        pct = self.discount.get("percent")
        if pct is not None and (not isinstance(pct, int) or not 0 <= pct <= 100):
            raise ValueError("discount.percent must be an integer from 0 to 100")
        for key in ("amount_minor", "threshold_minor", "bundle_price_minor", "buy_quantity", "get_quantity", "visit_number"):
            if key in self.discount and (not isinstance(self.discount[key], int) or self.discount[key] < 0):
                raise ValueError(f"discount.{key} must be a non-negative integer")
        cfg = self.discount
        if self.promotion_type in ("item_percentage", "category_percentage") and "percent" not in cfg:
            raise ValueError("percentage promotion requires discount.percent")
        if self.promotion_type in ("item_fixed", "category_fixed") and "amount_minor" not in cfg:
            raise ValueError("fixed promotion requires discount.amount_minor")
        if self.promotion_type == "buy_x_get_y" and (cfg.get("buy_quantity", 0) < 1 or cfg.get("get_quantity", 0) < 1):
            raise ValueError("buy_x_get_y requires positive buy_quantity and get_quantity")
        if self.promotion_type == "bundle" and (cfg.get("quantity", 0) < 2 or "bundle_price_minor" not in cfg):
            raise ValueError("bundle requires quantity >= 2 and bundle_price_minor")
        if self.promotion_type == "order_threshold" and ("threshold_minor" not in cfg or not ({"percent", "amount_minor"} & cfg.keys())):
            raise ValueError("order_threshold requires threshold_minor and percent or amount_minor")
        if self.promotion_type == "nth_visit" and (cfg.get("visit_number", 0) < 1 or not ({"percent", "amount_minor"} & cfg.keys())):
            raise ValueError("nth_visit requires visit_number and percent or amount_minor")
        if self.promotion_type == "once_per_30_days" and not ({"percent", "amount_minor"} & cfg.keys()):
            raise ValueError("once_per_30_days requires percent or amount_minor")
        return self


class CartLine(BaseModel):
    sku: str
    category: str
    quantity: int = Field(gt=0, le=10000)
    unit_price_minor: int = Field(ge=0)


class QuoteRequest(BaseModel):
    customer_id: str | None = None
    visit_number: int | None = Field(default=None, ge=1)
    lines: list[CartLine] = Field(min_length=1, max_length=30)


class RedemptionIn(BaseModel):
    customer_id: str
    promotion_id: str
    branch_id: str
    action: Literal["reserve", "redeem", "release"] = "reserve"


def _normalize_email(value: str) -> str:
    cleaned = value.strip().lower()
    if not _EMAIL_RE.match(cleaned) or len(cleaned) > 255:
        raise ValueError("invalid email address")
    return cleaned


class UserRegisterIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=1, max_length=200)
    role: Literal["customer", "admin"] = "customer"

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("full_name must not be blank")
        return cleaned


class UserLoginIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=255)
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    email: str
    full_name: str
    role: Literal["customer", "admin"]
    is_active: bool
    visit_count: int
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


_SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def _normalize_slug(value: str) -> str:
    cleaned = value.strip().lower()
    if not _SLUG_RE.match(cleaned) or len(cleaned) > 120:
        raise ValueError("slug must contain lowercase letters, numbers, and hyphens only")
    return cleaned


class CategoryIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=1000)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("name must not be blank")
        return cleaned

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str) -> str:
        return _normalize_slug(value)


class CategoryUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str | None = Field(default=None, min_length=1, max_length=120)
    slug: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("name must not be blank")
        return cleaned

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, value: str | None) -> str | None:
        return _normalize_slug(value) if value is not None else None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    slug: str
    description: str
    created_at: datetime
    updated_at: datetime


class ProductIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sku: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)
    category_id: str | None = Field(default=None, min_length=1, max_length=40)
    category_slug: str | None = Field(default=None, min_length=1, max_length=120)
    price_minor: int = Field(ge=0)
    stock_quantity: int = Field(default=0, ge=0)
    image_url: str | None = Field(default=None, max_length=500)
    active: bool = True

    @field_validator("sku", "name")
    @classmethod
    def validate_non_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("field must not be blank")
        return cleaned

    @field_validator("category_slug")
    @classmethod
    def validate_category_slug(cls, value: str | None) -> str | None:
        return _normalize_slug(value) if value is not None else None

    @model_validator(mode="after")
    def validate_category_ref(self):
        if not self.category_id and not self.category_slug:
            raise ValueError("either category_id or category_slug is required")
        return self


class ProductUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    sku: str | None = Field(default=None, min_length=1, max_length=80)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    category_id: str | None = Field(default=None, min_length=1, max_length=40)
    category_slug: str | None = Field(default=None, min_length=1, max_length=120)
    price_minor: int | None = Field(default=None, ge=0)
    stock_quantity: int | None = Field(default=None, ge=0)
    image_url: str | None = Field(default=None, max_length=500)
    active: bool | None = None

    @field_validator("sku", "name")
    @classmethod
    def validate_non_blank(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("field must not be blank")
        return cleaned

    @field_validator("category_slug")
    @classmethod
    def validate_category_slug(cls, value: str | None) -> str | None:
        return _normalize_slug(value) if value is not None else None


class ProductOut(BaseModel):
    id: str
    sku: str
    name: str
    description: str
    category_id: str
    category_slug: str
    category_name: str
    price_minor: int
    stock_quantity: int
    image_url: str | None
    active: bool
    created_at: datetime
    updated_at: datetime


class ProductListOut(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    page_size: int
    total_pages: int


class CartItemAddIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product_id: str | None = Field(default=None, min_length=1, max_length=40)
    sku: str | None = Field(default=None, min_length=1, max_length=80)
    quantity: int = Field(default=1, ge=1, le=10000)

    @model_validator(mode="after")
    def validate_product_ref(self):
        if not self.product_id and not self.sku:
            raise ValueError("either product_id or sku is required")
        return self


class CartItemUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quantity: int = Field(ge=0, le=10000)


class CartItemOut(BaseModel):
    id: str
    product_id: str
    sku: str
    name: str
    category_slug: str
    category_name: str
    image_url: str | None
    unit_price_minor: int
    quantity: int
    stock_quantity: int
    active: bool
    line_number: int
    original_minor: int
    discount_minor: int
    final_minor: int


class PromotionAppliedDetailOut(BaseModel):
    rule: str
    name: str | None = None
    promotion_type: str | None = None
    units: list[str]
    saving: int


class PromotionRejectedDetailOut(BaseModel):
    rule: str
    name: str | None = None
    promotion_type: str | None = None
    reason: str


class CartOut(BaseModel):
    quote_id: str | None = None
    rule_version: int
    visit_number: int
    items: list[CartItemOut]
    original_total_minor: int
    total_discount_minor: int
    final_total_minor: int
    applied: list[PromotionAppliedDetailOut]
    rejected: list[PromotionRejectedDetailOut]
    line_allocations: list[dict[str, Any]]


class ShippingAddressIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    full_name: str = Field(min_length=1, max_length=200)
    phone: str = Field(min_length=5, max_length=30)
    line1: str = Field(min_length=1, max_length=300)
    line2: str = Field(default="", max_length=300)
    city: str = Field(min_length=1, max_length=100)
    state: str = Field(min_length=1, max_length=100)
    postal_code: str = Field(min_length=3, max_length=20)
    country: str = Field(default="IN", min_length=2, max_length=60)


class CheckoutIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quote_id: str | None = Field(default=None, min_length=1, max_length=40)
    shipping_address: ShippingAddressIn
    notes: str = Field(default="", max_length=1000)


class OrderItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    product_id: str
    line_number: int
    sku: str
    product_name: str
    category_slug: str
    quantity: int
    returned_quantity: int
    unit_price_minor: int
    original_minor: int
    discount_minor: int
    final_minor: int
    unit_allocations: list[dict[str, Any]]


class OrderReturnItemIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    line_number: int = Field(ge=1)
    quantity: int = Field(ge=1, le=10000)


class OrderReturnIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    reason: str = Field(default="", max_length=500)
    items: list[OrderReturnItemIn] = Field(min_length=1, max_length=30)


class OrderReturnOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    order_id: str
    user_id: str
    reason: str
    items: list[dict[str, Any]]
    refund_minor: int
    created_at: datetime


class OrderStatusUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["confirmed", "processing", "shipped", "delivered", "cancelled"]


class OrderOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    order_number: str
    user_id: str
    quote_id: str
    rule_version: int
    status: str
    original_total_minor: int
    total_discount_minor: int
    final_total_minor: int
    refunded_total_minor: int
    applied_promotions: list[dict[str, Any]]
    rejected_promotions: list[dict[str, Any]]
    shipping_address: dict[str, Any]
    notes: str
    cancelled_at: datetime | None
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemOut]
    returns: list[OrderReturnOut]


class OrderListOut(BaseModel):
    items: list[OrderOut]
    total: int
    page: int
    page_size: int
    total_pages: int
