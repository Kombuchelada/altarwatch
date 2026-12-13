# Altarwatch: one image for both modes (ALTARWATCH_MODE=host or mirror).
# The server is plain TypeScript run by Node's type stripping: no compile step,
# and the only package it needs at run time is enshrouded-save.

FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json vite.config.ts ./
COPY web web
COPY server/types.ts server/types.ts
RUN pnpm build && pnpm prune --prod --ignore-scripts

FROM node:24-slim
LABEL org.opencontainers.image.title="Altarwatch" \
      org.opencontainers.image.description="A status page for an Enshrouded dedicated server: who's on, how it's running, and what you've built." \
      org.opencontainers.image.source="https://github.com/Kombuchelada/altarwatch" \
      org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production \
    ALTARWATCH_PORT=8080 \
    ALTARWATCH_SERVER_DIR=/server \
    ALTARWATCH_DATA_DIR=/data
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY package.json ./
COPY server server
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.ALTARWATCH_PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "server/main.ts"]
