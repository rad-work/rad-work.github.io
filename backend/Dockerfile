FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /srv

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY scripts ./scripts
RUN useradd --create-home app && mkdir -p /srv/media && chown app /srv/media
USER app

EXPOSE 8010
# --proxy-headers: за nginx берём IP клиента из X-Forwarded-For (нужно для лимитов на формы и вход)
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8010", "--proxy-headers", "--forwarded-allow-ips", "*"]
