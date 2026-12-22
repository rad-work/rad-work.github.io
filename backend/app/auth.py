"""Вход админов: пароль (bcrypt) → токен (JWT) в заголовке Authorization: Bearer <токен>."""

import time
from typing import Annotated

import bcrypt
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_session
from .models import Admin

ALGORITHM = 'HS256'
bearer = HTTPBearer(auto_error=False)

# Хеш для сравнения, когда админа с такой почтой нет: время ответа не выдаёт, есть ли почта в базе.
_DUMMY_HASH = bcrypt.hashpw(b'dummy', bcrypt.gensalt()).decode()


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def check_password(password: str, password_hash: str) -> bool:
    return bcrypt.checkpw(password.encode(), password_hash.encode())


def authenticate(session: Session, email: str, password: str) -> Admin | None:
    admin = session.query(Admin).filter(Admin.email == email.strip().lower()).one_or_none()
    ok = check_password(password, admin.password_hash if admin else _DUMMY_HASH)
    return admin if admin and ok else None


def create_token(admin: Admin) -> str:
    settings = get_settings()
    now = int(time.time())
    payload = {'sub': str(admin.id), 'iat': now, 'exp': now + settings.token_ttl_days * 86400}
    return jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)


def require_admin(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    session: Annotated[Session, Depends(get_session)],
) -> Admin:
    unauthorized = HTTPException(status.HTTP_401_UNAUTHORIZED, 'Нужен вход администратора')
    if not credentials:
        raise unauthorized
    try:
        payload = jwt.decode(credentials.credentials, get_settings().secret_key, algorithms=[ALGORITHM])
        admin_id = int(payload['sub'])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise unauthorized from None
    admin = session.get(Admin, admin_id)  # удалённый из базы админ сразу теряет доступ
    if not admin:
        raise unauthorized
    return admin


AdminUser = Annotated[Admin, Depends(require_admin)]
