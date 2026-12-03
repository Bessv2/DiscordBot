#!/usr/bin/env bash
# Creates a small Debian LXC container on a Proxmox VE host and installs the
# bot in it as a systemd service. Run it in the Proxmox host's shell as root
# (web UI → your node → Shell):
#
#   bash -c "$(curl -fsSL https://raw.githubusercontent.com/Bessv2/DiscordBot/main/deploy/proxmox/create-lxc.sh)"
#
# or, from a copy of the repository on the host: bash deploy/proxmox/create-lxc.sh
#
# The only question is the bot token (Enter skips it; add it later). Everything
# else uses a sensible default, or one of these if set in the environment:
#   CTID (next free)  HOSTNAME_CT (discord-bot)  STORAGE (local-lvm/local-zfs)
#   TEMPLATE_STORAGE (local)  DISK (4)  MEMORY (1024)  CORES (1)
#   BRIDGE (vmbr0)  IP (dhcp, or e.g. 192.168.1.50/24 with GATEWAY)
#   MUSIC=yes  DASHBOARD=lan  TOKEN_FILE=/path/to/token  BOT_REF  REPO_URL
#   TEMPLATE (a name from `pveam available`; default: Debian matching the host)
# NONINTERACTIVE=1 skips the token question too.
#
# What it creates: an unprivileged container (Debian, 1 core, 1 GB RAM,
# 4 GB disk by default), started at boot, with the bot in /opt/discord-mod-bot
# running as its own account. Nothing on the host changes besides the container
# and the downloaded Debian template.
set -Eeuo pipefail
# Any failed step stops the script with a message, never silently.
trap 'printf "\n[%s] Stopped: the step on line %s failed (see the messages above).\n  -> Fix: fix what it says. If the container was already created, remove it first (pct destroy ID --purge), then run this again.\n" "proxmox" "$LINENO" >&2' ERR

REPO_URL="${REPO_URL:-https://github.com/Bessv2/DiscordBot.git}"
BOT_REF="${BOT_REF:-main}"
RAW_URL="${RAW_URL:-https://raw.githubusercontent.com/Bessv2/DiscordBot/$BOT_REF}"
NONINTERACTIVE="${NONINTERACTIVE:-}"
TOKEN_RE='^[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{20,}$'

say() { printf '\n[proxmox] %s\n' "$*"; }
fail() {
  printf '\n[proxmox] %s\n' "$1" >&2
  if [ -n "${2:-}" ]; then printf '  -> Fix: %s\n' "$2" >&2; fi
  exit 1
}
first_storage() { pvesm status -content "$1" 2>/dev/null | awk 'NR>1 && $3=="active" {print $1}'; }

# ── Checks ────────────────────────────────────────────────────────────────
[ "$(id -u)" -eq 0 ] || fail "This needs to run as root on the Proxmox host." "Open the host's Shell in the Proxmox web UI (it logs in as root) and run it there."
for cmd in pct pveam pvesh pvesm; do
  command -v "$cmd" >/dev/null 2>&1 || fail "'$cmd' wasn't found: this doesn't look like a Proxmox VE host." \
    "Run this in the Shell of the Proxmox host itself, not inside a container or VM. (Inside an existing Debian/Ubuntu container or VM, use deploy/install-linux.sh instead.)"
done

# ── Settings (defaults, or from the environment) ─────────────────────────
CTID="${CTID:-$(pvesh get /cluster/nextid)}"
HOSTNAME_CT="${HOSTNAME_CT:-discord-bot}"
# local-lvm on a default install, local-zfs on ZFS; otherwise the first
# storage that can hold containers.
STORAGE="${STORAGE:-$(first_storage rootdir | grep -m1 -E '^local-(lvm|zfs)$' || first_storage rootdir | head -n1 || true)}"
[ -n "$STORAGE" ] || fail "No storage that can hold containers was found." "In Datacenter → Storage, allow 'Container' content on a storage."
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-$(first_storage vztmpl | grep -m1 -x local || first_storage vztmpl | head -n1 || true)}"
[ -n "$TEMPLATE_STORAGE" ] || fail "No storage that can hold container templates was found." "In Datacenter → Storage, allow 'Container template' content on a storage (usually 'local')."
DISK="${DISK:-4}"
MEMORY="${MEMORY:-1024}" # room for installing and updating; the bot itself uses ~100 MB
CORES="${CORES:-1}"
BRIDGE="${BRIDGE:-vmbr0}"
IP="${IP:-dhcp}"
MUSIC="${MUSIC:-no}"
DASHBOARD="${DASHBOARD:-no}"

[[ "$CTID" =~ ^[0-9]+$ ]] || fail "CTID must be a number."
if pct status "$CTID" >/dev/null 2>&1; then fail "Container $CTID already exists." "Pick another ID: CTID=123 in front of the command."; fi
[[ "$DISK" =~ ^[0-9]+$ && "$MEMORY" =~ ^[0-9]+$ && "$CORES" =~ ^[0-9]+$ ]] || fail "DISK, MEMORY and CORES must be whole numbers."
[[ "$MUSIC" =~ ^(yes|no)$ ]] || fail "MUSIC must be 'yes' or 'no'."
[[ "$DASHBOARD" =~ ^(lan|no)$ ]] || fail "DASHBOARD must be 'lan' or 'no'."
if [ "$IP" != "dhcp" ] && [ -z "${GATEWAY:-}" ]; then
  fail "A fixed IP needs a gateway too." "Add GATEWAY=192.168.1.1 (your router's address) in front of the command, or leave IP out to use DHCP."
fi

say "Creating container $CTID ($HOSTNAME_CT): $CORES core(s), $MEMORY MB memory, $DISK GB disk on $STORAGE, network $IP on $BRIDGE."

# ── Token ─────────────────────────────────────────────────────────────────
# Kept in a root-only temp file and copied into the container as a file, so
# it never appears on a command line (visible in the host's process list).
token_tmp="$(umask 077 && mktemp)"
trap 'rm -f "$token_tmp"' EXIT
if [ -n "${TOKEN_FILE:-}" ]; then
  [ -f "$TOKEN_FILE" ] || fail "TOKEN_FILE $TOKEN_FILE doesn't exist."
  tr -d ' \r\n' <"$TOKEN_FILE" >"$token_tmp"
elif [ -z "$NONINTERACTIVE" ] && [ -t 0 ]; then
  printf '\nPaste your bot token (Discord Developer Portal -> your application -> Bot -> Reset Token).\n'
  printf 'Nothing is shown while you paste; press Enter after. Leave empty to add it later.\n'
  read -rsp 'Bot token: ' token
  printf '\n'
  printf '%s' "$token" >"$token_tmp"
  unset token
fi
if [ -s "$token_tmp" ] && ! grep -qE "$TOKEN_RE" "$token_tmp"; then
  fail "That doesn't look like a bot token (it should have two dots in it)." \
    "Copy it again from the Bot tab (Reset Token), not the Client Secret from the OAuth2 tab, and run this again."
fi

# ── Template ──────────────────────────────────────────────────────────────
say "finding the newest Debian container template..."
pveam update >/dev/null || say "couldn't refresh the template list; using what's known already"
# The Debian release the host itself runs (Proxmox 8 = 12, Proxmox 9 = 13) is
# the newest one its container tools are sure to support; TEMPLATE overrides.
debian_templates="$(pveam available --section system | awk '{print $2}' |
  grep -E '^debian-[0-9]+-standard_.*_amd64\.tar\.(zst|xz|gz)$' | sort -V || true)"
host_debian="$(cut -d. -f1 /etc/debian_version 2>/dev/null || true)"
if [ -z "${TEMPLATE:-}" ] && [ -n "$host_debian" ]; then
  TEMPLATE="$(grep "^debian-$host_debian-standard_" <<<"$debian_templates" | tail -n1 || true)"
fi
[ -n "${TEMPLATE:-}" ] || TEMPLATE="$(tail -n1 <<<"$debian_templates")"
[ -n "$TEMPLATE" ] || fail "No Debian template was found." "Check the host can reach download.proxmox.com, then run 'pveam update'."
if ! pveam list "$TEMPLATE_STORAGE" | grep -qF "$TEMPLATE"; then
  say "downloading $TEMPLATE..."
  pveam download "$TEMPLATE_STORAGE" "$TEMPLATE" >/dev/null
fi

# ── Container ─────────────────────────────────────────────────────────────
net="name=eth0,bridge=$BRIDGE,ip=$IP"
if [ "$IP" != "dhcp" ] && [ -n "${GATEWAY:-}" ]; then net="$net,gw=$GATEWAY"; fi

say "creating container $CTID ($HOSTNAME_CT)..."
# Unprivileged: root inside the container is a normal user on the host.
# nesting=1: current Debian's systemd needs it to run its services properly.
pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" \
  --hostname "$HOSTNAME_CT" \
  --cores "$CORES" --memory "$MEMORY" --swap 512 \
  --rootfs "$STORAGE:$DISK" \
  --net0 "$net" \
  --unprivileged 1 --features nesting=1 \
  --onboot 1 --ostype debian \
  --description "Discord moderation bot (self-hosted). Bot folder: /opt/discord-mod-bot. Log: journalctl -u discord-mod-bot -f" \
  >/dev/null
pct start "$CTID"

say "waiting for the container's network..."
for _ in $(seq 1 60); do
  if pct exec "$CTID" -- getent hosts deb.debian.org >/dev/null 2>&1; then break; fi
  sleep 2
done
pct exec "$CTID" -- getent hosts deb.debian.org >/dev/null 2>&1 ||
  fail "Container $CTID has no internet access." "Check the bridge ($BRIDGE) and IP settings, or your DHCP server. Then remove it (pct destroy $CTID --purge) and run this again."

# ── Install the bot inside ───────────────────────────────────────────────
# From a copy of the repository: use its installer. Run through curl: fetch it.
here="$(dirname "${BASH_SOURCE[0]:-.}")"
if [ -f "$here/../install-linux.sh" ]; then
  pct push "$CTID" "$here/../install-linux.sh" /root/install-linux.sh
else
  pct exec "$CTID" -- env LC_ALL=C.UTF-8 DEBIAN_FRONTEND=noninteractive \
    bash -c 'apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null'
  pct exec "$CTID" -- curl -fsSL "$RAW_URL/deploy/install-linux.sh" -o /root/install-linux.sh
fi
token_arg=""
if [ -s "$token_tmp" ]; then
  pct push "$CTID" "$token_tmp" /root/.discord-token --perms 600
  token_arg="TOKEN_FILE=/root/.discord-token"
fi

say "installing the bot inside the container (a few minutes)..."
pct exec "$CTID" -- env ${token_arg:+"$token_arg"} MUSIC="$MUSIC" DASHBOARD="$DASHBOARD" \
  BOT_REF="$BOT_REF" REPO_URL="$REPO_URL" bash /root/install-linux.sh </dev/null

ip_now="$(pct exec "$CTID" -- hostname -I 2>/dev/null | awk '{print $1}' || true)"
cat <<EOF

[proxmox] Container $CTID ($HOSTNAME_CT${ip_now:+, $ip_now}) is running the bot and starts with the host.
  Log (and the invite link):   pct exec $CTID -- journalctl -u discord-mod-bot -f
  Edit settings:               pct exec $CTID -- nano /opt/discord-mod-bot/.env
  Restart after editing:       pct exec $CTID -- systemctl restart discord-mod-bot
  Update to a new version:     pct exec $CTID -- bash /opt/discord-mod-bot/deploy/install-linux.sh
  Back it up:                  include container $CTID in Datacenter -> Backup
EOF
