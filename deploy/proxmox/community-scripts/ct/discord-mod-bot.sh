#!/usr/bin/env bash
# The engine sources files at run time and reads the var_* settings below.
# shellcheck disable=SC1090,SC2034
# Where this script's install/ part comes from (our repo, not community-scripts')
# and which version of the community-scripts engine it runs on. The engine is
# pinned to one commit so a change upstream can't change what this does; both
# can be overridden from the environment (e.g. to test a fork or a branch).
COMMUNITY_SCRIPTS_URL="${COMMUNITY_SCRIPTS_URL:-https://raw.githubusercontent.com/Bessv2/DiscordBot/main/deploy/proxmox/community-scripts}"
COMMUNITY_SCRIPTS_CORE_URL="${COMMUNITY_SCRIPTS_CORE_URL:-https://raw.githubusercontent.com/community-scripts/core/62822fd906a53deb070077e81ef902f8b4ecdc02}"
export COMMUNITY_SCRIPTS_URL COMMUNITY_SCRIPTS_CORE_URL
_cs_boot="${COMMUNITY_SCRIPTS_CORE_DIR:-$(dirname "${BASH_SOURCE[0]}")/../../core}/core/build.func"
source "$_cs_boot" 2>/dev/null || source <(curl -fsSL "${COMMUNITY_SCRIPTS_CORE_URL}/core/build.func")
# Discord moderation bot, in the community-scripts (tteck-style) format.
# License: MIT | Source: https://github.com/Bessv2/DiscordBot
#
# The project's own one-liner (deploy/proxmox/create-lxc.sh) is the default way
# to install on Proxmox: it uses no third-party code and sends nothing anywhere.
# This script is the alternative for people who prefer the community-scripts
# menus. Their engine asks once per host whether to "Send Diagnostics", with Yes
# preselected; answering No is remembered. See docs/PROXMOX.md.
#
# Optional answers in advance (otherwise the install asks):
#   var_discord_token  bot token
#   var_music          no = skip ffmpeg + yt-dlp and turn music off (default yes)
#   var_dashboard      lan = web dashboard reachable on your network

APP="Discord-Mod-Bot"
var_tags="${var_tags:-discord;bot;moderation}"
var_cpu="${var_cpu:-1}"
var_ram="${var_ram:-1024}" # for installs and updates (npm, TypeScript); the bot itself uses ~100 MB
var_disk="${var_disk:-6}"  # room for the music tools; 4 is enough with var_music=no
var_os="${var_os:-debian}"
var_version="${var_version:-13}"
var_arm64="${var_arm64:-no}" # Proxmox on ARM is unofficial and untried with this bot
var_unprivileged="${var_unprivileged:-1}"

header_info "$APP"
variables
color
catch_errors

# Runs inside the container when `update` is typed there. The project's own
# installer is the update: backup, git pull, rebuild, migrate, restart.
function update_script() {
  header_info
  check_container_storage
  check_container_resources

  if [[ ! -f /opt/discord-mod-bot/deploy/install-linux.sh ]]; then
    msg_error "No ${APP} Installation Found!"
    exit
  fi

  msg_info "Updating ${APP} (backup, download, rebuild, restart)"
  $STD bash /opt/discord-mod-bot/deploy/install-linux.sh </dev/null
  msg_ok "Updated successfully!"
  exit
}

start
build_container
description

msg_ok "Completed successfully!\n"
echo -e "${CREATING}${GN}${APP} setup has been successfully initialized!${CL}"
echo -e "${INFO}${YW}Watch the log and find the bot's invite link with:${CL}"
echo -e "${TAB}${BGN}pct exec ${CTID} -- journalctl -u discord-mod-bot -f${CL}"
echo -e "${INFO}${YW}Settings (token, optional features):${CL}"
echo -e "${TAB}${BGN}pct exec ${CTID} -- nano /opt/discord-mod-bot/.env${CL}"
