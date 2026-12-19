# Production Deployment Guide: PulseCRM & Payment Gateway Simulator

This guide covers deploying both applications cleanly with isolated MongoDB Atlas databases, **Render** Node.js web services, and **Vercel** Angular SPAs.

> **Important:** Do not commit `.env` files or real credentials to Git. Configure all secrets directly in the Render and Vercel dashboards.

---

## 1. MongoDB Atlas Setup (Two Isolated Databases)

1. Create a free/shared **M0** cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**:
   - Create dedicated database users with strong generated passwords (avoid committing passwords; URL-encode special characters like `@`, `:`, `/` if any).
   - Restrict each user's permissions to **readWrite** on its own database only:
     - User 1 (`crm_app_user`): `readWrite` on **`crm_database`**
     - User 2 (`paysim_app_user`): `readWrite` on **`payment_database`**
3. Under **Network Access**:
   - During initial Render setup, add Render's outbound IP ranges (or temporarily `0.0.0.0/0` only while configuring, then tighten to Render's static outbound IPs if on a plan with static egress).
4. Record your two SRV connection strings:
   - CRM: `mongodb+srv://crm_app_user:<password>@<cluster>.mongodb.net/crm_database?retryWrites=true&w=majority`
   - Payment System: `mongodb+srv://paysim_app_user:<password>@<cluster>.mongodb.net/payment_database?retryWrites=true&w=majority`

---

## 2. Generate Shared Webhook Signing Secret

Generate one strong random secret (for example via Node.js):

```powershell
node -e "console.log('whsec_' + require('crypto').randomBytes(24).toString('hex'))"
```

Save this exact value—you will paste it into **both** Render backend services (`PAYMENT_WEBHOOK_SECRET` in CRM and `CRM_WEBHOOK_SECRET` in Payment System).

---

## 3. Deploy Backends to Render

Deploy **two separate Web Services** on [Render](https://render.com) (using the included `render.yaml` blueprints or manual Web Service setup):

### Service A: CRM Backend (`pulsecrm-backend`)
- **Root Directory:** `backend` (inside the `CRM` repository)
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  - `NODE_ENV` = `production`
  - `PORT` = `5000` *(or Render's injected `PORT`)*
  - `MONGODB_URI` = `mongodb+srv://crm_app_user:<password>@<cluster>.mongodb.net/crm_database?retryWrites=true&w=majority`
  - `CORS_ORIGIN` = `https://<your-crm-frontend>.vercel.app` *(update once Vercel URL is created)*
  - `PAYMENT_WEBHOOK_SECRET` = `<shared-whsec-secret>`
  - `RATE_LIMIT_WINDOW_MS` = `900000`
  - `RATE_LIMIT_MAX_REQUESTS` = `300`

### Service B: Payment Gateway Simulator Backend (`paysim-backend`)
- **Root Directory:** `backend` (inside the `payment-gateway-simulator` repository)
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Environment Variables:**
  - `NODE_ENV` = `production`
  - `PORT` = `5001` *(or Render's injected `PORT`)*
  - `MONGODB_URI` = `mongodb+srv://paysim_app_user:<password>@<cluster>.mongodb.net/payment_database?retryWrites=true&w=majority`
  - `CORS_ORIGIN` = `https://<your-payment-frontend>.vercel.app` *(update once Vercel URL is created)*
  - `WEBHOOK_TIMEOUT_MS` = `5000`
  - `WEBHOOK_MAX_RETRIES` = `3`
  - `WEBHOOK_MAX_AUTO_RETRIES` = `2`
  - `WEBHOOK_RETRY_BASE_DELAY_MS` = `1000`
  - `CRM_WEBHOOK_URL` = `https://<your-crm-backend>.onrender.com/api/webhooks/payment`
  - `CRM_WEBHOOK_SECRET` = `<exact-same-shared-whsec-secret>`

Verify both Render services return HTTP `200 OK` at `/api/health` with `pingOk: true`.

---

## 4. Deploy Frontends to Vercel

Deploy **two separate Projects** on [Vercel](https://vercel.com) (each `frontend/` includes `vercel.json` with SPA `/index.html` rewrites so browser refreshes on deep routes like `/payments/PAY-...` or `/customers/CUST-1001` never 404):

### Project A: CRM Frontend
- **Root Directory:** `frontend` (inside `CRM`)
- **Framework Preset:** Angular
- **Build Command:** `npm run build:vercel`
- **Output Directory:** `dist/crm-frontend/browser`
- **Environment Variable:**
  - `API_BASE_URL` = `https://<your-crm-backend>.onrender.com/api`

### Project B: Payment System Frontend
- **Root Directory:** `frontend` (inside `payment-gateway-simulator`)
- **Framework Preset:** Angular
- **Build Command:** `npm run build:vercel`
- **Output Directory:** `dist/frontend/browser`
- **Environment Variable:**
  - `API_BASE_URL` = `https://<your-payment-backend>.onrender.com/api`

After both Vercel projects finish deploying, copy their exact `https://*.vercel.app` URLs back into each Render backend's `CORS_ORIGIN` environment variable and redeploy/restart the Render services.

---

## 5. Connecting & Verifying Production Webhook Delivery

1. Open your deployed **Payment System** frontend (`https://<your-payment-frontend>.vercel.app/webhooks`) and verify `PulseCRM Payment Receiver` is listed as **Active** pointing to `https://<your-crm-backend>.onrender.com/api/webhooks/payment`.
2. Open your deployed **CRM** frontend (`https://<your-crm-frontend>.vercel.app`), create a test customer (e.g. `CUST-1001`).
3. In the **Payment System**, create a payment for `CUST-1001` and simulate **Success**, **Failure**, and **Refund**.
4. Open **Webhook Delivery Logs** in the Payment System UI and verify `200 OK` deliveries.
5. Verify in CRM (`GET https://<your-crm-backend>.onrender.com/api/customers/CUST-1001` and `/api/webhooks/payment/events?customerId=CUST-1001`) and in **MongoDB Atlas** (`crm_database` and `payment_database`).

---

## 6. Common Deployment Errors & Solutions

| Symptom | Cause | Solution |
|---|---|---|
| Browser shows CORS error calling Render API | `CORS_ORIGIN` missing or has a trailing slash (`https://app.vercel.app/`) | Set `CORS_ORIGIN` on Render to the exact origin without a trailing slash (`https://app.vercel.app`). |
| Refreshing `/payments/PAY-...` on Vercel returns `404` | Missing SPA rewrite rules | Ensure `vercel.json` is in `frontend/` and `Root Directory` on Vercel is set to `frontend`. |
| Render `/api/health` returns `503` | Atlas IP whitelist or bad `MONGODB_URI` credentials | Check Atlas **Network Access** and URL-encode special characters in the DB password. |
| CRM returns `401 Invalid webhook signature` | `PAYMENT_WEBHOOK_SECRET` (CRM) != `CRM_WEBHOOK_SECRET` (PaySim) | Verify both Render services share the exact same secret string and restart PaySim so `syncCrmWebhookConfiguration()` syncs it. |
| Render free tier webhook times out (`ETIMEDOUT`) on first request | Render free instance cold-start (~30-50s) | Warm up CRM via `/api/health` or use the Payment System's **Retry** button in **Webhook Delivery Logs**. |
| `MongoServerSelectionError` on startup | Missing `MONGODB_URI` in `NODE_ENV=production` | Set `MONGODB_URI` in Render Environment Variables; production mode intentionally refuses to fall back to `127.0.0.1`. |
