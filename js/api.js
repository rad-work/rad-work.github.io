/* ===== Связь с API сайта (FastAPI + Postgres) =====
 * Данные сайта приходят одним запросом /api/site и обновляются раз в минуту.
 * Админ входит по почте и паролю и получает токен; токен хранится в localStorage.
 * Бекенд лежит в папке backend/.
 */

/**
 * Адрес API. Пустой — сайт работает на встроенном контенте без базы.
 * На сервере сайт и API стоят за одним Caddy, поэтому API — на том же адресе, что и сайт.
 */
function detectApiBase() {
  if (location.protocol === 'file:' || location.hostname.endsWith('.github.io')) return ''; // копия без бекенда
  const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (isLocal && location.port === '8081') return 'http://localhost:8010'; // разработка: http.server + API в Docker
  return location.origin;
}
const API_BASE = detectApiBase();
const SITE_REFRESH_MS = 60000;
const INBOX_REFRESH_MS = 30000;
const ADMIN_TOKEN_KEY = 'vrritm-admin-token';

function readSavedToken() {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY);
  } catch (error) {
    return null; // хранилище недоступно (например, приватный режим)
  }
}

function saveToken(token) {
  adminToken = token;
  try {
    if (token) localStorage.setItem(ADMIN_TOKEN_KEY, token);
    else localStorage.removeItem(ADMIN_TOKEN_KEY);
  } catch (error) {
    /* токен останется только до перезагрузки страницы */
  }
}

let adminToken = readSavedToken();

/**
 * Запрос к API. body — объект (уйдёт как JSON) или FormData (загрузка файла).
 * Ошибка содержит status и message — текст ошибки от сервера (например, «ext:exe» или «size»).
 */
async function apiRequest(method, path, body) {
  if (!API_BASE) throw new Error('api');
  const headers = {};
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  if (adminToken && /^\/api\/(admin|auth\/me)/.test(path)) headers.Authorization = 'Bearer ' + adminToken;
  const response = await fetch(API_BASE + path, { method, headers, body: payload });
  if (response.status === 401 && headers.Authorization) forgetAdmin();
  if (!response.ok) {
    let detail = '';
    try {
      detail = (await response.json()).detail;
    } catch (error) {
      /* ответ без JSON */
    }
    const error = new Error(typeof detail === 'string' ? detail : 'http ' + response.status);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

/** Изменение из админки: после записи сразу подтягиваем свежие данные сайта. */
async function adminWrite(method, path, body) {
  const result = await apiRequest(method, path, body);
  await loadSite().catch(() => {});
  return result;
}

/* ----- Данные сайта ----- */

/* Последние полученные части данных (JSON-строкой): перерисовываем только то, что изменилось */
const lastSiteParts = {};

function partChanged(name, value) {
  const json = JSON.stringify(value);
  if (lastSiteParts[name] === json) return false;
  lastSiteParts[name] = json;
  return true;
}

/** Загружает данные сайта; браузер сам переспрашивает их по ETag, поэтому без изменений ответ пустой. */
async function loadSite() {
  if (!API_BASE) throw new Error('api');
  const response = await fetch(API_BASE + '/api/site');
  if (!response.ok) throw new Error('site ' + response.status);
  const site = await response.json();
  const wasOffline = dbFailed;
  apiOnline = true;
  dbFailed = false;
  applySite(site);
  if (wasOffline) checkAdmin(); // сервер снова доступен — проверяем сохранённый вход
}

function applySite(site) {
  const settings = site.settings || {};

  if (partChanged('events', site.events)) {
    store.events = site.events || {};
    rebuildEvents();
    refreshAfterEventsChange();
  }

  if (partChanged('texts', settings.texts)) {
    store.texts = ((settings.texts || {}).pairs || []).map(pair => [pair.o, pair.n]);
    rebuildTextReplacements();
    applyTextReplacements();
  }

  const quoteChanged = partChanged('quote', settings.quote);
  const linksChanged = partChanged('links', settings.links);
  if (quoteChanged || linksChanged) {
    store.quote = settings.quote || null;
    store.links = settings.links || null;
    renderUsefulLinks();
    repaintPosts();
  }

  if (partChanged('posts', site.posts)) {
    store.posts = Object.fromEntries(
      Object.entries(site.posts || {}).map(([id, doc]) => [id, Object.assign({}, doc, { id })]),
    );
    repaintPosts();
  }

  if (partChanged('thanks', site.thanks)) {
    store.thanks = site.thanks || [];
    drawThanks();
    if ($('#admin-panel') && !adminState.draft && !isTypingInAdmin()) renderAdmin();
  }
}

/** Опрашивает API раз в минуту, пока вкладка видна, и сразу — когда на неё вернулись. */
function watchSite() {
  const refresh = () => {
    if (document.visibilityState === 'visible') loadSite().catch(() => {});
  };
  setInterval(refresh, SITE_REFRESH_MS);
  document.addEventListener('visibilitychange', refresh);
}

/** Первая загрузка. Если API недоступен, сайт работает на встроенном контенте. */
async function initApi() {
  try {
    await loadSite();
  } catch (error) {
    apiOnline = false;
    dbFailed = true;
    isAdmin = false;
    drawThanks();
    if ($('#admin-panel')) renderAdmin();
  }
  if (!API_BASE) return;
  watchSite(); // если сервер был недоступен и вернулся, данные подтянутся сами
  setInterval(loadInbox, INBOX_REFRESH_MS);
  if (apiOnline) await checkAdmin();
}

/* ----- Вход админа ----- */

/** Проверяет сохранённый токен. */
async function checkAdmin() {
  if (!adminToken) {
    isAdmin = false;
    onAuthChanged();
    return;
  }
  try {
    await apiRequest('GET', '/api/auth/me');
    isAdmin = true;
  } catch (error) {
    isAdmin = false; // токен истёк или отозван (тогда apiRequest уже забыл его), либо нет связи
  }
  onAuthChanged();
}

async function loginAdmin(email, password) {
  const { token } = await apiRequest('POST', '/api/auth/login', { email, password });
  saveToken(token);
  isAdmin = true;
  onAuthChanged();
}

function forgetAdmin() {
  saveToken(null);
  isAdmin = false;
  store.inbox = null;
  adminState.draft = null;
  if ($('#admin-panel')) renderAdmin();
}

function onAuthChanged() {
  if (isAdmin) loadInbox();
  else store.inbox = null;
  if ($('#admin-panel')) renderAdmin();
}
