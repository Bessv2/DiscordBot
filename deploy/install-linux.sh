#!/usr/bin/env bash
# Installs the bot as a systemd service on Debian or Ubuntu: a Proxmox LXC
# container or VM, a VPS, or a Raspberry Pi. Running it again on an installed
# bot updates it (backup, git pull, rebuild, restart).
#
#   sudo bash deploy/install-linux.sh
#
# deploy/proxmox/create-lxc.sh runs this inside the container it creates.
# Settings, all optional (set them in the environment when running it):
#   INSTALL_DIR   where the bot goes             (default /opt/discord-mod-bot)
#   BOT_USER      system account it runs as      (default discordbot)
#   REPO_URL      git repository to install from (default this project on GitHub)
#   BOT_REF       branch or tag                  (default main)
#   TOKEN_FILE    file holding the bot token; read once, then deleted
#   MUSIC=no      skip ffmpeg + yt-dlp and turn music off (default: yes)
#   DASHBOARD=lan turn the web dashboard on and listen on this machine's
#                 network address (plain http: only on a network you trust)
#
# Without TOKEN_FILE it asks for the token when run in a terminal. It never
# prints the token, and .env is readable only by the bot's account.
set -Eeuo pipefail
# Any failed step stops the script with a message, never silently.
trap 'printf "\n[%s] Stopped: the step on line %s failed (see the messages above).\n  -> Fix: fix what it says, then run this again; it picks up where it left off.\n" "install" "$LINENO" >&2' ERR

INSTALL_DIR="${INSTALL_DIR:-/opt/discord-mod-bot}"
BOT_USER="${BOT_USER:-discordbot}"
REPO_URL="${REPO_URL:-https://github.com/Bessv2/DiscordBot.git}"
BOT_REF="${BOT_REF:-main}"
TOKEN_FILE="${TOKEN_FILE:-}"
MUSIC="${MUSIC:-yes}"
DASHBOARD="${DASHBOARD:-no}"
SERVICE=discord-mod-bot
BOT_HOME="/var/lib/$SERVICE"
BOT_BIN="$BOT_HOME/bin"
UNIT="/etc/systemd/system/$SERVICE.service"
TOKEN_RE='^[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{20,}$'

say() { printf '\n[install] %s\n' "$*"; }
fail() {
  printf '\n[install] %s\n' "$1" >&2
  if [ -n "${2:-}" ]; then printf '  -> Fix: %s\n' "$2" >&2; fi
  exit 1
}
# Commands that touch the bot's files run as its own account, never root,
# so file ownership stays right and git doesn't refuse the folder.
as_bot() { (cd "$INSTALL_DIR" && runuser -u "$BOT_USER" -- env HOME="$BOT_HOME" CHECKPOINT_DISABLE=1 "$@"); }
have_systemd() { [ -d /run/systemd/system ]; }

# Sets KEY=VALUE in the bot's .env (replacing the line, or adding it).
# Values come from this script (validated token, fixed words, an IP), never
# from free text, so they're safe inside the sed expression.
set_env() {
  local file="$INSTALL_DIR/.env"
  if grep -q "^$1=" "$file"; then
    sed -i "s|^$1=.*|$1=$2|" "$file"
  else
    printf '%s=%s\n' "$1" "$2" >>"$file"
  fi
}
env_value() { sed -n "s/^$1=//p" "$INSTALL_DIR/.env" 2>/dev/null | head -n1 | tr -d '"'"'"' \r'; }

node_ok() {
  command -v node >/dev/null 2>&1 &&
    node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)'
}

# ── Checks ────────────────────────────────────────────────────────────────
[ "$(id -u)" -eq 0 ] || fail "This needs to run as root." "Run it with sudo, or as root inside the container."
command -v apt-get >/dev/null 2>&1 || fail "This installer is for Debian or Ubuntu (it uses apt)." \
  "On other systems, follow docs/WITHOUT-DOCKER.md instead."
export DEBIAN_FRONTEND=noninteractive
# Fresh containers often have no locale set; this one always exists.
export LC_ALL=C.UTF-8

# ── System packages and Node.js ──────────────────────────────────────────
say "installing system packages (git, curl)..."
apt-get update -qq
apt-get install -y -qq ca-certificates curl git >/dev/null

if node_ok; then
  say "Node.js $(node -v) is already installed."
else
  # Debian's own nodejs package is too old (the bot needs 22.12+), so use
  # NodeSource's repository, the one nodejs.org points Debian users to.
  say "installing Node.js 22 LTS from NodeSource..."
  setup_script="$(mktemp)"
  curl -fsSL https://deb.nodesource.com/setup_22.x -o "$setup_script" ||
    fail "Couldn't download the Node.js installer." "Check this machine can reach deb.nodesource.com."
  bash "$setup_script" >/dev/null
  rm -f "$setup_script"
  apt-get install -y -qq nodejs >/dev/null
  node_ok || fail "Node.js 22.12+ didn't install correctly." "Install it by hand (see docs/WITHOUT-DOCKER.md, step 1) and run this again."
fi
NODE_BIN="$(command -v node)"

# ── Account and code ─────────────────────────────────────────────────────
if ! id -u "$BOT_USER" >/dev/null 2>&1; then
  say "creating the '$BOT_USER' account the bot runs as..."
  useradd --system --home-dir "$BOT_HOME" --create-home --shell /usr/sbin/nologin "$BOT_USER"
fi
install -d -o "$BOT_USER" -g "$BOT_USER" -m 755 "$BOT_HOME" "$BOT_BIN"

if [ -d "$INSTALL_DIR/.git" ]; then
  # Already downloaded (by this script, or a git clone by hand). Built
  # before means this run is an update; otherwise finish the first install.
  if [ -f "$INSTALL_DIR/dist/index.js" ]; then MODE=update; else MODE=install; fi
  chown -R "$BOT_USER:$BOT_USER" "$INSTALL_DIR"
else
  MODE=install
  if [ -d "$INSTALL_DIR" ] && [ -n "$(ls -A "$INSTALL_DIR")" ]; then
    fail "$INSTALL_DIR already exists and isn't a copy of the bot." "Move it out of the way, or set INSTALL_DIR to another folder."
  fi
  say "downloading the bot to $INSTALL_DIR..."
  install -d -o "$BOT_USER" -g "$BOT_USER" -m 755 "$INSTALL_DIR"
  as_bot git clone --quiet --branch "$BOT_REF" "$REPO_URL" "$INSTALL_DIR"
fi

# ── .env and the token ───────────────────────────────────────────────────
if [ ! -f "$INSTALL_DIR/.env" ]; then
  as_bot cp .env.example .env
fi
chmod 600 "$INSTALL_DIR/.env"

token=""
if [ -n "$TOKEN_FILE" ] && [ -f "$TOKEN_FILE" ]; then
  token="$(tr -d ' \r\n' <"$TOKEN_FILE")"
  rm -f "$TOKEN_FILE"
elif [ -z "$(env_value DISCORD_TOKEN)" ] && [ -t 0 ]; then
  printf '\nPaste your bot token (Discord Developer Portal -> your application -> Bot -> Reset Token).\n'
  printf 'Nothing is shown while you paste; press Enter after. Leave empty to add it later.\n'
  read -rsp 'Bot token: ' token
  printf '\n'
fi
if [ -n "$token" ]; then
  if [[ "$token" =~ $TOKEN_RE ]]; then
    set_env DISCORD_TOKEN "$token"
    say "saved the token in $INSTALL_DIR/.env"
  else
    say "that doesn't look like a bot token (it should have two dots in it), so it wasn't saved."
  fi
fi
unset token

if [ "$MUSIC" = "yes" ]; then
  say "installing music tools (ffmpeg, yt-dlp)..."
  apt-get install -y -qq ffmpeg python3 >/dev/null
  # yt-dlp's own build, in the bot's folder so the bot can keep it current
  # (it runs `yt-dlp -U` at each start) without write access anywhere else.
  if [ ! -x "$BOT_BIN/yt-dlp" ]; then
    curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o "$BOT_BIN/yt-dlp" ||
      fail "Couldn't download yt-dlp." "Check this machine can reach github.com, or run again with MUSIC=no."
    chown "$BOT_USER:$BOT_USER" "$BOT_BIN/yt-dlp"
    chmod 755 "$BOT_BIN/yt-dlp"
  fi
  set_env ENABLE_MUSIC true
else
  set_env ENABLE_MUSIC false
fi

if [ "$DASHBOARD" = "lan" ]; then
  ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  port="$(env_value DASHBOARD_PORT)"
  port="${port:-3000}"
  set_env ENABLE_DASHBOARD true
  set_env DASHBOARD_HOST 0.0.0.0
  [ -n "$ip" ] && set_env DASHBOARD_URL "http://$ip:$port"
  say "web dashboard on: http://${ip:-this-machine}:$port (give this machine a fixed IP so sign-in links keep working)"
fi

# ── Build ────────────────────────────────────────────────────────────────
if [ "$MODE" = "update" ]; then
  if have_systemd; then systemctl stop "$SERVICE" 2>/dev/null || true; fi
  say "updating (backup, git pull, rebuild)..."
  as_bot "$NODE_BIN" scripts/local.cjs update </dev/null
else
  say "installing and building (a few minutes on small machines)..."
  as_bot "$NODE_BIN" scripts/local.cjs setup --quiet </dev/null
fi

# ── systemd service ──────────────────────────────────────────────────────
if ! have_systemd; then
  say "systemd isn't running here, so no service was set up. Start the bot with:"
  printf '  cd %s && runuser -u %s -- node scripts/local.cjs start\n' "$INSTALL_DIR" "$BOT_USER"
  exit 0
fi

# The unit is generated from deploy/discord-mod-bot.service, so the hand
# install and this one never drift apart. PATH puts the bot's own yt-dlp first.
{
  printf '# Generated by deploy/install-linux.sh. Re-running the installer rewrites it.\n'
  sed -e '/^# 1\./,/^# 3\./d' \
    -e "s|^User=CHANGE_ME|User=$BOT_USER|" \
    -e "s|^WorkingDirectory=CHANGE_ME|WorkingDirectory=$INSTALL_DIR|" \
    -e "s|^ExecStart=CHANGE_ME/node|ExecStart=$NODE_BIN|" \
    -e "s|^Type=simple|Type=simple\nEnvironment=PATH=$BOT_BIN:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin|" \
    "$INSTALL_DIR/deploy/discord-mod-bot.service"
} >"$UNIT"
grep -q CHANGE_ME "$UNIT" && fail "Couldn't fill in $UNIT." "Edit it by hand (see docs/WITHOUT-DOCKER.md, option C)."
systemctl daemon-reload
systemctl enable --quiet "$SERVICE"

if [ -z "$(env_value DISCORD_TOKEN)" ]; then
  say "Installed, but not started: there's no bot token yet. Add it, then start the bot:"
  printf '  nano %s/.env        (fill in DISCORD_TOKEN=...)\n' "$INSTALL_DIR"
  printf '  systemctl start %s\n' "$SERVICE"
  exit 0
fi

since="$(date '+%Y-%m-%d %H:%M:%S')"
systemctl reset-failed "$SERVICE" 2>/dev/null || true
systemctl restart "$SERVICE"
say "started. Waiting for the bot to log in..."
# Show the lines a host needs (logged in, invite link, or what to fix),
# rather than leaving them to dig through the log.
for _ in $(seq 1 45); do
  log="$(journalctl -u "$SERVICE" --since "$since" --no-pager -o cat 2>/dev/null || true)"
  if grep -qE 'Logged in as|-> Fix:|Fatal startup error' <<<"$log"; then
    sleep 3
    journalctl -u "$SERVICE" --since "$since" --no-pager -o cat |
      grep -E -A1 'Logged in as|Invite link|isn.t in any server|-> Fix:|ERROR' | head -n 20 || true
    break
  fi
  sleep 2
done

cat <<EOF

[install] Done. The bot runs as a service and starts by itself after a reboot.
  Log (and the invite link):   journalctl -u $SERVICE -f
  Restart after editing .env:  systemctl restart $SERVICE
  Settings:                    $INSTALL_DIR/.env
  Update to a new version:     run this installer again
EOF
