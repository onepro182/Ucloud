#!/usr/bin/env bash
# Ucloud server on Ubuntu Desktop/Server, one command:
#   sudo apt update && sudo apt install -y curl  then:  curl -fsSL https://ucloud-dl.pages.dev/u/install-ubuntu.sh | sudo bash
# Installs Node 22 + cloudflared (free tunnel), runs Ucloud at boot, publishes the address for the phone app.
set -euo pipefail
[ "$EUID" -eq 0 ] || { echo "Lance avec sudo"; exit 1; }

apt-get update
apt-get install -y curl ca-certificates unzip

# Node 22 (server.js needs node:sqlite, Node >= 22.13)
if ! (command -v node >/dev/null && node -v | grep -q '^v2[2-9]'); then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Server files (public zip on the download page, no account needed)
id ucloud >/dev/null 2>&1 || useradd -r -m -s /usr/sbin/nologin ucloud
mkdir -p /opt/ucloud /srv/ucloud
curl -fsSL https://ucloud-dl.pages.dev/u/Ucloud-PC.zip -o /tmp/ucloud.zip
rm -rf /tmp/ucloud-x && mkdir -p /tmp/ucloud-x && unzip -o /tmp/ucloud.zip -d /tmp/ucloud-x >/dev/null
S=/tmp/ucloud-x/server; [ -d /tmp/ucloud-x/Ucloud-PC/server ] && S=/tmp/ucloud-x/Ucloud-PC/server
[ -d "$S" ] || { echo "ERREUR: dossier server introuvable dans le zip"; exit 1; }
rm -rf /opt/ucloud/server && mv "$S" /opt/ucloud/server

# cloudflared (free tunnel so the phone reaches the server outside the house)
if ! command -v cloudflared >/dev/null; then
  curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared
  chmod +x /usr/local/bin/cloudflared
fi

# Publish key: generated once, kept only on this machine
[ -f /srv/ucloud/key ] || head -c 24 /dev/urandom | base64 > /srv/ucloud/key

cat > /opt/ucloud/tunnel.sh <<'TUN'
#!/usr/bin/env bash
set -uo pipefail
while true; do
  LAN="http://$(hostname -I | awk '{print $1}'):8090"
  cloudflared tunnel --url http://localhost:8090 --no-autoupdate > /srv/ucloud/tunnel.log 2>&1 &
  CF=$!
  U=''
  for i in $(seq 1 45); do
    sleep 1
    U=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' /srv/ucloud/tunnel.log 2>/dev/null | head -1)
    [ -n "$U" ] && break
  done
  if [ -n "$U" ]; then
    curl -s -X POST -H 'content-type: application/json' \
      --data "{\"key\":\"$(cat /srv/ucloud/key)\",\"url\":\"$U\",\"lan\":\"$LAN\"}" \
      https://ucloud-dl.pages.dev/set > /dev/null || true
    # Watchdog: a quick tunnel can hang with cloudflared still alive (dead URL,
    # live process). Probe our own URL every minute; 3 misses -> kill -> fresh URL.
    FAIL=0
    while kill -0 $CF 2>/dev/null; do
      sleep 60
      if curl -s -m 10 -o /dev/null "$U/api/health"; then FAIL=0; else FAIL=$((FAIL+1)); fi
      [ $FAIL -ge 3 ] && { kill $CF 2>/dev/null; break; }
    done
    wait $CF 2>/dev/null
  else
    sleep 5
  fi
  sleep 3
done
TUN
chmod +x /opt/ucloud/tunnel.sh
chown -R ucloud:ucloud /opt/ucloud /srv/ucloud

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

cat > /etc/systemd/system/ucloud-tunnel.service <<UNIT
[Unit]
Description=Ucloud tunnel (phone access outside the house)
After=ucloud.service network-online.target
[Service]
User=ucloud
ExecStart=/opt/ucloud/tunnel.sh
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
UNIT

cat > /opt/ucloud/selfupdate.sh <<'SUP'
#!/usr/bin/env bash
set -uo pipefail
V=$(curl -fsSL -m 10 https://ucloud-dl.pages.dev/u/server-version.json | grep -o '"version":[0-9]*' | grep -o '[0-9]*' || true)
[ -n "$V" ] || exit 0
CUR=$(curl -fsSL -m 5 http://localhost:8090/api/version | grep -o '"version":[0-9]*' | grep -o '[0-9]*' || echo 0)
[ "$V" -gt "$CUR" ] || exit 0
rm -rf /tmp/ucloud-x /tmp/ucloud.zip && mkdir -p /tmp/ucloud-x
curl -fsSL https://ucloud-dl.pages.dev/u/Ucloud-PC.zip -o /tmp/ucloud.zip || exit 1
unzip -o /tmp/ucloud.zip -d /tmp/ucloud-x >/dev/null || exit 1
S=/tmp/ucloud-x/server
[ -f "$S/server.js" ] || exit 1
cp -a "$S"/. /opt/ucloud/server/
systemctl restart ucloud
SUP
chmod +x /opt/ucloud/selfupdate.sh
chown -R ucloud:ucloud /opt/ucloud

cat > /etc/systemd/system/ucloud-selfupdate.service <<UNIT
[Unit]
Description=Ucloud server self-update
[Service]
Type=oneshot
ExecStart=/opt/ucloud/selfupdate.sh
UNIT

cat > /etc/systemd/system/ucloud-selfupdate.timer <<UNIT
[Unit]
Description=Ucloud server self-update schedule
[Timer]
OnBootSec=3min
OnUnitActiveSec=1h
[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable ucloud ucloud-tunnel
systemctl enable --now ucloud-selfupdate.timer
systemctl restart ucloud ucloud-tunnel
sleep 3
echo "SERVER VERSION: $(curl -s -m 5 http://localhost:8090/api/version || echo 'INJOIGNABLE - envoie moi ce message')"
echo "OK - serveur mis a jour."

# Never sleep (always-on server): ignore lid + suspend
systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target >/dev/null 2>&1 || true
grep -q '^HandleLidSwitch=' /etc/systemd/logind.conf 2>/dev/null && sed -i 's/^#\?HandleLidSwitch=.*/HandleLidSwitch=ignore/' /etc/systemd/logind.conf || echo 'HandleLidSwitch=ignore' >> /etc/systemd/logind.conf
systemctl reload systemd-logind 2>/dev/null || true   # reload, NOT restart: restarting logind kills the graphical session (black screen)

sleep 3
echo ""
echo "Ucloud est installé et tourne: http://$(hostname -I | awk '{print $1}'):8090"
echo "Le téléphone trouve l'adresse tout seul dans 1 minute."
echo "Vérifier: systemctl status ucloud"
