#!/usr/bin/env bash
# Nightly backup to an external disk mounted on /mnt/backup. Cron: 0 3 * * * root /srv/ucloud/backup.sh
set -euo pipefail
export RESTIC_REPOSITORY=/mnt/backup/restic RESTIC_PASSWORD_FILE=/root/.restic-pass
cd /srv/ucloud-stack 2>/dev/null || cd "$(dirname "$0")"
restic snapshots >/dev/null 2>&1 || restic init
docker compose exec -T db sh -c 'mariadb-dump -uroot -p"$MYSQL_ROOT_PASSWORD" --all-databases' > /srv/ucloud/db-dump.sql
restic backup /srv/ucloud/nextcloud /srv/ucloud/db-dump.sql
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
