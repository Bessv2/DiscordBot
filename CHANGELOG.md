# Changelog

Ready-made images are tagged with each version (`BOT_IMAGE_TAG=1.0.0`, or `1.0.0-music`) as well as `latest` / `music`. How to update, or stay on a version: README → [Updating to a new version](./README.md#updating-to-a-new-version). Database changes run by themselves and only add things; see [`docs/UPGRADING.md`](./docs/UPGRADING.md) for anything a host needs to do.

## Unreleased

**New**
- **Run it without Docker**, with only Node.js 22.12+ on Windows, macOS, Linux or a Raspberry Pi ([`docs/WITHOUT-DOCKER.md`](./docs/WITHOUT-DOCKER.md)): `npm run setup` (asks for the token, installs, builds, creates the database), `npm run bot` (applies migrations and starts), `npm run update-bot` (backup, `git pull`, rebuild). Double-click `start-bot.cmd` (Windows) or `start-bot.command` (Mac). To keep it running: `ecosystem.config.cjs` for pm2, `deploy/discord-mod-bot.service` for systemd, or a Startup-folder shortcut on Windows.
- **Proxmox VE** ([`docs/PROXMOX.md`](./docs/PROXMOX.md)): one command in the host's shell (`deploy/proxmox/create-lxc.sh`) creates an unprivileged Debian container that starts with the host and installs the bot in it as a systemd service, with optional music and dashboard-on-your-network.
- **Proxmox, community-scripts format** (optional alternative, [`docs/PROXMOX.md`](./docs/PROXMOX.md#with-the-community-scripts-menus)): `deploy/proxmox/community-scripts/` holds a `ct/` + `install/` pair for people who prefer the Proxmox VE Helper-Scripts menus and `update` command. It runs their engine, pinned to one version, which asks once per host whether to send install diagnostics to the community-scripts project; the docs explain what's sent and how to say no. The project's own one-liner stays the recommended way and sends nothing.
- **`deploy/install-linux.sh`**: installs or updates the bot as a systemd service on any Debian/Ubuntu machine (Node.js 22 from NodeSource, its own `discordbot` account, `.env` readable only by it). Running it again updates.
- **Proxmox installers ask one question**, the bot token. Container ID, storage, size, network, music and the dashboard use defaults, or settings put in front of the command (`DISK=8 MUSIC=yes bash -c ...`); see [`docs/PROXMOX.md`](./docs/PROXMOX.md).
- Nothing changes for Docker hosts: no new intents, permissions, `.env` settings or database changes.

**Fixed**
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
