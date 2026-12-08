"""Deterministic, bounded best-price promotion search. All amounts are minor units."""
from dataclasses import dataclass
from datetime import datetime, timezone
from itertools import combinations
from dataclasses import field
from typing import Any


class SearchLimitExceeded(Exception):
    pass


@dataclass(frozen=True)
class Action:
    rule: dict
    units: tuple[int, ...]
    savings: tuple[tuple[int, int], ...]
    total_saving: int


@dataclass(frozen=True)
class CompiledRuleSet:
    rules: tuple[dict, ...]
    by_sku: dict[str, tuple[dict, ...]] = field(default_factory=dict)
    by_category: dict[str, tuple[dict, ...]] = field(default_factory=dict)
    unrestricted: tuple[dict, ...] = ()


def compile_rules(rules: list[dict]) -> CompiledRuleSet:
    by_sku: dict[str, list[dict]] = {}
    by_category: dict[str, list[dict]] = {}
    unrestricted = []
    ordered = tuple(sorted(rules, key=lambda r: (r.get("priority", 100), r["id"])))
    for rule in ordered:
        eligibility = rule.get("eligibility") or {}
        skus = eligibility.get("skus", [])
        categories = eligibility.get("categories", [])
        if not skus and not categories:
            unrestricted.append(rule)
        for sku in skus:
            by_sku.setdefault(sku, []).append(rule)
        for category in categories:
            by_category.setdefault(category, []).append(rule)
    return CompiledRuleSet(ordered,
                           {k: tuple(v) for k, v in by_sku.items()},
                           {k: tuple(v) for k, v in by_category.items()},
                           tuple(unrestricted))


def _relevant_rules(rules: list[dict] | CompiledRuleSet, request: dict):
    if not isinstance(rules, CompiledRuleSet):
        return rules
    skus = {line["sku"] for line in request["lines"]}
    categories = {line["category"] for line in request["lines"]}
    potential = {r["id"] for r in rules.unrestricted}
    for sku in skus:
        potential.update(r["id"] for r in rules.by_sku.get(sku, ()))
    for category in categories:
        potential.update(r["id"] for r in rules.by_category.get(category, ()))
    # Rules with both SKU and category selectors must satisfy both indexes.
    return [r for r in rules.rules if r["id"] in potential and
            (not (r.get("eligibility") or {}).get("skus") or bool(skus.intersection((r.get("eligibility") or {}).get("skus", [])))) and
            (not (r.get("eligibility") or {}).get("categories") or bool(categories.intersection((r.get("eligibility") or {}).get("categories", []))))]


def _matches(rule: dict, cart: list[dict], request: dict) -> list[int]:
    eligibility = rule.get("eligibility") or {}
    wanted_skus = set(eligibility.get("skus", []))
    wanted_categories = set(eligibility.get("categories", []))
    if eligibility.get("customer_ids") and request.get("customer_id") not in eligibility["customer_ids"]:
        return []
    if rule["promotion_type"] == "nth_visit":
        if request.get("visit_number") != (rule.get("discount") or {}).get("visit_number"):
            return []
    now = datetime.now(timezone.utc)
    for key, check in (("starts_at", lambda dt: now >= dt), ("ends_at", lambda dt: now < dt)):
        value = rule.get(key)
        if value:
            dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            if not check(dt):
                return []
    out = []
    for i, unit in enumerate(cart):
        if (not wanted_skus or unit["sku"] in wanted_skus) and (not wanted_categories or unit["category"] in wanted_categories):
            out.append(i)
    return out


def _discount(rule: dict, unit: dict, config: dict) -> int:
    kind = rule["promotion_type"]
    if kind in ("item_percentage", "category_percentage"):
        amount = unit["price"] * config.get("percent", 0) // 100
    else:
        amount = config.get("amount_minor", 0)
    return min(unit["price"], amount)


def _allocate(amount: int, line_values: list[int]) -> list[int]:
    total = sum(line_values)
    if amount <= 0 or total <= 0:
        return [0] * len(line_values)
    amount = min(amount, total)
    floors = [amount * v // total for v in line_values]
    remainder = amount - sum(floors)
    # Assessment tie rule: equal fractional remainders go to later cart lines.
    order = sorted(range(len(line_values)), key=lambda i: (-(amount * line_values[i] % total), -i))
    for i in order[:remainder]:
        floors[i] += 1
    return floors


def _actions(rules: list[dict], cart: list[dict], request: dict) -> tuple[list[Action], list[dict]]:
    actions: list[Action] = []
    ineligible = []
    for rule in sorted((r for r in rules if r.get("active", True)), key=lambda r: (r.get("priority", 100), r["id"])):
        kind, cfg = rule["promotion_type"], rule.get("discount") or {}
        eligible = _matches(rule, cart, request)
        if not eligible:
            ineligible.append({"rule": rule["id"], "reason": "ineligible"})
            continue
        if kind in ("item_percentage", "item_fixed", "category_percentage", "category_fixed", "nth_visit", "once_per_30_days"):
            for idx in eligible:
                saving = _discount(rule, cart[idx], cfg)
                if saving:
                    actions.append(Action(rule, (idx,), ((idx, saving),), saving))
        elif kind == "buy_x_get_y":
            buy_count = cfg.get("buy_quantity", 0)
            free_count = cfg.get("get_quantity", 1)
            buy_skus = set(cfg.get("buy_skus", []))
            free_skus = set(cfg.get("get_skus", []))
            buys = [i for i in eligible if not buy_skus or cart[i]["sku"] in buy_skus]
            gift_candidates = [i for i in eligible if not free_skus or cart[i]["sku"] in free_skus]
            for buyset in combinations(buys, buy_count):
                gifts = [i for i in gift_candidates if i not in buyset]
                for giftset in combinations(gifts, free_count):
                    gift_indices = tuple(sorted(giftset))
                    saving_units = sorted(gift_indices, key=lambda i: (cart[i]["price"], cart[i]["sku"], i))[:free_count]
                    saving = sum(cart[i]["price"] for i in saving_units)
                    if saving:
                        units = tuple(sorted((*buyset, *giftset)))
                        actions.append(Action(rule, units, tuple((i, cart[i]["price"]) for i in saving_units), saving))
        elif kind == "bundle":
            count = cfg.get("quantity", 0)
            if count > 0:
                for group in combinations(eligible, count):
                    prices = [cart[i]["price"] for i in group]
                    saving = max(0, sum(prices) - cfg.get("bundle_price_minor", 0))
                    alloc = _allocate(saving, prices)
                    if saving:
                        actions.append(Action(rule, tuple(sorted(group)), tuple((i, d) for i, d in zip(group, alloc) if d), saving))
        # Order threshold rules are applied to the post-item subtotal below.
    actions.sort(key=lambda a: (a.rule.get("priority", 100), a.rule["id"], a.units))
    return actions, ineligible


def price_cart(rules: list[dict] | CompiledRuleSet, request: dict, node_limit: int = 200000, action_limit: int = 800) -> dict[str, Any]:
    rules = _relevant_rules(rules, request)
    cart = []
    line_ids = []
    sku_counts: dict[str, int] = {}
    for line_no, line in enumerate(request["lines"], 1):
        for unit_no in range(1, line["quantity"] + 1):
            sku_counts[line["sku"]] = sku_counts.get(line["sku"], 0) + 1
            unit_id = f"{line['sku']}#{sku_counts[line['sku']]}"
            cart.append({"sku": line["sku"], "category": line["category"], "price": line["unit_price_minor"], "line": line_no, "id": unit_id})
            line_ids.append(unit_id)
    original = sum(u["price"] for u in cart)
    rule_list = list(rules.rules) if isinstance(rules, CompiledRuleSet) else rules
    actions, ineligible = _actions(rule_list, cart, request)
    order_rules = sorted((r for r in rule_list if r.get("active", True) and r["promotion_type"] == "order_threshold"), key=lambda r: (r.get("priority", 100), r["id"]))
    if len(actions) + len(order_rules) > action_limit:
        raise SearchLimitExceeded(f"pricing generated {len(actions) + len(order_rules)} candidate actions; limit is {action_limit}")
    order_upper = sum(min(original, (r.get("discount") or {}).get("amount_minor", original * (r.get("discount") or {}).get("percent", 0) // 100)) for r in order_rules)
    suffix = [0] * (len(actions) + 1)
    for i in range(len(actions) - 1, -1, -1):
        suffix[i] = suffix[i + 1] + actions[i].total_saving
    best_saving = -1
    best_selected: list[int] = []
    best_order_selected: list[tuple[dict, int, list[int]]] = []
    nodes = 0
    selected: list[int] = []
    consumed: set[int] = set()
    group_owners: dict[str, str] = {}

    def visit(pos: int, saving: int):
        nonlocal nodes, best_saving, best_selected, best_order_selected
        nodes += 1
        if nodes > node_limit:
            raise SearchLimitExceeded(f"pricing search exceeded {node_limit} states")
        if saving + suffix[pos] + order_upper <= best_saving:
            return
        if pos == len(actions):
            picked_orders: list[tuple[dict, int, list[int]]] = []
            item_discounts = [0] * len(cart)
            for action_pos in selected:
                for unit_i, amount in actions[action_pos].savings:
                    item_discounts[unit_i] += amount
            item_subtotal = original - sum(item_discounts)

            def choose_order(order_pos: int, subtotal: int, discounts: list[int], chosen: list[tuple[dict, int, list[int]]], owners: dict[str, str], total: int):
                nonlocal nodes, best_saving, best_selected, best_order_selected
                nodes += 1
                if nodes > node_limit:
                    raise SearchLimitExceeded(f"pricing search exceeded {node_limit} states")
                if order_pos == len(order_rules):
                    if saving + total > best_saving:
                        best_saving = saving + total
                        best_selected = selected.copy()
                        best_order_selected = chosen.copy()
                    return
                rule = order_rules[order_pos]
                cfg = rule.get("discount") or {}
                eligible = bool(_matches(rule, cart, request))
                group = rule.get("exclusivity_group")
                if eligible and subtotal >= cfg.get("threshold_minor", 0) and (not group or group not in owners):
                    current = [cart[i]["price"] - discounts[i] for i in range(len(cart))]
                    amount = min(subtotal, cfg.get("amount_minor", subtotal * cfg.get("percent", 0) // 100))
                    allocation = _allocate(amount, current)
                    next_discounts = [discounts[i] + allocation[i] for i in range(len(cart))]
                    if group:
                        owners[group] = rule["id"]
                    chosen.append((rule, amount, allocation))
                    choose_order(order_pos + 1, subtotal - amount, next_discounts, chosen, owners, total + amount)
                    chosen.pop()
                    if group:
                        del owners[group]
                choose_order(order_pos + 1, subtotal, discounts, chosen, owners, total)

            choose_order(0, item_subtotal, item_discounts.copy(), [], group_owners.copy(), 0)
            return
        action = actions[pos]
        rule_id = action.rule["id"]
        group = action.rule.get("exclusivity_group")
        owner = group_owners.get(group) if group else None
        if not any(i in consumed for i in action.units) and (owner is None or owner == rule_id):
            selected.append(pos)
            consumed.update(action.units)
            if group and owner is None:
                group_owners[group] = rule_id
            visit(pos + 1, saving + action.total_saving)
            for i in action.units:
                consumed.remove(i)
            selected.pop()
            if group and owner is None:
                del group_owners[group]
        visit(pos + 1, saving)

    visit(0, 0)
    line_saving = [0] * len(cart)
    applied_by_rule: dict[str, dict] = {}
    for idx in best_selected:
        action = actions[idx]
        entry = applied_by_rule.setdefault(action.rule["id"], {"rule": action.rule["id"], "units": [], "saving": 0})
        entry["units"].extend(line_ids[i] for i in action.units)
        entry["saving"] += action.total_saving
        for unit_i, amount in action.savings:
            line_saving[unit_i] += amount

    applied_ids = set(applied_by_rule)
    for rule, amount, allocation in best_order_selected:
        for i, discount in enumerate(allocation):
            line_saving[i] += discount
        applied_by_rule[rule["id"]] = {"rule": rule["id"], "units": list(line_ids), "saving": amount}
        applied_ids.add(rule["id"])
    subtotal = original - sum(line_saving)

    rejected = list(ineligible)
    selected_order_groups = {rule.get("exclusivity_group"): rule["id"] for rule, _, _ in best_order_selected if rule.get("exclusivity_group")}
    for rule in order_rules:
        if rule["id"] in applied_ids:
            continue
        group_owner = selected_order_groups.get(rule.get("exclusivity_group")) if rule.get("exclusivity_group") else None
        reason = "exclusive_with" if group_owner else "worse_total" if _matches(rule, cart, request) else "ineligible"
        rejected.append({"rule": rule["id"], "reason": reason})
    for action in actions:
        rid = action.rule["id"]
        if rid in applied_ids:
            continue
        overlap = any(i in {j for selected_idx in best_selected for j in actions[selected_idx].units} for i in action.units)
        selected_rules = [actions[j].rule for j in best_selected] + [rule for rule, _, _ in best_order_selected]
        same_group = action.rule.get("exclusivity_group") and any(
            ruleset.get("id") != rid and ruleset.get("exclusivity_group") == action.rule.get("exclusivity_group")
            for ruleset in selected_rules)
        reason = "exclusive_with" if same_group else "worse_total" if overlap else "priority_tie_break"
        rejected.append({"rule": rid, "reason": reason})
    # Emit one rejection per rule, with deterministic first reason.
    rejected = list({item["rule"]: item for item in reversed(rejected)}.values())
    original_by_line: dict[int, int] = {}
    discount_by_line: dict[int, int] = {}
    for i, unit in enumerate(cart):
        original_by_line[unit["line"]] = original_by_line.get(unit["line"], 0) + unit["price"]
        discount_by_line[unit["line"]] = discount_by_line.get(unit["line"], 0) + line_saving[i]
    return {"rule_version": None, "original_total": original, "final_total": subtotal,
            "total_discount": original - subtotal, "applied": list(applied_by_rule.values()),
            "rejected": rejected,
            "line_allocations": [{"line": n, "quantity": sum(1 for u in cart if u["line"] == n), "original_minor": original_by_line[n], "discount_minor": discount_by_line.get(n, 0), "final_minor": original_by_line[n] - discount_by_line.get(n, 0), "units": [{"unit_id": u["id"], "original_minor": u["price"], "discount_minor": line_saving[i], "final_minor": u["price"] - line_saving[i]} for i, u in enumerate(cart) if u["line"] == n]} for n in sorted(original_by_line)],
            "search_nodes": nodes}


def calculate_partial_return(quote: dict, returned_quantities: dict[int, int]) -> int:
    """Refund returned units at their actual quote-time discounted unit value."""
    refund = 0
    for line in quote["line_allocations"]:
        line_no = line["line"]
        quantity = returned_quantities.get(line_no, 0)
        if quantity < 0 or quantity > line["quantity"]:
            raise ValueError(f"invalid returned quantity for line {line_no}")
        # Use the exact quote-time unit allocation, preserving BOGO/free-unit behavior.
        refund += sum(unit["final_minor"] for unit in line["units"][:quantity])
    return refund
