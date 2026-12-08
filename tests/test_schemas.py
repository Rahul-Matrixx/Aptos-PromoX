import pytest
from pydantic import ValidationError
from app.schemas import PromotionIn


def test_invalid_percentage_is_rejected():
    with pytest.raises(ValidationError):
        PromotionIn(id="bad", name="Bad", promotion_type="item_percentage", discount={"percent": 150})


def test_missing_fixed_value_is_rejected():
    with pytest.raises(ValidationError):
        PromotionIn(id="bad", name="Bad", promotion_type="item_fixed", discount={})
