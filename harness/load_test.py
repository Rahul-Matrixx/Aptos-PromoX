"""Small dependency-light HTTP load and redemption concurrency runner."""
import argparse
import concurrent.futures
import json
import statistics
import time
from collections import Counter
from pathlib import Path
import httpx


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--workload", default="harness/generated_workload.json")
    parser.add_argument("--requests", type=int, default=50)
    parser.add_argument("--redemptions", type=int, default=0)
    args = parser.parse_args()
    workload = json.loads(Path(args.workload).read_text(encoding="utf-8"))
    # Load fixture rules into the persisted version through the public management API.
    for rule in workload.get("rules", []):
        response = httpx.post(f"{args.base_url}/promotions", json=rule, timeout=30)
        if response.status_code not in (201, 409):
            response.raise_for_status()
    httpx.post(f"{args.base_url}/promotions/publish", timeout=30).raise_for_status()
    payload = {k: workload[k] for k in ("customer_id", "lines")}
    def request(_):
        start = time.perf_counter()
        response = httpx.post(f"{args.base_url}/pricing/quote", json=payload, timeout=120)
        return (time.perf_counter() - start) * 1000, response.status_code
    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as pool:
        results = list(pool.map(request, range(args.requests)))
    values = sorted(ms for ms, _ in results)
    statuses = Counter(status for _, status in results)
    report = {"sent": args.requests, "succeeded": statuses.get(201, 0), "failed": args.requests - statuses.get(201, 0),
              "status_counts": dict(statuses),
              "p50_ms": statistics.median(values) if values else None,
              "p95_ms": values[min(len(values)-1, max(0, int(len(values)*.95)-1))] if values else None,
              "max_ms": max(values) if values else None}
    if args.redemptions:
        promo = {"id":"LOAD-REDEMPTION-PROBE", "name":"Load redemption probe",
                 "promotion_type":"once_per_30_days", "discount":{"amount_minor":1}}
        create = httpx.post(f"{args.base_url}/promotions", json=promo, timeout=30)
        if create.status_code not in (201, 409):
            create.raise_for_status()
        httpx.post(f"{args.base_url}/promotions/publish", timeout=30).raise_for_status()
        def redeem(i):
            return httpx.post(f"{args.base_url}/redemptions", json={"customer_id":"concurrency-probe",
                "promotion_id":"LOAD-REDEMPTION-PROBE", "branch_id":f"branch-{i}", "action":"reserve"}, timeout=30).status_code
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.redemptions) as pool:
            statuses = list(pool.map(redeem, range(args.redemptions)))
        report["redemption_successes"] = statuses.count(201)
        report["redemption_conflicts"] = statuses.count(409)
    print(json.dumps(report, indent=2))
    Path("harness/performance-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
