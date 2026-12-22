"""Эндпоинты API.

Публичные: данные сайта, фото и файлы, формы сотрудников, вход.
Админские (/api/admin/…): требуют токен админа.
"""

import hashlib
import json
import time
from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, File, HTTPException, Path, Request, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .auth import AdminUser, authenticate, create_token
from .db import get_session
from .models import Event, InboxItem, Photo, Post, Setting, StoredFile, Thanks
from .ratelimit import forms_limit, login_limit
from .schemas import ApproveIn, CareIn, InboxStatusIn, LoginIn, ThanksIn
from .storage import ID_PATTERN, media_path, new_id, read_limited, write_atomic

DB = Annotated[Session, Depends(get_session)]
DocId = Annotated[str, Path(pattern=ID_PATTERN)]

THANKS_ON_WALL = 60
MAX_DOC_BYTES = 256 * 1024
MAX_PHOTO_SIZE = 3 * 1024 * 1024
MAX_FILE_SIZE = 8 * 1024 * 1024
PHOTO_TYPES = {'image/jpeg', 'image/png', 'image/webp', 'image/gif'}
# Как в js/files.js: остальное просим упаковать в zip.
# fmt: off
FILE_EXTENSIONS = {
    'gif', 'png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm', 'txt', 'json', 'md',
    'docx', 'pptx', 'epub', 'csv', 'ttf', 'html', 'svg', 'pdf', 'xlsx', 'zip',
}
# fmt: on
SETTING_KEYS = {'quote', 'links', 'texts'}

now_ms = lambda: int(time.time() * 1000)  # noqa: E731

public = APIRouter(prefix='/api')
admin = APIRouter(prefix='/api/admin')


# ---------- Данные сайта ----------


def thanks_json(item: Thanks) -> dict[str, Any]:
    return {'id': item.id, 'text': item.text, 'name': item.name, 'ts': item.ts}


@public.get('/site')
def site_data(request: Request, session: DB) -> Response:
    """Всё, что сайт показывает всем: правки постов и событий, настройки, благодарности.

    Ответ с ETag: сайт опрашивает его раз в минуту, и если ничего не изменилось, получает пустой 304.
    """
    thanks = session.scalars(select(Thanks).order_by(Thanks.ts.desc()).limit(THANKS_ON_WALL))
    payload = {
        'posts': {doc.id: doc.data for doc in session.scalars(select(Post))},
        'events': {doc.id: doc.data for doc in session.scalars(select(Event))},
        'settings': {doc.id: doc.data for doc in session.scalars(select(Setting))},
        'thanks': [thanks_json(item) for item in thanks],
    }
    body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
    etag = '"' + hashlib.sha256(body).hexdigest()[:32] + '"'
    headers = {'ETag': etag, 'Cache-Control': 'no-cache'}
    if request.headers.get('if-none-match') == etag:
        return Response(status_code=status.HTTP_304_NOT_MODIFIED, headers=headers)
    return Response(body, media_type='application/json', headers=headers)


@public.get('/photos/{photo_id}')
def get_photo(photo_id: DocId, session: DB) -> FileResponse:
    photo = session.get(Photo, photo_id)
    path = media_path('photos', photo_id)
    if not photo or not path.exists():
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    # id фото не меняется, поэтому браузер может хранить его сколько угодно
    return FileResponse(
        path,
        media_type=photo.content_type,
        headers={'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff'},
    )


@public.get('/files/{file_id}')
def get_file(file_id: DocId, session: DB) -> FileResponse:
    stored = session.get(StoredFile, file_id)
    path = media_path('files', file_id)
    if not stored or not path.exists():
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    # Всегда как вложение: загруженный html или svg не откроется как страница на домене API
    return FileResponse(
        path,
        media_type='application/octet-stream',
        filename=stored.name,
        headers={'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff'},
    )


# ---------- Формы сотрудников ----------


@public.post('/thanks', status_code=status.HTTP_201_CREATED, dependencies=[Depends(forms_limit)])
def send_thanks(data: ThanksIn, session: DB) -> dict[str, str]:
    """Благодарность уходит на модерацию и появится на стене после одобрения админом."""
    item = InboxItem(
        id=new_id('in'), kind='thanks', status='new', text=data.text.strip(), name=data.name.strip(), ts=now_ms()
    )
    session.add(item)
    session.commit()
    return {'id': item.id}


@public.post('/care', status_code=status.HTTP_201_CREATED, dependencies=[Depends(forms_limit)])
def send_care(data: CareIn, session: DB) -> dict[str, str]:
    """Обращение в Службу заботы видят только админы."""
    item = InboxItem(
        id=new_id('in'),
        kind='care',
        status='new',
        text=data.text.strip(),
        topic=data.topic.strip(),
        contact=data.contact.strip(),
        ts=now_ms(),
    )
    session.add(item)
    session.commit()
    return {'id': item.id}


# ---------- Вход ----------


@public.post('/auth/login', dependencies=[Depends(login_limit)])
def login(data: LoginIn, session: DB) -> dict[str, str]:
    user = authenticate(session, data.email, data.password)
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, 'Неверная почта или пароль')
    return {'token': create_token(user), 'email': user.email}


@public.get('/auth/me')
def me(user: AdminUser) -> dict[str, str]:
    return {'email': user.email}


# ---------- Админ: посты, события, настройки ----------


def checked_doc(doc: dict[str, Any]) -> dict[str, Any]:
    doc.pop('id', None)  # id — это ключ строки, внутри документа он не нужен
    if len(json.dumps(doc, ensure_ascii=False).encode()) > MAX_DOC_BYTES:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, 'Документ слишком большой')
    return doc


def put_doc(session: Session, model: type[Post | Event | Setting], doc_id: str, doc: dict[str, Any]) -> dict:
    row = session.get(model, doc_id)
    if row:
        row.data = checked_doc(doc)
    else:
        session.add(model(id=doc_id, data=checked_doc(doc)))
    session.commit()
    return {'id': doc_id}


def delete_doc(session: Session, model: type[Post | Event | Setting], doc_id: str) -> Response:
    row = session.get(model, doc_id)
    if row:
        session.delete(row)
        session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@admin.put('/posts/{doc_id}')
def put_post(doc_id: DocId, doc: Annotated[dict[str, Any], Body()], session: DB, _: AdminUser) -> dict:
    return put_doc(session, Post, doc_id, doc)


@admin.delete('/posts/{doc_id}', status_code=status.HTTP_204_NO_CONTENT)
def delete_post(doc_id: DocId, session: DB, _: AdminUser) -> Response:
    return delete_doc(session, Post, doc_id)


@admin.put('/events/{doc_id}')
def put_event(doc_id: DocId, doc: Annotated[dict[str, Any], Body()], session: DB, _: AdminUser) -> dict:
    return put_doc(session, Event, doc_id, doc)


@admin.delete('/events/{doc_id}', status_code=status.HTTP_204_NO_CONTENT)
def delete_event(doc_id: DocId, session: DB, _: AdminUser) -> Response:
    return delete_doc(session, Event, doc_id)


def setting_key(key: str) -> str:
    if key not in SETTING_KEYS:
        raise HTTPException(status.HTTP_404_NOT_FOUND, 'Нет такой настройки')
    return key


@admin.put('/settings/{key}')
def put_setting(key: str, doc: Annotated[dict[str, Any], Body()], session: DB, _: AdminUser) -> dict:
    return put_doc(session, Setting, setting_key(key), doc)


@admin.delete('/settings/{key}', status_code=status.HTTP_204_NO_CONTENT)
def delete_setting(key: str, session: DB, _: AdminUser) -> Response:
    return delete_doc(session, Setting, setting_key(key))


# ---------- Админ: фото и файлы ----------


@admin.post('/photos', status_code=status.HTTP_201_CREATED)
def upload_photo(file: Annotated[UploadFile, File()], session: DB, _: AdminUser) -> dict[str, str]:
    if file.content_type not in PHOTO_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, 'Нужно фото в JPEG, PNG, WebP или GIF')
    data = read_limited(file, MAX_PHOTO_SIZE)
    photo = Photo(id=new_id('f'), content_type=file.content_type, size=len(data), ts=now_ms())
    write_atomic(media_path('photos', photo.id), data)
    session.add(photo)
    session.commit()
    return {'id': photo.id}


@admin.post('/files', status_code=status.HTTP_201_CREATED)
def upload_file(file: Annotated[UploadFile, File()], session: DB, _: AdminUser) -> dict[str, Any]:
    name = (file.filename or 'file').replace('/', '_').replace('\\', '_')[-255:]
    extension = name.rsplit('.', 1)[-1].lower() if '.' in name else ''
    if extension not in FILE_EXTENSIONS:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, 'ext:' + extension)
    data = read_limited(file, MAX_FILE_SIZE)
    stored = StoredFile(id=new_id('fl'), name=name, size=len(data), ts=now_ms())
    write_atomic(media_path('files', stored.id), data)
    session.add(stored)
    session.commit()
    return {'id': stored.id, 'name': stored.name, 'size': stored.size}


@admin.delete('/files/{file_id}', status_code=status.HTTP_204_NO_CONTENT)
def delete_file(file_id: DocId, session: DB, _: AdminUser) -> Response:
    stored = session.get(StoredFile, file_id)
    if stored:
        session.delete(stored)
        session.commit()
    media_path('files', file_id).unlink(missing_ok=True)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Админ: входящие и благодарности ----------


@admin.get('/inbox')
def inbox(session: DB, _: AdminUser) -> list[dict[str, Any]]:
    items = session.scalars(select(InboxItem).order_by(InboxItem.ts.desc()))
    return [
        {
            'id': item.id,
            'kind': item.kind,
            'status': item.status,
            'text': item.text,
            'name': item.name,
            'topic': item.topic,
            'contact': item.contact,
            'ts': item.ts,
        }
        for item in items
    ]


def inbox_item(session: Session, item_id: str) -> InboxItem:
    item = session.get(InboxItem, item_id)
    if not item:
        raise HTTPException(status.HTTP_404_NOT_FOUND)
    return item


@admin.patch('/inbox/{item_id}')
def set_inbox_status(item_id: DocId, data: InboxStatusIn, session: DB, _: AdminUser) -> dict[str, str]:
    item = inbox_item(session, item_id)
    item.status = data.status
    session.commit()
    return {'id': item.id, 'status': item.status}


@admin.post('/inbox/{item_id}/approve', status_code=status.HTTP_201_CREATED)
def approve_thanks(item_id: DocId, data: ApproveIn, session: DB, _: AdminUser) -> dict[str, Any]:
    """Публикует записку на стене (с правками админа) и отмечает её во входящих одобренной."""
    item = inbox_item(session, item_id)
    if item.kind != 'thanks':
        raise HTTPException(status.HTTP_400_BAD_REQUEST, 'Публиковать можно только благодарности')
    thanks = Thanks(id=new_id('th'), text=data.text.strip(), name=item.name, src=item.id, ts=now_ms())
    session.add(thanks)
    item.status = 'approved'
    session.commit()
    return thanks_json(thanks)


@admin.delete('/thanks/{thanks_id}', status_code=status.HTTP_204_NO_CONTENT)
def unpublish_thanks(thanks_id: DocId, session: DB, _: AdminUser) -> Response:
    thanks = session.get(Thanks, thanks_id)
    if thanks:
        session.delete(thanks)
        session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
