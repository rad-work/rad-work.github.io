# Бекенд сайта VR РИТМ

FastAPI + PostgreSQL. Заменяет Firebase (Firestore + Auth): хранит правки постов и событий, настройки,
благодарности, обращения в Службу заботы, загруженные фото и файлы. Сайт статический и ходит в API
через `fetch` — см. `js/api.js`. На сервере сайт и API стоят за одним Caddy (см. «Деплой на сервер»);
копия на GitHub Pages работает без API, только со встроенным контентом.

## Устройство

| Что | Где |
|---|---|
| Эндпоинты | `app/api.py` (документация: `/api/docs`) |
| Таблицы | `app/models.py` — посты, события и настройки хранятся как `jsonb`-документы, структуру задаёт фронтенд |
| Вход админов | `app/auth.py` — пароль (bcrypt) → JWT, фронтенд шлёт его в `Authorization: Bearer` |
| Фото и файлы | на диске в `MEDIA_DIR/photos/<id>` и `MEDIA_DIR/files/<id>`, в базе — описание |
| Лимиты | `app/ratelimit.py` — вход 10 попыток / 15 мин, формы 10 отправок / 10 мин с одного IP |

Сайт загружает `/api/site` при открытии и затем раз в минуту (с ETag — без изменений ответ пустой),
админка обновляет входящие раз в 30 секунд.

## Локальный запуск

```sh
cd backend
docker compose -p vrritm up -d --build                 # Postgres на :5434, API на :8010
docker compose -p vrritm exec api python -m app.create_admin admin@example.com
cd .. && python3 -m http.server 8081                    # сайт: http://localhost:8081
```

На `localhost:8081` сайт сам ходит в `http://localhost:8010` (см. `detectApiBase` в `js/api.js`).

### Перенос из Firebase в локальную базу

Ключ service account: Firebase Console → Project settings → Service accounts → Generate new private key.
Сохраните его вне репозитория, например `~/vrpuls.service-account.json`. Скрипт запускается внутри
контейнера API, чтобы фото и файлы попали в тот же том `media`, что видит API:

```sh
cd backend
docker compose -p vrritm run --rm -v ~/vrpuls.service-account.json:/run/key.json:ro api sh -c \
  "pip install --user -q google-cloud-firestore==2.20.2 && python -m scripts.import_firestore --credentials /run/key.json --dry-run"
```

Если отчёт устраивает — то же без `--dry-run`. Запускать можно повторно: записи с теми же id перезаписываются.

Тесты (по умолчанию на SQLite; `DATABASE_URL=postgresql+psycopg://…` — на Postgres):

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest -q tests
```

## Деплой на сервер

На сервере работают три контейнера из `docker-compose.prod.yml` (в корне репозитория):
**Caddy** отдаёт сайт и проксирует `/api/*` в **FastAPI**, тот работает с **Postgres**. Наружу открыт только
Caddy; сайт и API на одном адресе, поэтому `js/api.js` сам ходит в `/api` того же сервера.

Нужен сервер с Docker (подойдёт 1 vCPU, 1–2 ГБ памяти) и открытым портом 80 (и 443 — когда будет домен).

```sh
git clone <репозиторий> /opt/vrritm && cd /opt/vrritm
git checkout <ветка>
cp .env.prod.example .env
nano .env        # POSTGRES_PASSWORD и SECRET_KEY: openssl rand -hex 24 / openssl rand -hex 32
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml exec api python -m app.create_admin you@company.ru
```

Сайт откроется на `http://<IP сервера>`. Если порт 80 занят другим сайтом, задайте `HTTP_PORT` в `.env`.

**Домен.** Направьте A-запись на сервер, впишите домен в `SITE_ADDRESS` в `.env` и выполните
`docker compose -f docker-compose.prod.yml up -d`. Caddy сам получит сертификат и включит HTTPS.

**Обновление:** `git pull && docker compose -f docker-compose.prod.yml up -d --build`.

**Логи:** `docker compose -f docker-compose.prod.yml logs -f api` (или `caddy`).

**Перенос данных с локальной машины.** Данные из Firebase сначала переносятся в локальную базу
(см. «Перенос из Firebase в локальную базу»), а на сервер выгружаются уже из неё. На своей машине, из корня
репозитория:

```sh
./deploy/export-local.sh                      # → backups/transfer/db.sql.gz и media.tar.gz
scp -r backups/transfer root@<сервер>:/opt/vrritm/backups/
```

На сервере (API остановится на время восстановления, таблицы заменятся целиком — вместе с админами):

```sh
cd /opt/vrritm && ./deploy/restore.sh backups/transfer/db.sql.gz backups/transfer/media.tar.gz
```

**Бэкапы.** `deploy/backup.sh` сохраняет дамп базы и архив фото и файлов в `backups/` и хранит их 14 дней:

```sh
crontab -e
0 3 * * * cd /opt/vrritm && ./deploy/backup.sh >> backups/backup.log 2>&1
```

Восстановление: `./deploy/restore.sh backups/db-<дата>.sql.gz backups/media-<дата>.tar.gz`.

Копируйте `backups/` и на другую машину: бэкап на том же диске не спасёт, если сервер пропадёт.

Таблицы создаются при старте API (`create_all`). Если схема начнёт меняться, стоит подключить Alembic.
