FROM node:22.22.3-alpine AS source
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY . .

FROM source AS preview-build
RUN VUE_APP_LOCAL_PREVIEW=1 npm run build

FROM nginx:alpine AS preview
COPY scripts/preview.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=preview-build /app/dist/ /usr/share/nginx/html/

FROM source AS build
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist/ /usr/share/nginx/html/
