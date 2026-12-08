from app.services.pricing import SearchLimitExceeded, _allocate, calculate_partial_return, price_cart


def promo(id, kind, discount, priority=100, group=None, eligibility=None):
    return {"id": id, "name": id, "promotion_type": kind, "discount": discount,
            "priority": priority, "exclusivity_group": group, "eligibility": eligibility or {}, "active": True}


def quote(lines, rules, limit=200000):
    return price_cart(rules, {"customer_id": "c1", "visit_number": 2, "lines": lines}, limit)


def test_assessment_golden_case_prefers_percentage():
    rules = [
        promo("X", "buy_x_get_y", {"buy_quantity": 2, "get_quantity": 1,
                                      "buy_skus": ["shirt"], "get_skus": ["cap"]}),
        promo("Y", "item_percentage", {"percent": 40}, eligibility={"skus": ["shirt"]}),
    ]
    result = quote([{"sku": "shirt", "category": "clothing", "quantity": 2, "unit_price_minor": 2000},
                    {"sku": "cap", "category": "accessory", "quantity": 1, "unit_price_minor": 1000}], rules)
    assert result["final_total"] == 3400
    assert result["applied"][0]["rule"] == "Y"


def test_greedy_bundle_trap_selects_overlapping_fixed_discounts():
    lines = [{"sku": s, "category": "c", "quantity": 1, "unit_price_minor": p}
             for s, p in [("a", 1000), ("b", 1000), ("c", 1000)]]
    rules = [promo("bundle", "bundle", {"quantity": 2, "bundle_price_minor": 100},
                   eligibility={"categories": ["c"]}),
             promo("a", "item_fixed", {"amount_minor": 900}, eligibility={"skus": ["a"]}),
             promo("b", "item_fixed", {"amount_minor": 900}, eligibility={"skus": ["b"]}),
             promo("c", "item_fixed", {"amount_minor": 900}, eligibility={"skus": ["c"]})]
    result = quote(lines, rules)
    assert result["final_total"] == 200
    assert {a["rule"] for a in result["applied"]} == {"bundle", "a"}


def test_exclusive_group_and_deterministic_priority_tie():
    lines = [{"sku": "x", "category": "c", "quantity": 1, "unit_price_minor": 1000}]
    rules = [promo("z", "item_fixed", {"amount_minor": 500}, 20, "g"),
             promo("a", "item_fixed", {"amount_minor": 500}, 10, "g")]
    first = quote(lines, rules)
    second = quote(lines, list(reversed(rules)))
    assert first == second
    assert first["applied"][0]["rule"] == "a"
    assert first["rejected"][0]["reason"] == "exclusive_with"


def test_fixed_category_bundle_order_discount_and_nth_visit():
    lines = [{"sku": "x", "category": "c", "quantity": 1, "unit_price_minor": 1000},
             {"sku": "y", "category": "c", "quantity": 1, "unit_price_minor": 1000}]
    rules = [promo("cat", "category_fixed", {"amount_minor": 100}, eligibility={"categories": ["c"]}),
             promo("nth", "nth_visit", {"visit_number": 2, "amount_minor": 50}, eligibility={"skus": ["x"]}),
             promo("order", "order_threshold", {"threshold_minor": 1000, "amount_minor": 200})]
    result = quote(lines, rules)
    assert result["final_total"] == 1600
    assert result["total_discount"] == 400


def test_largest_remainder_and_partial_return_use_quote_allocation():
    assert _allocate(1000, [1000, 1000, 1000]) == [333, 333, 334]
    result = quote([{"sku": "a", "category": "c", "quantity": 1, "unit_price_minor": 1000},
                    {"sku": "b", "category": "c", "quantity": 1, "unit_price_minor": 1000},
                    {"sku": "c", "category": "c", "quantity": 1, "unit_price_minor": 1000}],
                   [promo("order", "order_threshold", {"threshold_minor": 1, "amount_minor": 1000})])
    assert [x["discount_minor"] for x in result["line_allocations"]] == [333, 333, 334]
    assert calculate_partial_return(result, {1: 1}) == 667


def test_partial_return_preserves_free_unit_allocation():
    result = quote([{"sku": "a", "category": "c", "quantity": 2, "unit_price_minor": 1000}],
                   [promo("bogo", "buy_x_get_y", {"buy_quantity": 1, "get_quantity": 1,
                                                    "buy_skus": ["a"], "get_skus": ["a"]})])
    assert [u["final_minor"] for u in result["line_allocations"][0]["units"]] == [1000, 0]
    assert calculate_partial_return(result, {1: 1}) == 1000


def test_once_per_30_days_and_inactive_rules():
    lines = [{"sku": "x", "category": "c", "quantity": 1, "unit_price_minor": 1000}]
    result = quote(lines, [promo("inactive", "item_fixed", {"amount_minor": 1000}, eligibility={"skus": ["x"]}) | {"active": False},
                           promo("once", "once_per_30_days", {"amount_minor": 100}, eligibility={"skus": ["x"]})])
    assert result["final_total"] == 900


def test_best_price_can_skip_item_offer_to_keep_order_threshold():
    lines = [{"sku": "x", "category": "c", "quantity": 1, "unit_price_minor": 1000}]
    rules = [promo("item", "item_percentage", {"percent": 20}, eligibility={"skus": ["x"]}),
             promo("order", "order_threshold", {"threshold_minor": 900, "amount_minor": 500})]
    result = quote(lines, rules)
    assert result["final_total"] == 500
    assert [x["rule"] for x in result["applied"]] == ["order"]


def test_search_limit_fails_closed():
    rules = [promo(str(i), "item_percentage", {"percent": i}, eligibility={"skus": ["x"]}) for i in range(1, 10)]
    lines = [{"sku": "x", "category": "c", "quantity": 2, "unit_price_minor": 1000}]
    try:
        quote(lines, rules, limit=3)
    except SearchLimitExceeded:
        return
    assert False, "expected bounded search failure"


def test_many_order_actions_also_respect_action_limit():
    rules = [promo(f"o{i}", "order_threshold", {"threshold_minor": 1, "amount_minor": 1}) for i in range(5)]
    lines = [{"sku": "x", "category": "c", "quantity": 1, "unit_price_minor": 1000}]
    try:
        price_cart(rules, {"customer_id": "c1", "visit_number": 2, "lines": lines}, 200000, 3)
    except SearchLimitExceeded:
        return
    assert False, "expected bounded order-action failure"
