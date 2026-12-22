"""Перенос данных из Firestore в Postgres и папку media.

1. Firebase Console → Project settings → Service accounts → Generate new private key.
   Сохраните файл вне репозитория (или с окончанием .service-account.json — такие git игнорирует).
2. pip install -r requirements-migrate.txt
3. Из папки backend, с теми же DATABASE_URL и MEDIA_DIR, что у API:

       python -m scripts.import_firestore --credentials ~/vrpuls.service-account.json --dry-run
       python -m scripts.import_firestore --credentials ~/vrpuls.service-account.json

Как запустить внутри контейнера API (локально) — см. backend/README.md, «Перенос из Firebase в локальную базу».

Скрипт можно запускать повторно: записи с теми же id перезаписываются, id сохраняются,
поэтому ссылки в постах («ph:<id>» на фото, id файлов) продолжают работать.

Не переносится:
- админы: пароли Firebase Auth не выгрузить — заведите их заново (python -m app.create_admin);
- коллекция ideas: сайт её не использует.
"""

import argparse
import base64
import binascii
import re
import sys
from datetime import datetime
from typing import Any

from google.cloud import firestore

from app.db import SessionLocal, create_tables
from app.models import Event, InboxItem, Photo, Post, Setting, StoredFile, Thanks
from app.storage import ID_PATTERN, media_path, write_atomic

DATA_URL_RE = re.compile(r'^data:([^;,]+)(;base64)?,(.*)$', re.S)
CHUNK_ID_RE = re.compile(r'^(.+)_(\d+)$')
ID_RE = re.compile(ID_PATTERN)


def plain(value: Any) -> Any:
    """Значения Firestore → JSON: даты в миллисекунды, вложенные структуры рекурсивно."""
    if isinstance(value, datetime):
        return int(value.timestamp() * 1000)
    if isinstance(value, dict):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, list):
        return [plain(item) for item in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)  # ссылки на документы, геоточки — в базе сайта их нет, но не падаем


def ms(value: Any) -> int:
    value = plain(value)
    return int(value) if isinstance(value, (int, float)) else 0


def safe_id(doc_id: str, what: str, problems: list[str]) -> bool:
    if ID_RE.match(doc_id):
        return True
    problems.append(f'{what} {doc_id!r}: id с недопустимыми символами, пропущен')
    return False


class Importer:
    def __init__(self, client: firestore.Client, session, dry_run: bool):
        self.client = client
        self.session = session
        self.dry_run = dry_run
        self.counts: dict[str, int] = {}
        self.problems: list[str] = []

    def count(self, name: str) -> None:
        self.counts[name] = self.counts.get(name, 0) + 1

    def save(self, row) -> None:
        if not self.dry_run:
            self.session.merge(row)

    def write_media(self, kind: str, item_id: str, data: bytes) -> None:
        if not self.dry_run:
            write_atomic(media_path(kind, item_id), data)

    def docs(self, collection: str):
        return self.client.collection(collection).stream()

    def documents(self) -> None:
        for collection, model in (('posts', Post), ('events', Event)):
            for doc in self.docs(collection):
                if safe_id(doc.id, collection, self.problems):
                    self.save(model(id=doc.id, data=plain(doc.to_dict() or {})))
                    self.count(collection)

        for doc in self.docs('settings'):
            if doc.id in ('quote', 'links'):
                self.save(Setting(id=doc.id, data=plain(doc.to_dict() or {})))
                self.count('settings')
            else:
                self.problems.append(f'settings/{doc.id}: сайт такую настройку не читает, пропущена')
        texts = self.client.collection('content').document('texts').get()
        if texts.exists:
            self.save(Setting(id='texts', data=plain(texts.to_dict() or {})))
            self.count('settings')

    def photos(self) -> None:
        for doc in self.docs('photos'):
            if not safe_id(doc.id, 'photos', self.problems):
                continue
            data = doc.to_dict() or {}
            match = DATA_URL_RE.match(data.get('d') or '')
            if not match or not match.group(2):
                self.problems.append(f'photos/{doc.id}: нет фото в формате data:…;base64, пропущено')
                continue
            try:
                content = base64.b64decode(match.group(3), validate=False)
            except (binascii.Error, ValueError):
                self.problems.append(f'photos/{doc.id}: base64 не читается, пропущено')
                continue
            self.write_media('photos', doc.id, content)
            self.save(Photo(id=doc.id, content_type=match.group(1), size=len(content), ts=ms(data.get('ts'))))
            self.count('photos')

    def files(self) -> None:
        metas: dict[str, dict] = {}
        chunks: dict[str, dict[int, str]] = {}
        for doc in self.docs('files'):
            data = doc.to_dict() or {}
            chunk = CHUNK_ID_RE.match(doc.id)
            if 'name' in data:
                metas[doc.id] = data
            elif chunk and 'd' in data:
                chunks.setdefault(chunk.group(1), {})[int(chunk.group(2))] = data['d']
        for file_id, meta in metas.items():
            if not safe_id(file_id, 'files', self.problems):
                continue
            parts = chunks.get(file_id, {})
            count = int(meta.get('n') or 1)
            missing = [i for i in range(count) if i not in parts]
            if missing:
                self.problems.append(f'files/{file_id} ({meta["name"]}): нет частей {missing}, пропущен')
                continue
            try:
                content = base64.b64decode(''.join(parts[i] for i in range(count)))
            except (binascii.Error, ValueError):
                self.problems.append(f'files/{file_id} ({meta["name"]}): base64 не читается, пропущен')
                continue
            self.write_media('files', file_id, content)
            self.save(StoredFile(id=file_id, name=str(meta['name'])[:255], size=len(content), ts=ms(meta.get('ts'))))
            self.count('files')

    def thanks(self) -> None:
        for doc in self.docs('thanks'):
            if not safe_id(doc.id, 'thanks', self.problems):
                continue
            data = doc.to_dict() or {}
            self.save(
                Thanks(
                    id=doc.id,
                    text=str(data.get('text') or ''),
                    name=str(data.get('name') or '')[:100],
                    src=data.get('src'),
                    ts=ms(data.get('ts')),
                )
            )
            self.count('thanks')

    def inbox(self) -> None:
        # care/<uid>/items/<id>: документ care/<uid> может быть пустым, поэтому list_documents
        for user in self.client.collection('care').list_documents():
            for doc in user.collection('items').stream():
                if not safe_id(doc.id, 'care items', self.problems):
                    continue
                data = doc.to_dict() or {}
                self.save(
                    InboxItem(
                        id=doc.id,
                        kind=data.get('kind') or 'care',
                        status=data.get('status') or 'new',
                        text=str(data.get('text') or ''),
                        name=str(data.get('name') or '')[:100],
                        topic=str(data.get('topic') or '')[:200],
                        contact=str(data.get('contact') or '')[:200],
                        ts=ms(data.get('ts')),
                    )
                )
                self.count('inbox')

    def run(self) -> None:
        self.documents()
        self.photos()
        self.files()
        self.thanks()
        self.inbox()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--credentials', required=True, help='JSON-ключ service account из Firebase Console')
    parser.add_argument('--dry-run', action='store_true', help='только прочитать Firestore и показать, что будет перенесено')
    args = parser.parse_args()

    client = firestore.Client.from_service_account_json(args.credentials)
    if not args.dry_run:
        create_tables()
    with SessionLocal() as session:
        importer = Importer(client, session, args.dry_run)
        importer.run()
        if not args.dry_run:
            session.commit()

    print('Пробный запуск, ничего не записано.' if args.dry_run else 'Перенесено:')
    for name, number in sorted(importer.counts.items()):
        print(f'  {name}: {number}')
    if importer.problems:
        print('\nПропущено:', file=sys.stderr)
        for problem in importer.problems:
            print('  ' + problem, file=sys.stderr)


if __name__ == '__main__':
    main()
