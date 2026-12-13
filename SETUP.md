# Circular Agri-Market setup

## Requirements

- Node.js 20+ and npm
- Docker Engine with Docker Compose (for the full web stack)
- A Firebase project with Authentication enabled

## Firebase configuration

Enable **Email/Password** and **Phone** providers in Firebase Authentication. Add the buyer portal domain to Firebase's authorized domains. Phone authentication uses reCAPTCHA on web and native Firebase Auth on Android/iOS.

### 1. Get the Firebase web configuration

In Firebase Console, open **Project settings > Your apps**, create or select a web app, and copy:

- `apiKey` -> `NEXT_PUBLIC_FIREBASE_API_KEY` and `EXPO_PUBLIC_FIREBASE_API_KEY`
- `authDomain` -> `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` and `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `projectId` -> `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, and the backend `FIREBASE_PROJECT_ID`
- `appId` -> `NEXT_PUBLIC_FIREBASE_APP_ID` and `EXPO_PUBLIC_FIREBASE_APP_ID`

### 2. Configure local app and Docker environment files

```bash
cp -n .env.example .env
cp -n backend/.env.example backend/.env
cp -n buyer-web-app/.env.example buyer-web-app/.env.local
cp -n farmer-app/.env.example farmer-app/.env.local
cp -n agent-app/.env.example agent-app/.env.local
```

Fill the Firebase web values in `.env`, `buyer-web-app/.env.local`, `farmer-app/.env.local`, and `agent-app/.env.local`. For local browser development, keep `...API_BASE_URL=http://localhost:4000`. For phone/network or production deployment, replace it with the publicly reachable HTTPS API origin.

The root `.env` is for Docker build arguments. The `.env.local` files are for direct Next.js and Expo development. Expo and Next.js bundle values prefixed with `EXPO_PUBLIC_` or `NEXT_PUBLIC_` into the client, so never place service-account credentials or bootstrap secrets in them.

### 3. Configure the backend

Edit `backend/.env` and set:

- `PORT=4000`
- `STORAGE_DRIVER=json` for local development, or `firestore` for multi-instance/production storage
- `DATA_FILE=./data/store.json` for local development; Docker overrides this with `/data/store.json`
- `CORS_ORIGINS` as a comma-separated list containing the exact origins used by the buyer, farmer, and agent apps
- `FIREBASE_PROJECT_ID` to the Firebase project ID
- `FIREBASE_CLIENT_EMAIL` and `FIREBASE_PRIVATE_KEY` from a Firebase service-account JSON key
- `BOOTSTRAP_ADMIN_EMAIL` to the verified operator email used in the buyer portal
- `BOOTSTRAP_ADMIN_TOKEN` to a long random secret used only for the first administrator setup

For the service-account private key, copy the JSON `private_key` value into `FIREBASE_PRIVATE_KEY` with the `\n` sequences preserved in a quoted value, for example:

```dotenv
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_KEY_BODY\n-----END PRIVATE KEY-----\n"
```

Do not wrap the key in extra quotes, expose it in a client app, or commit `backend/.env`. `MOMO_*`, `AFRICAS_TALKING_*`, and `HUBTEL_*` are reserved adapter settings and may remain blank until those integrations are implemented/configured. This MVP does not yet process real payments or telecom provider calls.

Generate the bootstrap token with a password manager or, locally, with:

```bash
openssl rand -base64 48
```

### 4. Native Firebase configuration

For Android/iOS native builds, place Firebase's `google-services.json` in both `farmer-app/` and `agent-app/`, and `GoogleService-Info.plist` in each app's native project configuration. These files are not needed for the browser builds. The native apps use React Native Firebase and require an Expo development build; Expo Go does not include these native modules.

Firebase Auth custom claims are assigned by the backend. Buyers register with email/password and must verify their email. Farmers verify their phone by SMS OTP; an existing field-agent farmer profile is linked by its verified phone number. The first administrator signs in with the configured verified operator email, then opens `/admin-access` and enters the backend bootstrap token. This route is not linked from buyer registration; the backend also verifies the operator email and token, refuses setup if an administrator already exists, and records successful setup. Afterward, remove `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_TOKEN` from the backend environment and restart the backend. Administrators create agent accounts in the protected **Agents** workspace and give each agent the one-time password shown at creation. Agents must replace it at first sign-in.

The root `.env` values used by Docker are build-time values for browser apps. Rebuild the relevant services after changing them. For local Expo development, put the `EXPO_PUBLIC_*` values in `farmer-app/.env.local` and `agent-app/.env.local`. For local Next.js development, put the `NEXT_PUBLIC_*` values in `buyer-web-app/.env.local`. Never put backend service-account keys or the admin bootstrap token in a client app's environment.

## Run locally

```bash
npm install
npm run dev:backend
npm run dev:buyer
npm run start:farmer
npm run start:agent
```

In another terminal, run one or more app commands as needed. Expo native phone authentication requires a development build with the Firebase configuration above. The web builds use Firebase's browser SDK.

## Run the complete web stack with Docker

```bash
cp -n .env.example .env
cp -n backend/.env.example backend/.env
# Fill both environment files before exposing the services.
docker compose config
docker compose up --build -d
docker compose ps
```

Open:

- Buyer portal: `http://localhost:3000`
- Farmer web app: `http://localhost:8081`
- Agent web app: `http://localhost:8082`
- Backend health: `http://localhost:4000/health`

The Docker farmer and agent services are browser builds. For native Android/iOS installs, use Expo development or production builds and configure the native Firebase files.

For use from a phone on a different network, `localhost` will not reach the host computer. Set both public API URL variables in the root `.env` to the reachable HTTPS API origin, configure matching CORS origins in `backend/.env`, and rebuild the apps. Do not expose the development ports directly to the public internet; use TLS and a production reverse proxy.

Stop the stack with `docker compose down`. The named `agri-market-data` volume is preserved. Do not use `docker compose down -v` unless you intend to delete the local JSON data.

## Operating notes

- The local Compose stack uses a JSON file in a named volume and is for single-instance development. For multi-instance or production deployment, set `STORAGE_DRIVER=firestore` and deploy with a secured Firebase service account.
- The first administrator signs in with the configured verified email, then visits `/admin-access` to enter the bootstrap token. After setup, remove the bootstrap environment variables and restart the backend. Use the protected admin workspace to publish district prices/weather advisories and issue/disable agent accounts.
- Farmers can create a profile after phone verification, then add a plot and list forecasted or harvested produce. Agents can onboard farmers, add plots, and record graded batches. Their offline queue is retained on the device and is only cleared after successful API sync.
- Buyer order requests are not payment authorization. The pilot supports maize, cassava, soybeans, tomatoes, and peppers; pre-harvest and hub-stocked listing labels; buyer requests from 15 kg; manual review for 201–999 kg; and commercial requests from 1,000 kg. An administrator must accept a request to reserve its quantity. Rejection or cancellation releases the reserved quantity. Hub pickup and delivery-zone preferences can be recorded, but delivery fees are quoted manually.
- Pre-harvest requests are conditional and unpaid. The buyer must acknowledge that harvest quantity and grade need confirmation; the app does not collect a deposit, guarantee the crop, or promise a refund. At harvest, confirm the actual quantity, grade, and price with the buyer before arranging any paid fulfillment.
- Recommended payment rollout: start without pre-harvest deposits. After an agent verifies harvested weight and grade, have the buyer reconfirm the order and pay through a licensed provider that explicitly supports conditional marketplace settlement, refunds, and split payouts. Hold funds with that provider until a documented pickup/delivery confirmation. If you later need a pre-harvest commitment, use only a clearly disclosed, fully refundable deposit held by that provider; refund it automatically if harvest is not confirmed by the agreed cutoff, and refund any unfulfilled shortfall unless the buyer accepts a replacement or partial delivery. Define grade disputes and an independent reinspection process before collecting money. Do not hold buyer funds in the platform's own account or treat an ordinary MoMo API as escrow.
- Still requiring later implementation and provider work: real escrow, farmer payouts, commission settlement, refunds and payment-webhook reconciliation; scheduled SMS/IVR notifications; QR label generation and scanning; shipment manifests, 80% load/cutoff dispatch rules, warehouse and cooling records; hub pickup/delivery scans and delivery-fee calculation; and operational shortfall/dispute workflows. The current order reservation is a software-side stock reservation only, not a financial lock or an escrow contract.

## API endpoints

- `GET /health`
- `POST /api/auth/register/buyer`, `POST /api/auth/register/farmer`
- `POST /api/auth/bootstrap-admin`, `POST /api/auth/agents`, `GET /api/auth/agents`
- `POST /api/telecom/ussd`
- `GET/POST /api/farmers`, `GET/POST /api/plots`, `GET/POST /api/batches`
- `GET /api/batches/:batchId/traceability`
- `GET/PUT /api/market/prices`, `GET/PUT /api/advisories`
- `GET/POST /api/orders`, `PATCH /api/orders/:orderId/fulfillment`
- `GET/POST /api/fertilizer-orders`

Protected endpoints require `Authorization: Bearer <Firebase ID token>`. Public prices, published advisories, and redacted public farmer profiles do not require a token.
