#!/usr/bin/env bash
cd "$(dirname "$0")" && mkdir -p media && docker compose -f docker-compose.dev.yml up -d
echo "Nextcloud: onglet PORTS > 8080 (admin / UcloudTest-2026). Jellyfin: port 8096."
