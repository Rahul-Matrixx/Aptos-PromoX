# Aptos Promotion and Pricing Engine (P3)

A runnable backend for configurable ecommerce promotions, integer-minor-unit pricing, best-price selection, reproducible quotes, and customer redemption claims. The rule engine is local and requires no paid AI service.

## Features

- Item and category percentage/fixed discounts, buy X get Y, bundles, order thresholds, nth-visit, and once-per-30-day promotions.
- Bounded branch-and-bound best-price search with stable tie breaking and an explicit fail-closed search limit.
- Integer arithmetic, deterministic largest-remainder order allocation, and partial return computation from quote allocations.
- Immutable rule versions, atomic publication, snapshot pinning, quote replay, and PostgreSQL redemption locking.
- OpenAPI documentation at `/docs`; the detailed implementation and trade-offs are in [docs/design.md](docs/design.md).

## Stack

Python 3.12, FastAPI, Pydantic 2, SQLAlchemy 2, PostgreSQL 16, Alembic, pytest, HTTPX, Docker Compose.

## Run with Docker

```sh
cp .env.example .env
docker compose up --build
```

The API listens on `http://localhost:8000`. Compose waits for PostgreSQL health, runs `alembic upgrade head`, and stores database data in a named volume. The supplied password is for local development; set a private value in `.env` outside shared environments.

## Run locally

```sh
python -m venv .venv
# Activate the virtual environment, then:
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Without `DATABASE_URL`, the app uses a local SQLite file. PostgreSQL is required to test multi-replica redemption coordination.

## Environment

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./p3.db` | SQLAlchemy connection URL |
| `SEARCH_NODE_LIMIT` | `200000` | Maximum optimizer states per quote |
| `SEARCH_ACTION_LIMIT` | `800` | Maximum candidate promotion actions before the bounded-search response |
| `RULE_REFRESH_SECONDS` | `5` | How often a process checks for a newly published version |
| `POSTGRES_PASSWORD` | `local-only-change-me` | Compose database password |
| `TEST_API_URL` | unset | Enables the 200-client cross-worker redemption integration test |

## API

| Method | Path | Description |
|---|---|---|
| POST / GET | `/promotions` | Create/list draft promotions |
| GET / PUT / DELETE | `/promotions/{id}` | Read/update/delete a draft |
| POST | `/promotions/publish` | Atomically publish all current drafts |
| GET | `/promotions/versions` | List immutable versions |
| GET | `/promotions/versions/{version}` | Read a published version |
| POST | `/pricing/quote` | Price a cart against the active version |
| GET | `/quotes/{id}` | Read a stored quote |
| GET | `/quotes/{id}/replay` | Recompute using the original rule version |
| POST | `/redemptions` | Reserve, redeem, or release a 30-day claim |
| GET | `/redemptions/{customer_id}` | List customer claims |
| GET | `/health` | Database and active-version check |

All prices use minor units (paise). Example promotion:

```json
{"id":"SHIRT40","name":"40% off shirts","promotion_type":"item_percentage","priority":10,"eligibility":{"skus":["shirt"]},"discount":{"percent":40},"active":true}
```

Publish it, then quote:

```json
{"customer_id":"customer-1","lines":[{"sku":"shirt","category":"clothing","quantity":2,"unit_price_minor":2000}]}
```

The quote response includes quote ID, rule version, original/final totals, applied/rejected rules, search states, and per-input-line allocations. For a 40% shirt discount the final is 2400 paise. Promotion JSON is validated by promotion type; see the schemas and `/docs` for fields.

Redemptions use `{"customer_id":"c1","promotion_id":"OFFER","branch_id":"B1","action":"reserve"}` for a published `once_per_30_days` rule. A successful reservation expires after 15 minutes. Use `action: "redeem"` after order completion or `action: "release"` when the order is abandoned. Expired reservations are released when another reservation is attempted. PostgreSQL advisory transaction locks serialize attempts across replicas; the table also has a unique customer/promotion/window constraint.

## Tests and harness

```sh
pytest -q
python harness/data_generator.py --lines 30 --rules 500
python harness/load_test.py --requests 50
python harness/load_test.py --requests 1 --redemptions 200
python harness/invariant_checker.py <saved-quote-response.json>
```

The assessment's original full 40-cart golden dataset was not included in the supplied materials. `harness/golden_carts.json` and pytest contain a 40-cart authored pack, including eight bundle-versus-two-item cases where greedy bundle-first selection loses. See [docs/performance-report.md](docs/performance-report.md) for the measured 30-line/500-rule result. This workload currently reaches the configured action limit and returns HTTP 503, so the requested performance target has not been met. The optimizer's exponential worst case means dense rule sets can fail closed rather than report an unproven price.

## Architecture and algorithm

See [docs/design.md](docs/design.md) for architecture, schema, consistency, failure behavior, and complexity. Each rule is expanded to eligible unit-level candidate actions. The deterministic search enforces one use per unit and exclusivity groups, then applies eligible order-threshold discounts with line allocation. A stable ordering by priority, rule ID, and unit indexes settles equal-price results. Quotes save both request and response and pin the immutable rule version.

## Known limitations and next steps

- Search is bounded exact optimization, not a polynomial-time approximation; high-overlap rule sets can fail at the node cap.
- Load testing is a client-side harness, not a precomputed performance claim. Establish production numbers against PostgreSQL and deployment hardware.
- Customer visit counts are supplied by the caller; an order/visit ledger is outside this service.
- There is no authentication, order/payment integration, background expiry worker, or frontend. Expiry is handled on a subsequent reservation attempt.
- A further week should add optimized conflict-component decomposition, a maintained benchmark environment, an expiry worker/outbox integration, admin authentication/audit history, richer promotion condition operators, and end-to-end PostgreSQL replica tests.
