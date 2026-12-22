from conftest import ADMIN_EMAIL, ADMIN_PASSWORD


def test_site_is_empty_at_start(client):
    response = client.get('/api/site')
    assert response.status_code == 200
    assert response.json() == {'posts': {}, 'events': {}, 'settings': {}, 'thanks': []}


def test_site_etag_gives_304_when_nothing_changed(client, admin_headers):
    etag = client.get('/api/site').headers['etag']
    assert client.get('/api/site', headers={'If-None-Match': etag}).status_code == 304
    client.put('/api/admin/posts/p1', json={'t': 'Новый'}, headers=admin_headers)
    assert client.get('/api/site', headers={'If-None-Match': etag}).status_code == 200


def test_login(client):
    assert client.post('/api/auth/login', json={'email': ADMIN_EMAIL, 'password': 'wrong'}).status_code == 401
    assert client.post('/api/auth/login', json={'email': 'no@example.com', 'password': 'x'}).status_code == 401
    response = client.post('/api/auth/login', json={'email': ' Admin@Example.com ', 'password': ADMIN_PASSWORD})
    assert response.status_code == 200
    me = client.get('/api/auth/me', headers={'Authorization': 'Bearer ' + response.json()['token']})
    assert me.json() == {'email': ADMIN_EMAIL}


def test_login_is_rate_limited(client):
    codes = [
        client.post('/api/auth/login', json={'email': ADMIN_EMAIL, 'password': 'wrong'}).status_code
        for _ in range(11)
    ]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


def test_admin_endpoints_need_token(client):
    assert client.put('/api/admin/posts/p1', json={}).status_code == 401
    assert client.get('/api/admin/inbox').status_code == 401
    bad = {'Authorization': 'Bearer nonsense'}
    assert client.get('/api/admin/inbox', headers=bad).status_code == 401


def test_posts_events_settings_roundtrip(client, admin_headers):
    post = {'t': 'Заголовок', 'section': 'charity', 'custom': True, 'ts': 1, 'id': 'ignored'}
    assert client.put('/api/admin/posts/p1', json=post, headers=admin_headers).status_code == 200
    assert client.put('/api/admin/events/ev__x', json={'hidden': True}, headers=admin_headers).status_code == 200
    quote = {'label': 'Цитата', 'p': ['Абзац'], 'by': 'Автор'}
    assert client.put('/api/admin/settings/quote', json=quote, headers=admin_headers).status_code == 200
    assert client.put('/api/admin/settings/unknown', json={}, headers=admin_headers).status_code == 404

    site = client.get('/api/site').json()
    assert site['posts'] == {'p1': {'t': 'Заголовок', 'section': 'charity', 'custom': True, 'ts': 1}}
    assert site['events'] == {'ev__x': {'hidden': True}}
    assert site['settings'] == {'quote': quote}

    client.put('/api/admin/posts/p1', json={'t': 'Другой'}, headers=admin_headers)
    assert client.get('/api/site').json()['posts'] == {'p1': {'t': 'Другой'}}

    assert client.delete('/api/admin/posts/p1', headers=admin_headers).status_code == 204
    assert client.delete('/api/admin/settings/quote', headers=admin_headers).status_code == 204
    site = client.get('/api/site').json()
    assert site['posts'] == {} and site['settings'] == {}


def test_bad_doc_id_is_rejected(client, admin_headers):
    assert client.put('/api/admin/posts/a.b', json={}, headers=admin_headers).status_code == 422


def test_photo_upload_and_download(client, admin_headers):
    jpeg = b'\xff\xd8\xff\xe0fake-jpeg'
    response = client.post(
        '/api/admin/photos', files={'file': ('blob', jpeg, 'image/jpeg')}, headers=admin_headers
    )
    assert response.status_code == 201
    photo = client.get('/api/photos/' + response.json()['id'])
    assert photo.status_code == 200
    assert photo.content == jpeg
    assert photo.headers['content-type'] == 'image/jpeg'
    bad = client.post('/api/admin/photos', files={'file': ('x.html', b'<b>', 'text/html')}, headers=admin_headers)
    assert bad.status_code == 415
    assert client.get('/api/photos/missing').status_code == 404


def test_file_upload_download_delete(client, admin_headers):
    response = client.post(
        '/api/admin/files', files={'file': ('Отчёт.pdf', b'%PDF-1.4 data', 'application/pdf')}, headers=admin_headers
    )
    assert response.status_code == 201
    meta = response.json()
    assert meta['name'] == 'Отчёт.pdf' and meta['size'] == 13
    download = client.get('/api/files/' + meta['id'])
    assert download.content == b'%PDF-1.4 data'
    assert download.headers['content-type'] == 'application/octet-stream'
    assert 'attachment' in download.headers['content-disposition']

    assert client.delete('/api/admin/files/' + meta['id'], headers=admin_headers).status_code == 204
    assert client.get('/api/files/' + meta['id']).status_code == 404

    exe = client.post('/api/admin/files', files={'file': ('a.exe', b'MZ', 'application/x')}, headers=admin_headers)
    assert exe.status_code == 415
    assert exe.json()['detail'] == 'ext:exe'


def test_file_size_limit(client, admin_headers):
    big = b'0' * (8 * 1024 * 1024 + 1)
    response = client.post('/api/admin/files', files={'file': ('big.zip', big, 'application/zip')}, headers=admin_headers)
    assert response.status_code == 413


def test_thanks_moderation(client, admin_headers):
    assert client.post('/api/thanks', json={'text': 'Оле за помощь', 'name': 'Петя'}).status_code == 201
    assert client.post('/api/thanks', json={'text': ''}).status_code == 422
    assert client.get('/api/site').json()['thanks'] == []

    inbox = client.get('/api/admin/inbox', headers=admin_headers).json()
    assert len(inbox) == 1 and inbox[0]['kind'] == 'thanks' and inbox[0]['status'] == 'new'

    item_id = inbox[0]['id']
    response = client.post(f'/api/admin/inbox/{item_id}/approve', json={'text': 'Оле за помощь!'}, headers=admin_headers)
    assert response.status_code == 201
    wall = client.get('/api/site').json()['thanks']
    assert [(note['text'], note['name']) for note in wall] == [('Оле за помощь!', 'Петя')]
    assert client.get('/api/admin/inbox', headers=admin_headers).json()[0]['status'] == 'approved'

    assert client.delete('/api/admin/thanks/' + wall[0]['id'], headers=admin_headers).status_code == 204
    assert client.get('/api/site').json()['thanks'] == []


def test_care_request(client, admin_headers):
    data = {'text': 'Нужна помощь', 'topic': 'Здоровье', 'contact': '@petya'}
    assert client.post('/api/care', json=data).status_code == 201
    [item] = client.get('/api/admin/inbox', headers=admin_headers).json()
    assert item['kind'] == 'care' and item['topic'] == 'Здоровье' and item['contact'] == '@petya'

    patch = client.patch('/api/admin/inbox/' + item['id'], json={'status': 'done'}, headers=admin_headers)
    assert patch.json()['status'] == 'done'
    assert client.patch('/api/admin/inbox/' + item['id'], json={'status': 'x'}, headers=admin_headers).status_code == 422
    # Обращение не публикуется как благодарность
    approve = client.post(f'/api/admin/inbox/{item["id"]}/approve', json={'text': 'x'}, headers=admin_headers)
    assert approve.status_code == 400


def test_forms_are_rate_limited(client):
    codes = [client.post('/api/care', json={'text': 'спам'}).status_code for _ in range(11)]
    assert codes[-1] == 429


def test_cors_allows_site_origin(client):
    response = client.options(
        '/api/admin/inbox',
        headers={'Origin': 'http://localhost:8081', 'Access-Control-Request-Method': 'GET',
                 'Access-Control-Request-Headers': 'authorization'},
    )
    assert response.headers['access-control-allow-origin'] == 'http://localhost:8081'
