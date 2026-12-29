# Changelog

Ready-made images are tagged with each version (`BOT_IMAGE_TAG=1.0.0`) as well as `latest`. From 2.0 there's one image with music included; the `music` and `X.Y.Z-music` tags still point at it. How to update, or stay on a version: README → [Updating to a new version](./README.md#updating-to-a-new-version). Database changes run by themselves and only add things; see [`docs/UPGRADING.md`](./docs/UPGRADING.md) for anything a host needs to do.

## Unreleased (2.0.0)

A focused community bot: features nobody needs are gone, `/setup` is shorter, and music works like the big music bots. **Read "Removed" before updating**; [`docs/UPGRADING.md`](./docs/UPGRADING.md#200-a-focused-bot-and-real-music) has the details.

**New**
- **Music, Jockie-style**: `/play` takes YouTube videos and playlists, Spotify tracks/albums/playlists, SoundCloud, Deezer, live streams, or a song name. `/skip`, `/stop`, `/queue`, `/nowplaying`, and `/music pause|resume|loop|volume|seek|shuffle|remove|move|clear|autoplay|stay`. A now-playing message with buttons and a progress bar, queues up to 1,000 songs, autoplay of related songs, and a 24/7 mode. Spotify and Deezer are read without any account or key and played from YouTube. If YouTube blocks the server, songs are played from SoundCloud where possible, and the log explains the proper fix (a `data/youtube-cookies.txt` file).
- **Music is on by default and in the one Docker image**: no `BOT_IMAGE_TAG=music` and no `.env` change. `ENABLE_MUSIC=false` turns it off for every server; each server can switch it off in `/setup`. The Linux and Proxmox installers install ffmpeg and yt-dlp unless you say `MUSIC=no`.
- **`/setup` is shorter**: a home screen with the four essentials (mod-log, auto-mod, moderators, welcome), a quick start through them, and **starting points** that switch a whole set of features in one click (*Just moderation*, *Community*, *Everything*), keeping channels and settings.
- **Role menus** (`/rolemenu`): buttons or a dropdown members click to give themselves roles, optionally "pick one". Roles with moderator permissions are refused, and checked again on every click.
- **Warn punishments** (`/setup` → Mod-log): automatic timeout, kick or ban at a number of warns you choose, optionally counting only recent warns. Off until set.
- **`/embed`**: a form for a styled message the bot posts (rules, info), and `edit:` to change it later.
- **Always-on hosting comes first in the README**: where to run the bot so it's online 24/7 with nobody logged in, and how its data is kept.

- **Run it fully online**, set up from a web browser with nothing installed and no commands ([`docs/ONLINE.md`](./docs/ONLINE.md)): a **Deploy to Render** button that asks only for the bot token, or Railway. The README now opens with the three ways to run the bot side by side: online, Docker, without Docker. On those hosts, error messages name the page where the setting is changed instead of `.env`, and the bot warns if Railway has no storage attached.

**Removed** (their data stays in the database, untouched, in case you want it later)
- Gimmicks: economy and slots, trivia, `/roll`, `/coinflip`, `/8ball`, `/quote`.
- Game add-ons: `/gameserver`, `/gamestats` (Steam, Riot), `/lfg`, `/tournament`, `/map`, `/activityrole`; add-on types Steam news, Epic free games and game-server alerts (existing ones stop and say so in `/addons list`; a Steam game's news has an RSS feed you can add instead).
- Things Discord does itself: `/remind`, `/poll`, `/jam` (start Watch Together from the voice channel's Activities button), and the legacy `!` prefix commands.
- `.env` settings no longer used: `ENABLE_PRESENCE` (the bot no longer asks for the Presence intent), `ENABLE_PREFIX_COMMANDS`, `PREFIX`, `STEAM_API_KEY`, `RIOT_API_KEY`. Leaving them in `.env` does no harm.
- The invite link no longer asks for Create Invite or Create Polls.

**Also new (without Docker / Proxmox)**
- **Run it without Docker**, with only Node.js 22.12+ on Windows, macOS, Linux or a Raspberry Pi ([`docs/WITHOUT-DOCKER.md`](./docs/WITHOUT-DOCKER.md)): `npm run setup` (asks for the token, installs, builds, creates the database), `npm run bot` (applies migrations and starts), `npm run update-bot` (backup, `git pull`, rebuild). Double-click `start-bot.cmd` (Windows) or `start-bot.command` (Mac). To keep it running: `ecosystem.config.cjs` for pm2, `deploy/discord-mod-bot.service` for systemd, or a Startup-folder shortcut on Windows.
- **Proxmox VE** ([`docs/PROXMOX.md`](./docs/PROXMOX.md)): one command in the host's shell (`deploy/proxmox/create-lxc.sh`) creates an unprivileged Debian container that starts with the host and installs the bot in it as a systemd service, with optional music and dashboard-on-your-network.
- **Proxmox, community-scripts format** (optional alternative, [`docs/PROXMOX.md`](./docs/PROXMOX.md#with-the-community-scripts-menus)): `deploy/proxmox/community-scripts/` holds a `ct/` + `install/` pair for people who prefer the Proxmox VE Helper-Scripts menus and `update` command. It runs their engine, pinned to one version, which asks once per host whether to send install diagnostics to the community-scripts project; the docs explain what's sent and how to say no. The project's own one-liner stays the recommended way and sends nothing.
- **`deploy/install-linux.sh`**: installs or updates the bot as a systemd service on any Debian/Ubuntu machine (Node.js 22 from NodeSource, its own `discordbot` account, `.env` readable only by it). Running it again updates.
- **Proxmox installers ask one question**, the bot token. Container ID, storage, size, network, music and the dashboard use defaults, or settings put in front of the command (`DISK=8 MUSIC=no bash -c ...`); see [`docs/PROXMOX.md`](./docs/PROXMOX.md).

**Database:** one new migration, `add_warn_escalation`, which adds one column. It runs by itself on start.

**Fixed**
- The Docker image crashed at startup (`Environment variable not found: DATABASE_URL`) when it was given only a bot token and no `.env` file, as online hosts do. It now uses the normal database location.
- Railway refused to build the bot because of a `VOLUME` line in the `Dockerfile`; it's gone. Docker Compose is unaffected. If you start the image with plain `docker run`, keep your `-v ...:/app/data`: without it the data is deleted with the container.
- On Windows with Node.js 24, `npm run setup`, `npm run update-bot` and `start-bot.cmd` no longer print a "[DEP0190] DeprecationWarning ... shell option true" message. It was harmless (the launcher only passes fixed words to npm), but alarming; npm is now run directly with the same Node, without a shell.
- `npm run update-bot` no longer stops at the backup when `.env` has no bot token yet; it makes a plain copy of the database instead.

## 1.0.0 (2026-11-02)

The first numbered release: everything below, on top of the moderation, community and game features already in `main`.

**New**
- **Add-ons** (`/addons`, dashboard → Add-ons): post from RSS/Atom feeds, Steam game news, Epic free games, game-server up/down alerts, and incoming webhooks from other apps. The dashboard also shows which optional API keys are set.
- **Discord's own AutoMod**, per server: the invite, word and mention filters as Discord AutoMod rules the bot keeps in sync; they work without Message Content. Needs Manage Server.
- **Ban sharing** (`/bannetwork`) between servers you trust on the same bot: alerts with a "Ban here too" button, or automatic bans.
- **AI triage** (optional): flags likely-harmful messages for a moderator to review, using the host's own Anthropic API key. Never acts on its own.
- **Case export**: `/exportcases` and dashboard downloads, as CSV or JSON.
- **Dashboard Lists page** for auto-responses, tags, level rewards and scheduled announcements; every dashboard change is posted to the mod-log.
- **Backups** that work on every platform: one a day automatically (`BACKUP_KEEP`), and `npm run backup` any time.
- **Plugins** (optional): the host's own commands as `.js` files (`docs/PLUGINS.md`).

**Fixed**
- `latest` and `music` images are published from `main` even when the repository's default branch is something else.

**Security**
- Updated `undici` (via discord.js) and `zod` 4: `npm audit` reports no known vulnerabilities in the bot's runtime dependencies.

## Before 1.0.0

Built in pull requests #1, #3, #5 and #6; see [`PROJECT.md` §18](./PROJECT.md#18-history).
