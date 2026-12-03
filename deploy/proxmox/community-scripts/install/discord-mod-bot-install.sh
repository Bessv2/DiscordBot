#!/usr/bin/env bash
# Runs inside the new container (started by ../ct/discord-mod-bot.sh through
# the community-scripts engine). License: MIT | Source: https://github.com/Bessv2/DiscordBot
#
# The real work is the project's own Debian/Ubuntu installer,
# deploy/install-linux.sh, so this install, the project's one-liner and a hand
# install all end up identical: the bot in /opt/discord-mod-bot, running as the
# `discordbot` account, as the discord-mod-bot systemd service.

# shellcheck disable=SC1091
source /dev/stdin <<<"$FUNCTIONS_FILE_PATH"
color
verb_ip6
catch_errors
setting_up_container
network_check
update_os

# The installer is fetched from the same repo and branch this script came from
# (COMMUNITY_SCRIPTS_URL = https://raw.githubusercontent.com/<owner>/<repo>/<ref>/deploy/proxmox/community-scripts),
# so a fork or a test branch installs its own code.
RAW_BASE="${COMMUNITY_SCRIPTS_URL%/deploy/proxmox/community-scripts}"
REPO_URL="https://github.com/Bessv2/DiscordBot.git"
BOT_REF="main"
if [[ "$RAW_BASE" =~ ^https://raw\.githubusercontent\.com/([^/]+)/([^/]+)/([^/]+)$ ]]; then
  REPO_URL="https://github.com/${BASH_REMATCH[1]}/${BASH_REMATCH[2]}.git"
  BOT_REF="${BASH_REMATCH[3]}"
else
  RAW_BASE="https://raw.githubusercontent.com/Bessv2/DiscordBot/main"
fi

# Questions first (each one can be answered in advance with its var_* setting),
# so nothing interrupts the progress messages later.
token="${var_discord_token:-}"
if [[ -z "$token" ]]; then
  echo -e "${TAB3}Paste your bot token (Discord Developer Portal -> your application -> Bot -> Reset Token)."
  read -rsp "${TAB3}Nothing is shown while you paste; press Enter after. Leave empty to add it later: " token || true
  echo
fi
music="${var_music:-}"
[[ -n "$music" ]] || read -r -p "${TAB3}Install the music player for /music (ffmpeg + yt-dlp)? <y/N> " music || true
dashboard="${var_dashboard:-}"
[[ -n "$dashboard" ]] || read -r -p "${TAB3}Make the web dashboard reachable on your network (plain http)? <y/N> " dashboard || true

MUSIC=no
[[ "${music,,}" =~ ^(y|yes|true)$ ]] && MUSIC=yes
DASHBOARD=no
[[ "${dashboard,,}" =~ ^(y|yes|lan|true)$ ]] && DASHBOARD=lan

# The token goes to the installer as a file readable only by root (it reads it
# once, then deletes it), never on a command line or in the install log.
TOKEN_FILE=""
if [[ -n "$token" ]]; then
  TOKEN_FILE="$(umask 077 && mktemp /root/.discord-token.XXXXXX)"
  printf '%s\n' "$token" >"$TOKEN_FILE"
fi
unset token var_discord_token

NODE_VERSION="22" setup_nodejs

msg_info "Installing Discord-Mod-Bot (a few minutes: download, npm install, build)"
curl -fsSL "${RAW_BASE}/deploy/install-linux.sh" -o /root/install-linux.sh
$STD env REPO_URL="$REPO_URL" BOT_REF="$BOT_REF" TOKEN_FILE="$TOKEN_FILE" MUSIC="$MUSIC" DASHBOARD="$DASHBOARD" \
  bash /root/install-linux.sh </dev/null
rm -f /root/install-linux.sh
msg_ok "Installed Discord-Mod-Bot"

if ! grep -qE '^DISCORD_TOKEN=.+' /opt/discord-mod-bot/.env; then
  msg_warn "No bot token yet: add it with  nano /opt/discord-mod-bot/.env  then  systemctl start discord-mod-bot"
elif systemctl is-active -q discord-mod-bot; then
  msg_ok "Bot started (log and invite link: journalctl -u discord-mod-bot -f)"
fi

motd_ssh
customize
cleanup_lxc
