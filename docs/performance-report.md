# Performance report

Measured 2026-12-08 on Docker Desktop/Windows with PostgreSQL 16, Python 3.12, a 30-line cart, and a published snapshot containing exactly 500 active rules. `harness/performance-report.json` contains the final raw load-run output.

## Profile and bottleneck

I profiled the API route in the application container using `cProfile` around 8 warmed FastAPI TestClient requests, then used SQLAlchemy cursor and commit timers on 40 serial requests. The TestClient/cProfile timings are diagnostic and include profiler overhead; they are not the HTTP load result.

Before the change, the profile attributed 228 ms total to `price_cart` across 8 requests, of which 197 ms was in `_actions`. That loop made 22,512 `add_single` calls and 4,000 `_matches` calls. It built a temporary action for every eligible single-unit offer even though dominance retained only 45 candidates. At the API layer, every customer quote also queried redemption rows twice and recompiled the 500-rule set, even when no once-per-30-days rule existed. The serial measurement averaged 3.45 SQL statements and 2.92 ms of SQL time per quote; `Session.commit()` averaged 6.25 ms.

The main costs were therefore Python candidate generation and durable quote persistence. Under a 200 RPS arrival schedule, requests queued faster than the service could finish them, producing high end-to-end latency. The SQL query time alone did not explain the backlog.

## Focused changes and direct pricing

The quote route now checks redemption state only when the active snapshot contains a once-per-30-days rule. It combines the redeemed/reserved checks into one query and recompiles the rules only when a relevant claim actually excludes a rule. Candidate generation now compares singleton savings before allocating an `Action` for the candidate; `_matches` also uses direct indexed lookups for single-SKU or single-category eligibility.

After these changes, the same 8-request profile attributed 145 ms to `price_cart` and 117 ms to `_actions` (about 36% and 41% lower respectively under cProfile). The 40-request serial API diagnostic averaged 1.2 SQL statements and 2.26 ms of SQL execution per quote. Direct in-process pricing, measured over 150 calls after warmup, was:

| Measurement | Result |
|---|---:|
| Retained candidate actions | 45 |
| Search states | 92 |
| p50 | 4.64 ms |
| p95 | 6.53 ms |
| p99 | 12.91 ms |

## API load test

The final test sent 200 quote requests on a 200 RPS schedule to two PostgreSQL-backed API replicas, each running two Uvicorn workers. The latest run used published version 49 with exactly 500 rules. All requests returned HTTP 201.

| Requests | Scheduled RPS | Achieved RPS | Errors | p50 | p95 | p99 | Max |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 200 | 200 | 44.00 | 0% | 393.18 ms | 681.19 ms | 774.93 ms | 1,109.97 ms |

Repeated runs varied with the local host load: a run with the same two-worker topology measured 47.26 RPS and p95 440.80 ms. One-worker-per-replica runs measured 35.64–40.90 RPS with p95 771–1,006 ms. These runs all remained far below the target. **The requirement of 200 RPS with p95 below 50 ms is not met.**

The optimizer is no longer the only remaining cost: direct pricing p95 is 6.53 ms, while persisted API quote latency stays hundreds of milliseconds under the offered load. Quote commits averaged 7.53 ms in the serial diagnostic, and the application cannot drain the scheduled arrival queue at 200 RPS. Further work should profile database commit contention and worker/host scheduling under sustained load. The 200-request run is a local Docker Desktop measurement, not production capacity evidence.

## Verification

- `docker compose config` and `docker compose up --build -d` succeeded. PostgreSQL was healthy, Alembic reported `0001_initial`, and both API processes returned healthy responses.
- The PostgreSQL-backed full suite passed 22 tests, including API-key authorization and 200 redemption attempts across two replicas: one success, 199 conflicts, and one persisted reservation. Concurrent publishing assigned distinct versions; historical quote replay matched its original total and rejection trace.
- All 40 carts in the repository's authored golden pack passed exact totals, money allocation, and deterministic applied/rejected traces. All eight recorded greedy-failure cases beat the greedy result. The assessment's original 40-cart dataset was not supplied.
- The money invariant checker passed against a quote from the 500-rule PostgreSQL API. PostgreSQL contained zero duplicate active redemption claims.
- A regular local test run without `TEST_API_URLS` passes 17 tests and skips the two PostgreSQL integration tests.
