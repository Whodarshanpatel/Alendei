# MEAN Order Management - Task 1 - 15/12/26

A small learning project for managing customer orders with MongoDB, Express, Angular, and Node.js (the MEAN stack). It demonstrates basic create/read/update/delete (CRUD) operations and a payment webhook. It does **not** connect to a real payment provider.

## Project structure

```text
mean-order-management/
├── backend/
│   ├── config/db.js           # Mongoose connection
│   ├── models/Order.js        # Order and item schema
│   ├── routes/orders.js       # Order CRUD endpoints
│   ├── routes/webhooks.js     # Payment status webhook
│   ├── utils/orderInput.js    # Request validation and total calculation
│   ├── utils/orderInput.test.js # Focused request validation tests
│   ├── app.js                 # Express middleware and routes
│   └── server.js              # Loads config, connects DB, starts API
├── frontend/
│   ├── src/app/               # Angular UI, model, and API service
│   ├── proxy.conf.json        # Forwards /api to the local Express API
│   └── package.json
├── postman/
│   └── Order-Management.postman_collection.json
├── .env.example
└── package.json
```

## Prerequisites

- Node.js 20.11 or newer (and npm)
- MongoDB running locally, or a MongoDB connection string

## Run it locally

1. In the project root, copy `.env.example` to `.env`. Set `MONGODB_URI` to your MongoDB connection string and replace `PAYMENT_WEBHOOK_SECRET` with a long random value. Keep `.env` private; it is ignored by Git.
2. Install and start the API from the project root:

   ```powershell
   npm install
   npm run dev
   ```

   The API connects to MongoDB before it starts listening on `http://localhost:3000`. If the connection fails, the server reports the error and exits instead of pretending it is ready.
3. In a second terminal, install and start Angular:

   ```powershell
   cd frontend
   npm install
   npm start
   ```

4. Open the local URL printed by Angular (usually `http://localhost:4200`). The development proxy forwards browser requests beginning with `/api` to Express.

To run the backend without auto-restart, use `npm start` in the project root. To create a frontend production build, run `npm run build` in `frontend`.

Run the backend's input validation tests from the project root with `npm test`. They use Node's built-in test runner and do not require MongoDB.

## How the pieces communicate

1. The Angular form collects customer and product fields. `OrderService` sends JSON requests to `/api/orders`.
2. Angular's development proxy forwards `/api` requests to the Express server on port 3000.
3. Express validates order details and uses the Mongoose `Order` model to read or write MongoDB documents. The API calculates `totalAmount` from item quantity and unit price rather than trusting a client-supplied total.
4. New orders start with `paymentStatus: "pending"`. An external payment provider would call the webhook after a payment event. For this learning project, Postman simulates that provider.
5. The webhook checks the `x-webhook-secret` header, validates the order ID/status, and updates only `paymentStatus`. The Angular page can then refresh to show the updated status.

An order document stores `customerName`, `customerEmail`, an array of `items` (`productName`, `quantity`, `unitPrice`), `totalAmount`, `paymentStatus`, and Mongoose `createdAt`/`updatedAt` timestamps.

## REST API

All requests and responses use JSON unless noted. Base URL: `http://localhost:3000`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Check whether the API process is responding |
| `GET` | `/api/orders` | List orders, newest first |
| `GET` | `/api/orders/:id` | Fetch one order |
| `POST` | `/api/orders` | Create an order; payment status begins as `pending` |
| `PUT` | `/api/orders/:id` | Replace editable customer and item details |
| `DELETE` | `/api/orders/:id` | Delete an order (success returns `204 No Content`) |
| `POST` | `/api/webhooks/payment` | Update payment status from a payment event |

Example create or update body:

```json
{
  "customerName": "Alex Morgan",
  "customerEmail": "alex@example.com",
  "items": [
    { "productName": "Desk lamp", "quantity": 2, "unitPrice": 24.5 }
  ]
}
```

The API computes `totalAmount` as `quantity * unitPrice` (49.00 in this example). Update requests intentionally do not accept `paymentStatus`; payment status changes through the webhook.

### Payment webhook

Send a `POST` request to `/api/webhooks/payment` with:

- Header: `Content-Type: application/json`
- Header: `x-webhook-secret: <the PAYMENT_WEBHOOK_SECRET value from .env>`
- Body:

  ```json
  { "orderId": "<MongoDB order _id>", "status": "paid" }
  ```

Supported incoming statuses are `paid`, `failed`, and `refunded`. Invalid/missing credentials return `401`; invalid data returns `400`; a valid but unknown order ID returns `404`. The webhook is a teaching example, not a production payment integration: real providers generally require signature verification over the raw request body, event-id deduplication, HTTPS, and provider-specific retry handling.

## Test with Postman

1. Start MongoDB and the backend as above. Import `postman/Order-Management.postman_collection.json` in Postman.
2. Set the collection variables `baseUrl` (default `http://localhost:3000`) and `webhookSecret` (same value as `PAYMENT_WEBHOOK_SECRET` in `.env`).
3. Run **Health check**, then **Create order**. The create request saves the returned `_id` into the `orderId` collection variable.
4. Run **List orders**, **Get order**, and **Update order** to try CRUD. Run **Payment webhook - paid** and then **Get order** or **List orders** to verify payment status changed. Run **Delete order** last.

The collection's requests can also be run individually. Run Create order first so `orderId` has a value.

## Learning notes and limitations

- The Angular form intentionally edits one item at a time to keep the UI approachable. The API and database schema support multiple items, and editing an order preserves any additional items.
- Payment statuses are controlled by the webhook, not by normal create/update form requests.
- The webhook secret is a small local testing safeguard, not a substitute for provider signatures or production payment security.
- This project has no authentication, authorization, pagination, or real payment processor.
