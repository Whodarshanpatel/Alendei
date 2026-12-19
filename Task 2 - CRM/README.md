# PulseCRM - Task 2 - 19/12/26

A full-stack Customer Relationship Management (CRM) web application built with the **MEAN** stack (**MongoDB**, **Express.js**, **Angular**, **Node.js**) and **ExcelJS**. It provides live customer CRUD operations, dashboard analytics, search/filtering/sorting/pagination, one-click `.xlsx` Excel exports, and a modular webhook-ready architecture for future Payment Gateway Simulator integration.

> **Important Security Notice:** This CRM is currently an **internal prototype** and does **not** include user authentication or role-based access control (RBAC). Authentication/authorization must be implemented before deploying to production or exposing it on an untrusted network.

---

## Technology Stack

- **Frontend:** Angular 22 (Standalone components, Reactive Forms, Signals, `HttpClient`, Router, SCSS)
- **Backend:** Node.js + Express.js
- **Database & ODM:** MongoDB + Mongoose
- **Excel Export:** ExcelJS (server-side `.xlsx` generation)
- **Validation & Logging:** `express-validator`, `morgan`, `cors`, `dotenv`
- **API Testing:** Hoppscotch (`docs/hoppscotch-crm-collection.json`)

---

## Folder Structure

```text
CRM/
├── backend/
│   ├── config/
│   │   ├── db.js                     # Mongoose connection & ping helper
│   │   └── env.js                    # Environment configuration loader
│   ├── controllers/
│   │   ├── customer.controller.js    # Customer CRUD & Excel export handlers
│   │   ├── dashboard.controller.js   # Dashboard stats handler
│   │   ├── health.controller.js      # Health & DB ping handler
│   │   └── webhook.controller.js     # Reserved webhook endpoints
│   ├── middleware/
│   │   ├── customer.validator.js     # express-validator rules
│   │   ├── error.middleware.js       # AppError, 404, centralized error handler
│   │   ├── logger.middleware.js      # Morgan API request logger
│   │   ├── rateLimit.middleware.js   # Per-IP API rate limiter
│   │   ├── security.middleware.js    # Security headers & NoSQL key sanitization
│   │   ├── validate.middleware.js    # Validation error formatter
│   │   └── webhook.middleware.js     # HMAC-SHA256 rawBody signature verifier
│   ├── models/
│   │   ├── counter.model.js          # Atomic CUST-XXXX sequence counter
│   │   ├── customer.model.js         # Customer Mongoose schema, indexes & paymentSummary
│   │   └── paymentEvent.model.js     # Idempotent payment webhook event history
│   ├── routes/
│   │   ├── customer.routes.js
│   │   ├── dashboard.routes.js
│   │   ├── health.routes.js
│   │   ├── index.js
│   │   └── webhook.routes.js
│   ├── services/
│   │   ├── customer.service.js       # Business logic, search/filter, aggregations
│   │   ├── export.service.js         # ExcelJS workbook generator
│   │   └── webhook.service.js        # Future webhook contract
│   ├── .env                          # Local configuration (gitignored)
│   ├── .env.example                  # Environment template without secrets
│   ├── app.js                        # Express middleware & route wiring
│   ├── package.json
│   └── server.js                     # DB bootstrap & HTTP server lifecycle
├── docs/
│   └── hoppscotch-crm-collection.json
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── core/
│   │   │   │   ├── models/customer.model.ts
│   │   │   │   └── services/
│   │   │   │       ├── customer.service.ts
│   │   │   │       └── notification.service.ts
│   │   │   ├── features/
│   │   │   │   ├── customers/
│   │   │   │   │   ├── customer-detail/
│   │   │   │   │   ├── customer-form/
│   │   │   │   │   └── customer-list/
│   │   │   │   └── dashboard/
│   │   │   ├── shared/components/
│   │   │   │   ├── confirm-dialog/
│   │   │   │   ├── loading-spinner/
│   │   │   │   ├── status-badge/
│   │   │   │   └── toast-container/
│   │   │   ├── app.config.ts
│   │   │   ├── app.routes.ts
│   │   │   └── app.ts / app.html / app.scss
│   │   ├── environments/
│   │   └── styles.scss
│   ├── angular.json
│   └── package.json
└── README.md
```

---

## Prerequisites

- **Node.js** (v20+ recommended; built and verified on Node `v26.15.0`)
- **npm** (`11.21.3`)
- **Angular CLI** (`22.3.1`)
- **MongoDB Server** running locally on `127.0.0.1:27017` (or a reachable MongoDB URI)
- **MongoDB Compass** (optional, for inspecting `crm_db.customers`)
- **Hoppscotch** (optional, for manual API testing)

> **Windows PowerShell Note:** If PowerShell script execution policy blocks `.ps1` shims (`npm`, `ng`), run commands using `npm.cmd` and `ng.cmd`.

---

## Installation & Setup

### 1. Backend Setup
```powershell
cd CRM\backend
npm.cmd install
Copy-Item .env.example .env
```
Review `backend/.env` and ensure `MONGODB_URI`, `PORT`, and `CORS_ORIGIN` match your environment.

### 2. Frontend Setup
```powershell
cd CRM\frontend
npm.cmd install
```
Check `frontend/src/environments/environment.development.ts` to confirm `apiBaseUrl` points to `http://localhost:5000/api`.

---

## Environment Configuration (`backend/.env.example`)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `5000` | Express HTTP server port |
| `NODE_ENV` | `development` | Runtime environment (`development` / `production`) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/crm_db` | MongoDB connection URI |
| `CORS_ORIGIN` | `http://localhost:4200` | Comma-separated allowed browser origins |
| `RATE_LIMIT_WINDOW_MS` | `900000` | Rate limit window in ms (15 minutes) |
| `RATE_LIMIT_MAX_REQUESTS` | `300` | Max requests per IP per window |
| `WEBHOOK_SECRET` | `replace_with_shared_webhook_secret` | Shared HMAC-SHA256 secret matching Payment Gateway Simulator's `CRM_WEBHOOK_SECRET` |

---

## Running the Application

1. Ensure the **MongoDB** service is running (`127.0.0.1:27017`).
2. **Start the Backend** (Terminal 1):
   ```powershell
   cd CRM\backend
   npm.cmd start
   ```
   *(Or `npm.cmd run dev` for watch mode.)* Server runs at `http://localhost:5000`.
3. **Start the Frontend** (Terminal 2):
   ```powershell
   cd CRM\frontend
   npm.cmd start
   ```
   Application opens at `http://localhost:4200`.

---

## API Documentation

Base URL: `http://localhost:5000/api`

| Method | Endpoint | Description | Success Code |
|---|---|---|---|
| `GET` | `/health` | Server health & live MongoDB ping | `200` / `503` |
| `GET` | `/dashboard/stats` | Total/Active/Inactive counts, recent customers, chart metrics | `200` |
| `POST` | `/customers` | Create a customer (generates `CUST-XXXX`, enforces unique email) | `201` |
| `GET` | `/customers` | List customers (`page`, `limit`, `search`, `status`, `company`, `sortBy`, `sortOrder`) | `200` |
| `GET` | `/customers/export` | Export all or filtered customers as `.xlsx` (`search`, `status`, `company`, `sortBy`, `sortOrder`) | `200` / `404` |
| `GET` | `/customers/:id` | Get customer by MongoDB `_id` or `customerId` (`CUST-XXXX`) | `200` |
| `PUT` | `/customers/:id` | Update customer details (duplicate email check) | `200` |
| `DELETE` | `/customers/:id` | Delete customer record | `200` |
| `GET` | `/webhooks/payment/status` | View active webhook receiver capabilities & signature algorithm | `200` |
| `GET` | `/webhooks/payment/events` | List stored payment webhook event history (`customerId`, `eventType`, `paymentId`, `limit`) | `200` |
| `POST` | `/webhooks/payment` | Receive & verify signed Payment Gateway Simulator webhook events | `200` / `401` / `404` |

### Sample Customer JSON Payload (`POST /api/customers`)
```json
{
  "fullName": "Aarav Mehta",
  "email": "aarav.mehta@acme.io",
  "phone": "+1-415-555-0101",
  "companyName": "Acme Cloud",
  "jobTitle": "VP of Engineering",
  "address": "100 Market St",
  "city": "San Francisco",
  "state": "CA",
  "country": "USA",
  "status": "Active",
  "source": "Website",
  "notes": "Enterprise trial lead"
}
```

### Standard Error Status Codes
- `400 Bad Request` — Validation errors, malformed JSON, invalid customer ID, or invalid query parameters
- `404 Not Found` — Customer not found or no records available for Excel export
- `409 Conflict` — Duplicate customer email address
- `413 Payload Too Large` — Request body exceeds `100kb`
- `429 Too Many Requests` — Rate limit exceeded
- `503 Service Unavailable` — MongoDB connection unavailable

---

## Excel Export Functionality

- Clicking **Export to Excel** (or **Export Filtered to Excel** when search/status/company filters are active) triggers `GET /api/customers/export` via Angular `HttpClient` with `responseType: 'blob'`.
- `backend/services/export.service.js` queries MongoDB with the active filter and sort parameters and constructs a styled **ExcelJS** `.xlsx` workbook:
  - Frozen, bold `#0F172A` header row across 15 customer columns (`Customer ID` through `Updated Date`)
  - Readable `yyyy-mm-dd hh:mm` date formatting, color-coded status text, alternating row fills, auto-adjusted column widths, and Excel auto-filter
  - Served with `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` and `Content-Disposition: attachment; filename="customers_YYYY-MM-DD.xlsx"`
- Angular automatically downloads the `.xlsx` file and displays toast feedback (or extracts JSON error messages from `Blob` responses if `0` records match).

---

## Testing

1. **API Testing with Hoppscotch:**
   - Import `docs/hoppscotch-crm-collection.json` into Hoppscotch.
   - Run the requests in folders `1. Health & Readiness`, `2. Customer CRUD`, `3. Dashboard`, and `4. Negative & Validation Cases`.
2. **Database Verification with MongoDB Compass:**
   - Connect to `mongodb://127.0.0.1:27017` → database `crm_db` → collections `customers` and `counters`.
3. **Frontend Build & Unit Tests:**
   ```powershell
   cd CRM\frontend
   npm.cmd run build
   ng.cmd test --watch=false
   ```

---

## Security Improvements & Known Limitations

### Implemented Security Controls
- `app.disable('x-powered-by')` and defensive headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`)
- Strict CORS origin whitelist (`CORS_ORIGIN`) exposing `Content-Disposition`
- Recursive sanitization stripping `$` and `.` keys from `req.body`, `req.query`, and `req.params` to prevent NoSQL operator injection
- Strict `express-validator` type/length/format validation and `100kb` payload limits
- Per-IP rate limiting (`/api/*`) returning `429` + `RateLimit-*` headers
- Safe error responses omitting stack traces and internal database host/connection details

### Known Limitations & Production Requirements
- **No Authentication / Authorization:** This CRM is an **internal prototype**. Before production use, add user authentication (e.g., JWT/OAuth2/session auth), role-based access control, and audit logging.
- **In-Memory Rate Limiting:** The built-in rate limiter stores counters in process memory; multi-instance production deployments should use a shared store (such as Redis).
- **HTTPS / TLS:** Run behind a TLS-terminating reverse proxy (e.g., Nginx/Cloudflare) in production.

---

## Payment Gateway Simulator Webhook Integration

PulseCRM integrates with the standalone **Payment Gateway Simulator** (`payment-gateway-simulator`) exclusively over HTTP REST webhooks while maintaining its own `crm_db` database:

- **Signature Verification (`middleware/webhook.middleware.js`):**
  - `app.js` captures the exact wire `Buffer` in `req.rawBody` for `/api/webhooks/*` before input sanitization.
  - Incoming `POST /api/webhooks/payment` requests must include `X-Webhook-Signature` containing the 64-char hex HMAC-SHA256 digest of `req.rawBody` signed with `WEBHOOK_SECRET`, verified via `crypto.timingSafeEqual`.
- **Idempotency & Customer Updates (`services/webhook.service.js`):**
  - Validates `eventId`, `eventType` (`payment.success`, `payment.failed`, `payment.refunded`), `customerId`, `paymentId`, `orderId`, and `amount`.
  - Deduplicates repeated deliveries via unique `eventId` in `models/paymentEvent.model.js` (`crm_db.paymentevents`), returning `200` with `duplicate: true` without double-counting totals.
  - Updates `Customer.paymentSummary` (`lastPaymentStatus`, `lastPaymentAmount`, `lastPaymentAt`, `lastTransactionId`, `latestPaymentId`, `latestOrderId`, `latestCurrency`, `latestEventId`, `latestFailureReason`, `latestRefundReason`, and `totalPaid`).
  - Returns `404` if `customerId` does not exist in `crm_db`, allowing the Payment System to log the failed delivery and retry later.

### Integration Testing Workflow

1. Ensure `WEBHOOK_SECRET` in `CRM/backend/.env` matches `CRM_WEBHOOK_SECRET` in `payment-gateway-simulator/backend/.env`.
2. Start both backends (`CRM` on `5000`, `Payment Gateway Simulator` on `5001`).
3. Create a customer in CRM (e.g. `CUST-1001`).
4. In Payment System (`http://localhost:4201`), create a payment using `CUST-1001` and simulate **Success**, **Failure**, and **Refund**.
5. Inspect `GET http://localhost:5000/api/customers/CUST-1001` and `GET http://localhost:5000/api/webhooks/payment/events?customerId=CUST-1001` (or `crm_db.customers` / `crm_db.paymentevents` in MongoDB Compass).
