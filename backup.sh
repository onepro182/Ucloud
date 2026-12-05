#!/usr/bin/env bash
# Nightly backup to an external disk mounted on /mnt/backup. Cron: 0 3 * * * root /srv/pingcloud/backup.sh
set -euo pipefail
export RESTIC_REPOSITORY=/mnt/backup/restic RESTIC_PASSWORD_FILE=/root/.restic-pass
cd /srv/pingcloud-stack 2>/dev/null || cd "$(dirname "$0")"
restic snapshots >/dev/null 2>&1 || restic init
docker compose exec -T db sh -c 'mariadb-dump -uroot -p"$MYSQL_ROOT_PASSWORD" --all-databases' > /srv/pingcloud/db-dump.sql
restic backup /srv/pingcloud/nextcloud /srv/pingcloud/db-dump.sql
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
