#!/usr/bin/env bash
# Makes a backup of the SamalaCare database into deploy/backups/.
# Run by hand:   ./backup.sh
# Run every night at 2 am: add this line with "crontab -e"
#   0 2 * * * cd /opt/samalacare/deploy && ./backup.sh >> backups/backup.log 2>&1
# Keeps the last 14 backups. Copy the backups folder somewhere else too (another disk or Azure storage).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p backups
FILE="backups/samalacare-$(date +%Y-%m-%d-%H%M).sql.gz"
docker compose exec -T postgres pg_dump -U samalacare -d samalacare --no-owner | gzip > "$FILE"
echo "Saved $FILE"
ls -1t backups/samalacare-*.sql.gz | tail -n +15 | xargs -r rm --
