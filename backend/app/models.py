"""Таблицы базы.

Посты, события и настройки хранятся как JSON-документы: их поля задаёт фронтенд
(встроенный контент сайта плюс правки админа), и сервер их структуру не разбирает.
Время (`ts`) — миллисекунды Unix, как в прежней базе и во фронтенде.
"""

from datetime import datetime
from typing import Any

from sqlalchemy import JSON, BigInteger, DateTime, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base

JsonDoc = JSON().with_variant(JSONB(), 'postgresql')


class Admin(Base):
    __tablename__ = 'admins'

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    password_hash: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class _Document:
    """Документ с произвольными полями: id → JSON."""

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    data: Mapped[dict[str, Any]] = mapped_column(JsonDoc)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Post(_Document, Base):
    """Новые посты («p…») и правки встроенных («<раздел>__<id>»)."""

    __tablename__ = 'posts'


class Event(_Document, Base):
    """Новые события («ec…») и правки встроенных («ev__<id>»)."""

    __tablename__ = 'events'


class Setting(_Document, Base):
    """Настройки сайта: quote (цитата недели), links (адреса полезных ссылок), texts (замены текстов)."""

    __tablename__ = 'settings'


class Photo(Base):
    """Фото к постам; сам файл лежит в media/photos/<id>."""

    __tablename__ = 'photos'

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    content_type: Mapped[str] = mapped_column(String(100))
    size: Mapped[int] = mapped_column(Integer)
    ts: Mapped[int] = mapped_column(BigInteger)


class StoredFile(Base):
    """Файлы к постам; сам файл лежит в media/files/<id>."""

    __tablename__ = 'files'

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    name: Mapped[str] = mapped_column(String(255))
    size: Mapped[int] = mapped_column(Integer)
    ts: Mapped[int] = mapped_column(BigInteger)


class Thanks(Base):
    """Опубликованные благодарности (после модерации)."""

    __tablename__ = 'thanks'

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    text: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(String(100), default='')
    src: Mapped[str | None] = mapped_column(String(100), nullable=True)  # id записки во входящих
    ts: Mapped[int] = mapped_column(BigInteger, index=True)


class InboxItem(Base):
    """Входящие: обращения в Службу заботы (care) и благодарности на модерации (thanks)."""

    __tablename__ = 'inbox'

    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    kind: Mapped[str] = mapped_column(String(10))  # care | thanks
    status: Mapped[str] = mapped_column(String(10), default='new')  # new | done | approved | rejected
    text: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(String(100), default='')
    topic: Mapped[str] = mapped_column(String(200), default='')
    contact: Mapped[str] = mapped_column(String(200), default='')
    ts: Mapped[int] = mapped_column(BigInteger, index=True)
