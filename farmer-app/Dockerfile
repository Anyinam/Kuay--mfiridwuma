FROM node:20-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY shared/package.json ./shared/package.json
COPY farmer-app/package.json ./farmer-app/package.json
COPY shared ./shared
COPY farmer-app ./farmer-app

RUN npm install --fetch-retries=5 --fetch-timeout=300000 --workspace @circular/shared --workspace @circular/farmer-app \
    && test -x /app/node_modules/.bin/expo
ARG EXPO_PUBLIC_API_BASE_URL=http://localhost:4000
ARG EXPO_PUBLIC_FIREBASE_API_KEY
ARG EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG EXPO_PUBLIC_FIREBASE_PROJECT_ID
ARG EXPO_PUBLIC_FIREBASE_APP_ID
ARG EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY
ENV EXPO_PUBLIC_API_BASE_URL=${EXPO_PUBLIC_API_BASE_URL}
ENV EXPO_PUBLIC_FIREBASE_API_KEY=${EXPO_PUBLIC_FIREBASE_API_KEY}
ENV EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=${EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN}
ENV EXPO_PUBLIC_FIREBASE_PROJECT_ID=${EXPO_PUBLIC_FIREBASE_PROJECT_ID}
ENV EXPO_PUBLIC_FIREBASE_APP_ID=${EXPO_PUBLIC_FIREBASE_APP_ID}
ENV EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY=${EXPO_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY}
RUN npm run export:web --workspace @circular/farmer-app

FROM nginx:1.27-alpine AS runtime
COPY --from=build /app/farmer-app/dist /usr/share/nginx/html
EXPOSE 80
