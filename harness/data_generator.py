"""Generate deterministic synthetic cart/rule workloads for the API harness."""
import argparse
import json
import random
from pathlib import Path


def generate(seed=2027, lines=30, rules=500):
    rng = random.Random(seed)
    cart = [{"sku": f"SKU-{i:03}", "category": f"CAT-{i % 8}", "quantity": 1 + (i % 2),
             "unit_price_minor": rng.randint(100, 20000)} for i in range(lines)]
    promos = []
    for i in range(rules):
        promos.append({"id": f"LOAD-{i:04}", "name": f"Load rule {i}",
                       "promotion_type": "item_percentage", "priority": rng.randrange(1, 101),
                       "eligibility": {"categories": [f"CAT-{i % 8}"]},
                       "discount": {"percent": 1 + (i % 50)}, "active": True})
    return {"customer_id": "load-customer", "lines": cart, "rules": promos}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=2027)
    parser.add_argument("--lines", type=int, default=30)
    parser.add_argument("--rules", type=int, default=500)
    parser.add_argument("--output", default="harness/generated_workload.json")
    args = parser.parse_args()
    path = Path(args.output)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(generate(args.seed, args.lines, args.rules), indent=2), encoding="utf-8")
    print(f"wrote {path} with {args.lines} lines and {args.rules} rules")


if __name__ == "__main__":
    main()
