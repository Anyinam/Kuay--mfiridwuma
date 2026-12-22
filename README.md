# Circular Agri-Market

Circular Agri-Market is a Ghana-focused digital marketplace and traceability platform that connects smallholder farmers with buyers, field agents, processors, and exporters. It combines production planning, verified supply records, buyer demand, district market information, and circular reuse of agricultural by-products in one pilot system.

The project is an MVP rather than a live commercial marketplace. Core workflows are available for local testing, while regulated services such as real payments, escrow, SMS/IVR delivery, and shipment tracking require licensed providers and further implementation.

## Purpose

The platform's purpose is to help Ghanaian agricultural communities turn farm data and harvest output into market access while retaining confidence in where produce came from and how it should be graded.

It gives farmers and field agents a practical way to:

- register farmer profiles and farm plots;
- record forecasted and harvested supply;
- publish pre-harvest and hub-stocked batches;
- view public district prices and advisories;
- demonstrate the origin and quality of each batch; and
- participate in an order workflow from request through fulfillment.

## Aim

Our aim is to create a transparent, inclusive, and circular agricultural value chain where:

- farmers receive reliable market signals and wider buyer access;
- buyers can compare verified supply and make quantity-based orders;
- field agents can onboard and support farmers in low-connectivity settings;
- administrators can publish prices, advisories, and manage operational roles; and
- suitable export-grade output can be allocated to processing and organic fertilizer can be generated from eligible crop residue.

## Goals

1. **Improve market access** by publishing available and forecasted produce to local buyers and larger commercial buyers.
2. **Improve supply visibility** through farm plots, harvest batches, quantity reservations, grades, and traceability records.
3. **Support underserved and low-connectivity users** through offline agent queues, USSD entry points, phone verification, and locally relevant languages.
4. **Make demand and supply verifiable** with role-based accounts, agent verification, published district prices, and batch-level order allocations.
5. **Reduce agricultural waste** by allocating eligible export-grade produce to processing and calculating organic fertilizer output from circular processing.
6. **Create a controlled pilot** with clear order thresholds, stock reservations, administrator review, and explicit limitations for pre-harvest commitments.
7. **Prepare for regional expansion** through shared Ghana-specific constants, modular app workspaces, and provider-adapter boundaries.

## Problems and solutions

| Challenge | Project response |
|---|---|
| Farmers lack timely and trustworthy market information | Publish crop prices by district and seasonal advisories by region, district, and language. |
| Produce quality and origin are difficult to verify | Record farm plots and harvest batches, identify the field agent that verified a batch, and expose batch traceability. |
| Buyers cannot reliably judge available quantity | Buyers view forecasted or harvested batches and available quantity after existing reservations are deducted. |
| Field agents operate in weak network areas | The agent app retains operations in an offline queue and synchronizes them after a successful API response. |
| Many users cannot or do not prefer to use smartphone-only interfaces | The system includes a USSD route for prices, advisories, agent visits, and payout-status information. |
| Agricultural residue and processing opportunities are disconnected | A circular-processing service allocates eligible export-grade batches and estimates organic fertilizer output. |
| Pre-harvest sales can mislead buyers or expose farmers to unsuitable commitments | Pre-harvest listings require separate terms acknowledgment and remain conditional until harvest quantity and grade are confirmed. |
| Small market transactions and commercial supply need different controls | Orders use small, manual-review, and commercial tiers based on quantity, with administrators responsible for acceptance or rejection. |
| Digital identity and operations may be abused | Firebase authentication and role claims govern farmer, agent, buyer, and administrator permissions. |

## How we operate

### Participants

- **Farmers** register and maintain their own profiles, plots, and supply after phone verification.
- **Field agents** onboard farmers, add plots, record and verify batches, and operate on behalf of supported communities.
- **Buyers** browse available supply, submit requests, and select pickup or delivery options.
- **Administrators** review operations, accept or reject orders, publish prices and advisories, and manage agent accounts.
- **Processors and exporters** use the buyer-facing portal to source maize, cassava, soybeans, tomatoes, and peppers when represented by an accepted supply request.

### Supply workflow

1. A farmer or field agent creates a verified farmer profile and a farm plot.
2. The farmer or agent records a forecasted or harvested batch.
3. Pre-harvest batches remain conditional; hub-stocked batches represent harvested produce.
4. Buyers browse suitable supply and submit an order request for at least 15 kg.
5. The platform applies buyer-tier and stock-reservation rules.
6. An administrator accepts or rejects the request.
7. Acceptance reserves quantity; rejection or cancellation releases the reservation.
8. Fulfillment and delivery status are updated until pickup or delivery is recorded.

The pilot supports the following order tiers:

- **Small order:** 15–200 kg
- **Manual review:** 201–999 kg
- **Commercial:** 1,000 kg or more

The current software reservation is not payment escrow or a financial guarantee. Pre-harvest orders do not collect deposits, guarantee harvest quantity or grade, or promise refunds. Buyer and seller reconfirmation is required before paid fulfillment.

### Circularity workflow

The circular-processing service allocates 20% of eligible export-grade batches to processing in the MVP and estimates 3% organic fertilizer by weight from the eligible crop quantity. These are pilot allocation rules, not evidence of a live processing or manufacturing agreement.

### Service and role boundaries

- Public market prices, published advisories, and redacted farmer profiles are available without private authentication data.
- Private farmer records, plots, batches, and orders require Firebase identity tokens and role checks.
- Farmers are limited to their own records.
- Agents may onboard farmers and record field operations.
- Buyers may browse and request supply but cannot publish agricultural records or administer agents.
- Administrators manage orders, prices, advisories, and agent accounts.

## System architecture

| Workspace | Responsibility |
|---|---|
| [`backend`](/home/anyinam/Documents/Kuay3/Kuay--mfiridwuma/backend) | Express API, authentication middleware, USSD routes, JSON or Firestore storage, order rules, traceability, advisory and provider adapters |
| [`farmer-app`](/home/anyinam/Documents/Kuay3/Kuay--mfiridwuma/farmer-app) | Expo / React Native farmer interface |
| [`agent-app`](/home/anyinam/Documents/Kuay3/Kuay--mfiridwuma/agent-app) | Expo / React Native field-agent interface with offline synchronization |
| [`buyer-web-app`](/home/anyinam/Documents/Kuay3/Kuay--mfiridwuma/buyer-web-app) | Next.js marketplace and buyer order portal |
| [`admin-web-app`](/home/anyinam/Documents/Kuay3/Kuay--mfiridwuma/admin-web-app) | Next.js operations, price, advisory, order, and agent console |
| [`shared`](/home/anyinam/Documents/Kuay3/Kuay--mfiridwuma/shared) | Shared TypeScript types, Zod schemas, crops, languages, and Ghana region constants |

Firebase Authentication provides application identity. The backend supports local JSON storage or Firestore for shared or production storage. Docker Compose runs the backend and four browser-facing applications.

## Current implementation status

Implemented MVP workflows include:

- buyer, farmer, agent, and administrator authentication;
- farmer, plot, forecasted batch, and harvested batch records;
- public market prices and advisories;
- buyer order requests and administrator acceptance/rejection;
- quantity reservation and tier rules;
- traceability lookups;
- USSD menu entry points;
- agent offline queue synchronization;
- circular processing allocation calculations; and
- district and language-aware advisory data structures.

The following integrations are not yet implemented:

- real Mobile Money escrow or farmer payout processing;
- SMS/IVR advisory delivery;
- QR label generation and scanning;
- shipment manifests and warehouse/cooling records;
- delivery fee calculation and pickup/delivery scans;
- webhook reconciliation and dispute settlement; and
- final-grade, reinspection, refund, and shortfall workflows.

## Running and operating the project

Requirements and all environment setup are documented in [SETUP.md](/home/anyinam/Documents/Kuay3/Kuay--mfiridwuma/SETUP.md).

For local development:

```bash
npm install
npm run dev:backend
npm run dev:buyer
npm run dev:admin
npm run start:farmer
npm run start:agent
```

For the complete Docker web stack:

```bash
cp -n .env.example .env
cp -n backend/.env.example backend/.env
docker compose config
docker compose up --build -d
```

Default local addresses:

- Buyer portal: `http://localhost:3000`
- Admin Console: `http://localhost:3001`
- Farmer web app: `http://localhost:8081`
- Agent web app: `http://localhost:8082`
- Backend API: `http://localhost:4000`
- Backend health check: `http://localhost:4000/health`

Before exposing the stack beyond a local network, configure Firebase, exact CORS origins, TLS, a reachable API URL, and a production storage provider. Never commit backend credentials or private keys.
