# Circular Agri-Market setup

## Requirements

- Node.js 20+ and npm
- Docker Engine with Docker Compose (for the full web stack)
- A Firebase project with Authentication enabled

## Firebase configuration

Enable **Email/Password** and **Phone** providers in Firebase Authentication. Add the buyer portal domain to Firebase's authorized domains. Phone authentication uses reCAPTCHA on web and native Firebase Auth on Android/iOS.

1. Copy the root `.env.example` to `.env`. Fill the Firebase web app values from Firebase Project settings. Keep the API URLs pointed at the API's public origin; for local Docker they are `http://localhost:4000`.
2. Copy `backend/.env.example` to `backend/.env`. Set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` from a Firebase service account. For `FIREBASE_PRIVATE_KEY`, preserve newlines as `\n`. Configure `CORS_ORIGINS` for the actual buyer, farmer, and agent web origins.
3. Set `BOOTSTRAP_ADMIN_EMAIL` to the operator's verified buyer-portal email and `BOOTSTRAP_ADMIN_TOKEN` to a long, unique secret. These backend-only values authorize the first administrator setup; never expose or commit them.
4. For Android/iOS native builds, place Firebase's `google-services.json` in both `farmer-app/` and `agent-app/`, and `GoogleService-Info.plist` in each app's native project configuration. These files are not needed for the browser builds. The native apps use React Native Firebase and require an Expo development build; Expo Go does not include these native modules.

Firebase Auth custom claims are assigned by the backend. Buyers register with email/password and must verify their email. Farmers verify their phone by SMS OTP; an existing field-agent farmer profile is linked by its verified phone number. Administrators create agent accounts in the protected **Agents** workspace and give each agent the one-time password shown at creation. Agents must replace it at first sign-in.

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
- The first administrator signs in to the buyer portal using the configured verified email, then completes **Authorized staff only** setup with the bootstrap token. Afterward, use the protected admin workspace to publish district prices/weather advisories and issue/disable agent accounts.
- Farmers can create a profile after phone verification, then add a plot and list forecasted or harvested produce. Agents can onboard farmers, add plots, and record graded batches. Their offline queue is retained on the device and is only cleared after successful API sync.
- Buyer order requests are not payment authorization. MoMo escrow, settlement, payouts, provider SMS/IVR calls, and shipment carrier integrations are not enabled by these MVP adapters. Configure and test provider integrations before accepting real payments or dispatching communications.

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
