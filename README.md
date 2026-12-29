# Discord Moderation Bot

A self-hostable Discord bot for running a community: moderation with automatic warn punishments, auto-mod, server logs, tickets, role menus, welcome messages, levels, giveaways, and a music player for your voice channels (YouTube, Spotify, SoundCloud). No third-party dashboard, no subscription, no cloud account holding your server's data: you run it, you own the database. See [`PROJECT.md`](./PROJECT.md) for the full project guidelines this bot is built against.

**It runs 24/7 on its own.** Have a hosting company run it for you, or put it on any machine that stays switched on (a Raspberry Pi, an old laptop, a home server, or a cheap rented server): it starts by itself when that machine boots, restarts itself if it crashes, and keeps its database on that machine's disk. Nobody has to be logged in, and no window or terminal has to stay open. See [Where to run it](#where-to-run-it-so-its-always-on) first.

## Three ways to run it

It's the same bot with the same features each way. None of them needs coding.

| | 🌐 **Online** | 🐳 **Docker** | 💻 **Without Docker** |
| --- | --- | --- | --- |
| **What it is** | A hosting company runs it. You set it up in your web browser | It runs in the background on your computer or server | It runs directly on your computer or server |
| **You install** | Nothing | Docker | Node.js |
| **Commands to type** | None | A few to copy and paste | Two, or double-click a file on Windows and Mac |
| **Online 24/7** | Yes, with your computer off | While that computer is on | While that computer is on (on Windows and Mac, while its window is open, unless you [set it to run in the background](./docs/WITHOUT-DOCKER.md#keeping-it-running)) |
| **Cost** | About $5–7 a month | Free on your own computer | Free on your own computer |
| **Start here** | **[Online guide](./docs/ONLINE.md)** | **[Setup, step by step](#setup-step-by-step)**, or the [short version](#short-version-for-docker-users) | **[Guide without Docker](./docs/WITHOUT-DOCKER.md)** |

**Quickest of all:** [get a bot token](./docs/ONLINE.md#first-get-your-bot-token), then click this and paste it in:

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Bessv2/DiscordBot)

## Where to run it so it's always on

A bot is a program, so some computer has to be running it. Pick the machine first; the setup is the same few steps on all of them.

| Where | Cost | Good for | How |
| --- | --- | --- | --- |
| **A Raspberry Pi, old laptop or home server** running Linux | Free if you have one; a Pi 4/5 uses about as much power as a phone charger | **The best choice**, and the best for music: YouTube rarely blocks home internet connections | [Linux installer](./docs/WITHOUT-DOCKER.md#linux-server-or-raspberry-pi-the-one-command-installer-247): one command installs the bot as a system service |
| **A rented Linux server (VPS)** from any provider | About $4–6 a month | No hardware at home; always online | The same Linux installer, or Docker (`docker compose up -d`) |
| **Proxmox** home server | Free | You already run Proxmox | [One command creates a container](./docs/PROXMOX.md) with the bot as a service |
| **Render or Railway** (hosting services) | About $5–7 a month | No computer or server to look after; set up in a web browser | [Online guide](./docs/ONLINE.md) |
| **Your own Windows or Mac PC** with Docker Desktop | Free | Trying it out | [Setup, step by step](#setup-step-by-step). The bot is only online while the PC is on and you're signed in, so it isn't 24/7 |

On Linux (Pi, home server, VPS, Proxmox) the installer sets the bot up as a **systemd service**, and Docker's `restart: unless-stopped` does the same job for Docker installs. Either way the bot starts when the machine boots, without anyone signing in, and is restarted automatically if it ever crashes. Its database, settings and backups live in the `data` folder on that machine; the bot also makes a backup copy every day (`data/backups`, the last 7 are kept).

**Music on rented servers:** YouTube sometimes blocks servers in data centres (VPS, Render, Railway) with "Sign in to confirm you're not a bot". The bot then plays the song from SoundCloud instead where it can, and logs how to fix it properly. See [Music](#music). A home connection avoids this.

**Already running it?** To update, run `docker compose pull` and then `docker compose up -d` in the bot folder. See [Updating to a new version](#updating-to-a-new-version).

## Setup, step by step

This is the Docker way. Rather not install anything? Use the [online guide](./docs/ONLINE.md).

**What you need:**
- A computer running Windows 10/11, macOS, or Linux. The bot only runs while this computer is on. For 24/7, use a machine that stays on: see [Where to run it](#where-to-run-it-so-its-always-on).
- A Discord account with **Manage Server** permission on the server you want to add the bot to. Owning the server is enough.
- About 2 GB of free disk space.

You'll install one free program (Docker Desktop), download the bot, give it a password-like "token" from Discord, and start it. Every bot setting after that is changed inside Discord itself.

### Step 1 — Install Docker Desktop

Docker is the free program that runs the bot for you, so you don't have to install anything else.

1. Go to <https://www.docker.com/products/docker-desktop/> and download Docker Desktop for your system.
   - **Mac:** pick **Apple Silicon** if your Mac has an M1/M2/M3/M4 chip, or **Intel** otherwise. Not sure? Click the Apple menu → **About This Mac** and look at **Chip**.
   - **Linux / Raspberry Pi:** you don't need Docker Desktop. In a terminal, run `curl -fsSL https://get.docker.com | sh`, then `sudo usermod -aG docker $USER`, then log out and back in.
2. Run the installer and accept the defaults.
   - **Windows:** if it asks about **WSL 2**, leave it ticked. Restart your computer if it asks you to.
3. Open **Docker Desktop**. Accept the terms. You can click **Skip** or **Continue without signing in**, because you don't need a Docker account.
4. Wait until the bottom-left corner of Docker Desktop says **Engine running**. Leave Docker Desktop open in the background.

### Step 2 — Download the bot

1. At the top of this page, click the green **Code** button, then **Download ZIP**.
2. Unzip it:
   - **Windows:** right-click the downloaded file → **Extract All** → **Extract**.
   - **Mac:** double-click the downloaded file.
3. Move the unzipped folder somewhere easy to find, such as your Documents folder. The bot keeps its database in this folder, so don't delete it later.

Open the folder. You should see files named `docker-compose.yml`, `Dockerfile` and `.env.example`. If you only see one folder inside, open it: that inner folder is "the bot folder" for the rest of this guide.

> Know git? `git clone https://github.com/Bessv2/DiscordBot.git` works too, and makes updating easier.

### Step 3 — Create your bot on Discord and copy its token

1. Go to <https://discord.com/developers/applications> and log in with your Discord account.
2. Click **New Application** (top right). Give it a name, for example "Mod Bot". Tick the box to agree, then click **Create**.
3. Optional: on this first page you can upload an icon. It becomes the bot's profile picture.
4. In the left menu, click **Bot**.
5. Click **Reset Token**, then **Yes, do it!** Discord may ask for your password or a 2-factor code. Click **Copy** next to the long code that appears.

That code is your **bot token**. Keep this browser tab open, because you'll paste the token in the next step. **Treat it like a password.** Anyone who has it can control your bot. Discord only shows it once, but if you lose it you can click **Reset Token** again and use the new one.

> **Optional extra features.** Further down the same **Bot** page, under **Privileged Gateway Intents**, there are switches for optional features. You don't need any of them for moderation commands to work. Each one unlocks a few features:
>
> | Switch on Discord | Turns on | Line to change in `.env` (step 4) |
> | --- | --- | --- |
> | **Message Content Intent** | Invite-link filter, banned-word filter, mention-spam detection, message text in logs | `ENABLE_MESSAGE_CONTENT=true` |
> | **Server Members Intent** | Welcome/goodbye messages, join roles, anti-raid join detection | `ENABLE_GUILD_MEMBERS=true` |
>
> Leave **Presence Intent** off: the bot doesn't use it.
>
> You need to do **both**: flip the switch here and click **Save Changes**, *and* change the matching line in `.env`. If you change `.env` but forget the switch, the bot won't start, and its log will tell you which switch is missing.

### Step 4 — Give the bot its token

The bot reads its settings from a file called `.env` in the bot folder. You make it by copying the example file.

**First, open a terminal in the bot folder.** A terminal is a window where you type commands. You'll only paste a few.

- **Windows:** open the bot folder in File Explorer. Click the address bar at the top, so the folder path turns blue, type `powershell`, and press **Enter**. A blue or black window opens, already pointed at the bot folder.
- **Mac:** open the **Terminal** app (press Cmd+Space and type "Terminal"). Type `cd` followed by a space. Don't press Enter yet. Drag the bot folder from Finder into the Terminal window, then press **Enter**.
- **Linux:** right-click inside the folder → **Open in Terminal**.

**Then create `.env` and open it.** Paste the line for your system into the terminal, then press **Enter**:

| System | Paste this |
| --- | --- |
| Windows | `copy .env.example .env; notepad .env` |
| Mac | `cp .env.example .env && open -e .env` |
| Linux | `cp .env.example .env && nano .env` |

A text editor opens with the new `.env` file. Find this line near the top:

```
DISCORD_TOKEN=
```

Paste your token straight after the `=`, with no spaces and no quotes, so it looks like `DISCORD_TOKEN=MTI3NDk...`. That's the only line you have to fill in, because everything else already has a working default. If you switched on any optional features in step 3, change their lines from `false` to `true` too.

Save the file and close the editor. In Notepad or TextEdit, use **File → Save**. In nano, press Ctrl+O, Enter, then Ctrl+X.

> Edit the file named **`.env`**, not `.env.example`. The bot never reads `.env.example`, because it's only a template.

### Step 5 — Start the bot

In the same terminal window, paste this and press **Enter**:

```
docker compose up -d
```

The first time, this takes a minute or two while Docker downloads the ready-made bot. That's normal. When you get your prompt back and it says the container is **Started**, the bot is running in the background. You can close the terminal now and the bot keeps running.

> **Want updates to install themselves?** Before running the command above, open `.env` again and change `COMPOSE_PROFILES=` to `COMPOSE_PROFILES=autoupdate`. See [Updating](#updating-to-a-new-version).

### Step 6 — Add the bot to your server

The bot writes your personal invite link in its log the first time it starts.

1. In Docker Desktop, click **Containers** in the left menu, then click **discord-mod-bot**. The **Logs** tab opens.
   - In a terminal, you can see the same thing with `docker compose logs bot`.
2. Look for the line:
   ```
   The bot isn't in any server yet. Open this link in your browser to add it to one:
       https://discord.com/api/oauth2/authorize?client_id=...
   ```
   You should also see `Logged in as YourBot#1234` and `Registered 52 slash commands globally`.
3. Copy that link into your browser. Pick your server, click **Continue**, and then click **Authorize**. Leave the permissions ticked: they're the ones the bot needs.

**One more click that's easy to miss:** in Discord, open **Server Settings → Roles** and drag the bot's role (it has the bot's name) **above** the roles of the members it should be able to moderate. Discord only lets a bot kick, ban, time out or give roles to members whose highest role is *below* its own.

> Red text in the log instead? Each error comes with a line starting `-> Fix:` that says what to do. Check [Troubleshooting](#troubleshooting) below too.

### Step 7 — Set it up inside Discord

In any channel on your server, type `/setup` and pick it from the menu that pops up. Only you can see what it shows.

It opens on a short home screen:
- **Start here** lists the four things worth setting first: the mod-log channel, auto-moderation, who can moderate, and welcome messages. **🚀 Quick start** walks you through those four, one screen each.
- **Starting point** switches a whole set of features on or off in one click: *Just moderation*, *Community* (moderation plus welcome, levels, tickets, role menus, music…), or *Everything*. Your channels and settings are kept; you can change any single feature afterwards.
- **Three menus** (Moderation, Community, Music & media) open any feature to turn it on or off and pick its channels and roles.
- **Skip** is on every screen. Nothing is required, and every feature works with sensible defaults.

Changes save the moment you make them.

Prefer a web page? There's an optional [web dashboard](#web-dashboard) with the same settings, which whoever runs the bot can turn on.

`/setup` not showing up yet? The first time, Discord can take a few minutes to show a new bot's commands. Wait a few minutes, then restart Discord or press Ctrl+R (Cmd+R on Mac).

### Step 8 — You're done

Try `/warn`, `/timeout`, `/cases`, `/rolemenu` or `/play`. Type `/` in Discord to see every command, or `/help`. Change any setting later with `/config`, without touching any files.

## Keeping it running

- **The bot runs only while your computer is on and Docker Desktop is running.** Docker restarts the bot by itself if it crashes, and starts it again whenever Docker Desktop starts.
- **To have it come back after a reboot:** open Docker Desktop → **Settings** (gear icon) → **General** → tick **Start Docker Desktop when you sign in to your computer**.
- **To stop the bot:** click the ■ stop button next to **discord-mod-bot** in Docker Desktop. Click ▶ to start it again.
- **Not using Docker?** See [Keeping it running](./docs/WITHOUT-DOCKER.md#keeping-it-running) in the no-Docker guide (pm2, systemd, or the Windows Startup folder).
- **For 24/7 uptime** without leaving a PC on: see [Where to run it](#where-to-run-it-so-its-always-on). On a Linux machine the bot runs as a service that starts at boot with nobody logged in.

Your data (settings, case history, levels, and so on) lives in the `data` folder inside the bot folder. **To back it up, stop the bot and copy that `data` folder somewhere safe.** See [`docs/BACKUP.md`](./docs/BACKUP.md) for an automatic option.

## Updating to a new version

**The short answer:** open a terminal in the bot folder and run these two lines:

```
docker compose pull
docker compose up -d
```

The first line downloads the newest version of the bot, and the second restarts the bot on it. Your settings, case history and everything else in the `data` folder stay exactly as they are. Database changes and new slash commands are applied by themselves when the bot starts.

### Step by step

1. **Open a terminal in the bot folder**, the same way as in [step 4](#step-4--give-the-bot-its-token). It has to be the folder that contains `docker-compose.yml`.
2. **Back up first (recommended, takes seconds).** Copy the `data` folder somewhere safe, for example to your desktop. On Mac or Linux you can run `./scripts/backup-db.sh` instead, which saves a dated copy in `backups/`. If an update ever goes wrong, putting that folder back undoes it (see [`docs/BACKUP.md`](./docs/BACKUP.md)).
3. **Download and restart:**
   ```
   docker compose pull
   docker compose up -d
   ```
   If there's nothing new, `pull` says the image is up to date and `up -d` leaves the bot running as it was.
4. **Check it came back:** run `docker compose logs --tail 30 bot` (or open the bot's **Logs** tab in Docker Desktop) and look for `Logged in as`.

Music is included in the one image, so there's nothing extra to download. (`BOT_IMAGE_TAG=music` from older setups still works: it's the same image.)

### Or let it update itself

In `.env`, set `COMPOSE_PROFILES=autoupdate`, then run `docker compose up -d` once. From then on, the bot checks for a new version once a day at 04:00 and installs it by itself, with a quick restart. It's off unless you turn it on, because it means your computer checks GitHub daily. To turn it off again, empty that line and run `docker compose up -d`.

### Staying on one version

`latest` always means the newest release. To stay on a particular version, set `BOT_IMAGE_TAG` in `.env` to its number, e.g. `BOT_IMAGE_TAG=1.0.0` (with music: `1.0.0-music`), and run `docker compose up -d`. To go back to an earlier version after an update, do the same with the older number, and restore the backup from before the update if the release notes mention a database change. Versions and what changed are listed in [`CHANGELOG.md`](./CHANGELOG.md).

### When a release changes the bot's files

Most updates are just the image above. Occasionally a release also changes `docker-compose.yml` or adds new settings to `.env.example`, and the release notes say so. Then, before running the two lines:

- **Downloaded as a ZIP:** download the ZIP again and copy only the new `docker-compose.yml` into your bot folder, replacing the old one. **Keep your own `.env` and `data` folder.** Copy any new lines you want from the new `.env.example` into your `.env`.
- **Used git:** run `git pull` first. Your `.env` and `data` folder aren't tracked by git, so they're never touched.

**Built it from source instead of using the ready-made image?** Update with `git pull`, then `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.

More detail is in [`docs/UPGRADING.md`](./docs/UPGRADING.md). Running without Docker? See [`docs/WITHOUT-DOCKER.md`](./docs/WITHOUT-DOCKER.md#updating-to-a-new-version).

## Troubleshooting

| What you see | What to do |
| --- | --- |
| `docker` is not recognized / `command not found` | Docker Desktop isn't installed, or the terminal was opened before you installed it. Close the terminal, make sure Docker Desktop is open, and open a new terminal. |
| `Cannot connect to the Docker daemon`, or `error during connect` | Docker Desktop isn't running. Open it and wait for **Engine running**, then try again. |
| `env file ... .env not found` | You haven't made `.env` yet, or it isn't in the bot folder. Redo step 4. On Windows, make sure Notepad didn't save it as `.env.txt`. |
| `not found`, `manifest unknown`, `denied`, or `pull access denied` for `ghcr.io/bessv2/discordbot` (when starting or updating) | The ready-made image isn't published or public yet (or your `BOT_IMAGE_TAG` is misspelled). Build it yourself instead: `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`. |
| `no configuration file provided: not found` | The terminal isn't in the bot folder. Open the terminal from the folder that contains `docker-compose.yml` (step 4). |
| Log says `DISCORD_TOKEN: DISCORD_TOKEN is required` | The token line in `.env` is empty or wasn't saved. Paste the token again and save. Then run `docker compose up -d` to restart. |
| Log says `Discord rejected the bot token` | The token is wrong or was reset. Copy a fresh one from the **Bot** tab (**Reset Token**), not the "Client Secret" on the OAuth2 tab. Put it in `.env`, then run `docker compose up -d`. |
| Log says `disallowed intents` | You set an `ENABLE_...=true` line in `.env` but didn't flip the matching switch on Discord (see the table in step 3). Flip it and click **Save Changes**, or set the line back to `false`. Then run `docker compose up -d`. |
| No invite link in the log | It's only printed while the bot isn't in a server yet. Once it's in one, the log shows `Invite link (to add the bot to another server)`. |
| Slash commands don't show up | Wait a few minutes and restart Discord. Check the log says `Registered ... slash commands`. Make sure you invited the bot with the link from its log. |
| The bot says it can't kick/ban/time out someone, or `Missing Permissions` | Drag the bot's role higher in **Server Settings → Roles** (step 6). It can never act on the server owner or on anyone with a higher role. |
| A box saying `Update available 5.x -> ...` with `npm i prisma@latest` | Ignore it, and **don't** run those commands. It comes from the database tool the bot uses, and upgrading it yourself can break the bot. Current versions of this bot switch the check off. If you still see it, follow [Updating](#updating-to-a-new-version). |
| Windows: `WSL 2 installation is incomplete` / `WSL needs updating` | Right-click the Start button → **Terminal (Admin)**, run `wsl --update`, then restart your computer. |

**Applying a change to `.env`:** any time you edit `.env`, run `docker compose up -d` in the bot folder so the bot picks it up. Restarting the container from Docker Desktop does **not** re-read `.env`.

Still stuck? Open an issue with what you did and the last ~20 lines of the log. Copy them from Docker Desktop's **Logs** tab, and **remove your token first** if it appears anywhere.

## Short version (for Docker users)

1. Create an application at the [Discord Developer Portal](https://discord.com/developers/applications) → **Bot** → **Reset Token** → copy it. Optionally enable the privileged intents you want (see [Privileged intents](#privileged-intents--whats-required-vs-optional)).
2. `git clone https://github.com/Bessv2/DiscordBot.git && cd DiscordBot`
3. `cp .env.example .env` and set `DISCORD_TOKEN` (plus any `ENABLE_*` flags matching the intents you enabled).
4. `docker compose up -d` (pulls `ghcr.io/bessv2/discordbot:latest`; add `-f docker-compose.build.yml --build` to build from source instead)
5. `docker compose logs bot`, then open the invite link it prints. It requests `bot` + `applications.commands` with only the permissions the bot uses.
6. Move the bot's role above the roles it should moderate, then run `/setup` in your server.
7. To update later: `docker compose pull && docker compose up -d` (or set `COMPOSE_PROFILES=autoupdate` to do it daily). `git pull` first when a release changes `docker-compose.yml`.

Slash commands are registered automatically on startup whenever their definitions change (global by default; set `DISCORD_GUILD_ID` to register in one guild instantly). Migrations run automatically from the container entrypoint. Images are multi-arch (amd64, arm64) and rebuilt by GitHub Actions on every push to `main` and weekly; `COMPOSE_PROFILES=autoupdate` adds a pinned, label-scoped [Watchtower](https://github.com/nicholas-fedor/watchtower) that only updates this container.

### Running without Docker

Needs Node.js 22.12+. Full guide, written for beginners: [`docs/WITHOUT-DOCKER.md`](./docs/WITHOUT-DOCKER.md). The short version:

```bash
npm run setup        # checks Node, makes .env (asks for the token), installs, builds, creates the database
npm run bot          # applies pending migrations, then runs the bot (Ctrl+C stops it)
npm run update-bot   # backup, git pull, reinstall, rebuild, migrate
```

On Windows and macOS, double-clicking `start-bot.cmd` / `start-bot.command` does the same as `npm run bot` (and the setup on first run). To keep it running: `pm2 start ecosystem.config.cjs` (Mac/Linux/Pi), the systemd unit in [`deploy/discord-mod-bot.service`](./deploy/discord-mod-bot.service) (Linux), or a shortcut in the Startup folder (Windows). For music, also install `ffmpeg` and [`yt-dlp`](https://github.com/yt-dlp/yt-dlp#installation) so both are on the `PATH` (the Linux installer does this for you).

### Running it online

No computer or server of your own: see [`docs/ONLINE.md`](./docs/ONLINE.md). [`render.yaml`](./render.yaml) is what the **Deploy to Render** button uses (the ready-made image as a background worker, with a 1 GB disk at `/app/data`); Railway runs the same image with a volume you attach.

## Music

The bot joins your voice channel and plays music, like Jockie or the old music bots. It's **on by default** and needs no setup: join a voice channel and type `/play`.

| Command | What it does |
| --- | --- |
| `/play song:` | Plays a link or searches for a song name. Works with **YouTube** (videos and playlists), **Spotify** (tracks, albums, playlists), **SoundCloud**, **Deezer**, and live streams. `next:True` puts it at the front of the queue; `search_on:SoundCloud` searches there instead. |
| `/skip`, `/stop`, `/queue`, `/nowplaying` | The basics. `/skip to:5` jumps ahead. |
| `/music …` | `pause`, `resume`, `loop` (song or queue), `volume`, `seek`, `shuffle`, `remove`, `move`, `clear`, `autoplay` (keeps playing related songs when the queue runs out) and `stay` (24/7 mode: stays in the channel when nothing's playing). |

The "now playing" message has **pause, skip, stop, loop and shuffle buttons**, and a progress bar. Queues hold up to 1,000 songs.

**Who can control it:** anyone listening, unless an admin picks a **DJ role** in `/setup` → Music. Then skipping, stopping and changing the queue takes the DJ role, moderator rights, being the person who queued the song, or being alone with the bot. The bot leaves after 5 minutes with nothing playing, or when everyone else has left (unless `stay` is on).

**Spotify and Deezer** don't let bots stream their audio, so the bot reads the track list (no account or API key needed) and plays each song from YouTube, falling back to SoundCloud.

**For whoever runs the bot:**
- Everything it needs (ffmpeg and yt-dlp) is in the Docker image, and the Linux installer installs it. It costs nothing until someone plays something, then about 100–200 MB of RAM and some CPU. To turn music off for every server, set `ENABLE_MUSIC=false` in `.env`; a single server can switch it off in `/setup`.
- YouTube changes often, so the bot updates yt-dlp each time it starts (`MUSIC_AUTO_UPDATE=false` stops that).
- **If YouTube blocks your server** ("Sign in to confirm you're not a bot", common on rented servers and Railway, rare at home): the bot plays songs from SoundCloud instead where it can and logs this fix once. In a browser, sign in to YouTube with a spare Google account, export its cookies with a "cookies.txt" extension, and save the file as `data/youtube-cookies.txt` in the bot folder. The bot picks it up on the next song; no restart needed.
- Streaming YouTube audio through a bot is against YouTube's Terms of Service. That's the host's call. The bot only fetches from YouTube, SoundCloud, Spotify and Deezer, never from addresses people type in, so it can't be pointed at your own network.

## Web dashboard

An optional web page with the same settings as `/setup`: every feature's on/off switch, its channels, roles and limits, who can moderate, [add-ons](#add-ons), lists (auto-responses, tags, level rewards, scheduled announcements), and a searchable case history you can download. Every change made there is also posted to the mod-log. It's **off by default**, and everything it does can also be done in Discord.

**How sign-in works.** There are no passwords and nothing to register. A server admin types `/dashboard` in Discord and gets a private link that only they can see. It works once, within 10 minutes, and signs them in for that one server for up to 12 hours. Every page and every save checks again that they're still an admin there, so taking away someone's admin role locks them out straight away. Restarting the bot signs everyone out.

**Turning it on (Docker).** In `.env`, set:

```
ENABLE_DASHBOARD=true
DASHBOARD_PORT=3000
```

Then run `docker compose up -d`, type `/dashboard` in Discord, and open the link **on the computer running the bot**. If port 3000 is already taken, pick another number for `DASHBOARD_PORT`. Without Docker, `ENABLE_DASHBOARD=true` is enough.

**Using it from another computer.** The dashboard only answers on the bot's own computer (127.0.0.1), so it's never on the internet by accident. To use it from elsewhere, pick one:
- **SSH tunnel** (nothing to install): on your own computer, run `ssh -L 3000:localhost:3000 you@your-server`, then open the `/dashboard` link while it's connected.
- **Tailscale or a VPN** to the server, then set `DASHBOARD_URL` to the address you open it at.
- **A reverse proxy with HTTPS** (Caddy, nginx, Cloudflare Tunnel) that forwards to `127.0.0.1:3000`. Set `DASHBOARD_URL=https://your.address` so the links point there; the sign-in cookie is then also marked Secure.

Don't publish it on plain `http://` over the internet: the sign-in link and cookie would travel unencrypted.

**What it costs.** It runs inside the bot (no extra container) and adds a few MB of memory while it's on. With it off, its code isn't even loaded.

## Add-ons

Have the bot post from other places. Add them with `/addons add` in Discord or on the dashboard's **Add-ons** page; up to 25 per server, each posting in the channel you pick, with an optional role to ping.

| Type | What it posts | Needs |
| --- | --- | --- |
| RSS / Atom feed | New items from any feed: game patch notes (Steam games have one at `store.steampowered.com/feeds/news/app/<id>`), blogs, subreddits (add `.rss` to the address), YouTube uploads (`youtube.com/feeds/videos.xml?channel_id=...`) | The feed's address |
| Incoming webhook | Messages other apps send to a private address: game-server plugins, home automation, scripts. It takes the same JSON as a Discord webhook (`{"content": "..."}`), or plain text | The [web dashboard](#web-dashboard) on, and reachable by the sending app |

A new feed doesn't flood the channel with its history: only items that appear after you add it are posted, at most 3 per check. `/addons list` and the dashboard show whether each one is working, and why not if it isn't. The dashboard's **Connected APIs** list shows which optional API keys (Twitch, YouTube) the host has set.

## AI triage (optional)

An AI reads new messages and sends the ones that look harmful (harassment, hate, threats, scams, self-harm) to a review channel with **Delete message** and **Looks fine** buttons. It never deletes, warns or bans by itself: a moderator always decides.

**For the host:** set `AI_TRIAGE_API_KEY` in `.env` to your own key from [console.anthropic.com](https://console.anthropic.com) (it needs `ENABLE_MESSAGE_CONTENT=true` too), then run `docker compose up -d`. You pay Anthropic per message checked; `AI_TRIAGE_MAX_PER_MINUTE` (default 20) caps how many are checked per server per minute, and `AI_TRIAGE_MODEL` picks the Claude model (default `claude-opus-5-5`). Message text from servers that turn it on is sent to Anthropic's API.

**For a server:** `/setup` → **AI triage**: turn it on and pick a review channel (the mod-log by default). Moderators' own messages aren't checked. Tell your members if you use it.

## Resource baseline

Idle footprint on a single small guild is roughly **60-100MB RAM** and negligible CPU — comfortable on a $5/month VPS or a Raspberry Pi. No Redis, no message queue, and no separate database server required at this scale (SQLite is the default). The optional integrations (`/streamwatch`, birthdays) poll on a 5-minute timer rather than holding connections open, so turning them on doesn't change this baseline meaningfully — the cost scales with how many channels/streamers you watch, not with being enabled at all.

## Features

**Moderation**
- Warn / kick / ban / timeout / mute, each logged to a per-server, numbered case history (`/cases`). `/mute` is role-based and has no time cap, unlike Discord's 28-day timeout limit
- **Warn punishments**: automatic timeout, kick or ban when someone reaches a number of warns you pick (optionally only counting recent ones), set in `/setup` → Mod-log. Off until you set it
- Auto-mod: message-flood detection, invite-link filtering, word/phrase filter, mention-spam limits, with per-channel exemptions (`/config channel-override`)
- **Discord's own AutoMod** (optional, per server): the invite, word and mention filters run as Discord AutoMod rules the bot keeps in sync, so they block messages before anyone sees them and work without Message Content. Needs the bot to have Manage Server
- Anti-raid join-rate detection with optional auto-lockdown (`/lockdown`)
- Appeals: a DM button on every mod action opens a form, routed to a review channel with Accept/Deny
- Mod-log channel with a rich embed per action
- `/purge` (optionally one member, bots only, or messages containing some text), `/slowmode`, `/lock` / `/unlock`, `/unban`, `/role add|remove`
- **Server logs**: edited and deleted messages, joins and leaves, nickname and role changes, voice moves, channel and role changes, and bans, including ones done outside the bot. Each kind can be switched off. Message text is off by default; turn it on in `/setup` with a retention period, after which the bot edits the text out
- Role-based permission gates per command scope, on top of or instead of Discord's own permissions
- **Ban sharing** (`/bannetwork`): servers you trust that use this same bot share bans
- **AI triage** (optional, off by default): an AI sends messages that look harmful to a review channel for a moderator to decide. It never acts on its own. See [AI triage](#ai-triage-optional)
- **Case export** (`/exportcases`, or the dashboard): the case history as a spreadsheet (CSV) or JSON

**Community**
- **Role menus** (`/rolemenu`): buttons or a dropdown members click to give themselves roles (pronouns, games, ping roles), optionally "pick one". `/reactionrole` for emoji reactions
- **Welcome / goodbye** messages with your own text (`/welcome`), **join roles** and a **Verify** button that stops most spam bots
- **Support tickets** (`/ticket`): a button opens a private thread with your staff; closing saves a transcript
- **Levels** (`/rank`, `/leaderboard`, `/xp`) with role rewards
- **Suggestions** (`/suggest`) with voting, approved or denied by staff with `/suggestion`
- **Giveaways** (`/giveaway`): button entry, automatic draw, reroll
- **Auto-responders** (`/autoresponder`): answers to trigger phrases like "how do I join"
- **Announcements** (`/announce`, now, later, daily or weekly) and **`/embed`**, a form for styled messages such as your rules, editable later
- **Starboard**, **birthdays** (`/birthday`), **custom commands** (`/tag`)
- **Join-to-create voice**: joining one channel gives you your own room (`/voice rename|limit|lock`), deleted when empty

**Music & media**
- **Music** (`/play`, `/skip`, `/queue`, `/music …`): YouTube, Spotify, SoundCloud and Deezer, with buttons, loop, volume, autoplay and 24/7 mode. See [Music](#music)
- **Stream alerts** (`/streamwatch`): a post when a Twitch or YouTube channel goes live (needs the host's API keys)
- **Add-ons** (`/addons`, or the dashboard): news feeds and patch notes, and messages from other apps (webhooks). See [Add-ons](#add-ons)

**Everywhere**
- `/setup`: a short home screen with the essentials, one-click starting points, and every feature's switch, channels and roles. `/config` covers the core settings as commands
- `/help`, `/userinfo`, `/serverinfo`
- Optional [web dashboard](#web-dashboard) (`/dashboard`): the same settings and the case history in a browser, with one-time sign-in links instead of passwords
- **Plugins** (optional, for the host): your own commands as `.js` files. See [`docs/PLUGINS.md`](./docs/PLUGINS.md)
- **Daily backups** of the database, kept for a week by default, and `npm run backup` any time. See [Backups](#backups--upgrades)

Any of these can be switched off per server from `/setup`. A switched-off feature's commands say so, and its background work (stream polling, birthday posts, role menus, giveaways, announcements, server logs) stops for that server.

See [`PROJECT.md`](./PROJECT.md) for what's still on the roadmap (cross-server announcements).

## Privileged intents — what's required vs. optional

| Intent | Required for | Notes |
| --- | --- | --- |
| Guilds | Everything | Always on, not privileged |
| Guild Messages | Flood-based spam detection, XP gain | Always on, not privileged |
| Guild Message Reactions | Starboard, reaction-roles | Always on, not privileged |
| Guild Voice States | Music, join-to-create voice, voice logs | Always on, not privileged; a small cache of who is in voice |
| Guild Moderation | Logging bans and unbans done outside the bot | Always on, not privileged |
| **Message Content** (privileged) | Invite-link filter, word filter, mention-spam detection (unless the server uses Discord's AutoMod for them), AI triage, plugins that read messages, auto-responders, `/purge contains:`, message text in server logs and ticket transcripts, starboard message text | **Opt-in** via `ENABLE_MESSAGE_CONTENT=true` in `.env`. |
| **Guild Members** (privileged) | Welcome/goodbye messages, anti-raid join tracking, join roles, join/leave and nickname/role logs, birthday-role cleanup | **Opt-in** via `ENABLE_GUILD_MEMBERS=true` in `.env`. |

Every slash command, warn/kick/ban/timeout/mute, and flood-based spam detection work with both privileged intents off. The bot never asks for the third one, Presence. The bot checks this at startup and logs a clear warning if a guild has turned on a feature that needs an intent you haven't enabled, instead of silently doing nothing.


## Configuration

All secrets live in `.env` (see [`.env.example`](./.env.example) — every variable is documented there, and nothing required is left out of that file). Everything else — mod-log channel, auto-mod thresholds, permission roles, word filter list — is configured in Discord via `/setup` and `/config`, and lives in the SQLite database, not in a file you edit by hand.

### Swapping to Postgres

SQLite is the zero-setup default. To scale up:

1. Set `DATABASE_URL` in `.env` to a `postgresql://...` connection string.
2. Change the `provider` in `prisma/schema.prisma`'s `datasource` block from `sqlite` to `postgresql`.
3. Run `npm run db:migrate` against the new database.

## Backups & upgrades

- **Automatic:** once a day the bot saves a copy of its database to `data/backups/`, safely while it runs, and keeps the last 7 (`BACKUP_KEEP` in `.env`; `0` turns it off).
- **Any time:** `docker compose exec bot npm run backup` (without Docker: `npm run backup`). Works the same on Windows, Mac and Linux.
- **Restoring:** stop the bot (`docker compose down`), copy the backup you want over `data/bot.db`, start it again (`docker compose up -d`).
- [`docs/BACKUP.md`](./docs/BACKUP.md) — more on backups, including Postgres.
- [`docs/UPGRADING.md`](./docs/UPGRADING.md) — pulling a new version and running migrations without losing data.
- [`docs/WITHOUT-DOCKER.md`](./docs/WITHOUT-DOCKER.md) — running the bot with only Node.js: setup, keeping it running (pm2, systemd, Windows Startup folder), updating.
- [`docs/PROXMOX.md`](./docs/PROXMOX.md) — a Proxmox LXC container with the bot in it, from one command on the host (or, if you prefer them, in the community-scripts format); also `deploy/install-linux.sh` for any Debian/Ubuntu machine.
- [`docs/TESTING.md`](./docs/TESTING.md) — a self-contained walkthrough for a friend/tester to clone this, stand up their own bot, and try it against a throwaway server.

## Health checks & troubleshooting

On boot the bot validates the database is reachable/writable and that the token is valid before it tries to connect to Discord's gateway, and fails with a specific fix instead of a raw stack trace. Check `docker compose logs -f` first if something isn't working.

## Security & privacy

- No telemetry or analytics. The bot itself never checks for updates. The only update checks are opt-in: the auto-updater (`COMPOSE_PROFILES=autoupdate`, daily, to GitHub's image registry) and, only with music on, yt-dlp updating itself at startup (`MUSIC_AUTO_UPDATE`).
- Member message text is never kept in logs unless you turn on **Keep message text** in `/setup` (Auto-mod or Server logs). Even then it's edited out of the log after the number of days you pick (30 by default) — see [`PROJECT.md` §7](./PROJECT.md#7-security--privacy-guidelines).
- The optional web dashboard listens only on the bot's own computer unless you set up a tunnel or proxy, uses one-time sign-in links (no passwords), re-checks admin rights on every request, and serves script-free pages with a strict Content-Security-Policy. See [Web dashboard](#web-dashboard).
- **AI triage** is off unless the host sets their own `AI_TRIAGE_API_KEY` **and** a server turns it on. Message text from those servers is then sent to Anthropic's API (Claude) for classification; nothing goes through a service this project runs. It only suggests: moderators decide.
- **Add-ons** fetch only addresses server admins add, and refuse private and local addresses (the host's own network) unless the host allows it with `ADDONS_ALLOW_PRIVATE_NETWORK`.
- **Plugins** run with the bot's full access, so they're off by default and only load files the host puts in the plugins folder.
- Every moderation action is logged with actor, target, reason, and timestamp for your own accountability record — that data never leaves your database.

## Development

```bash
npm ci
npm run dev            # tsx watch — restarts on file change
npm run lint
npm run typecheck
npm test
```

To run your local code changes in Docker, build from source with `docker compose -f docker-compose.yml -f docker-compose.build.yml up -d --build`.

Set `DISCORD_GUILD_ID` in `.env` while developing so commands register instantly in that one server instead of globally. The bot re-registers on startup whenever a command definition changes; it keeps a hash in `data/.commands-hash`, so delete that file to force a re-register (or run `npm run deploy-commands:dev`).
