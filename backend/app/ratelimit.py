"""Простое ограничение частоты запросов по IP (в памяти процесса).

Хватает для одного процесса uvicorn. Если процессов станет несколько, лимит будет действовать
в каждом отдельно — тогда стоит перенести счётчики в Redis или ограничивать на nginx.
"""

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status


class RateLimit:
    def __init__(self, limit: int, window_seconds: int):
        self.limit = limit
        self.window = window_seconds
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def __call__(self, request: Request) -> None:
        key = request.client.host if request.client else 'unknown'
        now = time.monotonic()
        hits = self.hits[key]
        while hits and hits[0] <= now - self.window:
            hits.popleft()
        if len(hits) >= self.limit:
            raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, 'Слишком много запросов, попробуйте позже')
        hits.append(now)
        if len(self.hits) > 10000:  # не копим память на старых адресах
            for stale in [ip for ip, times in self.hits.items() if not times or times[-1] <= now - self.window]:
                del self.hits[stale]


login_limit = RateLimit(limit=10, window_seconds=15 * 60)
forms_limit = RateLimit(limit=10, window_seconds=10 * 60)
