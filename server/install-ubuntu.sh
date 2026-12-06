#!/usr/bin/env bash
# Ucloud on Ubuntu/Debian, one command: sudo bash install-ubuntu.sh
# Installs Node 22, runs Ucloud as a service (starts at boot), data in /srv/ucloud, installs Tailscale (free) for remote access.
set -euo pipefail
[ "$EUID" -eq 0 ] || { echo "Lance avec sudo"; exit 1; }
apt-get update && apt-get install -y curl ca-certificates git
command -v node >/dev/null && node -v | grep -q '^v2[2-9]' || { curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs; }
id ucloud >/dev/null 2>&1 || useradd -r -m -s /usr/sbin/nologin ucloud
rm -rf /opt/ucloud && git clone https://github.com/onepro182/Ucloud.git /opt/ucloud
mkdir -p /srv/ucloud && chown -R ucloud:ucloud /srv/ucloud /opt/ucloud
cat > /etc/systemd/system/ucloud.service <<UNIT
[Unit]
Description=Ucloud server
After=network-online.target
[Service]
User=ucloud
WorkingDirectory=/opt/ucloud/server
Environment=PORT=8090
Environment=UCLOUD_DATA=/srv/ucloud
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable --now ucloud
command -v tailscale >/dev/null || curl -fsSL https://tailscale.com/install.sh | sh
echo "Ucloud: http://$(hostname -I | awk '{print $1}'):8090"
echo "Accès hors maison: sudo tailscale up  (puis installe Tailscale sur le téléphone, adresse http://NOM-TAILSCALE:8090)"
