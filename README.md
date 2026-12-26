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
- learn practical farm-management and digital-agriculture skills;
- apply precision-agriculture principles to improve crop health and efficiency;
- demonstrate the origin and quality of each batch; and
- participate in an order workflow from request through fulfillment.

## Aim

Our aim is to create a transparent, inclusive, and circular agricultural value chain where:

- farmers receive reliable market signals and wider buyer access;
- buyers can compare verified supply and make quantity-based orders;
- field agents can onboard and support farmers in low-connectivity settings;
- administrators can publish prices, advisories, and manage operational roles;
- farmers can develop their knowledge of farm management, digital agriculture, and precision agriculture to improve crop health, resource efficiency, and productive yields; and
- suitable export-grade output can be allocated to processing and organic fertilizer can be generated from eligible crop residue.

## Goals

1. **Improve market access** by publishing available and forecasted produce to local buyers and larger commercial buyers.
2. **Improve supply visibility** through farm plots, harvest batches, quantity reservations, grades, and traceability records.
3. **Support underserved and low-connectivity users** through offline agent queues, USSD entry points, phone verification, and locally relevant languages.
4. **Make demand and supply verifiable** with role-based accounts, agent verification, published district prices, and batch-level order allocations.
5. **Reduce agricultural waste** by allocating eligible export-grade produce to processing and calculating organic fertilizer output from circular processing.
6. **Create a controlled pilot** with clear order thresholds, stock reservations, administrator review, and explicit limitations for pre-harvest commitments.
7. **Prepare for regional expansion** through shared Ghana-specific constants, modular app workspaces, and provider-adapter boundaries.
8. **Build farmer capability** through practical education in farm planning, recordkeeping, soil and input management, crop health, digital tools, weather awareness, and precision-agriculture decisions.
9. **Improve productivity sustainably** by helping farmers make timely, evidence-based decisions that protect yields, reduce avoidable input waste, and promote healthier farms.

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
| Farmers lack practical access to farm-management and digital-skills training | Combine market and plot records with localized advisories, AI-assisted general guidance, and field-agent support. |
| Excess or poorly timed inputs can harm productivity and the environment | Promote soil, planting, weather, fertilizer, water, and crop-health recordkeeping so decisions can become more precise and efficient. |
| Low digital confidence and connectivity limit adoption of new farm practices | Use simple mobile workflows, offline field-agent support, USSD access, and locally relevant language options. |

## How we operate

### Participants

- **Farmers** register and maintain their own profiles, plots, and supply after phone verification.
- **Field agents** onboard farmers, add plots, record and verify batches, and operate on behalf of supported communities.
- **Buyers** browse available supply, submit requests, and select pickup or delivery options.
- **Administrators** review operations, accept or reject orders, publish prices and advisories, and manage agent accounts.
- **Processors and exporters** use the buyer-facing portal to source maize, cassava, soybeans, tomatoes, and peppers when represented by an accepted supply request.
- **Extension and training partners** can support farmer education using the platform's plots, batches, prices, advisories, and field-agent workflows.

### Farmer learning and management

The platform's education approach should combine:

- **Farm planning:** plot size, crop selection, planting and harvest dates, yield estimates, and seasonal decisions;
- **Digital agriculture:** digital farmer records, mobile reporting, batch traceability, market information, and offline/USSD access;
- **Precision agriculture:** field-specific observations, GPS plot boundaries, crop and input records, expected-yield tracking, and more targeted management actions;
- **Crop health:** monitoring growth and symptoms, recording fertilizer use, and applying published advisories and expert guidance;
- **Resource efficiency:** matching inputs and water to actual field needs, avoiding avoidable waste, and protecting soil and surrounding ecosystems;
- **Business management:** understanding costs, market prices, quantities, quality grades, buyer requests, and harvest timing;
- **Safe, practical adoption:** keeping training locally relevant and always using AI guidance and published advice as general support rather than a substitute for qualified agricultural expertise.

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
- Firebase AI-assisted general farmer guidance using published advisories as context;
- Firebase AI Logic multimodal crop-photo diagnostics and harvest-photo pre-grading;
- circular processing allocation calculations; and
- district and language-aware advisory data structures.

### Phase 1: Crop-photo diagnostics and harvest pre-grading

The Farmer app exposes two Firebase AI Logic (Gemini) image-assessment functions from `farmer-app/src/aiAdvice.ts`:

- `diagnoseCropPhoto({ crop, note?, image })` returns a structured `CropDiagnosticResult` with the likely issue, confidence, observed symptoms, practical immediate steps, and whether to escalate to a field agent.
- `preGradeHarvestPhoto({ crop, estimatedWeightKg?, image })` returns a structured `ProducePreGradeResult` with a visual grade, quality notes, shelf-life urgency, buyer-facing summary, and recommended next action.

Both accept an `ImageInput` containing base64-encoded JPEG, PNG, or WebP data. The app requests JSON from the image-capable `gemini-2.5-flash` model. Pre-grading is only a visual farm-gate estimate; unclear photos default to grade B and note poor image quality. These assessments are guidance, not a substitute for field-agent or extension-officer review.

Example camera/gallery integration (the snippet assumes `expo-image-picker` is installed; otherwise pass the same `ImageInput` shape from your image source):

```ts
import * as ImagePicker from "expo-image-picker";
import { diagnoseCropPhoto, preGradeHarvestPhoto, type ImageMimeType } from "./src/aiAdvice";
const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], base64: true });
if (picked.canceled) return;
const asset = picked.assets[0];
if (!asset.base64) throw new Error("No image data returned by the picker.");
const image = { base64: asset.base64, mimeType: (asset.mimeType ?? "image/jpeg") as ImageMimeType };
const diagnosis = await diagnoseCropPhoto({ crop: "maize", image });
const preGrade = await preGradeHarvestPhoto({ crop: "maize", estimatedWeightKg: 25, image });
console.log(diagnosis, preGrade);
```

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
