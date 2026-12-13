FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY shared/package.json ./shared/package.json
COPY backend/package.json ./backend/package.json
COPY shared ./shared
COPY backend ./backend

RUN npm install --fetch-retries=5 --fetch-timeout=300000 --workspace @circular/shared --workspace @circular/backend
RUN npm run build --workspace @circular/shared
RUN npm run build --workspace @circular/backend

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/shared/package.json ./shared/package.json
COPY --from=build /app/shared/dist ./shared/dist
COPY --from=build /app/backend/package.json ./backend/package.json
COPY --from=build /app/backend/dist ./backend/dist
EXPOSE 4000
CMD ["node", "backend/dist/server.js"]
