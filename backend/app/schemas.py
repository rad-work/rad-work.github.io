"""Входные данные API. Ограничения длины — как у полей форм на сайте."""

from typing import Literal

from pydantic import BaseModel, Field


class LoginIn(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)


class ThanksIn(BaseModel):
    text: str = Field(min_length=1, max_length=300)
    name: str = Field(default='', max_length=40)


class CareIn(BaseModel):
    text: str = Field(min_length=1, max_length=1500)
    topic: str = Field(default='', max_length=100)
    contact: str = Field(default='', max_length=200)


class InboxStatusIn(BaseModel):
    status: Literal['new', 'done', 'approved', 'rejected']


class ApproveIn(BaseModel):
    """Текст записки, который админ мог поправить перед публикацией."""

    text: str = Field(min_length=1, max_length=300)
