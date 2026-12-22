#!/bin/sh
# Выгрузка локальной базы и загруженных фото/файлов для переноса на сервер.
# Берёт данные из окружения разработки (backend/docker-compose.yml, проект vrritm), запускать из корня репозитория:
#   ./deploy/export-local.sh                 # → backups/transfer/db.sql.gz и media.tar.gz
#   ./deploy/export-local.sh backups/my-dir  # в другую папку
# Затем скопируйте папку на сервер и восстановите: ./deploy/restore.sh <папка>/db.sql.gz <папка>/media.tar.gz
set -eu

OUT=${1:-backups/transfer}
COMPOSE=${COMPOSE:-"docker compose -p vrritm -f backend/docker-compose.yml"}

mkdir -p "$OUT"
$COMPOSE up -d --wait db api >/dev/null
$COMPOSE exec -T db pg_dump -U vrritm -d vrritm --clean --if-exists --no-owner | gzip > "$OUT/db.sql.gz.part"
mv "$OUT/db.sql.gz.part" "$OUT/db.sql.gz"
$COMPOSE exec -T api tar -C /srv/media -cz . > "$OUT/media.tar.gz.part"
mv "$OUT/media.tar.gz.part" "$OUT/media.tar.gz"

echo "Готово: $OUT/db.sql.gz и $OUT/media.tar.gz"
echo "В базе (строк):"
$COMPOSE exec -T db psql -U vrritm -d vrritm -At -F ': ' -c "
  select 'posts', count(*) from posts union all select 'events', count(*) from events
  union all select 'settings', count(*) from settings union all select 'photos', count(*) from photos
  union all select 'files', count(*) from files union all select 'thanks', count(*) from thanks
  union all select 'inbox', count(*) from inbox union all select 'admins', count(*) from admins" | sed 's/^/  /'
