#!/bin/sh
# Восстановление базы и фото/файлов на сервере — из выгрузки export-local.sh или из бэкапа backup.sh.
# Запускать из корня репозитория на сервере:
#   ./deploy/restore.sh backups/transfer/db.sql.gz backups/transfer/media.tar.gz
#   ./deploy/restore.sh backups/db-<дата>.sql.gz backups/media-<дата>.tar.gz
# Таблицы в базе заменяются целиком (вместе с админами); фото и файлы из архива дописываются в media.
set -eu

if [ $# -lt 1 ] || [ $# -gt 2 ]; then
  echo "Использование: $0 <db.sql.gz> [media.tar.gz]" >&2
  exit 1
fi
DB_DUMP=$1
MEDIA=${2:-}
for f in "$DB_DUMP" $MEDIA; do
  [ -f "$f" ] || { echo "Нет файла: $f" >&2; exit 1; }
done
gzip -t "$DB_DUMP"
[ -z "$MEDIA" ] || gzip -t "$MEDIA"

COMPOSE=${COMPOSE:-"docker compose -f docker-compose.prod.yml"}

# API на время восстановления останавливаем, чтобы он не писал в базу посреди замены
$COMPOSE stop api
$COMPOSE up -d --wait db
gunzip -c "$DB_DUMP" | $COMPOSE exec -T db psql -q -v ON_ERROR_STOP=1 --single-transaction -U vrritm -d vrritm >/dev/null
echo "База восстановлена"
if [ -n "$MEDIA" ]; then
  $COMPOSE run --rm --no-deps -T api tar -C /srv/media -xz < "$MEDIA"
  echo "Фото и файлы восстановлены"
fi
$COMPOSE up -d
echo "Готово"
