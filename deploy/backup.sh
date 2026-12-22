#!/bin/sh
# Бэкап базы и загруженных фото и файлов. Запускать из корня репозитория на сервере, например по cron:
#   0 3 * * * cd /opt/vrritm && ./deploy/backup.sh >> backups/backup.log 2>&1
# Хранит копии за KEEP_DAYS дней (по умолчанию 14) в папке backups/.
set -eu

KEEP_DAYS=${KEEP_DAYS:-14}
DIR=backups
STAMP=$(date +%Y-%m-%d_%H%M)
COMPOSE="docker compose -f docker-compose.prod.yml"

mkdir -p "$DIR"
$COMPOSE exec -T db pg_dump -U vrritm -d vrritm --clean --if-exists | gzip > "$DIR/db-$STAMP.sql.gz.part"
mv "$DIR/db-$STAMP.sql.gz.part" "$DIR/db-$STAMP.sql.gz"
$COMPOSE exec -T api tar -C /srv/media -cz . > "$DIR/media-$STAMP.tar.gz.part"
mv "$DIR/media-$STAMP.tar.gz.part" "$DIR/media-$STAMP.tar.gz"

find "$DIR" -name 'db-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
find "$DIR" -name 'media-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "$STAMP: бэкап готов"
