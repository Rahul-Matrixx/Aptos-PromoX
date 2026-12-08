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

Promotions are editable drafts with JSON configuration and lifecycle dates. Publishing locks the version counter, validates every draft, and persists an immutable snapshot with a monotonically increasing version. Quotes retain the version and full request/response payload. Redemption rows have a database uniqueness constraint on customer, promotion, and claim window. SQLAlchemy uses PostgreSQL in Compose and SQLite for local tests.

## 3. Best-price search

Rules are compiled into candidate actions over stable cart-unit indexes. A candidate records its unit indexes, per-unit savings, priority, and exclusivity group. The optimizer performs deterministic depth-first branch and bound, always explores “apply” before “skip” in priority/ID order, rejects overlapping units and duplicate exclusive groups, and keeps the least-total result. Candidate saving provides an optimistic upper bound for pruning. Search has configurable node and candidate-action limits and returns an explicit limit error rather than an unproven “best” result. With `C` generated candidates, the worst case remains exponential (`O(2^C)`); conflict checks and the bound prune common cases. Rule indexing avoids evaluating unrelated rules against the cart.

Order-threshold promotions are evaluated after item candidates so their threshold reflects the discounted subtotal. Their order saving is allocated to lines with deterministic largest remainder. Quote replay reads the original immutable rule version and stored request, so later edits/publications cannot affect the quote.

## 4. Consistency and concurrency

The active snapshot is compiled into priority-ordered rules plus SKU/category indexes, then swapped under a process lock only after a complete version is loaded. Every pricing request pins one snapshot reference at its start. PostgreSQL is the source of truth; startup and refresh load a committed full version, never a partially published set. Publishing serializes version allocation with a transaction and row lock. A replica refreshes by version polling; a request already in flight may finish on its pinned old version and always records that version. If the database is unavailable, quote persistence fails and the request cannot complete, although the in-memory snapshot remains intact for recovery.

Redemption claims are inserted inside a transaction under a unique database constraint, which arbitrates across replicas. A duplicate claim becomes a conflict response. Claims have `reserved`, `redeemed`, and `released` states plus expiry. Failed/abandoned orders can release a reservation; a cleanup task may release expired reservations. The application endpoint permits explicit release/finalization for integration.

## 5. Failure recovery and trade-offs

Invalid promotion drafts fail validation and do not affect the published snapshot. A failed publish rolls back completely. If refresh fails, the last complete in-memory snapshot remains intact; requests that cannot persist quotes fail until database access recovers. If the optimizer reaches its configured node or action cap, pricing fails closed with 503 rather than silently returning a possibly suboptimal price. PostgreSQL is required for cross-replica redemption guarantees; SQLite is intended for development/tests only. The design intentionally omits payment capture, order management, an admin authentication system, automatic distributed cache invalidation, and a production benchmark environment because those are outside the assessment's pricing core.

## 6. Performance

The target of 30 lines, 500 rules, 200 requests/second, and p95 below 50 ms is a target, not an assertion. The measured local 30-line/500-rule sample generated 2,814 candidate actions and returned HTTP 503 in 394.40 ms due to the configured 800-action limit. Rule indexes narrow category/SKU evaluation; the optimizer's search caps bound CPU, at the cost of returning an explicit unavailable response on dense rule sets. Production sizing and a multi-replica PostgreSQL load test are still needed to establish the target.
