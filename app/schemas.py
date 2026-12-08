from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator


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
