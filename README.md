# Aptos PromoX — Full-Stack Ecommerce & Deterministic Promotion Engine

> A production-oriented full-stack ecommerce platform powered by the **Aptos P3 Deterministic Promotion & Pricing Optimizer**, built with **React 18**, **TypeScript**, **Tailwind CSS**, **FastAPI**, **SQLAlchemy 2**, **PostgreSQL 16**, **Nginx**, and **Docker Compose**.

[![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Pydantic v2](https://img.shields.io/badge/Pydantic-v2-E92063?logo=pydantic&logoColor=white)](https://docs.pydantic.dev/)
[![SQLAlchemy 2](https://img.shields.io/badge/SQLAlchemy-2.0-D71F00)](https://www.sqlalchemy.org/)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![React 18](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

---

### Quick Links & Documentation

| Resource | Destination |
|---|---|
| **Live Demo (Frontend Storefront)** | https://aptos-promox-frontend.onrender.com/ |
| **Live Backend API** | https://aptos-promox-api.onrender.com/ |
| **Swagger / OpenAPI Documentation** | https://aptos-promox-api.onrender.com/docs |
| **GitHub Repository** | https://github.com/Rahul-Matrixx/Aptos-PromoX |
| **System Architecture Guide** | [docs/architecture.md](docs/architecture.md) |
| **Final Project Report (PDF)** | [docs/Aptos_PromoX_Final_Project_Report.pdf](docs/Aptos_PromoX_Final_Project_Report.pdf) |
| **Engineering Design Document (PDF)** | [docs/design.pdf](docs/design.pdf) ([Markdown](docs/design.md)) |
| **Application Screenshots** | [View Screenshots Section](#18-screenshots) |

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Problem Statement](#2-problem-statement)
3. [Key Features](#3-key-features)
4. [Technology Stack](#4-technology-stack)
5. [System Architecture](#5-system-architecture)
6. [Application Workflow](#6-application-workflow)
7. [Database Design](#7-database-design)
8. [Promotion and Pricing Engine](#8-promotion-and-pricing-engine)
9. [Frontend Modules](#9-frontend-modules)
10. [Backend Architecture](#10-backend-architecture)
11. [API Documentation](#11-api-documentation)
12. [Authentication and Security](#12-authentication-and-security)
13. [Installation and Setup](#13-installation-and-setup)
14. [Docker Deployment](#14-docker-deployment)
15. [Live Deployment](#15-live-deployment)
16. [Testing and Verification](#16-testing-and-verification)
17. [Performance Analysis](#17-performance-analysis)
18. [Screenshots](#18-screenshots)
19. [Project Structure](#19-project-structure)
20. [Known Limitations](#20-known-limitations)
21. [Future Improvements](#21-future-improvements)
22. [Documentation and Reports](#22-documentation-and-reports)

---

## 1. Project Overview

**Aptos PromoX** is a complete full-stack ecommerce application engineered around a deterministic promotional pricing engine (**P3**). Rather than keeping promotion evaluation isolated behind backend scripts, Aptos PromoX connects the optimization engine directly to a persistent shopping cart, customer storefront, quote-pinned checkout pipeline, partial return calculator, and dark-navy merchant admin console.

Every monetary value across database tables, optimization routines, orders, and refunds is calculated strictly in integer minor units (**paise**, `100 paise = ₹1.00`) on the FastAPI backend and formatted for display exclusively in React via `formatInr()`.

---

## 2. Problem Statement

Retail commerce systems regularly suffer from three interlocking failures when promotional campaigns scale:

1. **Greedy / Sequential Pricing Traps:** Applying rules in fixed script order misses better combinations—such as combining a multi-SKU bundle or skipping an item discount to preserve a higher-value order threshold—overcharging customers.
2. **Floating-Point Rounding Drift & Inconsistent Refunds:** Computing percentage discounts in floating point leads to paise discrepancies between checkout and partial line returns, or allows customers to return paid units while retaining free BOGO units.
3. **Concurrency & Audit Gaps:** Unsynchronized reads/writes allow overselling inventory or double-claiming single-use 30-day promotions, while rule edits overwrite historical pricing logic unless quotes pin immutable rule snapshots.

Aptos PromoX solves all three with bounded deterministic branch-and-bound optimization, largest-remainder paise allocation, immutable `rule_versions`, PostgreSQL advisory/row locks, and server-side quote replay.

---

## 3. Key Features

### Customer Features
- **Customer Registration & Login (`/register`, `/login`):** Email/password registration (`role="customer"`) and JWT session persistence validated on load via `/api/auth/me`.
- **Product Browsing & Catalog (`/`, `/products`, `/categories/:categorySlug`):** Live published promotion banners from `RuleVersion`, category cards, server-side paginated catalog search (query, category, INR price range converted to paise, in-stock filter, sort), and image error fallbacks (`ProductImage`).
- **Product Details (`/products/:productRef`):** High-contrast product view displaying SKU, stock badge, category link, eligible active published promotions, quantity selector, and add-to-cart action.
- **Persistent Shopping Cart (`/cart`):** Database-backed cart (`/api/cart*`) with quantity increments, line removal, and clear-cart actions.
- **Automatic P3 Pricing & Transparency (`/cart`):** Live backend P3 breakdown showing net payable total in INR (`formatInr()`), applied rules with unit savings, and rejected rules with exact reason codes (`exclusive_with`, `worse_total`, `already_redeemed`, `ineligible`, `priority_tie_break`, `not_nth_visit`, `threshold_not_met`).
- **Quote-Pinned Checkout & Confirmation (`/checkout`, `/orders/:orderRef/confirmation`):** Generates a formal `Quote` (`POST /api/cart/quote`) before confirming the order (`POST /api/checkout`) with `409` stale-quote refresh handling and shipping address capture.
- **Order History & Details (`/orders`, `/orders/:orderRef`):** Inspect historical orders, pinned `quote_id` / `rule_version`, permitted order cancellation (`confirmed` / `processing`), and one-click **Verify Quote Replay**.
- **Partial Returns & Exact Refund Calculation (`/orders/:orderRef`):** Line-level return submission backed by `calculate_partial_return()`, computing incremental refunds from quote-time allocations and restoring returned product stock.
- **Profile Management (`/profile`):** Displays customer account metadata, lifetime `visit_count` (used by `nth_visit` promotions), and rolling 30-day promotion redemption history.

### Admin Features
- **Admin Authentication (`/login` → `/admin`):** Role-protected routing via `ProtectedRoute requiredRole="admin"` backed by `scrypt` + HS256 JWT (plus `X-API-Key` support for CLI/bootstrap automation).
- **Admin Overview Dashboard (`/admin`):** Live `/api/health` and active `rule_version` indicator, net revenue, promotional savings granted, total orders, low-stock SKU count, Recharts status distribution, and recent order feed.
- **Product Management (`/admin/products`):** Search, active/inactive toggle, create/edit modals (INR input converted safely to integer paise), stock management, and product deactivation/deletion.
- **Category Management (`/admin/categories`):** Full CRUD with automatic URL slug generation and HTTP `409` integrity protection when products belong to a category.
- **Promotion Creation, Versioning & Publishing (`/admin/promotions`):** Draft CRUD for all 9 promotion types (SKU, category, and customer ID targets, schedule windows in local time converted to UTC ISO, priority, exclusivity groups), atomic **Publish Active Rules**, and immutable `RuleVersion` JSON inspector.
- **Order Management (`/admin/orders`):** Order search/filter, inspection modal, and forward-only fulfillment status updates (`confirmed` → `processing` → `shipped` → `delivered`).
- **Customer Information (`/admin/customers`):** Customer activity summary derived from `GET /api/admin/orders` order records (orders count, net spend, promotional savings, latest order date).
- **Analytics Dashboard (`/admin/analytics`):** Recharts visualizations for daily net revenue vs. promotional discounts, order status counts, top products by revenue, promotion savings by rule, and inventory stock across categories.

---

## 4. Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript 5, Vite 6, Tailwind CSS 3, React Router 6, Axios, Recharts, Lucide React |
| **Backend** | Python 3.12, FastAPI, Pydantic 2, SQLAlchemy 2, Alembic, Uvicorn, `python-jose` (HS256 JWT), `hashlib.scrypt` |
| **Database** | PostgreSQL 16 (Docker Compose & Render), SQLite (default local/unit tests) |
| **Reverse Proxy & Hosting** | Nginx 1.27 (SPA fallback + HTTPS TLS SNI proxy), Docker, Docker Compose, Render Cloud |
| **Testing & Harness** | Pytest, HTTPX, Hypothesis, Vitest, React Testing Library, custom P3 synthetic workload & load harness |

---

## 5. System Architecture

```mermaid
flowchart TB
    subgraph Client["Customer & Admin Browser"]
        BR["Browser UI"]
        FE["React 18 + TypeScript SPA"]
        ROUTER["React Router 6 + AuthContext + CartContext"]
        AX["Axios Client (/api/* + Bearer JWT)"]
        BR --> REACT_ENTRY["index.html + Vite Bundle"] --> FE --> ROUTER --> AX
    end

    subgraph Proxy["Web Serving & Reverse Proxy"]
        NGX["Nginx 1.27\n(SPA fallback try_files + /api/ proxy)"]
        AX -->|"HTTP (:3000 Docker) / HTTPS (Render)"| NGX
    end

    subgraph Backend["FastAPI Application (:8000 / HTTPS Render Backend)"]
        API["FastAPI App & Dual Routers (/ and /api)"]
        AUTH["Auth & RBAC (app/services/auth.py)\nscrypt, HS256 JWT, X-API-Key"]
        CAT["Catalog & Categories Routes\n(app/main.py + app/seed.py)"]
        ORD["Cart, Checkout, Orders & Returns\n(app/services/orders.py)"]
        PROMO["Promotion CRUD & Atomic Publishing\n(RuleVersion manager)"]
        P3["P3 Pricing Optimizer\n(app/services/pricing.py + CompiledRuleSet)"]
        ORM["SQLAlchemy 2 ORM + Alembic (0001-0004)"]

        NGX -->|"/api/* (Docker: api:8000 / Render: HTTPS + TLS SNI)"| API
        API --> AUTH
        API --> CAT
        API --> ORD
        API --> PROMO
        ORD --> P3
        AUTH --> ORM
        CAT --> ORM
        ORD --> ORM
        PROMO --> ORM
        P3 -->|"Polls rule_versions every RULE_REFRESH_SECONDS"| ORM
    end

    subgraph DataInfra["Persistence & Container Infrastructure"]
        PG[("PostgreSQL 16 / SQLite\n(users, catalog, rules, quotes, orders)")]
        DC["Docker Compose Stack (db + api + frontend)"]
        ORM --> PG
        DC -.->|"Orchestrates"| PG
        DC -.->|"Orchestrates"| API
        DC -.->|"Orchestrates"| NGX
    end
```

---

## 6. Application Workflow

### Checkout & Partial Return Sequence

```mermaid
sequenceDiagram
    actor User as Customer
    participant FE as React SPA (/cart, /checkout)
    participant API as FastAPI (orders.py)
    participant P3 as P3 Optimizer (pricing.py)
    participant DB as PostgreSQL 16

    User->>FE: Update cart & proceed to checkout
    FE->>API: POST /api/cart/quote
    API->>P3: evaluate_quote(active_snapshot, visit_number = visit_count + 1)
    API->>DB: INSERT quotes (Q-...) pinned to rule_version
    API-->>FE: CartOut + pinned quote_id

    User->>FE: Submit shipping address ("Place Order")
    FE->>API: POST /api/checkout (quote_id, shipping_address)
    API->>DB: SELECT products ORDER BY id FOR UPDATE OF products
    API->>API: Validate stock, product status & quote_id freshness
    API->>DB: Advisory lock + insert/claim once_per_30_days redemptions
    API->>DB: Deduct stock, increment user.visit_count, create Order & OrderItems, clear cart
    API-->>FE: 201 Created (OrderOut)

    User->>FE: Request partial return on /orders/:ref
    FE->>API: POST /api/orders/{ref}/returns
    API->>P3: calculate_partial_return(quote.response, next) - prev
    API->>DB: Increment returned_quantity, restore stock, INSERT order_returns
    API-->>FE: 201 Created (OrderReturnOut with exact refund_minor)
```

---

## 7. Database Design

Schema evolution is managed via 4 Alembic migrations ([0001_initial](alembic/versions/0001_initial.py), [0002_add_users](alembic/versions/0002_add_users.py), [0003_add_categories_and_products](alembic/versions/0003_add_categories_and_products.py), [0004_add_cart_orders_returns](alembic/versions/0004_add_cart_orders_returns.py)) corresponding directly to the models in [app/models.py](app/models.py).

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
    orders ||--o{ order_returns : tracks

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
    }
    products {
        string id PK
        string sku UK
        string category_id FK
        int price_minor
        int stock_quantity
        bool active
    }
    promotions {
        string id PK
        string promotion_type
        int priority
        string exclusivity_group
        json eligibility
        json discount
        bool active
    }
    rule_versions {
        int version PK
        json rules
    }
    publish_lock {
        int id PK
    }
    quotes {
        string id PK
        int rule_version
        json request
        json response
    }
    redemptions {
        string id PK
        string customer_id
        string promotion_id
        string branch_id
        string window_key
        string status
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
    }
    order_items {
        string id PK
        string order_id FK
        string product_id FK
        int line_number
        int quantity
        int returned_quantity
        int final_minor
        json unit_allocations
    }
    order_returns {
        string id PK
        string order_id FK
        string user_id FK
        int refund_minor
        json items
    }
```

### Consistency & Key Integrity Rules
- **`cart_items`:** Enforces `UniqueConstraint("user_id", "product_id", name="uq_cart_user_product")` so repeated adds update quantities safely.
- **`orders`:** Enforces `quote_id` `UNIQUE` + `RESTRICT` FK so one quote cannot produce duplicate orders; order totals and rule traces are stored inline alongside `order_items.unit_allocations`.
- **`redemptions`:** Enforces `UniqueConstraint("customer_id", "promotion_id", "window_key", name="uq_redemption_customer_promotion_window")` combined with PostgreSQL `pg_advisory_xact_lock` hashing `(customer_id, promotion_id)` for serializable once-per-30-day claims.
- **`products` & Checkout Row Locking:** Because `Product.category` uses `lazy="joined"`, checkout locks rows explicitly via `.with_for_update(of=Product)` ordered by `Product.id`—locking only `products` and preventing PostgreSQL's `FOR UPDATE cannot be applied to the nullable side of an outer join` error.

---

## 8. Promotion and Pricing Engine

Implemented in [app/services/pricing.py](app/services/pricing.py) and [app/services/orders.py](app/services/orders.py), the P3 optimizer supports **9 promotion types**:

- **Item & Category Discounts:** `item_percentage`, `item_fixed`, `category_percentage`, `category_fixed`
- **Multi-Unit Promotions:** `buy_x_get_y` (cheapest eligible units discounted via `buy_qty`, `get_qty`, `get_discount_pct`) and `bundle` (multi-SKU `required_skus` sets with `bundle_price_minor` or `percentage`)
- **Basket & Customer Lifecycle Rules:** `order_threshold` (post-item subtotal percentage or fixed discount), `nth_visit` (`nth_visit` exact or `recurring_nth`), and `once_per_30_days`

```mermaid
flowchart TD
    REQ["Quote Request / Cart Evaluation\n(cart lines, customer_id, visit_number, timestamp)"] --> SNAP["Load Published CompiledRuleSet Snapshot\n(SKU, category & unrestricted priority indexes)"]
    SNAP --> CLAIMS{"Any once_per_30_days rules\nclaimed in last 30d?"}
    CLAIMS -- Yes --> EX["Exclude claimed rule IDs & record already_redeemed\nRecompile active subset cleanly"]
    CLAIMS -- No --> GEN
    EX --> GEN["Expand Cart Lines to Unit Indexes\nGenerate Item, Category, BOGO & Bundle Candidates"]
    GEN --> PRUNE["Dominance Pruning on Ungrouped Singletons\n(retain top singleton saving per unit;\npreserve grouped/BOGO/bundle candidates)"]
    PRUNE --> CAP{"Candidates <= SEARCH_ACTION_LIMIT?"}
    CAP -- No --> ERR["Fail Closed: HTTP 503 SearchLimitExceeded"]
    CAP -- Yes --> BNB["Depth-First Branch-and-Bound\n(admissible upper bound, SEARCH_NODE_LIMIT,\ndeterministic tie-break: (priority, rule_id, units))"]
    BNB --> ORD["Evaluate Post-Item order_threshold Rules\n(against discounted subtotal)"]
    ORD --> LR["Allocate Discounts Across Units/Lines\n(Largest-Remainder Method in integer paise)"]
    LR --> OUT["Return Minimum Total + Applied & Rejected Trace"]
```

### Implemented Capabilities vs. Deliberately Excluded Scope
- **Implemented:** Bounded exact best-price search, dominance pruning, priority tie-breaking, exclusivity groups, largest-remainder allocation, immutable `RuleVersion` snapshots (`pg_advisory_xact_lock(71342027)` + `PublishLock`), deterministic `GET /api/quotes/{id}/replay`, progressive `calculate_partial_return()` refunds, and PostgreSQL concurrency locks.
- **Excluded / Planned:** External payment gateway capture, tax/shipping calculation engines, background expiry daemon for `once_per_30_days` reservations (expired holds clear lazily on the next reservation check), and dedicated server-side `/api/admin/analytics` / `/api/admin/customers` aggregation endpoints.

---

## 9. Frontend Modules

Located in [frontend/src/](frontend/src/):

- **Routing & Guards ([App.tsx](frontend/src/App.tsx), [ProtectedRoute.tsx](frontend/src/components/ProtectedRoute.tsx)):** Separates public storefront routes, authenticated customer routes (`/cart`, `/checkout`, `/orders*`, `/profile`), and admin-only routes (`/admin*`).
- **Contexts:**
  - [AuthContext.tsx](frontend/src/context/AuthContext.tsx): JWT persistence (`localStorage`), initial `/api/auth/me` hydration, role flags (`isAdmin`), and login/register/logout helpers.
  - [CartContext.tsx](frontend/src/context/CartContext.tsx): Persistent backend cart state (`cart`, `itemCount`, `addItem`, `updateQuantity`, `removeItem`, `clearCart`, `refreshCart`).
- **API Layer ([frontend/src/api/](frontend/src/api/)):** Shared Axios client (`client.ts`) with Bearer interceptor plus typed modules (`auth.ts`, `catalog.ts`, `cart.ts`, `orders.ts`, `promotions.ts`).
- **Key Components & Utilities:** `ProductImage.tsx` (automatic `onError` placeholder fallback), `PromotionBreakdown.tsx` (applied savings + rejected rule reason pills), `PromoBannerSection.tsx`, `OrderStatusBadge.tsx`, `StateFeedback.tsx`, `utils/currency.ts` (`formatInr()`).

---

## 10. Backend Architecture

Located in [app/](app/):

- **[app/main.py](app/main.py):** FastAPI lifespan startup (`Base.metadata.create_all` + `PublishLock` row init), CORS middleware (`CORS_ORIGINS`), validation error normalization, dual-mounted `APIRouter` groups (`/` and `/api`), admin key/JWT guard (`require_promotion_admin_access`), and replica snapshot polling cache.
- **[app/services/auth.py](app/services/auth.py):** Salted `hashlib.scrypt` (`n=16384, r=8, p=1`), `hmac.compare_digest`, HS256 JWT creation/decoding, and FastAPI user/admin dependencies.
- **[app/services/pricing.py](app/services/pricing.py):** Rule compilation (`compile_rules`), action candidate builder + singleton dominance pruning, branch-and-bound solver (`price_cart`), and `calculate_partial_return`.
- **[app/services/orders.py](app/services/orders.py):** `evaluate_quote`, `build_cart_response`, `checkout_cart`, `cancel_order`, and `process_partial_return`.
- **[app/seed.py](app/seed.py):** Idempotent `--if-empty` CLI seeder (`python -m app.seed --if-empty`) protected by PostgreSQL advisory lock `71342028` so container restarts never duplicate categories/products or alter existing user/promotion/order records.

---

## 11. API Documentation

All endpoints are mounted at **both `/<path>` and `/api/<path>`** (`api_router` + root inclusion in [app/main.py](app/main.py)). Full interactive schemas are published at **https://aptos-promox-api.onrender.com/docs**.

| Domain | Method & Endpoint (also mounted at `/api/...`) | Purpose | Auth Requirement |
|---|---|---|---|
| **Health** | `GET /health` | DB health & latest active `rule_version` | Public |
| **Auth** | `POST /auth/register` | Register customer (or admin via key/admin JWT) | Public (`admin` role gated) |
| **Auth** | `POST /auth/login` | Authenticate user and issue HS256 Bearer JWT | Public |
| **Auth** | `GET /auth/me` | Return profile & lifetime `visit_count` | Authenticated JWT |
| **Categories** | `GET /categories`, `GET /categories/{category_ref}` | List or retrieve category by ID or slug | Public |
| **Categories** | `POST /categories`, `PUT /categories/{category_id}`, `DELETE /categories/{category_id}` | Create, update, or delete empty category (`409` if in use) | Admin JWT |
| **Products** | `GET /products`, `GET /products/{product_ref}` | Search, filter, sort, and paginate catalog | Public (`include_inactive` Admin JWT) |
| **Products** | `POST /products`, `PUT / PATCH /products/{product_id}`, `DELETE /products/{product_id}` | Create, update, or delete product (paise pricing) | Admin JWT |
| **Cart** | `GET /cart`, `POST /cart/items`, `PUT / PATCH /cart/items/{product_ref}`, `DELETE /cart/items/{product_ref}`, `DELETE /cart` | Persistent customer cart with live P3 pricing | Authenticated JWT |
| **Cart** | `POST /cart/quote` | Persist formal `Quote` (`Q-...`) pinned to cart & version | Authenticated JWT |
| **Checkout & Orders** | `POST /checkout` (`POST /orders` alias hidden from schema) | Atomic checkout with `FOR UPDATE OF products` & claims | Authenticated JWT |
| **Orders** | `GET /orders`, `GET /orders/{order_ref}` | List user orders or fetch single order detail | Owner / Admin JWT |
| **Orders** | `POST /orders/{order_ref}/cancel` | Cancel `confirmed`/`processing` order & restore stock/claims | Owner / Admin JWT |
| **Orders** | `POST /orders/{order_ref}/returns` | Submit partial return with exact quote-based refund | Owner / Admin JWT |
| **Admin Orders** | `GET /admin/orders`, `PATCH /admin/orders/{order_ref}/status` | Filter all orders & advance fulfillment status | Admin JWT |
| **Promotions** | `GET /promotions`, `GET /promotions/{promotion_id}` | List or inspect draft promotion rules | Public |
| **Promotions** | `POST /promotions`, `PUT /promotions/{promotion_id}`, `DELETE /promotions/{promotion_id}` | Create, update, or delete draft promotion rule | Admin JWT or `X-API-Key` |
| **Rule Versions** | `POST /promotions/publish`, `GET /promotions/versions`, `GET /promotions/versions/{version}` | Publish immutable rule snapshot & inspect history | Admin JWT/`X-API-Key` (`publish`), Public (`GET`) |
| **Pricing & Replay** | `POST /pricing/quote`, `GET /quotes/{quote_id}`, `GET /quotes/{quote_id}/replay` | Evaluate cart, inspect quote, deterministically replay | Public |
| **Redemptions** | `POST /redemptions`, `GET /redemptions/{customer_id}` | Reserve/redeem/release & inspect `once_per_30_days` claims | Public |

---

## 12. Authentication and Security

- **Password Hashing:** `hashlib.scrypt` with 16-byte OS random salt (`n=16384, r=8, p=1`), verified in constant time via `hmac.compare_digest`.
- **JWT Authorization:** HS256 Bearer tokens (`JWT_SECRET_KEY`, `JWT_EXPIRE_MINUTES`) encode `sub` (user ID), `email`, and `role` (`customer` or `admin`).
- **Admin Privilege Protection:** Public callers on `POST /api/auth/register` default to `"customer"`. Requesting `"role": "admin"` requires either `X-API-Key` matching `PROMOTION_ADMIN_API_KEY` or an existing authenticated admin's Bearer JWT.
- **Fail-Closed Defaults:** If `PROMOTION_ADMIN_API_KEY` is unset, `X-API-Key` management endpoints fail closed with HTTP `503`. Sensitive `.env`, `.env.*`, SQLite `*.db` files, `node_modules/`, and `dist/` are excluded via [.gitignore](.gitignore).

---

## 13. Installation and Setup

### Prerequisites
- Python 3.12+
- Node.js 20+ & npm
- Docker Desktop / Docker Compose (for full containerized stack)

### Environment Configuration (`.env.example`)

Copy `.env.example` to `.env` and replace placeholder values with strong private secrets (never commit `.env`):

```sh
cp .env.example .env
```

| Variable | Description | Default / Example |
|---|---|---|
| `POSTGRES_PASSWORD` | PostgreSQL database password (`db` & `api` services) | `local-only-change-me` |
| `DATABASE_URL` | SQLAlchemy URL (Postgres in Compose; SQLite if unset) | `sqlite:///./p3.db` |
| `PROMOTION_ADMIN_API_KEY` | Secret `X-API-Key` for promotion automation & first admin setup | Unset (required for key auth) |
| `JWT_SECRET_KEY` | HS256 JWT signing secret (override in production) | `dev-only-change-me-jwt-secret` |
| `JWT_EXPIRE_MINUTES` | Bearer JWT expiration in minutes | `1440` |
| `CORS_ORIGINS` | Allowed frontend origins | `http://localhost:5173,...` |
| `SEARCH_NODE_LIMIT` | Branch-and-bound node safety cap | `200000` |
| `SEARCH_ACTION_LIMIT` | Candidate action cap per quote | `800` |
| `RULE_REFRESH_SECONDS` | Replica polling interval for `rule_versions` | `5` |

### Local Development (Without Docker)

**Backend:**
```sh
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python -m app.seed --if-empty
uvicorn app.main:app --reload
```

**Frontend:**
```sh
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` (Vite proxies `/api/*` directly to `http://127.0.0.1:8000`).

### First Admin Account Bootstrap

Create your first admin account against the running API using your configured `PROMOTION_ADMIN_API_KEY`:

```sh
curl --fail-with-body -X POST "http://localhost:8000/api/auth/register" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: ${PROMOTION_ADMIN_API_KEY}" \
  -d '{"email":"admin@example.com","password":"<STRONG_PASSWORD_MIN_8_CHARS>","full_name":"Store Admin","role":"admin"}'
```

---

## 14. Docker Deployment

[docker-compose.yml](docker-compose.yml) runs `db` (`postgres:16-alpine`), `api` (`Dockerfile` executing `alembic upgrade head && python -m app.seed --if-empty && uvicorn app.main:app --host 0.0.0.0 --port 8000`), and `frontend` (Nginx 1.27 on port `3000`).

> **Nginx Proxy Note:** [frontend/nginx.conf](frontend/nginx.conf) currently proxies `/api/` over HTTPS with TLS SNI to the live Render backend (`https://aptos-promox-api.onrender.com`). For a self-contained local Compose proxy instead of routing `/api/` to Render, point `proxy_pass` back to `http://api:8000` or run Vite dev (`npm run dev`).

```sh
docker compose config --quiet
docker compose up --build -d
```

Verify container health and API readiness:
```sh
docker compose ps
curl http://localhost:8000/health
```

---

## 15. Live Deployment

The live application is hosted on Render:
- **Customer Storefront & Admin UI:** https://aptos-promox-frontend.onrender.com/
- **Backend FastAPI Service:** https://aptos-promox-api.onrender.com/
- **Health Endpoint:** https://aptos-promox-api.onrender.com/health → `200 OK` (`{"status":"ok","rule_version":0}`)
- **Swagger UI:** https://aptos-promox-api.onrender.com/docs → `200 OK`

*(Note: Free-tier Render instances may take ~30–50 seconds to wake on cold start after inactivity.)*

---

## 16. Testing and Verification

| Suite / Check | Command | Latest Observed Result | Covered Scope |
|---|---|---|---|
| **Backend Pytest Suite** | `python -m pytest tests/ -v` | **37 passed, 2 skipped** | Pydantic schemas (`test_schemas.py`), 40-cart golden pack (`test_golden_pack.py`), branch-and-bound + dominance pruning bounds (`test_pricing.py`, `test_optimizer_optimizations.py`), API-key & JWT RBAC (`test_admin_auth.py`, `test_auth.py`), catalog CRUD/CORS/idempotent seed (`test_catalog.py`), cart, pinned-quote checkout, cancel, partial returns & PostgreSQL `FOR UPDATE OF products` SQL verification (`test_orders.py`), quote replay & redemptions (`test_api.py`). *2 opt-in live-URL tests (`test_concurrency.py`, `test_postgres_integration.py`) skip unless `TEST_API_URLS` and `PROMOTION_ADMIN_API_KEY` are set.* |
| **Frontend Vitest Suite** | `cd frontend && npm test` | **5 files, 19 tests passed** | `formatInr()` formatting, auth & admin guard routing, storefront filtering/image fallback, cart/checkout/orders/returns/profile flows, and admin CRUD/publishing/status/analytics components (mocked Axios layer). |
| **Frontend Production Build** | `cd frontend && npm run build` | **Exit 0** | `tsc -b` strict TypeScript compile + Vite production bundle (`dist/`). |
| **Docker Compose Validation** | `docker compose config --quiet` | **Exit 0** | Validates service graph, healthcheck dependencies, build context, and env interpolation. |

<details>
<summary>Opt-in Live Multi-Replica PostgreSQL Integration Tests</summary>

When running against two live PostgreSQL-backed replicas (`TEST_API_URLS=http://127.0.0.1:8002,http://127.0.0.1:8003` with `PROMOTION_ADMIN_API_KEY` set), [tests/test_concurrency.py](tests/test_concurrency.py) tests 200 concurrent redemption claims (strictly 1 winner, 199 HTTP `409` conflicts) and [tests/test_postgres_integration.py](tests/test_postgres_integration.py) verifies atomic multi-worker rule publishing and historical quote replay.

</details>

---

## 17. Performance Analysis

Benchmarked on Docker Desktop / Windows with PostgreSQL 16, Python 3.12, a **30-line cart**, and **500 active rules** in [docs/performance-report.md](docs/performance-report.md) and [harness/performance-report.json](harness/performance-report.json):

| Scenario | Samples / Load | Measured Throughput | Error Rate | p50 | p95 | p99 | Max |
|---|---|---:|---:|---:|---:|---:|---:|
| **Direct In-Process Optimizer (`price_cart`)** | 150 calls (45 retained candidates, 92 states) | N/A | 0% | **4.64 ms** | **6.53 ms** | **12.91 ms** | — |
| **2-Replica PostgreSQL API Load (`POST /pricing/quote`)** | 200 requests scheduled @ 200 RPS (version 49) | **44.00 RPS** | **0.0%** | **393.18 ms** | **681.19 ms** | **774.93 ms** | **1,109.97 ms** |

**Honest Bottleneck & Gap Analysis:**
- Candidate-generation optimization (direct SKU/category matching & fast pre-pruning before allocating `Action` objects) reduced direct optimizer `p95` to **`6.53 ms`**.
- However, the overall HTTP benchmark target of **200 RPS with p95 < 50 ms was NOT met** on Docker Desktop (`44.00 RPS`, `p95: 681.19 ms`). Primary bottlenecks were synchronous PostgreSQL quote persistence/commit latency (`~7.53 ms` serial commit overhead) and local Windows Docker host worker scheduling causing queue buildup under a 200 RPS arrival burst.

---

## 18. Screenshots

All screenshots below are real captures stored in [docs/screenshots/](docs/screenshots/).

### Storefront
| Storefront Homepage |
|:---:|
| ![Aptos PromoX Storefront Homepage](docs/screenshots/storefront-home.png) |
| *Customer storefront homepage showing hero search, live published promotions from `RuleVersion`, category navigation, and catalog cards.* |

### Product Catalog & Product Details
| Product Catalog | Product Details |
|:---:|:---:|
| ![Product Catalog](docs/screenshots/product-listing.png) | ![Product Detail](docs/screenshots/product-detail.png) |
| *Server-side paginated catalog with search, category filter, INR price bounds, and stock filter.* | *Product detail page displaying SKU, stock badge, eligible published promotions, and add-to-cart action.* |

### Cart & Checkout
| Shopping Cart & P3 Breakdown | Quote-Pinned Checkout |
|:---:|:---:|
| ![Shopping Cart](docs/screenshots/cart.png) | ![Checkout](docs/screenshots/checkout.png) |
| *Shopping cart showing real-time P3 applied discounts, rejected rules with reason codes, and INR totals.* | *Checkout page displaying shipping inputs alongside the pinned `quote_id` summary.* |

### Order Confirmation & History
| Order Confirmation | Customer Order History |
|:---:|:---:|
| ![Order Confirmation](docs/screenshots/order-confirmation.png) | ![Order History](docs/screenshots/order-history.png) |
| *Order confirmation screen showing generated order number, pinned `quote_id`, and `rule_version`.* | *Customer order history list linking to order details, cancellation, quote replay, and partial returns.* |

### Swagger API & Docker / PostgreSQL Health
| FastAPI Swagger Documentation | Docker & PostgreSQL Health |
|:---:|:---:|
| ![Swagger API Docs](docs/screenshots/swagger-api.png) | ![Docker PostgreSQL Health](docs/screenshots/docker-postgres-health.png) |
| *Interactive FastAPI Swagger UI documenting all endpoints.* | *Container status, Alembic migration check, and PostgreSQL/API health output.* |

### Pricing Quote, Replay & Promotion Rule Creation
| Pricing Quote Breakdown | Deterministic Quote Replay | Promotion Created |
|:---:|:---:|:---:|
| ![Pricing Quote](docs/screenshots/pricing-quote.png) | ![Quote Replay](docs/screenshots/quote-replay.png) | ![Promotion Created](docs/screenshots/promotion-created.png) |
| *`POST /pricing/quote` response showing applied savings and `worse_total` rejection reason.* | *`GET /quotes/{id}/replay` reproducing identical totals against the historical rule snapshot.* | *Draft promotion creation response via P3 promotions API.* |

### Test Results & Performance Benchmarks
| Test Suite Output | Performance Benchmark Output |
|:---:|:---:|
| ![Test Results](docs/screenshots/test-results.png) | ![Performance Report](docs/screenshots/performance-report.png) |
| *Automated Pytest suite execution.* | *Recorded P3 direct & API load benchmark summary.* |

### Live Cloud Deployment (Render)
| Live Render Storefront (`aptos-promox-frontend.onrender.com`) |
|:---:|
| ![Live Render Deployment](docs/screenshots/live-deployment.png) |
| *Live storefront served over HTTPS from Render.* |

> **Note on Admin Dashboard Screenshots:** Admin UI routes (`/admin`, `/admin/products`, `/admin/categories`, `/admin/promotions`, `/admin/orders`, `/admin/customers`, `/admin/analytics`) are role-protected behind authenticated admin credentials, which were intentionally not accessed or hardcoded during documentation generation. They remain optional manual additions after signing in with your admin account.

---

## 19. Project Structure

```text
Aptos-Promotion-Engine/
├── alembic/
│   ├── env.py
│   └── versions/
│       ├── 0001_initial.py                     # P3 promotions, rule_versions, quotes, redemptions, publish_lock
│       ├── 0002_add_users.py                   # users table (email, scrypt password_hash, role, visit_count)
│       ├── 0003_add_categories_and_products.py # categories & products tables
│       └── 0004_add_cart_orders_returns.py     # cart_items, orders, order_items, order_returns
├── app/
│   ├── main.py                                 # FastAPI app, routers (/ & /api), lifespan, health & P3 endpoints
│   ├── config.py                               # Environment config & optimizer bounds
│   ├── db.py                                   # SQLAlchemy engine & session dependency
│   ├── models.py                               # 12 SQLAlchemy 2 ORM models
│   ├── schemas.py                              # Pydantic 2 request/response contracts & validation
│   ├── seed.py                                 # Idempotent sample catalog seeder (--if-empty)
│   └── services/
│       ├── auth.py                             # scrypt hashing & HS256 JWT RBAC
│       ├── orders.py                           # Cart pricing, quote pinning, checkout locks, cancel & partial returns
│       └── pricing.py                          # CompiledRuleSet, dominance pruning, branch-and-bound & return math
├── docs/
│   ├── Aptos_PromoX_Final_Project_Report.pdf   # Comprehensive final engineering report PDF
│   ├── architecture.md                         # Detailed architecture, ER, checkout & pricing Mermaid diagrams
│   ├── design.md                               # Concise P3/PromoX design specification
│   ├── design.pdf                              # Compiled design document PDF
│   ├── performance-report.md                   # Detailed P3 profiling & benchmark evidence
│   └── screenshots/                            # Storefront, checkout, API, Docker, benchmark & live captures
├── frontend/
│   ├── Dockerfile                              # Multi-stage Vite build + Nginx 1.27 runtime
│   ├── nginx.conf                              # SPA fallback & HTTPS SNI /api/ proxy
│   ├── package.json
│   └── src/
│       ├── App.tsx                             # Route map & ProtectedRoute role guards
│       ├── api/                                # client.ts, auth.ts, catalog.ts, cart.ts, orders.ts, promotions.ts
│       ├── components/                         # ProductCard, ProductImage, PromotionBreakdown, PromoBannerSection, etc.
│       ├── context/                            # AuthContext.tsx, CartContext.tsx
│       ├── layouts/                            # CustomerLayout.tsx, AdminLayout.tsx
│       ├── pages/                              # HomePage, ProductsPage, ProductDetailPage, CartPage, CheckoutPage, OrdersPage, OrderDetailPage, OrderConfirmationPage, ProfilePage, LoginPage, RegisterPage
│       ├── pages/admin/                        # AdminOverviewPage, AdminProductsPage, AdminCategoriesPage, AdminPromotionsPage, AdminOrdersPage, AdminCustomersPage, AdminAnalyticsPage
│       ├── test/                               # Vitest test suites (currency, auth, storefront, shopping, admin)
│       ├── types/                              # TypeScript API models
│       └── utils/                              # currency.ts (formatInr)
├── harness/
│   ├── data_generator.py                       # Synthetic 30-line cart & 500-rule workload generator
│   ├── golden_carts.json                       # 40-cart exact pricing & rejection golden dataset
│   ├── invariant_checker.py                    # Paise & rule invariant verifier
│   ├── load_test.py                            # Concurrent HTTP load test runner
│   └── performance-report.json                 # Raw PostgreSQL 2-replica load test JSON
├── tests/                                      # Pytest suite (auth, catalog, orders, pricing, golden pack, concurrency, Postgres)
├── .dockerignore
├── .env.example                                # Safe environment variable template
├── .gitignore
├── alembic.ini
├── docker-compose.yml                          # PostgreSQL 16 + FastAPI API + Nginx frontend stack
├── Dockerfile                                  # Backend container (migrations + idempotent seed + Uvicorn)
├── README.md
└── requirements.txt
```

---

## 20. Known Limitations

1. **No External Payment Gateway:** Orders confirm directly upon checkout submission without third-party payment authorization/capture webhooks.
2. **Client-Side Aggregation for Admin Analytics & Customers:** `AdminAnalyticsPage` and `AdminCustomersPage` aggregate up to the latest 100 orders via `GET /api/admin/orders`; zero-order customers and dedicated SQL analytics endpoints are not yet added.
3. **Lazy Reservation Expiry:** Expired `once_per_30_days` holds clear on the next reservation query rather than via a dedicated background expiry scheduler.
4. **Bounded Optimization Cutoff:** Extremely dense overlapping rules exceeding `SEARCH_NODE_LIMIT` (`200000`) or `SEARCH_ACTION_LIMIT` (`800`) fail closed with HTTP `503` instead of returning an unverified heuristic discount.
5. **Local Docker Throughput Ceiling:** Persistent quote load testing on local Docker Desktop reached `44.00 RPS` (`p95: 681.19 ms`) rather than `200 RPS / p95 < 50 ms`.

---

## 21. Future Improvements

- Add dedicated server-side SQL endpoints (`GET /api/admin/analytics`, `GET /api/admin/customers`) without the 100-order client slice cap.
- Integrate asynchronous/idempotent payment intent & webhook confirmation prior to inventory deduction.
- Add Redis/pub-sub cache invalidation alongside replica polling and write-behind quote telemetry to improve sustained `POST /pricing/quote` RPS.
- Decompose non-overlapping promotion conflict graphs into independent connected components inside `price_cart()`.
- Add Playwright/Cypress end-to-end tests covering authenticated admin dashboard flows and automated admin UI screenshots.

---

## 22. Documentation and Reports

- **[docs/architecture.md](docs/architecture.md)** — Full system, ER, promotion pricing, and checkout/return Mermaid diagrams.
- **[docs/design.md](docs/design.md)** & **[docs/design.pdf](docs/design.pdf)** — Concise P3/PromoX design specification covering assumptions, invariants, and trade-offs.
- **[docs/Aptos_PromoX_Final_Project_Report.pdf](docs/Aptos_PromoX_Final_Project_Report.pdf)** — Complete multi-page engineering & evaluation report with rendered diagrams and screenshots.
- **[docs/performance-report.md](docs/performance-report.md)** & **[harness/performance-report.json](harness/performance-report.json)** — Profiling evidence and PostgreSQL benchmark measurements.

---

**Author:** Rahul Kumar • **GitHub:** [@Rahul-Matrixx](https://github.com/Rahul-Matrixx)
