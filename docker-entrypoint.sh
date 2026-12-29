#!/bin/sh
# Applies any pending database migrations before the bot starts, so
# upgrading is always "pull image, restart container" — never a manual
# migration step. Safe to run on every boot: a no-op when nothing changed.
set -e

# Prisma's CLI reads this itself and never sees the bot's default (src/config.ts).
# Online hosts (docs/ONLINE.md) have no .env to supply it, only a token.
export DATABASE_URL="${DATABASE_URL:-file:../data/bot.db}"

echo "[entrypoint] applying database migrations..."
npx prisma migrate deploy

# Music: YouTube changes often and old yt-dlp versions stop working, so
# refresh it on each start. This is the only update check the bot makes;
# ENABLE_MUSIC=false or MUSIC_AUTO_UPDATE=false switches it off. A failure
# (offline, GitHub down) never stops the bot.
if [ "${ENABLE_MUSIC:-true}" != "false" ] && [ "${MUSIC_AUTO_UPDATE:-true}" != "false" ] && command -v yt-dlp >/dev/null 2>&1; then
  echo "[entrypoint] updating yt-dlp (music)..."
  timeout 60 yt-dlp -U || echo "[entrypoint] yt-dlp update skipped; using the version already installed"
fi

echo "[entrypoint] starting bot..."
exec "$@"
