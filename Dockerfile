# ---- build stage --------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY web/package.json web/
RUN npm ci
COPY backend backend
COPY web web
RUN npm run build && npm prune --omit=dev

# ---- runtime stage ------------------------------------------------------
# Runs fully offline: no CDN, no external fonts, no outbound requests.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4173 \
    WORKSPACE_ROOT=/workspace \
    DEFAULT_PROJECT=/workspace/project
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/backend/package.json ./backend/
COPY --from=build /app/backend/dist ./backend/dist
COPY --from=build /app/web/dist ./web/dist
COPY sample-project /workspace/sample-project
USER node
EXPOSE 4173
CMD ["node", "backend/dist/api/server.js"]
