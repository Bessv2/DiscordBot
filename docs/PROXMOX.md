# Running the bot on Proxmox VE

The bot fits in a small LXC container on a Proxmox host: one CPU core, 1 GB of memory and 4 GB of disk, using about 60–100 MB of memory once it's running. One command, run in the Proxmox host's shell, sets the whole thing up:

- creates an **unprivileged Debian container** that starts with the host,
- installs Node.js and the bot (in `/opt/discord-mod-bot`), running as its own `discordbot` account rather than root,
- sets it up as a **systemd service**, so it restarts after a crash and after a reboot.

It uses the bot's [no-Docker setup](./WITHOUT-DOCKER.md), so there's no Docker inside the container. Want Docker anyway? See [Other ways](#other-ways) at the end.

Already use the [Proxmox VE Helper-Scripts](https://community-scripts.org) and like their menus? There's also a version in their format: see [With the community-scripts menus](#with-the-community-scripts-menus). The one-liner below is the recommended way: it's this project's own script, it runs no third-party code, and it sends nothing anywhere.

## Before you start

- **A Discord bot token.** Follow [step 3 of the README](../README.md#step-3--create-your-bot-on-discord-and-copy-its-token): create the application, click **Reset Token** and copy the token.
- **Proxmox VE 8 or 9** on an x86 (amd64) machine, with internet access.

## Step 1 — Run the installer on the Proxmox host

1. In the Proxmox web UI, click your node (e.g. **pve**) in the left tree, then **>_ Shell**.
2. Paste this and press Enter:
   ```bash
   bash -c "$(curl -fsSL https://raw.githubusercontent.com/Bessv2/DiscordBot/main/deploy/proxmox/create-lxc.sh)"
   ```
3. It asks one thing: the **bot token**. Paste it and press Enter (nothing appears while you paste). Leave it empty to add it later.

Everything else uses defaults that suit most setups:

| Setting | Default | To change it, put this in front of `bash` |
| --- | --- | --- |
| Container ID | the next free ID | `CTID=123` |
| Hostname | `discord-bot` | `HOSTNAME_CT=mybot` |
| Storage for the container's disk | `local-lvm` (or `local-zfs`) | `STORAGE=...` |
| Storage for the Debian template | `local` | `TEMPLATE_STORAGE=...` |
| Disk size | 4 GB | `DISK=8` (6–8 GB if you turn music on) |
| Memory | 1024 MB | `MEMORY=2048` (1 GB is for installing and updating; the bot itself uses far less) |
| CPU cores | 1 | `CORES=2` |
| Network | DHCP on `vmbr0` | `IP=192.168.1.50/24 GATEWAY=192.168.1.1`, `BRIDGE=vmbr1` |
| Music player | off | `MUSIC=yes` installs ffmpeg and yt-dlp for `/music` ([read this first](../README.md#music-and-watch-parties)) |
| Web dashboard on your network | off | `DASHBOARD=lan` makes it reachable at `http://<container IP>:3000` (see [Web dashboard](#web-dashboard)) |

For example, a bigger disk with music on:

```bash
DISK=8 MUSIC=yes bash -c "$(curl -fsSL https://raw.githubusercontent.com/Bessv2/DiscordBot/main/deploy/proxmox/create-lxc.sh)"
```

Music and the dashboard can also be turned on later; see [Updating](#updating).

It takes a few minutes. It downloads the Debian template if needed, creates and starts the container, then installs and builds the bot inside it. When the bot logs in, the installer shows the bot's first log lines, including **the invite link**. Then carry on with [step 6 of the README (add the bot to your server)](../README.md#step-6--add-the-bot-to-your-server).

> The installer never puts the token on a command line or in the host's logs. It's copied into the container as a file, saved in the bot's `.env` (readable only by the bot's account), and the copy is deleted.

## Everyday use

Run these in the **Proxmox host's** Shell, replacing `120` with your container's ID:

| To | Run |
| --- | --- |
| Watch the log (and find the invite link) | `pct exec 120 -- journalctl -u discord-mod-bot -f` (Ctrl+C to stop watching) |
| Change settings | `pct exec 120 -- nano /opt/discord-mod-bot/.env` |
| Restart (after changing `.env`) | `pct exec 120 -- systemctl restart discord-mod-bot` |
| Stop / start the bot | `pct exec 120 -- systemctl stop discord-mod-bot` / `start` |
| Get a shell inside the container | `pct enter 120` (`exit` to leave) |

The container has no root password, so the web UI's **Console** tab shows a login prompt you can't use. Use `pct enter 120` from the host's Shell instead, or set a password once with `pct exec 120 -- passwd`.

Turning on optional features that need a Discord switch (welcome messages, word filter, …) works the same as anywhere else: flip the switch in the Developer Portal, set the matching `ENABLE_...=true` line in `.env` (the table in the README's step 3), and restart. Everything per-server is set in Discord with `/setup`.

## Updating

From the host's Shell:

```bash
pct exec 120 -- bash /opt/discord-mod-bot/deploy/install-linux.sh
```

It backs up the database (to `data/backups/`), downloads the new version, rebuilds, upgrades the database and restarts the bot. Your `.env` and data are kept. Add `MUSIC=yes` and/or `DASHBOARD=lan` after `env` to turn those on while updating: `pct exec 120 -- env MUSIC=yes bash /opt/discord-mod-bot/deploy/install-linux.sh`. For an extra safety net, take a snapshot first (on storage that supports them, like `local-lvm` or ZFS); if the update goes wrong, roll back to it in the container's **Snapshots** tab:

```bash
pct snapshot 120 before-update
```

## Backups

Two layers, both on by default or one click away:

- **The bot's own daily backup** of its database, in `/opt/discord-mod-bot/data/backups/` inside the container (7 kept, `BACKUP_KEEP` in `.env`). See [`BACKUP.md`](./BACKUP.md).
- **Proxmox backups** of the whole container: **Datacenter → Backup → Add**, and select the container. The bot's database is a small file, so these are quick. Restoring one brings back the bot exactly as it was.

## Web dashboard

The dashboard normally only answers inside the container (127.0.0.1), which isn't much use there. Two options:

- **On your home network:** install with `DASHBOARD=lan` (or run the update command with it), or set these in `.env` and restart:
  ```
  ENABLE_DASHBOARD=true
  DASHBOARD_HOST=0.0.0.0
  DASHBOARD_URL=http://192.168.1.50:3000
  ```
  (with your container's IP). Then type `/dashboard` in Discord and open the link from any computer on your network. Give the container a fixed IP (or a DHCP reservation), because the sign-in links contain it. This is plain `http://`, so only do this on a network you trust and **don't forward the port to the internet**.
- **From anywhere:** put an HTTPS reverse proxy in front (Caddy, nginx, Nginx Proxy Manager, Cloudflare Tunnel) that forwards to `http://<container IP>:3000`, and set `DASHBOARD_URL=https://your.address`. See the README's [Web dashboard](../README.md#web-dashboard).

## Without the one-liner

**Already have a Debian or Ubuntu container or VM** (on Proxmox or anywhere)? Run the same installer inside it as root:

```bash
apt-get update && apt-get install -y git
```

```bash
git clone https://github.com/Bessv2/DiscordBot.git /opt/discord-mod-bot
```

```bash
bash /opt/discord-mod-bot/deploy/install-linux.sh
```

It asks for the token, then sets up the `discordbot` account, Node.js, the build and the service. Add `MUSIC=yes` and/or `DASHBOARD=lan` in front of `bash` for those options. Running it again later updates the bot.

**Prefer to read the script before running it?** Download it first, read it, then run it:

```bash
curl -fsSL https://raw.githubusercontent.com/Bessv2/DiscordBot/main/deploy/proxmox/create-lxc.sh -o create-lxc.sh
```

```bash
bash create-lxc.sh
```

**Scripted setups:** besides the settings in the table above, `TOKEN_FILE=/path/to/file` gives the token from a file, and `NONINTERACTIVE=1` skips the token question. The list is at the top of [`deploy/proxmox/create-lxc.sh`](../deploy/proxmox/create-lxc.sh).

## With the community-scripts menus

If you already use the community-maintained [Proxmox VE Helper-Scripts](https://community-scripts.org), this version looks and works like the ones you know: the same Default / Advanced settings menus, progress messages, and an `update` command inside the container. Paste this in the **Proxmox host's** Shell:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/Bessv2/DiscordBot/main/deploy/proxmox/community-scripts/ct/discord-mod-bot.sh)"
```

1. Pick **Default Settings** (1 core, 1 GB memory, 4 GB disk, Debian 13, DHCP) or **Advanced Settings** to change them. Choose 6–8 GB of disk if you'll turn music on.
2. Once the container is up, it asks for the **bot token** (nothing appears while you paste; leave it empty to add it later). Music and the dashboard on your network are off unless you set `var_music=yes` / `var_dashboard=lan` (below), or turn them on later as in [Updating](#updating).

The result is the same as with the one-liner above (the same installer runs inside the container), so [Everyday use](#everyday-use), [Backups](#backups) and [Web dashboard](#web-dashboard) apply unchanged.

**How it differs from the one-liner**

| | The project's one-liner | Community-scripts version |
| --- | --- | --- |
| Code that runs on your host | this project's script only | also the community-scripts engine, downloaded from their GitHub at the version this script was written against (pinned, so a change on their side can't change what it does) |
| Sends anything anywhere | no | only if you answer **Yes** to their diagnostics question (below) |
| Updating | `pct exec 120 -- bash /opt/discord-mod-bot/deploy/install-linux.sh` | the same command, or `update` inside the container |
| Listed on community-scripts.org | — | no: the script lives in this project, not in their catalog |

**The "Send Diagnostics?" question.** The first time any community script runs on a Proxmox host, their engine asks *"Send Diagnostics of LXC Installation?"* with **Yes** preselected. **Yes** sends anonymous install statistics to the community-scripts project (`telemetry.community-scripts.org`): the container's size (disk, cores, memory) and OS, the app's name and where the script came from (this repository), the Proxmox and kernel versions, the host's CPU and GPU model, how long the install took, and whether it worked; if it failed, also the error message and the command that failed. Your bot token is never part of it. **No** sends nothing. The bot itself never asks for or sends this; it's their engine's question, and your answer is saved for every community script on that host in `/usr/local/community-scripts/diagnostics`.

- To answer **No**, use the arrow keys or Tab to select **No**, then press Enter.
- To change your mind later, edit that file and set `DIAGNOSTICS=no` (or `yes`).
- To never be asked, create the file with your answer before running the script:
  ```bash
  mkdir -p /usr/local/community-scripts && echo DIAGNOSTICS=no > /usr/local/community-scripts/diagnostics
  ```

**Settings in advance.** `var_music=yes` turns on the music player, `var_dashboard=lan` the dashboard on your network, and `var_discord_token` answers the token question. Type the token at a hidden prompt so it doesn't end up in your shell history:

```bash
read -rsp 'Bot token: ' var_discord_token && export var_discord_token
```

The container settings take the usual community-scripts variables too (`var_cpu`, `var_ram`, `var_disk`, …).

**Updating.** Typing `update` inside the container (`pct enter 120`, then `update`) downloads their update helper, which first asks community-scripts.org whether this app's script is still supported (sending only its name), then runs this project's installer. The command in [Updating](#updating) does the same update without contacting anyone but GitHub.

**Two `curl: (22) ... 404` lines when it starts** are harmless: the engine looks for a title banner for this bot in its own catalog, doesn't find one, and shows a plain title instead.

## Other ways

- **Docker in a VM:** create a Debian or Ubuntu VM, install Docker in it, and follow the README's normal [Docker setup](../README.md#setup-step-by-step). This is heavier (a whole VM plus Docker) but gives you the ready-made images and Docker's auto-updates. Proxmox recommends running Docker in a VM rather than in an LXC container.
- **Docker in an LXC container** works with `nesting=1` and `keyctl=1`, but Proxmox doesn't recommend it and upgrades sometimes break it, so this guide doesn't use it.

## Removing it

```bash
pct stop 120
```

```bash
pct destroy 120 --purge
```

This deletes the container and everything in it (settings, case history, backups inside it). Keep a Proxmox backup first if you might want it back.

## Troubleshooting

| What you see | What to do |
| --- | --- |
| `'pct' wasn't found: this doesn't look like a Proxmox VE host` | You're inside a container or VM. Run the one-liner in the **host's** Shell (click the node, not a container), or use [the installer](#without-the-one-liner) inside the container. |
| `No Debian template was found` | The host can't reach Proxmox's template server. Check the host's DNS and internet, run `pveam update`, and try again. |
| `Container ... has no internet access` | The container's network isn't working: check the bridge (`vmbr0`), the IP and gateway, or your DHCP server. Remove the container (`pct destroy ID --purge`) and run the installer again. |
| `Stopped: the step on line ... failed` | Read the message just above it. If the container was already created, remove it (`pct destroy ID --purge`) and run the installer again. Inside the container, just run `install-linux.sh` again: it picks up where it stopped. |
| `Discord rejected the bot token` | Put the right token in `.env` (`pct exec ID -- nano /opt/discord-mod-bot/.env`), then `pct exec ID -- systemctl restart discord-mod-bot`. |
| `disallowed intents` | An `ENABLE_...=true` line in `.env` doesn't have its switch on in the Developer Portal. See the README's step 3 table. |
| The bot stopped restarting after a few failures | That's on purpose (it gives up after 5 failed starts in 10 minutes so the log stays readable). Fix what the log says, then `pct exec ID -- systemctl reset-failed discord-mod-bot` and `pct exec ID -- systemctl start discord-mod-bot`. |
| Installing or updating gets killed, or `npm ci` fails with `ENOSPC` | The container ran out of memory or disk. Raise it in the container's **Resources** tab (1 GB memory and 4 GB disk is enough without music) and run the update command again. |
