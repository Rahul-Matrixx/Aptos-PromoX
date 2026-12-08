# Aptos PromoX — System Architecture

## 1. High-Level System Architecture

Aptos PromoX is a containerized full-stack ecommerce and promotion platform built around the deterministic **Aptos P3 Promotion and Pricing Engine**. All monetary values are persisted and evaluated in integer minor units (paise, `100 paise = ₹1.00`) on the backend and formatted into INR (`₹`) exclusively in the React frontend.

```mermaid
flowchart TB
  subgraph Client["Customer & Admin Browser"]
    BR["Web Browser (Storefront & Admin UI)"]
    REACT["React 18 + TypeScript SPA"]
    ROUTER["React Router 6 + AuthContext + CartContext"]
    AXIOS["Axios API Client (/api/* + Bearer JWT)"]
    BR --> REACT --> ROUTER --> AXIOS
  end

  subgraph Edge["Edge / Static & Proxy Layer"]
    NGX["Nginx 1.27 Reverse Proxy & Static SPA\n(Docker port 3000 / Render Static/Docker)"]
    AXIOS -->|"HTTPS / HTTP"| NGX
  end

  subgraph Backend["FastAPI Application (:8000 / HTTPS Render Backend)"]
    API["FastAPI App & Dual Routers (/ & /api)"]
    AUTH["Auth & RBAC Service\n(salted scrypt, HS256 JWT, X-API-Key)"]
    CAT["Catalog & Category Service\n(CRUD, search, filter, stock)"]
    ORD["Cart, Checkout, Orders & Returns\n(app/services/orders.py)"]
    PROMO["Promotion CRUD & Atomic Publishing\n(RuleVersion snapshot manager)"]
    OPT["P3 Pricing Optimizer\n(app/services/pricing.py + CompiledRuleSet cache)"]
    ORM["SQLAlchemy 2 ORM & Alembic Migrations (0001-0004)"]

    NGX -->|"/api/* (Docker: api:8000 / Render: HTTPS + TLS SNI)"| API
    API --> AUTH
    API --> CAT
    API --> ORD
    API --> PROMO
    ORD --> OPT
    PROMO -->|"Advisory lock + PublishLock"| ORM
    AUTH --> ORM
    CAT --> ORM
    ORD --> ORM
    OPT -->|"Polls rule_versions every RULE_REFRESH_SECONDS"| ORM
  end

  subgraph Storage["Relational Persistence & Packaging"]
    DB[("PostgreSQL 16 (Docker Compose & Render)\nor SQLite (Local Tests)")]
    DC["Docker Compose Orchestration\n(db + api + frontend)"]
    ORM --> DB
    DC -.->|"Runs"| DB
    DC -.->|"Runs"| API
    DC -.->|"Runs"| NGX
  end
```

---

## 2. Component Breakdown

### 2.1 React + Vite + TypeScript Frontend (`frontend/`)
- **Build & Styling:** React 18, TypeScript (strict mode), Vite 6, Tailwind CSS, Lucide React icons, and Recharts for admin visualizations.
- **State & Contexts:**
  - `AuthContext` (`frontend/src/context/AuthContext.tsx`): Persists JWT tokens in `localStorage`, restores session state via `GET /api/auth/me`, and clears invalid sessions cleanly.
  - `CartContext` (`frontend/src/context/CartContext.tsx`): Synchronizes authenticated carts through `/api/cart*`, updates navigation badges, and renders backend-computed P3 pricing without independent client math.
- **API Layer (`frontend/src/api/`):** Typed Axios client (`client.ts`) configured with `VITE_API_BASE_URL` (default `/api`), Bearer token injection, and normalized error handling.
- **Routing & Guards (`frontend/src/App.tsx`, `ProtectedRoute.tsx`):**
  - Public storefront: `/`, `/products`, `/categories/:categorySlug`, `/products/:productRef`, `/login`, `/register`.
  - Authenticated customer routes: `/cart`, `/checkout`, `/orders`, `/orders/:orderRef`, `/orders/:orderRef/confirmation`, `/profile`.
  - Role-gated admin routes (`requiredRole="admin"`): `/admin`, `/admin/products`, `/admin/categories`, `/admin/promotions`, `/admin/orders`, `/admin/customers`, `/admin/analytics`.

### 2.2 Nginx Reverse Proxy (`frontend/nginx.conf`)
- Serves compiled static assets with SPA history fallback (`try_files $uri $uri/ /index.html;`).
- Proxies `/api/` requests over HTTPS to `https://aptos-promox-api.onrender.com` with TLS SNI (`proxy_ssl_server_name on`, `proxy_ssl_name aptos-promox-api.onrender.com`) and upstream `Host` header, preserving the `/api/` path and forwarding headers.

### 2.3 FastAPI Backend (`app/`)
- **Routing (`app/main.py`):** Exposes `auth_router`, `catalog_router`, `cart_router`, `order_router`, and `p3_router` at both root (`/`) and `/api` via dual mounting so Swagger (`/docs`), legacy P3 clients, and the React SPA share identical handlers.
- **Database & Migrations (`app/db.py`, `app/models.py`, `alembic/`):**
  - SQLAlchemy 2 ORM with `pool_pre_ping=True`.
  - Four incremental Alembic revisions (`0001_initial`, `0002_add_users`, `0003_add_categories_and_products`, `0004_add_cart_orders_returns`) guarded by `sa.inspect(bind)` existence checks.
  - Idempotent catalog seeding (`python -m app.seed --if-empty`) populates 5 categories and 10 products on empty deployments under a PostgreSQL advisory lock (`71342028`), leaving existing users, promotions, and orders untouched.

---

## 3. Database Schema & Relationships

```mermaid
erDiagram
  users ||--o{ cart_items : owns
  users ||--o{ orders : places
  users ||--o{ order_returns : submits
  categories ||--o{ products : classifies
  products ||--o{ cart_items : queued_in
  products ||--o{ order_items : snapshotted_in
  quotes ||--|| orders : pins_pricing_for
  orders ||--|{ order_items : contains
  orders ||--o{ order_returns : records

  users {
    string id PK
    string email UK
    string full_name
    string password_hash
    string role
    bool is_active
    int visit_count
  }
  categories {
    string id PK
    string name UK
    string slug UK
    string description
  }
  products {
    string id PK
    string sku UK
    string name
    string category_id FK
    int price_minor
    int stock_quantity
    string image_url
    bool active
  }
  promotions {
    string id PK
    string name
    string promotion_type
    int priority
    string exclusivity_group
    json eligibility
    json discount
    bool active
    datetime starts_at
    datetime ends_at
  }
  rule_versions {
    int version PK
    json rules
    datetime created_at
  }
  publish_lock {
    int id PK
  }
  quotes {
    string id PK
    int rule_version
    json request
    json response
    datetime created_at
  }
  redemptions {
    string id PK
    string customer_id
    string promotion_id
    string branch_id
    string window_key
    string status
    datetime expires_at
  }
  cart_items {
    string id PK
    string user_id FK
    string product_id FK
    int quantity
  }
  orders {
    string id PK
    string order_number UK
    string user_id FK
    string quote_id UK
    int rule_version
    string status
    int original_total_minor
    int total_discount_minor
    int final_total_minor
    int refunded_total_minor
    json applied_promotions
    json rejected_promotions
    json shipping_address
  }
  order_items {
    string id PK
    string order_id FK
    string product_id FK
    int line_number
    string sku
    int quantity
    int returned_quantity
    int unit_price_minor
    int discount_minor
    int final_minor
    json unit_allocations
  }
  order_returns {
    string id PK
    string order_id FK
    string user_id FK
    int refund_minor
    json items
    string reason
  }
```

---

## 4. Promotion Pricing Workflow

```mermaid
flowchart TD
  IN["Cart Quote / Live Cart Request\n(customer_id, visit_number, cart lines, timestamp)"] --> SNAP["Read Active CompiledRuleSet Snapshot\n(priority-sorted SKU, category & unrestricted indexes)"]
  SNAP --> REDEEM{"Has once_per_30_days rules\nfor customer_id?"}
  REDEEM -- Yes --> CHK["Query active redemptions\n(redeemed or unexpired reserved in last 30d)"]
  REDEEM -- No --> EXPAND
  CHK -->|"Exclude claimed IDs"| EXPAND["Expand Cart Lines into Unit Indexes\n& Generate Item / Category / BOGO / Bundle Candidates"]
  EXPAND --> PRUNE["Dominance Pruning on Ungrouped Singletons\n(keep highest-saving singleton per unit)"]
  PRUNE --> CAPS{"Actions <= SEARCH_ACTION_LIMIT?"}
  CAPS -- No --> FAIL503["Fail Closed (HTTP 503 SearchLimitExceeded)"]
  CAPS -- Yes --> BNB["Depth-First Branch-and-Bound\n(admissible upper bound + node limit + tie-break (priority, rule_id, units))"]
  BNB --> THRESH["Evaluate Post-Item order_threshold Rules\n(on discounted item subtotal)"]
  THRESH --> ALLOC["Allocate Order Discounts Across Units/Lines\nvia Largest Remainder (integer paise)"]
  ALLOC --> TRACE["Build Applied & Rejected Rule Traces\n(exclusive_with, worse_total, already_redeemed, etc.)"]
  TRACE --> SAVE["Persist Quote Snapshot (if persist=True) & Return Exact Breakdown"]
```

---

## 5. Checkout, Order & Partial Return Sequence

```mermaid
sequenceDiagram
  actor C as Customer
  participant FE as React SPA
  participant API as FastAPI Checkout & Orders
  participant PE as P3 Optimizer
  participant DB as PostgreSQL

  C->>FE: Click "Proceed to Checkout"
  FE->>API: POST /api/cart/quote
  API->>PE: evaluate_quote(active_snapshot, visit_number = user.visit_count + 1)
  API->>DB: INSERT quotes (Q-...) pinned to rule_version
  API-->>FE: CartOut + pinned quote_id

  C->>FE: Submit shipping details ("Place Order")
  FE->>API: POST /api/checkout (quote_id, shipping_address)
  API->>DB: SELECT products ORDER BY id FOR UPDATE OF products
  API->>API: Validate active products, stock & quote_id freshness (409 on conflict)
  API->>DB: Advisory lock + claim once_per_30_days redemptions
  API->>DB: Decrement product stock, user.visit_count += 1, INSERT order + order_items, clear cart_items
  API-->>FE: 201 Created (OrderOut)

  C->>FE: Request partial line return
  FE->>API: POST /api/orders/{ref}/returns
  API->>PE: calculate_partial_return(quote.response, next) - calculate_partial_return(quote.response, prev)
  API->>DB: Restore returned stock, INSERT order_returns, update status (partially_returned / returned)
  API-->>FE: 201 Created (OrderReturnOut with exact refund_minor)
```

---

## 6. Consistency, Failure Handling & Security Boundaries

- **PostgreSQL `FOR UPDATE OF products`:** Because `Product.category` uses `lazy="joined"` (`LEFT OUTER JOIN categories`), bare `FOR UPDATE` raises `NotSupportedError` in PostgreSQL (`FOR UPDATE cannot be applied to the nullable side of an outer join`). `checkout_cart` locks products in sorted `product_id` order with `.with_for_update(of=Product)`, preventing oversells and lock-order deadlocks.
- **No Duplicated Pricing Logic:** Cart, checkout, and returns call `evaluate_quote()` and `calculate_partial_return()` directly. Sequential partial returns subtract previous cumulative refundable value so BOGO free units and largest-remainder splits stay exact.
- **Failure Handling:** Exceeding `SEARCH_NODE_LIMIT` (`200000`) or `SEARCH_ACTION_LIMIT` (`800`) fails closed with HTTP `503`. Unset `PROMOTION_ADMIN_API_KEY` fails management API-key checks closed with HTTP `503`. Stale quotes or insufficient stock on checkout return HTTP `409` cleanly.
- **Security Boundaries:**
  - Salted `hashlib.scrypt` (`n=16384, r=8, p=1`) + `hmac.compare_digest`.
  - Bearer HS256 JWTs (`python-jose`) enforce `customer` and `admin` roles; owner/admin checks protect `/api/orders*`, `/cancel`, and `/returns`.
  - Public `POST /api/auth/register` always assigns `"role": "customer"`; `"role": "admin"` requires `X-API-Key` matching `PROMOTION_ADMIN_API_KEY` or an authenticated `admin` JWT.
