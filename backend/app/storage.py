"""Фото и файлы на диске: media/photos/<id>, media/files/<id>."""

import re
import secrets
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from .config import get_settings

ID_PATTERN = r'^[A-Za-z0-9_-]{1,100}$'
_ID_RE = re.compile(ID_PATTERN)
_READ_CHUNK = 1024 * 1024


def new_id(prefix: str) -> str:
    return prefix + secrets.token_hex(8)


def media_path(kind: str, item_id: str) -> Path:
    if not _ID_RE.match(item_id):  # id идёт в путь к файлу — только безопасные символы
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    folder = get_settings().media_dir / kind
    folder.mkdir(parents=True, exist_ok=True)
    return folder / item_id


def read_limited(upload: UploadFile, max_size: int) -> bytes:
    """Читает загрузку целиком, но не больше max_size байт."""
    data = bytearray()
    while chunk := upload.file.read(_READ_CHUNK):
        data.extend(chunk)
        if len(data) > max_size:
            raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, 'size')
    return bytes(data)


def write_atomic(path: Path, data: bytes) -> None:
    tmp = path.with_name(path.name + '.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)
