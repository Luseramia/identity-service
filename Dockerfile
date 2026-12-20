# Stage 1: Build React application
FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: Serve with Nginx
FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html

ENV IDENTITY_API_UPSTREAM=identity.bun-sso.svc.cluster.local:3001 \
    NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx \
    NGINX_ENVSUBST_FILTER=^IDENTITY_API_UPSTREAM$
COPY nginx.conf /etc/nginx/templates/nginx.conf.template

RUN mkdir -p /etc/nginx/ssl && \
    chmod 700 /etc/nginx/ssl

EXPOSE 80 443

CMD ["nginx", "-g", "daemon off;"]
