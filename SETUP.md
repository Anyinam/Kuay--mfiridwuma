# Setup

## Prerequisites

- Node.js 20 or newer
- npm 10 or newer
- Expo Go or Android/iOS development tooling for mobile apps

## Install

```bash
npm install
```

## Environment

Copy each `.env.example` to `.env` or `.env.local` and add provider credentials:

- `backend/.env.example`
- `farmer-app/.env.example`
- `agent-app/.env.example`
- `buyer-web-app/.env.example`

Never commit real credentials. Set `PRICE_ADMIN_TOKEN` to a unique long random value in `backend/.env`; enter that same value in the Buyer Portal's **Manage prices** panel to publish/update district prices and manage buyer requests. The checked-out local `.env` uses a dev-only token and must not be used in a deployed environment.

The local Docker MVP stores data in a JSON file (`/data/store.json` in the named `agri-market-data` volume). For a persistent Firebase deployment, set `STORAGE_DRIVER=firestore` and configure Firebase Admin credentials in `backend/.env`; the API will use Firestore collections. The JSON store is for single-instance development only. Back up the Docker volume if using JSON.

## Run the applications

```bash
npm run dev:backend
npm run dev:buyer
npm run start:farmer
npm run start:agent
```

## Run with Docker

To run the backend and all three web interfaces (the two Expo apps are exported as browser builds):

```bash
cp -n backend/.env.example backend/.env
docker compose up --build -d
docker compose ps
```

Open:

- Buyer portal: `http://localhost:3000`
- Farmer app web build: `http://localhost:8081`
- Agent app web build: `http://localhost:8082`
- Backend health: `http://localhost:4000/health`
- USSD API: `http://localhost:4000/api/telecom/ussd`

Stop the stack:

```bash
docker compose down
```

`docker compose down` preserves the named data volume. Do not use `docker compose down -v` unless you intend to delete saved marketplace data.

## MVP workflows

1. In the **Agent** app, register a farmer, add the farm plot and GPS boundary points, then grade a batch.
2. In the **Farmer** app, create/link a profile, publish produce, view the current district prices, and request fertilizer. Existing farm profiles need a farm boundary with at least three `latitude,longitude` points before publishing.
3. In the **Buyer** portal, search listings, inspect recorded provenance, and request an order. Staff can accept/reject requests under **Operations**.
4. In **Manage prices**, enter the staff token and publish a crop/district farm-gate and buyer price. Published prices are shared with farmer and buyer views and are used to calculate the order request total.
5. Agent-created offline records are retained in a local queue and posted to the API in sequence when connectivity returns. A failed record remains queued and displays a sync error.
6. On USSD, option 1 reads published district prices, option 3 records a field-agent visit request, and option 4 reports recorded order payment status.

Order acceptance is not payment settlement. OTP identity verification, live MoMo/escrow disbursement, SMS/IVR provider calls, logistics integrations, and production-grade role-based user authentication are not implemented. Do not treat this MVP or its development admin token as production-ready.

The API listens on `http://localhost:4000`. Health check:

```bash
curl http://localhost:4000/health
```

## Key API endpoints

- `POST /api/telecom/ussd`
- `POST /api/services/advisory`
- `POST /api/services/payout`
- `POST /api/services/allocate-processing`
- `GET/POST /api/farmers`
- `GET/POST /api/plots`
- `GET/POST /api/batches`
- `GET /api/batches/:batchId/traceability`
- `GET/PUT /api/market/prices` (`PUT` requires the staff bearer token)
- `GET/POST /api/orders`
- `PATCH /api/orders/:orderId/fulfillment` (requires the staff bearer token)
- `GET/POST /api/fertilizer-orders`

Example USSD payload:

```bash
curl -X POST http://localhost:4000/api/telecom/ussd \
  -H "Content-Type: application/json" \
  -d '{"sessionId":"demo-1","phoneNumber":"+233501234567","text":""}'
```

## Provider integration

The MoMo, SMS, and IVR endpoints are adapter placeholders and do not initiate real charges, payouts, SMS, or voice calls. Implement and test provider adapters for Paystack/Hubtel and Africa's Talking before accepting real payments or sending messages. USSD responses use Africa's Talking/Hubtel-compatible `CON` and `END` conventions.
