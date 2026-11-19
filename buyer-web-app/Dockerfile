FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY shared/package.json ./shared/package.json
COPY buyer-web-app/package.json ./buyer-web-app/package.json
COPY shared ./shared
COPY buyer-web-app ./buyer-web-app

RUN npm install --workspace @circular/shared --workspace @circular/buyer-web-app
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
