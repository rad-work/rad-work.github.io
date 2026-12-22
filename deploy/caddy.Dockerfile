# Caddy со статикой сайта внутри образа: наружу попадают только файлы сайта,
# а не весь репозиторий (.git, backend, .env).
FROM caddy:2-alpine

COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY index.html /srv/site/
COPY css /srv/site/css
COPY js /srv/site/js
COPY assets /srv/site/assets
