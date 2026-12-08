# Aptos Promotion and Pricing Engine — Design

## 1. Problem and architecture

P3 prices a basket against a published, versioned set of promotions. It must find the least payable total while enforcing unit use, exclusivity groups, eligibility, and deterministic tie breaking. The HTTP layer validates requests; the pricing service compiles JSON rules into immutable snapshots; the optimizer searches promotion combinations; persistence records promotion versions, quotes, and redemption claims.

```mermaid
flowchart LR
  C[Client] --> A[FastAPI routes / Pydantic]
  A --> P[Pricing and promotion services]
  P --> S[Immutable compiled rule snapshot]
  P --> O[Bounded branch and bound optimizer]
  A --> D[(PostgreSQL / SQLAlchemy)]
  P --> D
  D --> V[Versioned rule-set snapshots]
  D --> Q[Reproducible quote records]
  D --> R[Unique redemption claims]
```

## 2. Data model

Promotions are editable drafts with JSON configuration and lifecycle dates. Publishing locks the version counter, validates active promotions, and persists an immutable snapshot with a monotonically increasing version. Inactive draft promotions are excluded from published snapshots. Quotes retain the version and full request/response payload. Redemption rows have a database uniqueness constraint on customer, promotion, and claim window. SQLAlchemy uses PostgreSQL in Compose and SQLite for local tests.

## 3. Best-price search

Rules are compiled into candidate actions over stable cart-unit indexes. Candidate generation indexes cart units by SKU and category, so eligibility tests only intersect matching unit sets. For ungrouped single-unit discounts, only the best saving for each unit is retained; those offers are mutually exclusive on that unit and have no cross-unit group constraint. Equal savings use lower priority, then rule ID. Grouped single-unit candidates retain rule identity because one promotion may apply to several units while excluding other promotions in its group. Bundle and buy/get combinations remain intact.

The optimizer performs deterministic depth-first branch and bound, explores higher-saving actions first, rejects overlapping units and duplicate exclusivity groups, and compares equal-total solutions using sorted `(priority, rule ID, unit indexes)` descriptors. Its optimistic bound sums the maximum remaining saving per unconsumed unit plus an upper bound for order promotions. This is admissible but can still be loose for multi-unit offers. Search has configurable node and post-dominance candidate-action limits and fails with HTTP 503 rather than returning an unproven price. Worst-case complexity remains exponential in retained candidates (`O(2^C)`); the action/state limits bound work. The 30-line/500-rule fixture now retains 45 candidates and visits 92 search states.

Order-threshold promotions are evaluated after item candidates so their threshold reflects the discounted subtotal. Their order saving is allocated to lines with deterministic largest remainder. Quote replay reads the original immutable rule version and stored request, so later edits/publications cannot affect the quote.

## 4. Consistency and concurrency

The active snapshot is compiled into priority-ordered rules plus SKU/category indexes, then swapped under a process lock only after a complete version is loaded. Every pricing request pins one snapshot reference at its start. PostgreSQL is the source of truth; startup and refresh load a committed full version, never a partially published set. Publishing serializes version allocation with a transaction and row lock. A replica refreshes by version polling; a request already in flight may finish on its pinned old version and always records that version. If the database is unavailable, quote persistence fails and the request cannot complete, although the in-memory snapshot remains intact for recovery.

Redemption claims are inserted inside a transaction under a unique database constraint, which arbitrates across replicas. A duplicate claim becomes a conflict response. Claims have `reserved`, `redeemed`, and `released` states plus expiry. Failed/abandoned orders can release a reservation; a cleanup task may release expired reservations. The application endpoint permits explicit release/finalization for integration.

## 5. Failure recovery and trade-offs

Invalid promotion drafts fail validation and do not affect the published snapshot. A failed publish rolls back completely. If refresh fails, the last complete in-memory snapshot remains intact; requests that cannot persist quotes fail until database access recovers. If the optimizer reaches its configured node or action cap, pricing fails closed with 503 rather than silently returning a possibly suboptimal price. PostgreSQL is required for cross-replica redemption guarantees; SQLite is intended for development/tests only. The design intentionally omits payment capture, order management, an admin authentication system, automatic distributed cache invalidation, and a production benchmark environment because those are outside the assessment's pricing core.

## 6. Performance

The 30-line/500-rule target sample retains 45 candidates and visits 92 optimizer states. Profiling found singleton candidate checks in `_actions` dominate pricing; the quote route also used to query redemptions and rebuild the compiled rules even when the published snapshot had no once-per-30-days offers. Those unnecessary queries and recompilation are now skipped, and dominated singleton offers avoid allocating temporary actions. Direct in-process pricing over 150 iterations measured p50 4.64 ms, p95 6.53 ms, and p99 12.91 ms. The latest 200-request API run, with two PostgreSQL-backed replicas and two Uvicorn workers per replica, completed with 0% errors at 44.00 achieved RPS; API p50 was 393.18 ms, p95 681.19 ms, and p99 774.93 ms. The 200 RPS / p95 below 50 ms target is not met. Quote persistence and Python candidate generation remain the main measured per-request costs; concurrency queueing on the Docker Desktop host adds substantial latency.
