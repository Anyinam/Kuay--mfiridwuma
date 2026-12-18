FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY shared/package.json ./shared/package.json
COPY buyer-web-app/package.json ./buyer-web-app/package.json
COPY shared ./shared
COPY buyer-web-app ./buyer-web-app

RUN npm install --fetch-retries=5 --fetch-timeout=300000 --workspace @circular/shared --workspace @circular/buyer-web-app
ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ARG NEXT_PUBLIC_ADMIN_CONSOLE_URL=http://localhost:3001
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
ENV NEXT_PUBLIC_FIREBASE_API_KEY=${NEXT_PUBLIC_FIREBASE_API_KEY}
ENV NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=${NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN}
ENV NEXT_PUBLIC_FIREBASE_PROJECT_ID=${NEXT_PUBLIC_FIREBASE_PROJECT_ID}
ENV NEXT_PUBLIC_FIREBASE_APP_ID=${NEXT_PUBLIC_FIREBASE_APP_ID}
ENV NEXT_PUBLIC_ADMIN_CONSOLE_URL=${NEXT_PUBLIC_ADMIN_CONSOLE_URL}
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build --workspace @circular/buyer-web-app

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=build /app/buyer-web-app/.next/standalone ./
COPY --from=build /app/buyer-web-app/.next/static ./buyer-web-app/.next/static
COPY --from=build /app/buyer-web-app/public ./buyer-web-app/public

EXPOSE 3000
CMD ["node", "buyer-web-app/server.js"]
