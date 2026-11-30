# Stage 1: build the static app.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts: skip install scripts of Node-only packages (onnxruntime-node, sharp). The browser app does not use them.
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY . .
RUN npm run build

# Stage 2: serve it with nginx as a non-root user.
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
