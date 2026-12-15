"""API сайта VR РИТМ.

Запуск для разработки: uvicorn app.main:app --reload --port 8010
"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .api import admin, public
from .config import get_settings
from .db import create_tables


@asynccontextmanager
async def lifespan(_: FastAPI):
    create_tables()
    yield


app = FastAPI(title='VR РИТМ API', lifespan=lifespan, docs_url='/api/docs', openapi_url='/api/openapi.json')
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_settings().origins,
    allow_methods=['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allow_headers=['Authorization', 'Content-Type'],
    expose_headers=['ETag'],
    max_age=3600,
)
app.include_router(public)
app.include_router(admin)


@app.get('/api/health')
def health() -> dict[str, str]:
    return {'status': 'ok'}
