FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY shared/package.json ./shared/package.json
COPY farmer-app/package.json ./farmer-app/package.json
COPY shared ./shared
COPY farmer-app ./farmer-app

RUN npm install --workspace @circular/shared --workspace @circular/farmer-app
ENV EXPO_PUBLIC_API_BASE_URL=http://localhost:4000
RUN npm run export:web --workspace @circular/farmer-app

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/farmer-app/dist /usr/share/nginx/html
EXPOSE 80
