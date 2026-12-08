from app.services.pricing import compile_rules, price_cart
from app.services.pricing import SearchLimitExceeded
from harness.data_generator import generate


def test_500_rule_load_fixture_collapses_to_one_action_per_cart_unit():
    workload = generate(seed=2027, lines=30, rules=500)
    request = {"customer_id": workload["customer_id"], "lines": workload["lines"]}
    result = price_cart(compile_rules(workload["rules"]), request, node_limit=200000, action_limit=800)

    unit_count = sum(line["quantity"] for line in workload["lines"])
    assert unit_count == 45
    assert result["candidate_actions"] == unit_count
    assert result["candidate_actions"] < len(workload["rules"])
    assert result["search_nodes"] <= 2 * unit_count + 2
    # Every generated rule is a positive ungrouped category discount; the
    # strongest eligible percentage wins independently for each unit.
    expected = sum((line["unit_price_minor"] - line["unit_price_minor"] * max(
        rule["discount"]["percent"] for rule in workload["rules"]
        if line["category"] in rule["eligibility"]["categories"]) // 100) * line["quantity"]
                   for line in workload["lines"])
    assert result["final_total"] == expected


def test_grouped_single_unit_actions_keep_rule_identity_for_exact_search():
    # Locally, A dominates B on the first unit while B dominates A on the
    # second. Since the rules share a group, the optimizer must choose one
    # rule across both units, and B's first-unit action must remain available.
    rules = [
        {"id": "A", "promotion_type": "item_fixed", "priority": 1,
         "exclusivity_group": "G", "eligibility": {}, "discount": {"amount_minor": 100}},
        {"id": "B", "promotion_type": "item_percentage", "priority": 2,
         "exclusivity_group": "G", "eligibility": {}, "discount": {"percent": 20}},
    ]
    request = {"lines": [
        {"sku": "low", "category": "c", "quantity": 1, "unit_price_minor": 400},
        {"sku": "high", "category": "c", "quantity": 1, "unit_price_minor": 1000},
    ]}
    result = price_cart(rules, request)
    assert result["final_total"] == 1120
    assert [entry["rule"] for entry in result["applied"]] == ["B"]
    assert result["applied"][0]["saving"] == 280


def test_multi_unit_candidate_generation_stops_at_configured_limit():
    rules = [{"id":"bundle", "promotion_type":"bundle", "priority":1,
              "eligibility":{}, "discount":{"quantity":2,"bundle_price_minor":1}}]
    request = {"lines":[{"sku":"a", "category":"c", "quantity":8, "unit_price_minor":1000}]}
    try:
        price_cart(rules, request, action_limit=10)
    except SearchLimitExceeded as exc:
        assert "during generation" in str(exc)
        return
    assert False, "bundle candidate generation should stop at its explicit limit"
