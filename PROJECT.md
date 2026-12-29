# Discord Moderation Bot — Project Notes

Started 2026-09-22 · @Someone · Last updated 2026-12-29

The single source of truth for this project: why it exists, the rules it's built by, what's been built, how it fits together, and every decision made along the way. The README is for people **running** the bot; this file is for people **building or maintaining** it, including AI assistants (see §4).

**Contents:** 1 Mission · 2 Principles · 3 Tech stack · 4 AI assistant prompt · 5 Roadmap · 6 Self-hosting requirements · 7 Security & privacy · 8 Coding standards · 9 Current status · 10 Architecture · 11 Commands · 12 Configuration · 13 Deployment & updates · 14 Data model · 15 Testing · 16 Decision log · 17 Known gaps · 18 History

---

## 1. Mission & Vision

This bot exists to give any Discord community — not just ones with a DevOps-savvy admin — a moderation and utility bot they fully own. No third-party dashboard holding their data, no surprise pricing tier, no bot going offline because a hosting company shut down. **Self-hosting isn't a deployment option bolted on at the end — it's the design center.** Every architectural decision gets weighed against: does this stay easy for one person to run on a Pi, a VPS, or a homelab box?

Forward-thinking here means building for where Discord bots are headed — modular permission systems, audit-log-grade logging, slash-command-first UX, and hooks for AI-assisted moderation (auto-triage, sentiment flags, smart escalation) — without ever making self-hosting harder to get to. The bot should feel like a small, well-run SaaS product, except the "cloud" is the host's own machine.

## 2. Core Design Principles

1. **Zero-friction first run.** Download, fill in one `.env`, run one command. No manual database setup, no multi-step wizard buried in a wiki.
2. **Config over code.** Server admins should tune behavior (prefixes, log channels, auto-mod thresholds, role gates) through slash commands or a config file — never by editing source.
3. **Own your data.** All moderation logs, warn history, and settings live in a local or self-hosted database (SQLite by default, swappable to Postgres). No bot author's cloud, no telemetry phoning home by default.
4. **Resource-conscious.** Runs comfortably on a $5/month VPS or a Raspberry Pi — sub-200MB idle memory footprint, no mandatory Redis/queue infra for small servers, though it should scale up cleanly if a host adds one.
5. **Graceful degradation.** Optional integrations (AI moderation, external APIs) fail closed and log clearly rather than crashing the bot when a key is missing or a service is down.
6. **Update without dread.** Migrations run automatically and are forward-only, with a one-command backup so any upgrade can be undone by restoring it; config schema changes are backward-compatible or come with a clear migration note.
7. **Documented for the host, not just the developer.** Every feature ships with the "why would I turn this on" explanation a volunteer mod-team lead needs, not just API docs.
8. **In-Discord onboarding, not local config.** All setup beyond getting the bot running happens inside Discord — the `/setup` feature map walks the admin through mod-log channel, auto-mod thresholds, permission roles, and turning optional modules on or off. The only technical step for a no-skills user is getting the bot running (download + `docker compose up -d`); everything after that is point-and-click in Discord itself.

## 3. Tech Stack (locked in)

These were the defaults recommended at the start; all of them were taken, so treat them as decided, not open (see §16).

| Layer                           | Choice                                                                                                                                      | Why                                                                                                                   |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Language/runtime                | Node.js 22 LTS + TypeScript (strict, CommonJS)                                                                                              | Best-maintained Discord library ecosystem; Node 22 because Node 20 is end-of-life and `@discordjs/voice` needs 22.12+ |
| Discord library                 | discord.js v14                                                                                                                              | Most active library, native slash commands, polls, select menus, modals                                               |
| Database                        | SQLite via Prisma 5; Postgres possible by switching the Prisma provider                                                                     | Zero-setup default, no separate DB server                                                                             |
| Config                          | `.env` for secrets and host-level switches; everything per-server lives in the database and is set in Discord (`/setup`, `/config`)         | No `config.yml` — nothing to hand-edit after first run                                                                |
| Deployment                      | Ready-made Docker images on GitHub's registry + docker-compose; online from the browser (Render button, Railway) and bare Node as equal options; build-from-source as fallback | `docker compose up -d` is the whole story                                                                             |
| Process management (non-Docker) | pm2                                                                                                                                         | Auto-restart on crash, log rotation, near-zero config                                                                 |
| Tests / lint                    | vitest, ESLint (flat config), Prettier                                                                                                      | Fast, boring, well documented                                                                                         |

## 4. System Prompt (for an AI assistant helping build this bot)

Drop this in as the working system prompt whenever an assistant is asked to write, review, or extend code for this project:

```
You are helping build a self-hostable Discord moderation and utility bot. This is not a SaaS product with a backend team behind it — it will be run by one person, on modest hardware, with no dedicated ops support. Every suggestion you make is judged against that reality.

Non-negotiables:
1. No feature may require a paid third-party API to function at a baseline level. Paid integrations (OpenAI, etc.) are always optional enhancements with a working fallback.
2. No hardcoded secrets, tokens, or webhook URLs — everything sensitive comes from environment variables or a config file the host controls.
3. Every new config option gets a sane default so the bot works out of the box without the host having to discover and set it.
4. Database schema changes ship with a migration, forward-only unless explicitly asked for a rollback path.
5. Log actionable errors (bad permissions, missing intents, rate limits) with a plain-English fix suggestion — the person reading the log is the host, not you.
6. Respect Discord API rate limits and intents explicitly; don't request privileged intents (message content, presence, members) unless the feature genuinely needs them, and note in code comments why when you do.
7. Prefer boring, well-documented libraries over clever one-off code. A self-hoster debugging this at 11pm should be able to follow it.
8. When proposing a new feature, note: (a) does it need a new privileged intent, (b) does it need a new env var, (c) what's the resource cost at idle and under load, (d) what happens if a dependency it needs isn't configured.
9. Forward-thinking is welcome — modular command architecture, plugin/extension points, AI-assisted moderation hooks — but never at the cost of #1-3. A self-hoster should be able to ignore every advanced feature and still have a solid moderation bot.
10. Write for a competent-but-busy sysadmin: comment the "why," not the "what"; keep the README's quickstart to under 10 steps.
```

Before changing anything, also read §10 (architecture), §16 (decisions already made — don't relitigate them) and §17 (known gaps).

## 5. Feature Roadmap

### Core (v1 — moderation/utility baseline)

- [x] Warn/kick/ban/timeout with reason logging and a searchable case history
- [x] Auto-mod: spam/flood detection, invite-link filtering, word/phrase filter, mention-spam limits
- [x] Configurable mod-log channel with rich embeds per action
- [x] Role-based permission gates for every command (not just Discord's built-in permissions)
- [x] Slash-command-first UX (legacy prefix commands existed until 2.0, then removed: §16)
- [x] Basic utility: userinfo, serverinfo (remind-me and polls removed in 2.0; Discord has both)

### Near-term (v1.x)

- [x] Anti-raid mode: join-rate throttling, auto-lockdown trigger
- [x] Mute/timeout scheduling with auto-expiry
- [x] Appeal/DM-based mod-log acknowledgment flow
- [x] Per-channel auto-mod rule overrides

### Community & media (opt-in modules)

The original "Fun, Creative & Game Integration" list was built in full and then trimmed in 2.0 (2026-12-29, §16): economy, trivia, dice/8ball/coinflip, quotes, game-server status, game stats (Steam/Riot), LFG, tournaments, map pools, activity roles and `/jam` were deleted. What remains:

- [x] Custom tag/command system — hosts define their own text/embed responses without touching code
- [x] Leveling/XP system with configurable role rewards for activity
- [x] Starboard — pin popular messages to a channel via emoji reactions
- [x] Welcome/goodbye messages with custom embeds and images
- [x] Birthday tracker + announcement
- [x] Twitch/YouTube live-stream notifications, filterable by game
- [x] Role menus: buttons or a dropdown (`/rolemenu`, 2.0), plus emoji reaction roles
- [x] Music, Jockie-style (`/play` and friends, 2.0): YouTube, Spotify, SoundCloud, Deezer; on by default, in the one image (§16)
- [x] `/setup` feature map — every module listed with status, per-feature channel/role mapping, on/off switch per module, Skip on every screen; in 2.0 a short home screen with essentials and one-click starting points

### All-in-one assistant (2026-11-01)

Chosen from what the most-used all-in-one bots (Dyno, Carl-bot, MEE6) are relied on for, with logging and tickets first, since those are the features most often paid for elsewhere.

- [x] Moderation essentials: `/purge` (filters: member, bots, text), `/slowmode`, `/lock` / `/unlock`, `/unban` (with a case), `/role add|remove`
- [x] Server logs: message edits/deletes, joins/leaves, nickname/role changes, voice, channel and role changes, bans (including outside the bot), each switchable
- [x] Message text in logs: opt-in, with a retention period after which the bot edits the text out
- [x] Support tickets: panel button → private thread with the staff role; close saves a transcript
- [x] Suggestions with vote buttons and staff approve/deny (author DM'd)
- [x] Giveaways: button entry, automatic draw, reroll
- [x] Join roles and a Verify button
- [x] Auto-responders (trigger phrases, 30 s cooldown per channel)
- [x] Announcements: now, later, daily or weekly; `/embed` for one-off styled messages (2.0)
- [x] Warn punishments: automatic timeout/kick/ban at warn thresholds (2.0)
- [x] Join-to-create voice rooms with `/voice` controls
- [x] `/help`, generated from the module registry

All of these can be switched off per server from `/setup`; a host running a pure moderation setup pays no resource cost for the ones nobody uses (their background jobs skip switched-off servers, and `/music`'s code isn't even loaded unless the host enables it).

### Integrations & host tools (2026-11-02)

- [x] Add-ons: RSS/Atom feeds and incoming webhooks (`/addons`, dashboard → Add-ons), plus a "Connected APIs" status list. Steam news, Epic free games and game-server alerts were removed in 2.0
- [x] Discord's native AutoMod for the invite, word and mention filters (per-server opt-in; works without Message Content)
- [x] Dashboard Lists page (auto-responses, tags, level rewards, scheduled announcements) and mod-log notes for every dashboard change
- [x] Cross-platform backups: daily automatic (`BACKUP_KEEP`) and `npm run backup`
- [x] Versioned releases (`v1.0.0`, `CHANGELOG.md`): images tagged `1.0.0` for pinning and rollback (from 2.0 one image; `-music` tags are aliases)

### Forward-thinking (v2+)

- [x] Optional AI-assisted triage — flag likely-toxic messages for human review (never auto-action without a human-in-the-loop toggle). Built 2026-11-02: review channel with Delete / Looks fine buttons; never acts on its own
- [x] Plugin architecture so a host can drop in a custom command/module without forking core. Built 2026-11-02: `ENABLE_PLUGINS`, `.js` files in `./plugins` (docs/PLUGINS.md)
- [x] Web dashboard (self-hosted, same box) as an alternative to slash-command config — explicitly optional, bot must be fully usable without it. Built 2026-11-01: `ENABLE_DASHBOARD`, sign-in by one-time link from `/dashboard` (see §10, §16)
- [x] Cross-server ban-list sharing for trusted server networks (opt-in, host-controlled trust list — never a shared cloud service by default). Built 2026-11-02: `/bannetwork`, servers on the same bot instance
- [ ] Cross-server announcement broadcasting for server networks (opt-in, distinct from the ban-list sharing above)
- [x] Audit-log export (CSV/JSON) for servers that need compliance records. Built 2026-11-02: `/exportcases` and dashboard downloads

Every item above should be gated so a host running only the core feels no weight from the features they haven't turned on. The module registry (`src/lib/modules.ts`, §10) is the natural starting point for the plugin architecture.

**Explicitly out of scope for now:**

- Music from arbitrary URLs or sources beyond YouTube, SoundCloud, Spotify and Deezer (2.0 widened it from YouTube only; see §16).
- Games and gimmicks (economy, trivia, LFG, tournaments, game stats): removed in 2.0 on purpose. Re-adding one should come as a plugin, not core.
- Community plugin index / full 3rd-party cog marketplace — meaningful trust/security surface (running community-submitted code); revisit only once core is stable

The plugin architecture and "no coding required" onboarding goals above are a proven pattern, not a novel risk — validated by [Red-DiscordBot](https://github.com/Cog-Creators/Red-DiscordBot), a long-running, widely used self-hosted Python/discord.py bot with a mature cog ecosystem running exactly this model at scale.

## 6. Self-Hosting Requirements

What has to exist before this counts as "actually self-hostable," not just runnable by the original author — with where each one lives:

- [x] **README quickstart under 10 steps** — README "Setup, step by step" (8 steps, written for no tech background) plus a short version for Docker users.
- [x] **In-Discord `/setup`** covers everything past the quickstart — the feature map (§10).
- [x] **`.env.example`** with every variable named and commented; only `DISCORD_TOKEN` is required (§12).
- [x] **Docker Compose as the primary path**, `./data` mounted so data survives updates and rebuilds.
- [x] **A no-Docker path that's just as short**: `npm run setup` (asks for the token) and `npm run bot`, double-click starters for Windows/macOS, pm2 and systemd files — `docs/WITHOUT-DOCKER.md`.
- [x] **Proxmox**: one command on the host creates an LXC container with the bot as a systemd service (`deploy/proxmox/create-lxc.sh`, `docs/PROXMOX.md`); `deploy/install-linux.sh` does the in-guest part on any Debian/Ubuntu. Also in the community-scripts (`ct/` + `install/`) format, as an alternative (`deploy/proxmox/community-scripts/`).
- [x] **Startup validation**: config check (zod), writable data dir, database reachable, token and intent errors explained with a `-> Fix:` line; music tools checked when music is on.
- [x] **24/7 without anyone logged in**: README opens with "Where to run it so it's always on" (Pi/home server/VPS via `install-linux.sh` as a systemd service, Docker `restart: unless-stopped`, Proxmox, Render or Railway).
- [x] **Three ways to run it, side by side at the top of the README**: online from a browser with nothing installed (`docs/ONLINE.md`, `render.yaml`), Docker, and without Docker.
- [x] **Backup guidance**: daily automatic backups (`BACKUP_KEEP`, default 7), `npm run backup` (works on Windows too), `docs/BACKUP.md`.
- [x] **Upgrade guide**: `docs/UPGRADING.md`; upgrading a populated database was tested for the latest migration.
- [x] **No mandatory external accounts**: every integration key is optional and marked so.
- [x] **Resource baseline documented**: README "Resource baseline" (60–100 MB idle) and the music costs in "Music".

## 7. Security & Privacy Guidelines

- Bot token, database credentials, and any AI/API keys stay in `.env` — never committed, `.gitignore` covers it from day one.
- Store only what moderation actually needs: message content is logged for auto-mod matches only when the host opts in, and even then should be truncatable/expirable via a retention setting. (Built: "Keep message text" in `/setup` → Auto-mod or Server logs, off by default, with a 1–365 day period. Every log message that includes text is recorded in `content_log_messages`, and the slow scheduler tick edits the text out when it expires.)
- Every mod action logged with actor, target, reason, and timestamp — this is for the host's own accountability and dispute resolution, not for us.
- Default to the least-privileged Discord intents and permissions; document exactly which ones are required vs. optional and why.
- If AI-assisted moderation ships, message content sent to an external API must be opt-in, clearly disclosed in docs, and the host must supply their own API key — never proxied through a service the project runs.
- No phone-home telemetry, analytics, or update-check pinging without an explicit, off-by-default opt-in the host can see in the config. The only network calls besides Discord and the integrations a host configures: the auto-updater (opt-in, `COMPOSE_PROFILES=autoupdate`), and, with music on (the default since 2.0), yt-dlp updating itself at start (`MUSIC_AUTO_UPDATE=false` stops it) and music lookups/streams to YouTube, SoundCloud, Spotify's embed pages and Deezer's public API, only when someone uses `/play`. Prisma's CLI update check is switched off (`CHECKPOINT_DISABLE=1`).
- One documented exception, outside the bot: the optional community-scripts installer for Proxmox (`deploy/proxmox/community-scripts/`) runs that project's engine, which asks once per host whether to send install diagnostics to them, with Yes preselected. It's an alternative for people who already use those scripts; the project's own one-liner (`create-lxc.sh`) is the recommended path and sends nothing, and `docs/PROXMOX.md` says exactly what's sent and how to answer No in advance. The bot itself never sends anything.

Web dashboard (opt-in): listens on 127.0.0.1 unless the host changes it; no passwords (one-time `/dashboard` links, 10 minutes, single use); sessions are in memory and bound to one person and one server; admin rights are re-checked against Discord on every request; CSRF token on every form; `HttpOnly`, `SameSite=Lax` cookie (`Secure` with an https `DASHBOARD_URL`); no scripts and a `default-src 'none'` Content-Security-Policy; every Discord- or member-supplied string is escaped; submitted channel and role IDs must exist on that server, and roles the bot hands out pass the same hierarchy check as in Discord.

AI triage (opt-in twice: the host sets their own `AI_TRIAGE_API_KEY`, then each server switches it on): message text from those servers goes to Anthropic's API with the host's key, never through anything the project runs; it is disclosed in `/setup`, the dashboard and `.env.example`; moderators' messages and short ones are skipped; per-server rate cap; it only posts suggestions, never acts.

Add-ons fetch URLs typed by server admins, who are not necessarily the host, so fetches refuse private, loopback, link-local and metadata addresses at connect time (including after redirects and DNS tricks), only use http(s), and stop at 2 MB / 20 s. `ADDONS_ALLOW_PRIVATE_NETWORK=true` lifts that for hosts who trust every admin. Incoming webhooks are authenticated by a secret stored only as a hash, rate-limited, and never ping anyone. Game-server watches may target private addresses on purpose (self-hosted game servers), same as `/gameserver`.

Plugins run with the bot's full access: off by default, only loaded from a folder the host controls (mounted read-only in Docker), no store or download.

Also in place: the bot never pings `@everyone`, `@here` or roles on anyone's behalf (`allowedMentions: users` client-wide); members can't moderate or hand out roles at or above their own highest role, or above the bot's; music only fetches from YouTube, SoundCloud, Spotify (embed pages) and Deezer (public API), never a typed URL to another host, so it can't be pointed at the host's network; queries are passed after `--` so they can't become yt-dlp flags; stream URLs yt-dlp returns must be https and ffmpeg is limited to `-protocol_whitelist http,https,tls,tcp,crypto,hls,httpproxy`. Role menus refuse roles with moderator-level permissions, at creation and on every click.

## 8. Contribution & Coding Standards

- One command = one file/module where practical; commands are self-contained enough that a host can delete a file to disable a feature they don't want. New commands are registered in `src/commands/index.ts`, and if they belong to a switchable module, added to that module's `commands` list in `src/lib/modules.ts` (a unit test fails if a module names a command that doesn't exist).
- Type-check or lint on every commit (TypeScript strict mode). CI runs typecheck, lint, shellcheck, tests and build on every PR (§13).
- Every PR touching a config option updates `.env.example` and the README in the same PR — docs drift is treated as a bug.
- Tests for auto-mod logic and permission gating are required; UI/embed formatting can stay manual-tested. Keep Discord-free logic in pure functions so it can be unit tested (see `src/setup/status.ts`, `src/lib/maps.ts`, `src/music/resolve.ts`).
- Commit messages and PR descriptions should note any new intent, permission, or external dependency introduced — this is what a self-hoster reads before upgrading.
- Schema changes: prefer migrations that only add (`ADD COLUMN` with a default, `CREATE TABLE`). Prisma's SQLite generator often rebuilds the whole table instead; hand-trim it, then check with `prisma migrate diff` that there's no drift (§16).

---

## 9. Current Status (2026-12-29)

- **2.0 (unreleased, on its branch):** the game, gimmick and Discord-duplicate features were deleted (§16), music became a Jockie-style player that's on by default, `/setup` got a short home screen with starting points, and role menus, warn punishments and `/embed` were added. 47 slash commands, 101 including subcommands; 22 modules, each switchable per server (AI triage is off by default). First numbered release: v1.0.0.
- **Web dashboard** (optional, off by default): the same settings as `/setup`, add-ons, lists and the case history (with export), in a browser.
- **Checks:** 217 unit tests; the end-to-end check (§15) passes 269/269 (274/274 with music on) and runs in CI on every PR. `npm audit --omit=dev`: 0 vulnerabilities.
- **Images published:** `ghcr.io/bessv2/discordbot:latest` (amd64 + arm64), public, built from `main`; versioned tags from `v*` tags. From 2.0 it includes music; `:music` is an alias.
- **Not yet verified against live Discord:** a real deployment on Render or Railway (`render.yaml` passes Render's published schema, and the image was run with only a token and an empty volume); a real Proxmox host for `create-lxc.sh` (checked with stand-in `pct`/`pveam` commands; `install-linux.sh` ran for real on Ubuntu without systemd) and for the community-scripts version (its install script was run against stand-ins for the engine's helpers; its update path ran through the real pinned engine), voice playback for music (lookups and the ffmpeg pipeline were run against live YouTube/SoundCloud/Spotify/Deezer from a datacenter IP; YouTube refused that IP, SoundCloud played), role menus and `/embed` in a real server, the dashboard behind a real reverse proxy, real AutoMod rules, real AI triage calls (CI uses a stand-in), and add-ons against live feeds. The owner confirmed a host can pull and run the published images. Everything else was exercised end to end against a simulated Discord, not a real one.
- **Owner to-dos (GitHub settings, can't be done from code):**
  - [x] Set the repo's default branch to `main`.
  - [x] Make the repo public.
  - [x] Make the `discordbot` package public.
  - [ ] Optionally delete the old `claude/claude-md-implementation-f7vd11` and `test` branches.

## 10. Architecture

```
src/
  index.ts            entry: health check → load commands/events → login; shutdown stops music children
  config.ts           every env var, validated with zod (the only place process.env is read)
  discord/            client (intents, partials, allowedMentions), command/event wiring,
                      commandSync (auto-registers slash commands), deployCommands (manual fallback)
  events/             one file per Discord event (ready, interactionCreate, messageCreate, reactions,
                      guildMemberAdd/Remove, channelCreate, voiceStateUpdate)
  commands/           one file per slash command, grouped moderation/ utility/ setup/ community/ fun/ music/
  features/           tickets, giveaways, suggestions, joinRoles (+ Verify), autoResponders, announcements,
                      tempVoice, banNetwork, aiTriage, roleMenus: the logic and buttons behind those commands
  serverlog/          events.ts (event kinds, switches, posting) and handlers.ts (one per Discord event)
  setup/              /setup: status.ts (pure status + home-screen summary), presets.ts (starting points; pure),
                      hostFacts.ts, and panels.ts (one screen per feature)
  addons/             parse.ts (feeds, webhook bodies; pure), safeFetch.ts (no private addresses), runner.ts
  plugins/            loader.ts: loads ./plugins/*.js when ENABLE_PLUGINS=true
  scripts/            backup.ts (npm run backup)
  dashboard/          optional web dashboard: fields.ts (what each page edits + pure validation), auth.ts (sign-in
                      links, sessions), render.ts (HTML), server.ts (express routes), url.ts
  lib/                shared logic: db, logger, permissions, modules (registry + on/off), caseManager,
                      modlog, moderationActions/Guard, muteActions, raidActions/Guard, appealActions,
                      warnEscalation, roleMenus, embedForm (pure), xp, starboard, reactionRoles, duration,
                      template, random, twitch/youtube clients, healthcheck
  automod/            spam, invite, wordFilter, mentionSpam, the runner, and native.ts (Discord AutoMod rule sync)
  scheduler/          one scheduler: fast tick 15s (mute expiry, giveaway draws,
                      announcements, spam-log sweep), slow tick 5min (birthdays, stream polling,
                      expiring message text in logs)
  birthdays/ streaming/ xp/   jobs and engines used by the scheduler and events
  music/              resolve.ts (pure: link classification, yt-dlp/Spotify/Deezer parsing, match ranking),
                      sources.ts (yt-dlp, SoundCloud fallback, cookies), ffmpeg.ts (args; pure),
                      player.ts (voice, queue, buttons; lazy-loaded), control.ts (checks + buttons), check.ts
prisma/               schema.prisma + migrations (applied automatically by docker-entrypoint.sh, or scripts/local.cjs without Docker)
scripts/ (repo root)  local.cjs: the no-Docker launcher (setup / start / update); local-helpers.cjs (pure, tested)
deploy/               discord-mod-bot.service (systemd); install-linux.sh (Debian/Ubuntu installer + updater);
                      proxmox/create-lxc.sh (creates the LXC and runs install-linux.sh in it);
                      proxmox/community-scripts/ct + install (the same, in the community-scripts format);
                      ecosystem.config.cjs (pm2) and start-bot.cmd / .command sit at the root
tests/                vitest unit tests; tests/e2e: end-to-end check against a simulated Discord
render.yaml           Render Blueprint behind the "Deploy to Render" button; railway.json for forks built on Railway
docs/                 BACKUP, UPGRADING, TESTING, ONLINE, WITHOUT-DOCKER, PROXMOX, PLUGINS
.github/workflows/    docker-image.yml: checks + image builds
```

**Buttons.** Feature buttons (`ticket_open`, `ticket_close:<id>`, `giveaway_enter:<id>`, `suggestion_vote:<id>:up|down`, `verify`, `music:<action>`, `rolemenu:b:<s|m>:<roleId>`; and the `rolemenu:d:<s|m>` dropdown) are routed by a small table in `interactionCreate`; each handler checks its own module switch, since buttons outlive the command that posted them. `/setup` and appeals use their own collectors/prefixes.

**How a slash command runs.** `interactionCreate` looks up the command, checks the permission gate (`lib/permissions.ts`: Administrator always passes; if a server picked roles for the command's scope — moderation/admin/utility — those roles decide; otherwise the command's native Discord permission does), then checks the module switch (`lib/modules.ts`: a switched-off module's commands reply that it's off), then runs it. Errors are caught and logged; the member sees a short apology.

**Role menus.** Stateless: a menu's roles are its own buttons' custom IDs (or dropdown option values), so nothing is stored and a deleted message leaves nothing behind. Every click re-reads the menu from the message, re-checks hierarchy and refuses roles with moderator-level permissions (`dangerousPermissions`).

**Warn punishments.** `GuildConfig.warnEscalation` is a JSON string (`""` = off) parsed by `lib/warnEscalation.ts`. After `warnMember` records a warn it counts the member's warns in the window; exactly at a threshold the bot applies timeout/kick/ban itself, with the bot as moderator, its own case and mod-log entry.

**Modules.** `src/lib/modules.ts` lists every switchable feature with its commands and how it's toggled: older features keep their own boolean column (`xpEnabled`, `welcomeEnabled`, `automodEnabled`, `antiRaidEnabled`), everything else is on unless listed in `GuildConfig.disabledModules`. Background work checks the same switch (stream polling, birthday posts, starboard, reaction roles and role menus).

**`/setup`.** Opens on a short home screen (`homeSummary` in `setup/status.ts`): the four essentials (modlog, automod, permissions, welcome) with their status, anything that needs attention, then one line per group; three group menus open every feature. Status (✅/◽/⬜/⚠️) comes from the server's settings plus host facts such as which intents are on. **Starting point** applies a preset from `setup/presets.ts` (moderation / community / everything) through `setModuleOn`, never touching AI triage, plugins or ban sharing, and keeping channels. Each feature has a panel in `setup/panels.ts` with pickers, toggles and small forms; quick start walks modlog → automod → permissions → welcome. State lives only in the message collector (15-minute life), so there's nothing to clean up after a restart.

**Command registration.** On every start, `commandSync.ts` hashes the command definitions plus the application ID and target (global, or one guild if `DISCORD_GUILD_ID` is set) and only calls Discord when the hash differs from `data/.commands-hash`.

**Web dashboard.** Off unless `ENABLE_DASHBOARD=true`; `index.ts` then imports `dashboard/server.ts` (and with it express) and listens on `DASHBOARD_HOST:DASHBOARD_PORT`. `/dashboard` makes a one-time token (in memory) and replies ephemerally with `DASHBOARD_URL/login?t=…`; opening it starts a 12-hour session for that user and server and redirects to `/`. Every other route goes through one middleware that loads the session, fetches the member from Discord and runs the same admin gate as `/setup`, and checks the CSRF token on POSTs. Pages: the feature map with on/off buttons (`setModuleOn`, the same code as `/setup`), one settings form per feature built from `PAGES` in `fields.ts`, and `/cases`. Saving validates every field first (`parseField`, pure) and writes nothing if any is wrong. No database changes: it reads and writes the same `GuildConfig` and `permission_roles` rows.

**Add-ons.** The slow tick runs `checkAddons`: each enabled add-on is checked when due (feeds 15 min, Steam 30 min, Epic 6 h, server watch 5 min), new items are posted (never the history on the first check, max 3 per check), and the outcome is stored on the row (`lastError` is what `/addons list` and the dashboard show). Webhooks arrive at `POST /hooks/:id/:secret` on the dashboard server, before the sign-in middleware.

**Discord AutoMod.** `automod/native.ts` turns a server's auto-mod settings into up to three AutoMod rules and keeps them in sync (hash-gated, so unchanged settings cost no API calls): after `/setup` and dashboard changes, and every slow tick as a backstop. The bot's own filters skip whatever Discord's rules cover, but only while those rules exist.

**Ban sharing.** `guildBanAdd` → `features/banNetwork.ts`: for each other server in the network, an alert with a "Ban here too" button (`bannet_ban:<userId>`) or an automatic `banMember` with the bot as invoker. Shared bans carry a "Shared ban from" reason and are never re-shared; each ban is shared once per network per 10 minutes.

**AI triage.** `messageCreate` → `features/aiTriage.ts`, fire-and-forget: skipped unless the host key is set, the server switched it on and has a review channel; moderators and short messages skipped; per-server rate cap. One `beta.messages.create` call with a fixed JSON schema, low effort, cached system prompt and server-side refusal fallbacks. Findings above "low" are posted with `triage_del:<channel>:<message>` / `triage_ok` buttons.

**Plugins.** `index.ts` calls `loadPlugins` before commands are loaded, so plugin commands join `commands` (and the hash in `commandSync`) and the `plugins` module's command list; `onReady` and `onMessage` hooks are called with errors caught.

**Backups.** The slow tick calls `dailyBackup` (once a day, `VACUUM INTO data/backups/bot-<time>.db`, keeping `BACKUP_KEEP`).

**Music.** `/play`, `/skip`, `/stop`, `/queue`, `/nowplaying` and `/music <sub>` dynamically import `music/player.ts` (and with it `@discordjs/voice`) on first use, only when `ENABLE_MUSIC` (default true) and the server's switch allow it. A link is classified (`classifyQuery`); YouTube/SoundCloud links and searches go through yt-dlp; Spotify (embed page `__NEXT_DATA__`) and Deezer (public API) give track lists without keys, matched to YouTube (`pickBestMatch`) when played, falling back to SoundCloud. Per server: one voice connection, a queue (max 1000), loop/volume/autoplay/24-7, and per track ffmpeg reading the stream URL yt-dlp returns (reused for an hour), or a `yt-dlp -o - | ffmpeg` pipe as fallback; output Ogg/Opus. If YouTube answers with its bot check, the track is played from SoundCloud where possible and the fix (`data/youtube-cookies.txt`, passed as `--cookies` when present) is logged at most every 30 minutes. It leaves after 5 minutes idle or when the channel has had no humans for two 30-second checks, unless 24/7 is on.

## 11. Commands

Scope is the permission gate's scope; the bracket is the Discord permission used when the server hasn't picked roles for that scope. "core" means it can't be switched off (or is controlled by its own setting, e.g. XP, welcome).

| Command                                                      | Subcommands                                                                                          | Scope (default permission)                 | Module                |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------ | --------------------- |
| `/warn` `/kick` `/ban` `/timeout` `/mute` `/unmute` `/cases` | —                                                                                                    | moderation (Moderate/Kick/Ban Members)     | core                  |
| `/userinfo` `/serverinfo`                                    | —                                                                                                    | utility                                    | core                  |
| `/setup`                                                     | —                                                                                                    | admin (Manage Server)                      | core                  |
| `/config`                                                    | view, modlog, automod, wordfilter, permissions, antiraid, channel-override, appeal-channel, birthday | admin (Manage Server)                      | core                  |
| `/lockdown`                                                  | — (state on/off)                                                                                     | admin (Manage Server)                      | core                  |
| `/xp`                                                        | set, role-reward                                                                                     | admin (Manage Server)                      | core (xpEnabled)      |
| `/rank` `/leaderboard`                                       | —                                                                                                    | utility                                    | core                  |
| `/welcome`                                                   | set, goodbye-set, test                                                                               | admin (Manage Server)                      | core (welcomeEnabled) |
| `/tag`                                                       | create, edit, delete, list, show                                                                     | utility                                    | tags                  |
| `/reactionrole`                                              | create, remove, list                                                                                 | admin (Manage Roles)                       | reactionroles         |
| `/rolemenu`                                                  | — (title, role1–10, style, pick_one, channel)                                                        | admin (Manage Roles)                       | reactionroles         |
| `/starboard`                                                 | config, disable                                                                                      | admin (Manage Server)                      | starboard             |
| `/birthday`                                                  | set, remove, today                                                                                   | utility                                    | birthdays             |
| `/streamwatch`                                               | add, remove, list                                                                                    | admin (Manage Server)                      | streams               |
| `/play` `/skip` `/stop` `/queue` `/nowplaying`               | —                                                                                                    | utility (DJ role, if set, for skip/stop)   | music                 |
| `/music`                                                     | pause, resume, loop, volume, seek, shuffle, remove, move, clear, autoplay, stay                      | utility (DJ role, if set)                  | music                 |
| `/purge`                                                     | — (amount, user, bots_only, contains)                                                                | moderation (Manage Messages)               | core                  |
| `/slowmode` `/lock` `/unlock`                                | —                                                                                                    | moderation (Manage Channels)               | core                  |
| `/unban`                                                     | —                                                                                                    | moderation (Ban Members)                   | core                  |
| `/role`                                                      | add, remove                                                                                          | moderation (Manage Roles)                  | core                  |
| `/help`                                                      | — (command)                                                                                          | utility                                    | core                  |
| `/dashboard`                                                 | —                                                                                                    | admin (Manage Server)                      | core                  |
| `/addons`                                                    | add, list, test, remove                                                                              | admin (Manage Server)                      | addons                |
| `/exportcases`                                               | — (format, user)                                                                                     | moderation (Moderate Members)              | core                  |
| `/bannetwork`                                                | create, join, mode, status, leave                                                                    | admin (Manage Server)                      | bannetwork            |
| `/ticket`                                                    | panel, close, add, remove                                                                            | utility (panel: admins; add/remove: staff) | tickets               |
| `/giveaway`                                                  | start, end, reroll, list                                                                             | moderation (Manage Server)                 | giveaways             |
| `/suggest`                                                   | — (idea)                                                                                             | utility                                    | suggestions           |
| `/suggestion`                                                | approve, deny                                                                                        | moderation (Manage Server)                 | suggestions           |
| `/autoresponder`                                             | add, remove, list                                                                                    | admin (Manage Server)                      | autoresponders        |
| `/announce`                                                  | send, list, cancel                                                                                   | admin (Manage Server)                      | announcements         |
| `/embed`                                                     | — (channel, edit)                                                                                    | admin (Manage Messages)                    | announcements         |
| `/voice`                                                     | rename, limit, lock, unlock                                                                          | utility (room owner or mods)               | tempvoice             |

Plugin commands (from `./plugins`) belong to the `plugins` module and use the scope each plugin declares. AI triage has no command: it's switched on in `/setup` (module `aitriage`, off by default).

Legacy prefix commands were removed in 2.0 (§16). Commands removed in 2.0: `/remind`, `/poll`, `/economy`, `/roll`, `/coinflip`, `/8ball`, `/quote`, `/trivia`, `/gameserver`, `/gamestats`, `/activityrole`, `/lfg`, `/tournament`, `/map`, `/jam`.

## 12. Configuration

Host-level settings live in `.env` (documented line by line in `.env.example`); everything per-server is set in Discord. Only `DISCORD_TOKEN` is required.

| Variable                                                      | Default                    | What it does                                                              |
| ------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------------- |
| `DISCORD_TOKEN`                                               | — (required)               | Bot token from the Developer Portal → Bot. Trimmed of stray whitespace.   |
| `DISCORD_CLIENT_ID`                                           | looked up from the token   | Only kept for older setups / `deploy-commands`.                           |
| `DISCORD_GUILD_ID`                                            | empty (global commands)    | Developers: register commands in one server instantly.                    |
| `DATABASE_URL`                                                | `file:../data/bot.db`      | Relative to `prisma/`, so it lands in `./data` (§16).                     |
| `ENABLE_MESSAGE_CONTENT`                                      | false                      | Privileged intent: invite/word filters, mention spam, message text.       |
| `ENABLE_GUILD_MEMBERS`                                        | false                      | Privileged intent: welcome/goodbye, anti-raid, birthday-role cleanup.     |
| `ENABLE_MUSIC`                                                | true                       | Music (`/play`…); `false` turns it off for every server.                  |
| `MUSIC_AUTO_UPDATE`                                           | true                       | With music on, update yt-dlp at each start.                               |
| `BOT_IMAGE_TAG`                                               | `latest`                   | Compose only: `latest` or a version (`music` = alias).                    |
| `COMPOSE_PROFILES`                                            | empty                      | Compose only: `autoupdate` turns on the daily updater.                    |
| `TZ`                                                          | UTC                        | Time zone for the 04:00 update check.                                     |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `YOUTUBE_API_KEY` | empty                      | Stream alerts.                                                            |
| `LOG_LEVEL`, `NODE_ENV`                                       | info, production           | Logging.                                                                  |
| `CHECKPOINT_DISABLE`                                          | 1                          | Turns off Prisma's CLI update check (already set in the image).           |
| `ENABLE_DASHBOARD`                                            | false                      | Turns on the web dashboard and `/dashboard` sign-in links.                |
| `DASHBOARD_PORT`                                              | 3000                       | Dashboard port. Compose publishes it on 127.0.0.1 only when it's set.     |
| `DASHBOARD_HOST`                                              | 127.0.0.1 (image: 0.0.0.0) | Address the dashboard listens on.                                         |
| `DASHBOARD_URL`                                               | `http://localhost:PORT`    | Public address for sign-in links (reverse proxy, tunnel, Railway).        |
| `BACKUP_KEEP`                                                 | 7                          | Daily automatic backups kept in `data/backups` (0 = off).                 |
| `ADDONS_ALLOW_PRIVATE_NETWORK`                                | false                      | Let add-on feeds reach private/local addresses.                           |
| `AI_TRIAGE_API_KEY`                                           | empty (off)                | The host's Anthropic API key; turns AI triage on for servers that opt in. |
| `AI_TRIAGE_MODEL`                                             | `claude-opus-5-5`          | Claude model for triage.                                                  |
| `AI_TRIAGE_MAX_PER_MINUTE`                                    | 20                         | Messages checked per server per minute.                                   |
| `ENABLE_PLUGINS`, `PLUGINS_DIR`                               | false, `./plugins`         | Load host plugins (docs/PLUGINS.md).                                      |

Intents: Guilds, GuildMessages, GuildMessageReactions, GuildVoiceStates and GuildModeration (bans done outside the bot, for server logs) are always on (none privileged). Two privileged ones (Message Content, Guild Members) are opt-in via the flags above; Presence is never requested (since 2.0). Invite permissions requested (explicit list, never Administrator): View Channels, Send Messages, Embed Links, Read Message History, Add Reactions, Manage Messages, Kick, Ban, Moderate Members, Manage Roles, Manage Channels, Connect, Speak, Create Private Threads, Send Messages in Threads, Manage Threads, Attach Files, Move Members. Discord's AutoMod option additionally needs the bot's role to have Manage Server in that server (not in the invite link). No new env vars were needed for the all-in-one set: everything is configured per server in `/setup`. Blank values in `.env` (`DASHBOARD_PORT=`) mean "use the default".

## 13. Deployment & Updates

- **Images.** `.github/workflows/docker-image.yml` runs typecheck, lint, tests and build, then builds one image, `ghcr.io/bessv2/discordbot`, for linux/amd64 and linux/arm64 (64-bit Raspberry Pi), tagged `latest` and `music` (an alias kept for 1.x setups), plus `X.Y.Z` / `X.Y.Z-music` from `v*` tags. Published on push to `main`, on `v*` tags and weekly (fresh Alpine/Node fixes and yt-dlp); PRs only test-build (amd64, nothing pushed). Since 2.0 the Dockerfile's `MUSIC` build arg defaults to true (ffmpeg, python3, yt-dlp's official release); `--build-arg MUSIC=false` builds a smaller image without music.
- **Compose.** `docker-compose.yml` pulls the image (`BOT_IMAGE_TAG`), mounts `./data`, `restart: unless-stopped`, mounts `./plugins` read-only, and publishes the dashboard port on 127.0.0.1 only: `127.0.0.1:${DASHBOARD_PORT:-}:${DASHBOARD_PORT:-3000}`, so with `DASHBOARD_PORT` unset Docker picks a random free port and the line can never clash with another service on 3000. The image sets `DASHBOARD_HOST=0.0.0.0` (inside the container). `docker-compose.build.yml` overrides it to build from source.
- **Releases.** A `v*` git tag (e.g. `v1.0.0`) publishes `1.0.0` (and the `1.0.0-music` alias) alongside `latest`; `CHANGELOG.md` lists what changed. Hosts pin with `BOT_IMAGE_TAG=1.0.0`.
- **Startup** (`docker-entrypoint.sh`): `prisma migrate deploy`, then `yt-dlp -U` (unless `ENABLE_MUSIC=false` or `MUSIC_AUTO_UPDATE=false`), then the bot.
- **Updates.** Manual: `docker compose pull && docker compose up -d`. Automatic (opt-in): `COMPOSE_PROFILES=autoupdate` adds `nickfedor/watchtower:1.23.2`, which only updates containers labelled `com.centurylinklabs.watchtower.enable=true` (just the bot), daily at 04:00, and cleans up old images.
- **Without Docker** (`docs/WITHOUT-DOCKER.md`). `scripts/local.cjs` does what the image and entrypoint do, with only Node 22.12+: `setup` checks Node, copies `.env.example`, asks for the token (hidden input, only on a terminal), `npm ci --include=dev`, builds, migrates; `start` (`npm run bot`) migrates, runs `yt-dlp -U` with music on, then loads `dist/index.js` in the same process so signals reach the bot's shutdown handler; `update` (`npm run update-bot`) backs up, `git pull --ff-only`, then setup. Child commands get `CHECKPOINT_DISABLE=1`. On Windows npm is run as `node npm-cli.js` (from `npm_execpath`, or the copy next to `node.exe`) rather than `npm.cmd` through a shell, which Node 24 warns about (DEP0190); only if neither exists does it fall back to the shell with one quoted command string (`npmInvocation` in `local-helpers.cjs`). Keeping it running: `ecosystem.config.cjs` (pm2, backoff and a restart cap), `deploy/discord-mod-bot.service` (systemd), or a Startup-folder shortcut to `start-bot.cmd` (Windows).
- **Proxmox / Debian / Ubuntu** (`docs/PROXMOX.md`). `deploy/proxmox/create-lxc.sh` runs on the PVE host as root: asks only for the token (everything else is a default or an env var; `NONINTERACTIVE=1` skips the token too), picks the Debian template matching the host's own Debian release, `pct create` an unprivileged container (`nesting=1`, `onboot=1`, 1 core / 1 GB / 4 GB), waits for its network, `pct push`es the token as a 600 file (never on a command line) and runs `deploy/install-linux.sh` inside. That script (also usable on its own, as root) installs Node 22 from NodeSource if needed, creates the `discordbot` system account, clones to `/opt/discord-mod-bot` as that account, writes `.env` (600), ffmpeg + its own yt-dlp in `/var/lib/discord-mod-bot/bin` (so `yt-dlp -U` works without root; default since 2.0, `MUSIC=no` skips it and sets `ENABLE_MUSIC=false`) and dashboard-on-LAN, runs `local.cjs setup --quiet` (or `update` when already built), generates the systemd unit from `deploy/discord-mod-bot.service` and starts it, then prints the first log lines (login, invite link or the fix). Re-running it is the update path. Both stop with a message on any failed step (ERR trap).
- **Proxmox, community-scripts format** (`deploy/proxmox/community-scripts/`, optional). `ct/discord-mod-bot.sh` sets `COMMUNITY_SCRIPTS_URL` to that folder in this repo and `COMMUNITY_SCRIPTS_CORE_URL` to one commit of `community-scripts/core` (bump it by hand after checking their changes), then hands over to their engine (`build.func`: menus, container creation, `update` command). Their engine derives `install/discord-mod-bot-install.sh` from `APP`; that script asks only for the token (or reads `var_discord_token`; music and dashboard come from `var_music` / `var_dashboard`), installs Node with their `setup_nodejs`, and runs `deploy/install-linux.sh` from the same repo and branch, with the token in a 600 file. `update_script` re-runs `install-linux.sh`, so all three Proxmox paths end up with the same install.
- **Online, from a browser** (`docs/ONLINE.md`). Both hosts run the published image, so nothing is built and no GitHub account or fork is needed. Render: `render.yaml` (read from `main`) makes a background worker on the smallest paid plan with a 1 GB disk at `/app/data`, and asks only for `DISCORD_TOKEN` (`sync: false`). Optional settings stay out of that file, since a Blueprint sync would reset them. Railway: image, volume and token are added by hand; `lib/healthcheck.ts` warns when `RAILWAY_VOLUME_MOUNT_PATH` doesn't cover the data folder. `lib/onlineHost.ts` detects the host from variables it sets itself, so config, token and intent errors name that host's settings page instead of `.env`. The Dockerfile must not have a `VOLUME` line: Railway refuses to build it (a unit test checks).

## 14. Data Model

SQLite through Prisma; every table is per-server and cascades when a server's config row is deleted. `guild_configs` holds every per-server setting (mod-log, auto-mod thresholds, anti-raid, mute role, appeal channel, XP, starboard, welcome, birthdays, economy, `disabledModules`, `musicDjRoleId`, server-log channel and event switches, ticket staff role and transcript channel, suggestions channel, join roles, verified role, join-to-create hub). The other tables: `permission_roles`, `cases`, `reminders`, `polls`, `mutes`, `channel_automod_overrides`, `appeals`, `tags`, `user_xp`, `level_role_rewards`, `starboard_posts`, `birthdays`, `quotes`, `reaction_roles`, `wallets`, `trivia_questions`, `stream_notifications`, `lfg_posts`, `tournaments`, `voice_activity_roles`, `map_pools`, `content_log_messages`, `tickets`, `giveaways`, `giveaway_entries`, `suggestions`, `suggestion_votes`, `auto_responders`, `temp_voice_channels`, `scheduled_messages`, `addons`, `ban_networks`, `ban_network_members`. `guild_configs` also holds `nativeAutomod` + `nativeAutomodState`, `aiTriageEnabled` + `aiTriageChannelId`, and `warnEscalation` (JSON, `""` = off). Tables and columns of features removed in 2.0 (`reminders`, `polls`, `quotes`, `wallets`, `trivia_questions`, `lfg_posts`, `tournaments`, `voice_activity_roles`, `map_pools`, the economy/prefix columns) are kept, unused, so upgrading never drops data and 1.x can run on the same database.

Migrations, in order: `init` (v1 core) → `add_v1x_and_fun_modules` → `add_prelockdown_verification_level` → `add_setup_modules_maps_music` → `add_assistant_features` → `add_addons` → `add_native_automod` → `add_ban_networks_ai_triage` → `add_warn_escalation` (each hand-trimmed to `CREATE TABLE` / `ADD COLUMN`; `prisma migrate diff` shows no drift; upgrading a populated database through the last three was tested 2026-11-02). Case numbers are per server and assigned inside a transaction so two moderators can't get the same number.

## 15. Testing & Verification

- **Unit tests** (`npm test`, 217): auto-mod detectors, permission gate, role hierarchy and role-assign checks, durations, XP curve, raid detection, module switches and registry consistency, music (link classification, yt-dlp/Spotify/Deezer parsing, match ranking, ffmpeg arguments, time and progress formatting), `/setup` status, home summary and presets, warn punishments, role menus, `/embed` form checks, purge selection, auto-responder matching, announcement repeats, ticket transcripts, server-log switches, message-text redaction, dashboard sign-in tokens and sessions, field validation, HTML escaping, feed/Epic/webhook parsing, private-address blocking, AutoMod rule building, case export (CSV formula defusing), backups, ban sharing, AI triage parsing and rate caps, and plugin validation, and the no-Docker launcher's Node-version, `.env` and npm-invocation helpers.
- **CI**: the same checks on every PR, plus test builds of both images.
- **End-to-end check** (`npm run build && npm run test:e2e`, `tests/e2e/`, runs in CI): the real bot code and a real SQLite database, with discord.js's network layer replaced by a simulated Discord that records every API call. It drives all 47 commands (plus the example plugin's), every `/setup` screen and button (including starting points and the warn-punishment form), auto-mod, XP and auto-responders via message events, warn punishments, reaction roles and role menus (buttons, "pick one" dropdown), `/embed`, music command checks, starboard, welcome, join roles and Verify, appeals, tickets (thread, transcript, close), giveaways, suggestions, server logs (deletes, edits, roles, bans, voice), join-to-create voice, the scheduler jobs, and the web dashboard over real HTTP (sign-in link used once, CSRF refusal, toggles, saving and refusing settings, role hierarchy, XSS escaping, a non-admin session ended, sign-out), add-ons (a local feed server, webhooks over HTTP), Discord AutoMod rule sync, exports and the Lists page, ban sharing, AI triage with a stand-in classifier (CI never calls the API), and plugins: 269/269 checks, 274/274 with music on (`-- --music`). The music pipeline was checked separately against live services (2026-12-29): Spotify track and album, Deezer, SoundCloud and searches resolved; SoundCloud HLS played and seeked through ffmpeg; the Spotify → SoundCloud fallback played; YouTube refused the test machine's datacenter IP, which is what the fallback and the cookies hint are for. Bugs it has found and that were fixed: `/unmute` not recording a case, module switches failing for a server with no settings row, and `/unban` trusting a stale ban cache.
- **Manual test walkthrough** for a fresh server: `docs/TESTING.md`.

## 16. Decision Log

Decisions already made, so they don't get relitigated. Newest last.

- **2026-09-22 — Stack:** Node + TypeScript + discord.js v14 + Prisma/SQLite, Docker first (§3).
- **v1 — SQLite path is `file:../data/bot.db`.** Prisma resolves relative SQLite paths against `prisma/`, so `./data/bot.db` would land in `prisma/data` and be lost on rebuild.
- **v1 — Privileged intents are opt-in env flags**, and the bot warns at startup if a server turned on a feature whose intent is off, instead of silently doing nothing.
- **v1 — The bot never pings `@everyone`/roles:** client-wide `allowedMentions: { parse: ['users'] }`, because lots of member-written text is echoed (tags, quotes, welcome templates, imported trivia).
- **v1 — Permission gate:** Administrator always passes; roles picked for a scope replace Discord's native permission for that scope; otherwise the native permission applies. Usable straight after invite.
- **2026-10-31 — Slash commands register themselves** on startup, gated by a hash, instead of a manual `deploy-commands` step (which also never worked inside the Docker image). `DISCORD_CLIENT_ID` became optional; the bot prints its own invite link.
- **2026-10-31 — Prisma's CLI update check is off** (`CHECKPOINT_DISABLE=1`): it phoned home on every boot and its banner suggested a breaking major upgrade.
- **2026-10-31 — Module switches are an opt-out list** (`disabledModules`), so a module added later is available without a migration; older features keep their own boolean.
- **2026-10-31 (superseded 2026-12-29) — Music ships as a clearly optional, clearly heavy module** (the condition the original roadmap set). `/jam` (Discord Watch Together, no audio through the bot) is the default. `/music` (yt-dlp + ffmpeg) is off unless the host sets `ENABLE_MUSIC=true` and uses the separate `music` image, so a host who never turns it on downloads none of it and loads none of its code. Hosts are told plainly that streaming YouTube through a bot is against YouTube's ToS — their call. Only YouTube links are accepted.
- **2026-10-31 — Ready-made images on GitHub's registry**, so installing and updating are downloads, not builds. Auto-update is opt-in (§7), uses the maintained Watchtower fork (the original was archived in Dec 2025), pinned to one release and label-scoped to the bot, because it gets access to Docker itself.
- **2026-10-31 — Node 22 LTS** (Node 20 end-of-life; `@discordjs/voice` 0.19 needs 22.12+). `@discordjs/voice` is an optional dependency so a failed install never breaks the bot.
- **2026-10-31 — Additive migrations:** Prisma's generated table rebuild for the latest migration was replaced with plain `ADD COLUMN`s, verified with `prisma migrate diff` and by upgrading a populated database.
- **2026-11-01 — This file was renamed from `CLAUDE.md` to `PROJECT.md`** and expanded into full project notes. A one-line `CLAUDE.md` imports it so Claude Code still loads these rules automatically.
- **2026-11-01 — Tickets are private threads, not channels:** no category or per-ticket channel permissions to manage, and they need no Server Boost. Mentioning the staff role adds staff to the thread.
- **2026-11-01 — Message-text retention edits the log message**, because the text only ever lives in Discord (the mod-log or server-log message), never in the database. Each such message is recorded with an expiry, and the slow tick replaces the text fields with "(removed after N days)".
- **2026-11-01 — "Not set up yet" is its own state** (◽) on the feature map, so a fresh server isn't covered in ⚠️ warnings for features that simply need a channel picked. ⚠️ now means "on, but something's wrong".
- **2026-11-01 — Web dashboard runs inside the bot, off by default.** No second container or service; express is only loaded when `ENABLE_DASHBOARD=true`. Server-rendered forms with no JavaScript, so there's no front-end build and nothing for a CSP to let through.
- **2026-11-01 — Dashboard sign-in is a one-time link from `/dashboard`, not Discord OAuth.** OAuth would need the host to register a redirect URL and keep a client secret, and only works on a fixed public address; a link from an ephemeral slash-command reply proves who the person is and that they're an admin, with nothing to configure. Sessions live in memory (a restart signs everyone out) and need no schema change.
- **2026-11-01 — The dashboard is local-only by default** (127.0.0.1, and compose publishes on 127.0.0.1). Remote access is the host's explicit choice: SSH tunnel, VPN, or an HTTPS reverse proxy with `DASHBOARD_URL`.
- **2026-11-01 — `latest` / `music` image tags follow `main` itself** (`github.ref == 'refs/heads/main'`), not `{{is_default_branch}}`, so they can't silently go missing when the default branch is something else.
- **2026-11-02 — Add-ons refuse private addresses at connect time**, not just by checking the URL, because admins (not the host) type the URLs and DNS can point anywhere. Opt-out (`ADDONS_ALLOW_PRIVATE_NETWORK`) is the host's call. Feeds use `fast-xml-parser` (boring and maintained) rather than hand-rolled XML parsing.
- **2026-11-02 — Discord AutoMod is opt-in per server and Manage Server isn't added to the invite.** It needs that permission, which is broad; servers that want it grant it, and the bot keeps its own filters running until Discord's rules actually exist.
- **2026-11-02 — Ban sharing stays inside one bot instance.** No federation between separately hosted bots: that would need a shared service or trust exchange, which §5 rules out by default.
- **2026-11-02 — AI triage uses Claude through the official SDK, default `claude-opus-5-5` at low effort**, with the model overridable by the host. It never acts by itself and is opt-in twice (host key + server switch).
- **2026-11-02 — Plugins are local files only, with full access**, off by default, mounted read-only. No sandbox (it would give a false sense of safety) and no store (§5).
- **2026-11-02 — Daily backups are on by default** (7 kept), because a self-hoster who never set up backups is the common case and a copy of a small SQLite file is cheap.
- **2026-11-23 — The no-Docker launcher is a dependency-free CommonJS script, not a shell script.** One file works the same on Windows, macOS and Linux (no `.sh`/`.ps1` pair to keep in step) and can run before `node_modules` exists. It runs the bot in its own process instead of spawning a child, so there's no extra Node process and Ctrl+C/pm2/systemd signals go straight to the bot. `npm start` still means `node dist/index.js`, unchanged for anyone already using it.
- **2026-12-03 — Proxmox gets an LXC container running the bot directly, not Docker.** Proxmox recommends VMs for Docker, and Docker in LXC needs `nesting`+`keyctl` and breaks on upgrades; the no-Docker path already exists, so the container stays small (1 GB, mostly for builds) and unprivileged, with the bot as a non-root account. The host script only creates the container; everything inside is `install-linux.sh`, so the same installer serves any Debian/Ubuntu VM, VPS or Pi and is the one update command.
- **2026-12-03 — The community-scripts format ships alongside, not instead.** Their engine asks a diagnostics question with Yes preselected, which doesn't meet §7's off-by-default rule, so it's an alternative for people who already use those scripts, with what's sent explained in the docs. The engine is pinned to one commit so their changes can't alter what runs, and the in-container work is still `install-linux.sh`, so there's one installer to maintain. Not submitted to their catalog (new scripts go to their DevScripts repo, which always reports telemetry).
- **2026-11-01 — `/setup` has one menu per group** (now Moderation, Community, Music & media), because a Discord menu holds at most 25 options and there are now 33 features.
- **2026-12-29 — 2.0 cuts the games, gimmicks and Discord duplicates** (owner's call): economy, trivia, dice/8ball/coinflip, quotes, game-server status and alerts, game stats (Steam/Riot), LFG, tournaments, map pools, activity roles, Steam/Epic add-ons, `/remind`, `/poll`, `/jam` and legacy prefix commands. Measured against what the most-used community bots are relied on for, they added commands and `/setup` screens without earning them, and several needed a privileged intent (Presence) or host API keys. Code deleted, not hidden; their tables stay (additive-only rule) so nothing is lost and a rollback works. New ones belong in plugins.
- **2026-12-29 — Music is a Jockie-style player, on by default, in the one image.** Overrides the 2026-10-31 decision (YouTube only, off by default, separate image) at the owner's request. Sources: YouTube, SoundCloud, Spotify and Deezer links (the last two read without keys and matched to YouTube), still never arbitrary URLs. One image because the separate one made music a `.env` edit plus a different download, the opposite of §2.8; the cost is ~100 MB more image and nothing at idle (the player code still loads on first use). ToS caveat unchanged and in the README.
- **2026-12-29 — No Lavalink, no PO-token sidecar.** Lavalink is a separate Java service (more RAM than the whole bot); a PO-token provider doesn't get past YouTube's IP blocks on datacenter hosts. Instead: SoundCloud fallback per track, and an optional `data/youtube-cookies.txt` the host can add, explained once in the log.
- **2026-12-29 — `/setup` home screen + starting points.** The 33-line feature map was the "too confusing" complaint; the home screen shows the four essentials and one line per group, and presets switch modules in bulk without touching channels or settings. AI triage, plugins and ban sharing are never switched by a preset because each needs a deliberate choice.
- **2026-12-29 — Role menus are stateless** (role IDs live in the buttons), so there's no table, no cleanup, and a menu works as long as its message exists. Roles with moderator-level permissions are refused, because a menu hands roles to anyone who clicks.
- **2026-12-29 — Warn punishments fire exactly at a threshold**, with the bot as the moderator and its own case, so the history shows what was automatic; off unless a server sets it.
- **2026-12-29 — Online hosting is one of three equal ways to run the bot, not a footnote.** Render leads because its Blueprint button is the only route that needs one form and sets up storage itself; Railway is the cheaper alternative. A worker, not a web service: nothing of the bot is public by default (so no dashboard there). No free tier is recommended: they sleep or have no storage. It's still self-hosting: the person's own account, token and database.

## 17. Known Gaps & Open Items

- **Switching `DISCORD_GUILD_ID` on or off** leaves the commands registered the other way behind, so they can show up twice.
- **No 32-bit ARM image** (older Raspberry Pi OS); 64-bit Pi OS works.
- **Postgres** needs the Prisma provider changed in `schema.prisma`, not just `DATABASE_URL`.
- **yt-dlp vs YouTube:** YouTube changes often; music relies on yt-dlp keeping up (updated at each start; the image is rebuilt weekly). On datacenter IPs (VPS, Railway) YouTube often demands sign-in: songs then come from SoundCloud where a copy exists (some major-label songs there are previews or DRM-locked), and the proper fix is the host's cookies file.
- **Music hasn't been heard in a real voice channel yet**: lookups and the ffmpeg → Opus pipeline were tested live, and the commands against the simulated Discord.
- **Server logs only know message text the bot saw arrive**, and only with Message Content on: messages from before the last restart are logged as deleted without their text, and edits to them aren't logged.
- **Ticket transcripts** include message text only with Message Content on; without it they list who wrote when, plus attachments.
- **`/voice rename`** is limited by Discord to 2 renames per room every 10 minutes.
- **Dashboard scope:** it edits each feature's settings and switches, permission roles and reads cases. Lists managed by commands (tags, reaction roles, XP role rewards, map pools, auto-responders, stream alerts, channel overrides, scheduled announcements) are still managed in Discord. Dashboard changes are written to the bot's log, not the mod-log.
- **Dashboard sessions are in memory**, so a restart signs everyone out (run `/dashboard` again).
- **Discord AutoMod** blocks are alerted to the mod-log by Discord itself but don't create cases in the bot's history.
- **Add-on webhooks** need the dashboard to be reachable by the sending app (a local game server is fine; outside apps need a tunnel or proxy).
- **AI triage** costs money per message checked (host's key) and only sees messages while Message Content is on; it's only been tested against a stand-in classifier.
- **Ban sharing** works only between servers on the same bot instance.
- **The community-scripts engine is pinned** (`COMMUNITY_SCRIPTS_CORE_URL` in `deploy/proxmox/community-scripts/ct/discord-mod-bot.sh`): someone has to check their changes and move the pin now and then, or it falls behind Proxmox releases.
- **Cross-server announcements** (the last v2 item) aren't built.

Fixed on 2026-11-02: the invite and word filters can run on Discord's AutoMod without Message Content.

Fixed on 2026-11-01: legacy `!` commands now have a `/setup` switch; message text in logs has an opt-in and enforced retention; the Muted role is applied to channels created later (and now blocks thread posting too); the end-to-end check is in the repo and in CI.

## 18. History

- **2026-09-22** — Project guidelines written (this file, originally `CLAUDE.md`).
- **PR #1 (2026-10-31)** — v1 release: core moderation, v1.x (anti-raid, mutes, appeals, channel overrides) and every Fun/Game module; a 16-issue code review fixed before release.
- **PR #3 (2026-10-31)** — Beginner step-by-step Docker guide; self-registering commands and invite link; Prisma update check off; all-in-one `/setup` feature map with per-server module switches; `/map`, `/jam`, `/music`; ready-made images with opt-in auto-update; `/unmute` case fix.
- **PR #5 (2026-11-01)** — `CLAUDE.md` → `PROJECT.md`, rewritten as full project notes.
- **2026-11-01** — All-in-one assistant (PR #6): the three known gaps fixed; moderation essentials; server logs; tickets; suggestions; giveaways; join roles and Verify; auto-responders; announcements; join-to-create voice; `/help`; `/setup` menus per group; end-to-end check committed and run in CI.
- **PR #6 (2026-11-01)** — Full Discord assistant (moderation essentials, server logs, tickets, giveaways, suggestions, join roles, auto-responders, announcements, voice rooms) and the optional web dashboard.
- **v1.0.0 (2026-11-02)** — Security updates (undici, zod 4, vitest 4); add-ons and webhooks; Discord AutoMod option; ban sharing; AI triage; case export; dashboard Lists page and mod-log notes; daily backups; plugins; versioned releases.
- **PR #8 (2026-11-23)** — Running without Docker: `npm run setup` / `npm run bot` / `npm run update-bot`, double-click starters, pm2 and systemd files, `docs/WITHOUT-DOCKER.md`.
- **2026-12-03** — Proxmox: `deploy/proxmox/create-lxc.sh` (one command on the host), `deploy/install-linux.sh` (Debian/Ubuntu installer and updater), `docs/PROXMOX.md`.
- **2026-12-03** — Proxmox in the community-scripts format (`deploy/proxmox/community-scripts/`), as an alternative; `npm run update-bot` backs up by copying when there's no token yet.
- **2026-12-03** — Proxmox installers ask only for the bot token; container size, network, music and dashboard are defaults or env vars.
- **2026-12-29** — 2.0 (unreleased): games, gimmicks and Discord duplicates removed; Jockie-style music on by default in one image; `/setup` home screen and starting points; role menus, warn punishments, `/embed`; README leads with always-on hosting; no DEP0190 warning on Windows.
- **2026-12-29** — Running online from a browser: `render.yaml` and the Deploy to Render button, `docs/ONLINE.md` (replaces `docs/RAILWAY.md`, whose build-from-GitHub steps Railway rejected), host-aware error messages, missing-storage warning, README opens with the three ways to run it.
