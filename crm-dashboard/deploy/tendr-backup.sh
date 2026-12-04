#!/bin/bash
# Tendr's nightly backup, the same way PoultryBook's ops/pb-backup.sh backs up PROD:
# database tendr dumped, gzipped and sealed with PoultryBook's recovery engine and the SAME key
# (~/PoultryBook/secrets/backup-password - keep a copy off this Mac, without it the backups cannot be opened).
# Kept 30 days in ~/Tendr/backups, and copied to the same Google Drive remote as PoultryBook
# (~/PoultryBook/secrets/backup-remote + rclone.conf) in its own "Tendr" folder, kept 30 days there too.
# Tendr's sign-ins live in keycloak_prod, which PoultryBook's own backup already covers.
#
# Restore: python3 ~/PoultryBook/infra/ops/pb-recovery.py open --input FILE.sql.gz.pbb --output x.sql.gz < key
#          gunzip -c x.sql.gz | (cd ~/PoultryBook/infra && docker compose exec -T postgres psql -U poultrybook_owner tendr)
set -euo pipefail
T="$HOME/Tendr"; OUT="$T/backups"; PB="$HOME/PoultryBook"
KEY="$PB/secrets/backup-password"; ENGINE="$PB/infra/ops/pb-recovery.py"
export PATH="/Applications/Docker.app/Contents/Resources/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
umask 077; mkdir -p "$OUT"
[ -s "$KEY" ] || { echo "No backup key at $KEY"; exit 1; }
[ -f "$ENGINE" ] || { echo "No recovery engine at $ENGINE"; exit 1; }
scratch=$(mktemp -d "$OUT/.nightly.XXXXXX")
trap 'rm -rf "$scratch"' EXIT
db=tendr; f="$OUT/$db-$(date +%Y%m%d-%H%M).sql.gz.pbb"

(cd "$PB/infra" && docker compose exec -T postgres pg_dump -U poultrybook_owner --clean --if-exists "$db") | gzip -9 > "$scratch/$db.sql.gz"
python3 "$ENGINE" seal --input "$scratch/$db.sql.gz" --output "$f.part" < "$KEY"
# a backup that does not open is no backup
python3 "$ENGINE" open --input "$f.part" --output "$scratch/$db.checked.sql.gz" < "$KEY"
gunzip -c "$scratch/$db.checked.sql.gz" | grep -q 'PostgreSQL database dump complete' \
  || { rm -f "$f.part"; echo "Backup of $db did not check out"; exit 1; }
mv "$f.part" "$f"
echo "$(date '+%F %T') Backed up $db: $(basename "$f") ($(du -h "$f" | cut -f1))"
find "$OUT" -type f -name '*.sql.gz.pbb' -mtime +30 -delete

remote_file="$PB/secrets/backup-remote"
if [ -s "$remote_file" ] && [ -f "$PB/secrets/rclone.conf" ]; then
  remote="$(head -1 "$remote_file")"; remote="${remote%/}/Tendr"
  rcl() { rclone --config "$PB/secrets/rclone.conf" "$@"; }
  size=$(wc -c < "$f" | tr -d '[:space:]')
  if rcl copy "$f" "$remote" --retries 3 && [ "$(rcl lsjson "$remote/$(basename "$f")" --stat | python3 -c 'import json,sys; e=json.load(sys.stdin); assert not e.get("IsDir", False); print(e["Size"])')" = "$size" ]; then
    echo "Copied off the Mac: $remote/$(basename "$f")"
  else
    echo "NOT copied off the Mac: $(basename "$f")"; exit 1
  fi
  rcl delete "$remote" --max-depth 1 --min-age 30d --include '*.sql.gz.pbb' || echo "Tidy-up of old backups there failed"
else
  echo "Only on this Mac: PoultryBook has no secrets/backup-remote yet"
fi
