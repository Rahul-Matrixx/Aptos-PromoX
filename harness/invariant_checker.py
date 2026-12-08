"""Check quote money and determinism invariants from captured response JSON."""
import json
import sys
from pathlib import Path


def check(quote):
    assert quote["original_total"] - quote["final_total"] == quote["total_discount"]
    assert quote["final_total"] >= 0
    assert sum(x["discount_minor"] for x in quote["line_allocations"]) == quote["total_discount"]
    assert sum(x["final_minor"] for x in quote["line_allocations"]) == quote["final_total"]
    assert quote["rule_version"] is not None


if __name__ == "__main__":
    payload = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    check(payload)
    print("money and version invariants passed")
