#!/usr/bin/env bash
# Ping Cloud installer - Ubuntu Server 24.04 / Debian 12. Run: sudo bash install.sh
set -euo pipefail
[ "$EUID" -eq 0 ] || { echo "Run with sudo"; exit 1; }
apt-get update && apt-get -y upgrade
apt-get -y install ca-certificates curl ufw openssh-server restic
# Docker (official script, free)
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh
# Tailscale (free personal plan)
command -v tailscale >/dev/null || curl -fsSL https://tailscale.com/install.sh | sh
# Firewall: SSH + LAN only; remote access goes through Tailscale
ufw allow OpenSSH
ufw allow from 192.168.0.0/16 to any port 8080,8096 proto tcp
ufw allow in on tailscale0
ufw --force enable
# Keep the PC awake with lid closed (laptops)
sed -i 's/^#\?HandleLidSwitch=.*/HandleLidSwitch=ignore/' /etc/systemd/logind.conf
systemctl restart systemd-logind || true
# Stack
mkdir -p /srv/pingcloud/{db,nextcloud,jellyfin/config,jellyfin/cache,media,backup}
cd "$(dirname "$0")"
[ -f .env ] || { cp .env.example .env; echo "Edit .env (passwords!) then rerun: sudo bash install.sh"; exit 0; }
docker compose up -d
echo "Now run: sudo tailscale up   (open the link, log in)"
echo "Nextcloud: http://IP-DU-PC:8080   Jellyfin: http://IP-DU-PC:8096"
