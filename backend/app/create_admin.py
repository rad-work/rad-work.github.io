"""Добавляет админа или меняет пароль существующего.

    python -m app.create_admin admin@example.com

Пароль спрашивается в терминале (или берётся из переменной ADMIN_PASSWORD).
Удалить админа: python -m app.create_admin admin@example.com --delete
"""

import argparse
import getpass
import os
import sys

from .auth import hash_password
from .db import SessionLocal, create_tables
from .models import Admin

MIN_PASSWORD_LENGTH = 10


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('email')
    parser.add_argument('--delete', action='store_true', help='удалить админа')
    args = parser.parse_args()
    email = args.email.strip().lower()

    create_tables()
    with SessionLocal() as session:
        admin = session.query(Admin).filter(Admin.email == email).one_or_none()
        if args.delete:
            if admin:
                session.delete(admin)
                session.commit()
            print('Админ удалён' if admin else 'Такого админа нет')
            return

        password = os.environ.get('ADMIN_PASSWORD') or getpass.getpass('Пароль: ')
        if len(password) < MIN_PASSWORD_LENGTH:
            sys.exit(f'Пароль должен быть не короче {MIN_PASSWORD_LENGTH} символов')
        if not os.environ.get('ADMIN_PASSWORD') and getpass.getpass('Ещё раз: ') != password:
            sys.exit('Пароли не совпадают')

        if admin:
            admin.password_hash = hash_password(password)
        else:
            session.add(Admin(email=email, password_hash=hash_password(password)))
        session.commit()
        print('Пароль обновлён' if admin else 'Админ добавлен', email)


if __name__ == '__main__':
    main()
