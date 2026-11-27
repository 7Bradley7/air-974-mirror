# ADR-007: the same image runs locally, in CI and on Render Free.
# ADR-002: Node.js 26 LTS.

# ---- build: compile TypeScript (server -> dist/, pages -> public/js/) ----
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- runtime: production dependencies (ws) + compiled files only ----
FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/public ./public
USER node
EXPOSE 3000
# Render sets PORT; /health is used by Render and by the warm-up workflow (ADR-007).
HEALTHCHECK CMD wget -qO- http://127.0.0.1:${PORT:-3000}/health || exit 1
CMD ["node", "dist/server/main.js"]
