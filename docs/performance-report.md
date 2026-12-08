# Performance report

Measured 2026-12-08 in this workspace with Python 3.12, Uvicorn, and SQLite. Docker was unavailable, so this was a single request to a local process, not a PostgreSQL or multi-replica run.

| Cart | Rules | Requests | Result | Latency |
|---|---:|---:|---|---:|
| 30 lines | 500 active | 1 | HTTP 503; 2,814 candidate actions exceeded configured limit of 800 | 394.40 ms |

The response deliberately fails closed because this workload exceeds the configured search-action limit. This does not meet the requested p95 target; a meaningful p95/200 RPS benchmark requires reducing candidate generation/search cost and running against the intended PostgreSQL deployment hardware. The raw response is recorded in `harness/performance-report.json`.
