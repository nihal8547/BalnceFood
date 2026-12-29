#!/bin/sh
# Runs inside the "backup" service. One compressed copy a day; `sh /backup.sh now` makes one at once.
# To restore: docker compose exec -T backup sh -c 'pg_restore --clean --if-exists -d daraj /backups/<file>'
set -eu
umask 077
run() {
  f="/backups/daraj-$(date +%Y-%m-%d-%H%M).dump"
  # Written under another name first, so a half-made copy never looks finished.
  if pg_dump -Fc -f "$f.part"; then mv "$f.part" "$f"; echo "saved $f"; else rm -f "$f.part"; echo "backup FAILED" >&2; return 1; fi
  ls -1t /backups/daraj-*.dump | tail -n +"$((KEEP + 1))" | xargs -r rm -f
}
if [ "${1:-}" = now ]; then run; exit; fi
trap 'exit 0' TERM INT
while :; do
  h=$(date +%H); m=$(date +%M); s=$(date +%S)
  wait_s=$(( (27 * 3600 - (${h#0} * 3600 + ${m#0} * 60 + ${s#0})) % 86400 ))
  sleep "$((wait_s ? wait_s : 86400))" & wait $!
  run || true
done
