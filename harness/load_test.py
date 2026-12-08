"""Small dependency-light HTTP load and redemption concurrency runner."""
import argparse
import concurrent.futures
import json
import os
import time
from collections import Counter
import math
import threading
from pathlib import Path
import httpx


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--base-urls", help="comma-separated API replica URLs; if set requests are round-robined")
    parser.add_argument("--workload", default="harness/generated_workload.json")
    parser.add_argument("--requests", type=int, default=50)
    parser.add_argument("--rps", type=float, default=200)
    parser.add_argument("--max-workers", type=int, default=64)
    parser.add_argument("--redemptions", type=int, default=0)
    parser.add_argument("--skip-setup", action="store_true", help="use when fixture promotions are already published")
    args = parser.parse_args()
    base_urls = [url.rstrip("/") for url in (args.base_urls.split(",") if args.base_urls else [args.base_url])]
    setup_url = base_urls[0]
    admin_key = os.getenv("PROMOTION_ADMIN_API_KEY", "")
    admin_headers = {"X-API-Key": admin_key} if admin_key else {}
    if (not args.skip_setup or args.redemptions) and not admin_key:
        parser.error("set PROMOTION_ADMIN_API_KEY for promotion setup or redemption workload setup")
    workload = json.loads(Path(args.workload).read_text(encoding="utf-8"))
    if not args.skip_setup:
        # Load fixture rules into the persisted version through the public management API.
        for rule in workload.get("rules", []):
            response = httpx.post(f"{setup_url}/promotions", json=rule, headers=admin_headers, timeout=30)
            if response.status_code not in (201, 409):
                response.raise_for_status()
        httpx.post(f"{setup_url}/promotions/publish", headers=admin_headers, timeout=30).raise_for_status()
    versions = httpx.get(f"{setup_url}/promotions/versions", timeout=30).json()
    published_version = versions[0]["version"] if versions else 0
    published_rules = httpx.get(f"{setup_url}/promotions/versions/{published_version}", timeout=30).json()["rules"] if published_version else []
    payload = {k: workload[k] for k in ("customer_id", "lines")}
    benchmark_start = time.perf_counter() + 0.25
    clients = []
    clients_lock = threading.Lock()
    local = threading.local()
    def request(index):
        scheduled = benchmark_start + index / args.rps
        delay = scheduled - time.perf_counter()
        if delay > 0:
            time.sleep(delay)
        client = getattr(local, "client", None)
        if client is None:
            client = httpx.Client(timeout=120)
            local.client = client
            with clients_lock:
                clients.append(client)
        start = time.perf_counter()
        response = client.post(f"{base_urls[index % len(base_urls)]}/pricing/quote", json=payload)
        latency_ms = (time.perf_counter() - start) * 1000
        data = response.json()
        return latency_ms, response.status_code, data.get("candidate_actions"), data.get("search_nodes")
    with concurrent.futures.ThreadPoolExecutor(max_workers=args.max_workers) as pool:
        results = list(pool.map(request, range(args.requests)))
    for client in clients:
        client.close()
    values = sorted(ms for ms, _, _, _ in results)
    statuses = Counter(status for _, status, _, _ in results)
    candidate_counts = [count for _, _, count, _ in results if count is not None]
    search_counts = [count for _, _, _, count in results if count is not None]
    elapsed = max(0.001, time.perf_counter() - benchmark_start)
    def percentile(p):
        return values[min(len(values) - 1, max(0, math.ceil(p * len(values)) - 1))] if values else None
    failures = args.requests - statuses.get(201, 0)
    report = {"cart_lines": len(payload["lines"]), "published_rule_version": published_version,
              "published_rule_count": len(published_rules),
              "sent": args.requests, "target_rps": args.rps, "succeeded": statuses.get(201, 0), "failed": failures,
              "status_counts": dict(statuses),
              "error_rate_percent": round(failures * 100 / args.requests, 2) if args.requests else 0,
              "p50_ms": round(percentile(0.50), 2) if values else None,
              "p95_ms": round(percentile(0.95), 2) if values else None,
              "p99_ms": round(percentile(0.99), 2) if values else None,
              "max_ms": round(max(values), 2) if values else None,
              "elapsed_seconds": round(elapsed, 3),
              "achieved_rps": round(args.requests / elapsed, 2),
              "candidate_actions_max": max(candidate_counts) if candidate_counts else None,
              "search_nodes_max": max(search_counts) if search_counts else None,
              "replicas": base_urls}
    if args.redemptions:
        promo = {"id":"LOAD-REDEMPTION-PROBE", "name":"Load redemption probe",
                 "promotion_type":"once_per_30_days", "discount":{"amount_minor":1}}
        create = httpx.post(f"{setup_url}/promotions", json=promo, headers=admin_headers, timeout=30)
        if create.status_code not in (201, 409):
            create.raise_for_status()
        httpx.post(f"{setup_url}/promotions/publish", headers=admin_headers, timeout=30).raise_for_status()
        def redeem(i):
            url = base_urls[i % len(base_urls)]
            return httpx.post(f"{url}/redemptions", json={"customer_id":"concurrency-probe",
                "promotion_id":"LOAD-REDEMPTION-PROBE", "branch_id":f"branch-{i}", "action":"reserve"}, timeout=30).status_code
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.redemptions) as pool:
            statuses = list(pool.map(redeem, range(args.redemptions)))
        report["redemption_successes"] = statuses.count(201)
        report["redemption_conflicts"] = statuses.count(409)
    print(json.dumps(report, indent=2))
    Path("harness/performance-report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
