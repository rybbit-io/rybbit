# syntax=docker/dockerfile:1

FROM node:24.22.1-alpine AS deps
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
# The runtime image supplies Chromium through apk.
ENV PUPPETEER_SKIP_DOWNLOAD=true
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY client/package.json ./client/package.json
COPY server/package.json ./server/package.json
COPY shared/package.json ./shared/package.json
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter rybbit-backend... install --frozen-lockfile --store-dir /pnpm/store

FROM deps AS builder
COPY shared/ ./shared
COPY server/ ./server
RUN pnpm run build:server
# Keep workspace links during development; deploy materializes a portable tree.
# drizzle-kit is a production dependency because the entrypoint runs migrations.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter rybbit-backend deploy --legacy --prod --store-dir /pnpm/store /prod/server

FROM golang:1.27.4-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS esbuild
ENV CGO_ENABLED=0
# drizzle-kit still requires these esbuild versions. Rebuild them with a patched Go toolchain.
RUN set -eu; \
    for version in 0.18.20 0.25.12; do \
      GOBIN="/compiled/$version" go install -trimpath "github.com/evanw/esbuild/cmd/esbuild@v$version"; \
    done

# Runtime image
FROM node:24.22.1-alpine

WORKDIR /app

# Install PostgreSQL client for migrations and Chromium for Puppeteer PDF generation
RUN apk upgrade --no-cache && apk add --no-cache \
    postgresql-client \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont

# Configure Puppeteer to use system Chromium
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium-browser
ENV PUPPETEER_SKIP_DOWNLOAD=true

# Copy built application and dependencies
COPY --from=builder /prod/server ./

RUN --mount=type=bind,from=esbuild,source=/compiled,target=/compiled set -eu; \
    find node_modules/.pnpm -type f -path '*/bin/esbuild' | while IFS= read -r executable; do \
      case "$executable" in \
        *@0.18.20/*) version=0.18.20 ;; \
        *@0.25.12/*) version=0.25.12 ;; \
        *) echo "Unexpected esbuild path: $executable" >&2; exit 1 ;; \
      esac; \
      cp "/compiled/$version/esbuild" "$executable"; \
      test "$("$executable" --version)" = "$version"; \
    done; \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

# Make the entrypoint executable
RUN chmod +x ./docker-entrypoint.sh

# Expose the API port
EXPOSE 3001

# Use our custom entrypoint script
ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["node", "dist/cluster.js"]
