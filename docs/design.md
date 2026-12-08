# Aptos PromoX (P3) — Design Document

## 1. Problem, Assumptions & Architecture

Aptos PromoX extends the **Aptos Promotion and Pricing Engine (P3)** into a full-stack ecommerce platform. It finds the minimum payable basket total in integer minor units (paise) while enforcing unit consumption, exclusivity groups, eligibility, and deterministic tie-breaking, then exposes storefront, cart, checkout, order, return, and admin operations.

**Assumptions:**
- All monetary amounts use integer minor units (`paise`, 100 paise = ₹1.00); display formatting (`₹`) occurs only in the UI.
- Orders confirm directly without an external payment capture gateway.
- Published promotion snapshots are small enough to cache in-process per replica and refresh on `RULE_REFRESH_SECONDS` polling.

```mermaid
flowchart LR
  UI["React + Vite + Nginx"] --> API["FastAPI Routes / Pydantic 2"]
  API --> AUTH["Auth (scrypt + JWT / X-API-Key)"]
  API --> ORD["Catalog, Cart, Checkout & Returns"]
  ORD --> PE["P3 Pricing Service & Branch-and-Bound Optimizer"]
  API --> SNAP["Compiled Rule Snapshot Cache"]
  API --> DB[("PostgreSQL 16 / SQLite")]
  ORD --> DB
```

---

## 2. Data Model

- **P3 Pricing Core:** `promotions` (mutable drafts with JSON eligibility/discount and lifecycle dates), `rule_versions` (immutable monotonically versioned snapshots), `publish_lock` (row lock for serialization), `quotes` (persisted request/response pinned to `rule_version`), and `redemptions` (30-day claims with `UniqueConstraint(customer_id, promotion_id, window_key)`).
- **PromoX Ecommerce Extensions:** `users` (normalized email, salted `scrypt` hash, `customer`/`admin` role, `visit_count`), `categories` (`slug` linked to rule eligibility), `products` (`sku`, `price_minor`, `stock_quantity`, `active`), `cart_items` (`UniqueConstraint(user_id, product_id)`), `orders` (unique `quote_id`, totals, applied/rejected snapshots, status), `order_items` (line/unit allocations), and `order_returns`. Schema evolution is managed via incremental Alembic migrations (`0001`–`0004`).

---

## 3. Best-Price Algorithm & Trade-Offs

Rules are compiled into priority-ordered `CompiledRuleSet` indexes by SKU, category, and unrestricted rules. Candidate generation expands eligible cart units, pruning dominated ungrouped single-unit offers while retaining grouped, `buy_x_get_y`, and `bundle` candidates to preserve global optimality.

The optimizer runs deterministic depth-first branch-and-bound, visiting higher-saving actions first and pruning with an admissible bound (`suffix_unit_max` over unconsumed units + order upper bound). Equal-total solutions are broken deterministically by sorted `(priority, rule_id, unit_indexes)`. Post-item `order_threshold` rules evaluate against the discounted subtotal and allocate savings via largest remainder. **Trade-off:** Exact optimization has worst-case `O(2^C)` complexity in retained candidates `C`; configurable `SEARCH_NODE_LIMIT` (`200000`) and `SEARCH_ACTION_LIMIT` (`800`) bound latency and fail closed with HTTP `503` rather than returning a suboptimal heuristic price.

---

## 4. Data Consistency & Failure Handling

- **Publishing & Snapshot Pinning:** `POST /promotions/publish` acquires a PostgreSQL advisory transaction lock and `PublishLock` row lock to emit sequential immutable versions. Each quote pins one snapshot reference at entry.
- **Checkout & Stock Concurrency:** `checkout_cart` locks product rows in sorted `product_id` order using `.with_for_update(of=Product)` (avoiding PostgreSQL's `FOR UPDATE` restriction on `LEFT OUTER JOIN categories`), verifies active status, stock, and optional `quote_id` freshness, claims `once_per_30_days` redemptions under advisory locks, deducts stock, increments `visit_count`, records the order, and clears the cart atomically.
- **Partial Returns:** Sequential returns compute `calculate_partial_return(quote.response, next) - calculate_partial_return(quote.response, prev)` so refunds preserve BOGO free-unit and largest-remainder allocations.
- **Failure Scenarios:** Stale quotes, insufficient stock, or duplicate 30-day claims roll back cleanly with HTTP `409`. Unconfigured `PROMOTION_ADMIN_API_KEY` fails promotion mutations closed (`503`). Database unavailability blocks quote/order persistence while keeping the read snapshot intact.

---

## 5. Deliberately Excluded Functionality

- Real payment gateway capture/settlement and tax/shipping rate engines.
- Automated background worker to expire `once_per_30_days` reservations (expired holds are released lazily on the next reservation attempt).
- Server-side SQL analytics aggregation (`GET /api/admin/analytics`) and customer directory (`GET /api/admin/customers`) endpoints.
- Distributed cache invalidation (replicas poll `rule_versions` every `RULE_REFRESH_SECONDS`).
