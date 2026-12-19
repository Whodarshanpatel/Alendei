# Production Deployment Guide: PulseCRM & Payment Gateway Simulator

This guide covers deploying both applications cleanly with isolated MongoDB Atlas databases, **Render** Node.js web services, and **Vercel** Angular SPAs.

See the complete step-by-step instructions in [payment-gateway-simulator/docs/DEPLOYMENT_GUIDE.md](../../payment-gateway-simulator/docs/DEPLOYMENT_GUIDE.md) or follow the CRM-specific settings below:

## CRM Render Service Settings
- **Root Directory:** `backend`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/api/health`
- **Required Env Vars:** `NODE_ENV=production`, `PORT=5000`, `MONGODB_URI` (`crm_database`), `CORS_ORIGIN` (`https://<your-crm-frontend>.vercel.app`), `PAYMENT_WEBHOOK_SECRET` (shared with Payment System's `CRM_WEBHOOK_SECRET`).

## CRM Vercel Project Settings
- **Root Directory:** `frontend`
- **Build Command:** `npm run build:vercel`
- **Output Directory:** `dist/crm-frontend/browser`
- **Required Env Var:** `API_BASE_URL=https://<your-crm-backend>.onrender.com/api`
- SPA deep-link rewrites and security headers are configured in [frontend/vercel.json](../frontend/vercel.json).
