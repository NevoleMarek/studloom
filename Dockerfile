# syntax=docker/dockerfile:1

# Bun 1.4.5-canary.20261120.1 by digest: Docker Hub has no versioned canary tags.
FROM oven/bun:canary-slim@sha256:520004972303b84fe1aa794bd17472b4b1c586bf584eb1dff16a10bd1b8bc68f AS manifests
WORKDIR /app
COPY package.json bun.lock bunfig.toml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/pipeline/package.json apps/pipeline/
COPY packages/shared/package.json packages/shared/
# Keep package files in the image when copying node_modules across stages.
RUN sed -i 's/globalStore = true/globalStore = false/' bunfig.toml

FROM manifests AS build
RUN bun install --frozen-lockfile
COPY apps/ apps/
COPY packages/ packages/
ARG NEXT_PUBLIC_API_URL=
ARG NEXT_PUBLIC_ASSET_BASE_URL=
RUN bun run build

FROM manifests AS runtime-deps
RUN bun install --filter @lego-art/api --production --frozen-lockfile

FROM oven/bun:canary-slim@sha256:520004972303b84fe1aa794bd17472b4b1c586bf584eb1dff16a10bd1b8bc68f
WORKDIR /app
COPY LICENSE ./LICENSE
COPY third-party/ ./third-party/
COPY apps/api/src/domains/bricklink/data/bricklink-mappings.json ./third-party/
COPY --from=runtime-deps /app/node_modules ./node_modules
COPY --from=runtime-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/dist ./web
ARG GIT_SHA=dev
ENV NODE_ENV=production API_HOST=0.0.0.0 PORT=8080 WEB_DIST=web APP_VERSION=$GIT_SHA
USER bun
EXPOSE 8080
CMD ["bun", "apps/api/dist/index.js"]
