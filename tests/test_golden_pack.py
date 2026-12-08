import json
from pathlib import Path

from app.services.pricing import price_cart


def test_authored_40_cart_pack():
    cases = json.loads((Path(__file__).parents[1] / "harness" / "golden_carts.json").read_text(encoding="utf-8"))
    assert len(cases) == 40
    for case in cases:
        result = price_cart(case["rules"], {"customer_id": "golden", "lines": case["lines"]})
        assert result["final_total"] == case["expected_total"], case["name"]
        if case["name"].startswith("greedy-failure-"):
            assert case["greedy_total"] > case["expected_total"], case["name"]
