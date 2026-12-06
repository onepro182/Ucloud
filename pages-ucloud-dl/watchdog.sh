#!/bin/bash
cd /downloads/pingcloud/server
alive() { [ -n "$1" ] && curl -s -o /dev/null -m 8 -w "%{http_code}" "$1/" | grep -q 200; }
while true; do
  curl -s -o /dev/null -m 3 localhost:8090/ || (UCLOUD_DATA=/tmp/ucdata PORT=8090 setsid nohup node server.js >> /tmp/uc.log 2>&1 &)
  U=$(cat /tmp/tunnel_url.txt 2>/dev/null)
  if ! alive "$U"; then
    pkill -f "cloudflared tunnel"; pkill -f "nokey@localhost.run"; sleep 1; : > /tmp/tunnel_url.txt
    (setsid nohup /tmp/cloudflared tunnel --url http://localhost:8090 --no-autoupdate > /tmp/cf.log 2>&1 &)
    sleep 12; N=$(grep -o "https://[a-z0-9-]*\.trycloudflare\.com" /tmp/cf.log | head -1)
    if ! alive "$N"; then
      pkill -f "cloudflared tunnel"
      (setsid nohup ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=20 -R 80:localhost:8090 nokey@localhost.run > /tmp/lhr.log 2>&1 &)
      sleep 12; N=$(grep -o "https://[a-z0-9.]*lhr\.life" /tmp/lhr.log | head -1)
    fi
    if alive "$N"; then echo "$N" > /tmp/tunnel_url.txt; /tmp/push_url.sh; else sleep 40; fi
  fi
  sleep 20
done
