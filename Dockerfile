# syntax=docker/dockerfile:1

# Node 22 LTS: @discordjs/voice (music) needs 22.12+, and Node 20 is end-of-life.
FROM node:22-alpine AS base
# Prisma's query engine needs openssl on alpine
RUN apk add --no-cache openssl
# Stops the Prisma CLI's update check / usage ping, which runs on every
# `prisma generate` and `migrate deploy` (so on every boot). No phone-home
# by default is a project rule, and its "update available" banner tempts
# hosts into a breaking major upgrade.
ENV CHECKPOINT_DISABLE=1
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production
# Inside a container the dashboard (if turned on) must listen on all of the
# container's interfaces; which of the host's addresses it is reachable on is
# decided by the port mapping in docker-compose.yml (127.0.0.1 only).
ENV DASHBOARD_HOST=0.0.0.0
# Links the published image to this repo on GitHub's container registry.
LABEL org.opencontainers.image.source="https://github.com/Bessv2/DiscordBot" \
      org.opencontainers.image.description="Self-hosted Discord moderation and community bot"

# Music tools: ffmpeg plus yt-dlp's official build, which bundles YouTube's
# challenge solver and runs it on the Node already here. Included by default
# (about 150MB on disk; nothing runs until someone uses /play), so music is
# just a switch in /setup. Build with --build-arg MUSIC=false for a smaller
# image without music.
ARG MUSIC=true
RUN if [ "$MUSIC" = "true" ]; then \
      apk add --no-cache ffmpeg python3 && \
      wget -qO /usr/local/bin/yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp && \
      chmod a+rx /usr/local/bin/yt-dlp && yt-dlp --version; \
    fi
COPY package.json package-lock.json* ./
COPY prisma ./prisma
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY docker-entrypoint.sh ./docker-entrypoint.sh
# Strip CRLF in case the repo was checked out on Windows without
# .gitattributes applying (e.g. an older clone) — CRLF breaks the shebang.
RUN sed -i 's/\r$//' ./docker-entrypoint.sh && chmod +x ./docker-entrypoint.sh && mkdir -p /app/data

# The database lives in /app/data: mount something there (docker-compose.yml
# does). No VOLUME line, because Railway refuses to build a Dockerfile with one.

ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "dist/index.js"]
