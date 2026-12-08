# Aptos PromoX — Promotion, Pricing & Full-Stack Ecommerce Platform

Aptos PromoX extends the **Aptos Promotion and Pricing Engine (P3)** into a full-stack ecommerce platform combining a deterministic integer-paise promotion optimizer with a **React + TypeScript + Tailwind CSS** customer storefront and merchant admin dashboard.

## Features

- **Customer Storefront (`/`, `/products`, `/categories/:slug`, `/products/:ref`):** Live published promotion banners, category navigation, search, price/stock filtering, pagination, INR (`₹`) display from integer paise, and product detail views.
- **Shopping Cart, Checkout & Orders (`/cart`, `/checkout`, `/orders`, `/profile`):** Persistent cart priced in real time by the P3 optimizer with applied and rejected promotion breakdowns, pinned-quote checkout, order history, quote-replay verification, order cancellation, and unit-accurate partial returns.
- **Admin Operations Console (`/admin/*`):** Business KPIs, product CRUD (INR ↔ integer paise), category CRUD, P3 draft promotion rule builder (all 9 rule types), atomic snapshot publishing, immutable `RuleVersion` inspector, order status management, customer activity, and Recharts analytics.
- **P3 Deterministic Pricing Engine:** Item/category percentage & fixed discounts, buy X get Y, bundles, order thresholds, nth-visit, and once-per-30-day claims; bounded branch-and-bound search with stable tie-breaking, largest-remainder allocation, immutable rule versions, and PostgreSQL advisory/row locks.

## Tech Stack

- **Backend:** Python 3.12, FastAPI, Pydantic 2, SQLAlchemy 2, Alembic, PostgreSQL 16 (`psycopg`), `python-jose` (HS256 JWT), salted `scrypt` password hashing, `pytest`.
- **Frontend:** React 18, Vite 6, TypeScript, Tailwind CSS, React Router 6, Axios, Recharts, Lucide Icons, Vitest + Testing Library.
- **Infrastructure:** Docker Compose (`db` PostgreSQL 16, `api` FastAPI, `frontend` Nginx reverse-proxy & SPA).

---

## Run with Docker Compose (Recommended)

1. Create your local `.env` file from `.env.example` (never commit `.env`):
   ```sh
   cp .env.example .env
   ```
2. Set strong private secrets in `.env` for `POSTGRES_PASSWORD`, `PROMOTION_ADMIN_API_KEY`, and `JWT_SECRET_KEY` (you can generate keys with `python -c "import secrets; print(secrets.token_urlsafe(32))"`).
3. Build and start all services:
   ```sh
   docker compose up --build -d
   ```
4. Access the running stack:
   - **Customer Storefront & Admin UI:** `http://localhost:3000`
   - **Backend API & Swagger Docs:** `http://localhost:8000` (`http://localhost:8000/docs`)

On container startup, the `api` service waits for PostgreSQL health, executes `alembic upgrade head`, and runs `python -m app.seed --if-empty` to seed 5 sample categories and 10 products if the catalog tables are empty (preserving existing promotions, orders, and users across restarts).

---

## Local Development (Without Docker)

### Backend
```sh
python -m venv .venv
# Activate your virtual environment, then:
pip install -r requirements.txt
alembic upgrade head
python -m app.seed --if-empty
uvicorn app.main:app --reload
```
Without `DATABASE_URL`, the backend uses a local SQLite file (`sqlite:///./p3.db`). Set `PROMOTION_ADMIN_API_KEY` and `JWT_SECRET_KEY` in your shell before starting `uvicorn` (the app reads environment variables directly rather than loading `.env` itself).

### Frontend
```sh
cd frontend
npm install
npm run dev
```
The Vite dev server starts on `http://localhost:5173` and proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

## Environment Variables

| Variable | Default / Example | Purpose |
|---|---|---|
| `POSTGRES_PASSWORD` | `local-only-change-me` | PostgreSQL password for Docker Compose (`db` and `api`) |
| `DATABASE_URL` | `sqlite:///./p3.db` | SQLAlchemy connection URL (set to PostgreSQL in Compose) |
| `PROMOTION_ADMIN_API_KEY` | unset | Required `X-API-Key` for API-key promotion management and bootstrapping the first admin user |
| `JWT_SECRET_KEY` | dev fallback (override in prod) | Signing secret for HS256 JWT access tokens |
| `JWT_EXPIRE_MINUTES` | `1440` | JWT access token lifetime in minutes |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Comma-separated allowed browser origins |
| `SEARCH_NODE_LIMIT` | `200000` | Maximum optimizer search states per quote |
| `SEARCH_ACTION_LIMIT` | `800` | Maximum retained candidate promotion actions per quote |
| `RULE_REFRESH_SECONDS` | `5` | Process cache refresh interval for published rule snapshots |
| `TEST_API_URLS` | unset | Comma-separated URLs for opt-in multi-replica PostgreSQL integration tests |

---

## Customer & Admin Authentication

- **Customer Registration & Login:**
  - Customers can register directly on `/register` (`POST /api/auth/register` defaults to `"role": "customer"`) and sign in on `/login` (`POST /api/auth/login`).
- **Creating Your First Admin Account:**
  - Public callers cannot self-register as `"admin"`. Requesting `"role": "admin"` on `POST /api/auth/register` requires either `X-API-Key` matching `PROMOTION_ADMIN_API_KEY` or an existing admin's Bearer JWT.
  - Ensure `PROMOTION_ADMIN_API_KEY` is configured in `.env` (and restart `api` if updated), then register the first admin:
    ```sh
    curl --fail-with-body -X POST "http://localhost:3000/api/auth/register" \
      -H "Content-Type: application/json" \
      -H "X-API-Key: ${PROMOTION_ADMIN_API_KEY}" \
      -d '{"email":"admin@example.com","password":"<STRONG_PASSWORD_MIN_8_CHARS>","full_name":"Store Admin","role":"admin"}'
    ```
  - Sign in at `http://localhost:3000/login` using that admin email and password; the app redirects admin accounts to `http://localhost:3000/admin`.
- **Legacy `X-API-Key` Support:** Promotion mutations (`/promotions`, `/promotions/{id}`, `/promotions/publish`) preserve `X-API-Key` authentication (failing closed with HTTP `503` when `PROMOTION_ADMIN_API_KEY` is unset and `401` when missing/invalid) while also accepting authenticated admin Bearer JWTs.

---

## API Endpoints

All routes below are available under the `/api` prefix (used by the React frontend) as well as their root paths (`/`).

| Domain | Method & Path | Access | Description |
|---|---|---|---|
| **Health** | `GET /api/health` | Public | Database connectivity and active `rule_version` |
| **Auth** | `POST /api/auth/register` | Public (`admin` role gated) | Register customer (or admin with `X-API-Key` / admin JWT) |
| **Auth** | `POST /api/auth/login` | Public | Authenticate with email/password and receive Bearer JWT |
| **Auth** | `GET /api/auth/me` | Authenticated | Return current user profile and `visit_count` |
| **Catalog** | `GET /api/categories`, `GET /api/categories/{ref}` | Public | List/read product categories |
| **Catalog** | `POST /api/categories`, `PUT /api/categories/{id}`, `DELETE /api/categories/{id}` | Admin | Manage categories (`409` if products linked) |
| **Catalog** | `GET /api/products`, `GET /api/products/{ref}` | Public (active) / Admin (`include_inactive`) | Paginated search, category, price, and stock filtering |
| **Catalog** | `POST /api/products`, `PUT / PATCH /api/products/{id}`, `DELETE /api/products/{id}` | Admin | Manage products in integer paise |
| **Cart** | `GET /api/cart`, `POST /api/cart/items`, `PUT / PATCH /api/cart/items/{ref}`, `DELETE /api/cart/items/{ref}`, `DELETE /api/cart` | Customer/User | Persistent cart priced live via P3 optimizer |
| **Cart** | `POST /api/cart/quote` | Customer/User | Persist a formal pinned `Quote` (`Q-...`) from cart |
| **Orders** | `POST /api/checkout` | Customer/User | Atomic stock lock (`FOR UPDATE OF products`), quote validation, `once_per_30_days` claim, and order creation |
| **Orders** | `GET /api/orders`, `GET /api/orders/{ref}` | Owner / Admin | List customer orders or view order details |
| **Orders** | `POST /api/orders/{ref}/cancel` | Owner / Admin | Cancel `confirmed`/`processing` orders and restore stock/claims |
| **Orders** | `POST /api/orders/{ref}/returns` | Owner / Admin | Partial return using quote-time `calculate_partial_return` |
| **Orders** | `GET /api/admin/orders`, `PATCH /api/admin/orders/{ref}/status` | Admin | List all orders and update fulfillment status |
| **P3 Rules** | `GET /api/promotions`, `GET /api/promotions/{id}` | Public | List/inspect draft promotions |
| **P3 Rules** | `POST /api/promotions`, `PUT /api/promotions/{id}`, `DELETE /api/promotions/{id}`, `POST /api/promotions/publish` | Admin JWT or `X-API-Key` | Manage drafts and publish immutable `RuleVersion` snapshots |
| **P3 Rules** | `GET /api/promotions/versions`, `GET /api/promotions/versions/{version}` | Public | List and inspect published rule versions |
| **P3 Pricing** | `POST /api/pricing/quote`, `GET /api/quotes/{id}`, `GET /api/quotes/{id}/replay` | Public | Price cart, read stored quote, and deterministically replay quote |
| **P3 Claims** | `POST /api/redemptions`, `GET /api/redemptions/{customer_id}` | Public | Reserve, redeem, release, and inspect 30-day claims |

---

## Tests & Verification

### Backend Tests
```sh
python -m pytest tests/ -v
```
*(Note: 2 opt-in multi-replica PostgreSQL tests in `tests/test_concurrency.py` and `tests/test_postgres_integration.py` skip unless `TEST_API_URLS` and `PROMOTION_ADMIN_API_KEY` are set.)*

### Frontend Tests & Production Build
```sh
cd frontend
npm test
npm run build
```

### P3 Harness & Benchmarks
```sh
python harness/data_generator.py --lines 30 --rules 500
python harness/load_test.py --requests 50
python harness/invariant_checker.py <saved-quote-response.json>
```
See [docs/design.md](docs/design.md) and [docs/performance-report.md](docs/performance-report.md) for algorithm design and measured P3 benchmark results.

---

## Known Limitations

- Orders confirm directly without an external payment gateway integration.
- `AdminAnalyticsPage` and `AdminCustomersPage` aggregate live data from `/api/admin/orders` (capped at the latest 100 orders); dedicated server-side SQL analytics (`GET /api/admin/analytics`) and customer directory (`GET /api/admin/customers`) endpoints are not yet added.
- Expired `once_per_30_days` reservations are released on subsequent reservation attempts rather than by a background worker.
- Search is bounded exact optimization (`SEARCH_NODE_LIMIT`, `SEARCH_ACTION_LIMIT`) and fails closed with HTTP `503` if dense overlapping rules exceed configured caps.
