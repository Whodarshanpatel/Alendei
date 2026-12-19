# Payment Gateway Simulator & Webhook Management System - Task 3 - 17/12/26

A full-stack payment simulation platform demonstrating payment lifecycle state management, real-time analytics, and reliable HMAC-SHA256 webhook delivery using the **MEAN** stack (**MongoDB**, **Express.js**, **Angular**, **Node.js**), **Axios**, and Node.js **Crypto**.

> **Simulation Notice:** This project is a payment gateway simulator and does **not** process real money or integrate with live payment processors.

---

## Architecture Overview

```text
+-----------------------------------+          HTTP POST + X-Webhook-Signature (HMAC-SHA256)          +-----------------------------------+
|  Payment Gateway Simulator        | ----------------------------------------------------------------> |  PulseCRM                         |
|  - Angular Frontend (:4201)       |                                                                   |  - Angular Frontend (:4200)       |
|  - Express Backend  (:5001)       |   <--- 200 OK / 401 Invalid Sig / 404 Unknown Customer ---        |  - Express Backend  (:5000)       |
|  - MongoDB: payment_gateway_db    |                                                                   |  - MongoDB: crm_db                |
+-----------------------------------+                                                                   +-----------------------------------+
```

- **Decoupled Databases:** `payment_gateway_db` (Payment System) and `crm_db` (CRM) are strictly separated; cross-app communication occurs exclusively via signed HTTP webhooks.
- **Webhook Engine:** Generates idempotent `WebhookEvent` records, matches active subscribed `WebhookConfiguration` endpoints, signs the serialized JSON payload with HMAC-SHA256 (`X-Webhook-Signature`), dispatches via Axios, records every `WebhookDeliveryLog` attempt, and runs controlled exponential-backoff retries.

---

## Technology Stack

- **Frontend:** Angular 22 (Standalone components, Reactive Forms, Signals, `HttpClient`, lazy-loaded Router, SCSS)
- **Backend:** Node.js (`v26.15.0`) + Express.js
- **Database:** MongoDB + Mongoose (`payment_gateway_db`)
- **HTTP Client & Security:** Axios + Node.js built-in `crypto` (HMAC-SHA256 & `timingSafeEqual`)
- **API Testing:** Hoppscotch (`docs/hoppscotch-collection.json`)

---

## Project Structure

```text
payment-gateway-simulator/
├── backend/
│   ├── config/
│   │   ├── db.js                       # Mongoose connection, events & health ping
│   │   └── env.js                      # Environment loader & validation
│   ├── controllers/
│   │   ├── dashboard.controller.js     # Stats, recent transactions, webhook stats, analytics
│   │   ├── health.controller.js        # Live health & MongoDB ping
│   │   ├── payment.controller.js       # Payment CRUD, simulate, refund & history
│   │   ├── webhook.controller.js       # Webhook configuration CRUD & event/log queries
│   │   └── webhookLog.controller.js    # Delivery log listing, event logs & manual retry
│   ├── middleware/
│   │   ├── dashboard.validator.js      # Date range & limit query validation
│   │   ├── error.middleware.js         # AppError, 404, 413, 503 & centralized handler
│   │   ├── logger.middleware.js        # Morgan request logging
│   │   ├── payment.validator.js        # Payment, simulation & refund validation
│   │   ├── security.middleware.js      # Security headers & NoSQL key sanitization
│   │   └── webhook.validator.js        # URL, event subscription & query validation
│   ├── models/
│   │   ├── Payment.js                  # Payments, unique refs & transactionHistory
│   │   ├── WebhookConfiguration.js     # Endpoint URLs, masked/hidden signing secrets
│   │   ├── WebhookEvent.js             # Deduplicated domain events (idempotencyKey)
│   │   └── WebhookDeliveryLog.js       # Delivery attempts, statuses, HTTP codes & errors
│   ├── routes/
│   │   ├── dashboard.routes.js
│   │   ├── health.routes.js
│   │   ├── index.js
│   │   ├── payment.routes.js
│   │   ├── webhook.routes.js
│   │   └── webhookLog.routes.js
│   ├── services/
│   │   ├── crmIntegration.service.js   # Startup CRM webhook registration from env vars
│   │   ├── dashboard.service.js        # MongoDB aggregations for dashboard metrics
│   │   ├── payment.service.js          # Payment state machine & lifecycle triggers
│   │   ├── webhook.service.js          # Webhook configuration management & redaction
│   │   └── webhookEngine.service.js    # HMAC signing, Axios delivery, backoff retries
│   ├── utils/
│   │   ├── crypto.util.js              # Secret generation, masking, HMAC sign/verify
│   │   └── idGenerator.util.js         # PAY-, ORD-, TXN-, WHK-, EVT-, DLV- generators
│   ├── .env.example
│   ├── app.js
│   ├── package.json
│   └── server.js
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── core/                   # Models & HttpClient services (dashboard, payment, webhook, logs, toast)
│   │   │   ├── features/               # Dashboard, Payments, Webhooks, Delivery Logs pages
│   │   │   └── shared/                 # KPI card, status badge, confirm dialog, loading/empty/toast
│   │   ├── environments/
│   │   └── styles.scss
│   ├── angular.json
│   └── package.json
├── docs/
│   └── hoppscotch-collection.json
└── README.md
```

---

## Prerequisites

- **Node.js** (v20+; verified on `v26.15.0`)
- **npm** (`11.21.3`)
- **Angular CLI** (`22.3.1`)
- **MongoDB Server** running locally on `127.0.0.1:27017`
- **Hoppscotch** & **MongoDB Compass** (optional, for API and database inspection)

> **Windows PowerShell Note:** If PowerShell execution policy blocks `.ps1` shims, run `npm.cmd` and `ng.cmd`.

---

## Installation & Environment Variables

### 1. Backend Setup
```powershell
cd payment-gateway-simulator\backend
npm.cmd install
Copy-Item .env.example .env
```

### Environment Variables (`backend/.env.example`)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `5001` | Express API port |
| `NODE_ENV` | `development` | Runtime environment (`development` / `production`) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/payment_gateway_db` | MongoDB database URI |
| `CORS_ORIGIN` | `http://localhost:4201` | Allowed frontend origin(s) |
| `WEBHOOK_TIMEOUT_MS` | `5000` | Axios HTTP POST timeout in ms |
| `WEBHOOK_MAX_RETRIES` | `3` | Maximum total delivery attempts per `(eventId, webhookId)` |
| `WEBHOOK_MAX_AUTO_RETRIES` | `2` | Max automatic attempts before manual retry takes over |
| `WEBHOOK_RETRY_BASE_DELAY_MS` | `1000` | Base delay in ms for exponential backoff (`1s`, `2s`, ...) |
| `CRM_WEBHOOK_URL` | `http://localhost:5000/api/webhooks/payment` | CRM receiver endpoint auto-registered on startup |
| `CRM_WEBHOOK_SECRET` | `replace_with_shared_webhook_secret` | Shared HMAC secret matching CRM `WEBHOOK_SECRET` |

### 2. Frontend Setup
```powershell
cd payment-gateway-simulator\frontend
npm.cmd install
```
Confirm `frontend/src/environments/environment.development.ts` points `apiBaseUrl` to `http://localhost:5001/api`.

---

## Running Both Applications

```powershell
# 1. CRM Backend (http://localhost:5000)
cd CRM\backend
npm.cmd run dev

# 2. CRM Frontend (http://localhost:4200)
cd CRM\frontend
npm.cmd start

# 3. Payment Gateway Simulator Backend (http://localhost:5001)
cd payment-gateway-simulator\backend
npm.cmd run dev

# 4. Payment Gateway Simulator Frontend (http://localhost:4201)
cd payment-gateway-simulator\frontend
npm.cmd start
```

---

## API Documentation (`http://localhost:5001/api`)

### Health & Dashboard
- `GET /api` — API metadata & available endpoints
- `GET /api/health` — Service status & MongoDB `ping()` check (`200` / `503`)
- `GET /api/dashboard/stats` — Payment totals, counts by status, INR values & success rate
- `GET /api/dashboard/recent-transactions?limit=10` — Latest transactions sorted newest-first
- `GET /api/dashboard/webhook-stats` — Webhook config, event & delivery telemetry
- `GET /api/dashboard/analytics?days=30` — Daily counts & INR value (`days` or `startDate`/`endDate`)

### Payment Management
- `POST /api/payments` — Create payment (`Created` or `Pending`, `amount > 0`, `INR`)
- `GET /api/payments` — List payments (`search`, `status`, `customerId`, `sortBy`, `sortOrder`, `page`, `limit`)
- `GET /api/payments/transactions` — Global paginated transaction attempt history
- `GET /api/payments/:id` — Get payment details by `paymentId` or `_id`
- `GET /api/payments/:id/transactions` — Attempt history for a specific payment
- `POST /api/payments/:id/simulate` — Simulate `{ "outcome": "success" | "failed" | "pending" }`
- `POST /api/payments/:id/refund` — Refund a `Success` payment (`409` on invalid transitions)

### Webhook Configuration & Delivery Logs
- `POST /api/webhooks` — Register webhook URL & events (returns one-time `signingSecret`)
- `GET /api/webhooks` — List configurations (`secretMasked` only, never `signingSecret`)
- `GET /api/webhooks/:id` — Get single configuration (`secretMasked` only)
- `PUT /api/webhooks/:id` — Update URL, name, description, events, or `isActive`
- `DELETE /api/webhooks/:id` — Delete webhook configuration
- `GET /api/webhooks/events` — List generated `WebhookEvent` records
- `GET /api/webhook-logs` — List delivery logs (`search`, `deliveryStatus`, `eventType`, `webhookId`, `sortBy`, `sortOrder`, `page`, `limit`)
- `GET /api/webhook-logs/:id` — Get log details with `eventPayload` & `maxAttempts`
- `GET /api/webhook-logs/event/:eventId` — All delivery attempts for an event
- `POST /api/webhook-logs/:id/retry` — Manually retry an eligible `Failed` delivery (up to `WEBHOOK_MAX_RETRIES`)

---

## Testing & CRM Integration Workflow

1. **Hoppscotch Collection:** Import [docs/hoppscotch-collection.json](docs/hoppscotch-collection.json) to test all 8 endpoint folders (Health, Payments, Simulation/History, Errors, Webhooks, Events, Logs/Retries, Dashboard).
2. **End-to-End CRM Flow:**
   - Start both backends (`5000` and `5001`) and frontends (`4200` and `4201`).
   - Confirm `PulseCRM Payment Receiver` is active on `http://localhost:4201/webhooks`.
   - Create a customer in PulseCRM (`http://localhost:4200`), note its `CUST-XXXX` ID.
   - Create a payment in PaySim (`http://localhost:4201/payments/create`) using that `CUST-XXXX` ID.
   - Simulate **Success**, **Failure**, and **Refund** on the Payment Details page.
   - Inspect **Webhook Delivery Logs** (`http://localhost:4201/webhook-logs`) for `200 OK` signed deliveries and inspect CRM (`GET /api/customers/CUST-XXXX` & `GET /api/webhooks/payment/events`) + MongoDB Compass (`payment_gateway_db` and `crm_db`).
3. **Frontend Production Build Check:**
   ```powershell
   cd payment-gateway-simulator\frontend
   npm.cmd run build
   ```
