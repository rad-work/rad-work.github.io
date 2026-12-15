import os
import tempfile
from pathlib import Path

# Настройки до импорта приложения: своя база и папка для файлов на время тестов
_tmp = Path(tempfile.mkdtemp(prefix='vrritm-tests-'))
os.environ.setdefault('DATABASE_URL', f'sqlite:///{_tmp / "test.db"}')
os.environ['MEDIA_DIR'] = str(_tmp / 'media')
os.environ['SECRET_KEY'] = 'test-secret'
os.environ['ALLOWED_ORIGINS'] = 'http://localhost:8081'

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.auth import hash_password  # noqa: E402
from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Admin  # noqa: E402
from app.ratelimit import forms_limit, login_limit  # noqa: E402

ADMIN_EMAIL = 'admin@example.com'
ADMIN_PASSWORD = 'correct-horse-battery'


@pytest.fixture
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    forms_limit.hits.clear()
    login_limit.hits.clear()
    with SessionLocal() as session:
        session.add(Admin(email=ADMIN_EMAIL, password_hash=hash_password(ADMIN_PASSWORD)))
        session.commit()
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def admin_headers(client):
    response = client.post('/api/auth/login', json={'email': ADMIN_EMAIL, 'password': ADMIN_PASSWORD})
    assert response.status_code == 200
    return {'Authorization': 'Bearer ' + response.json()['token']}
