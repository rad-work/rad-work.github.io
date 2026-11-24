/* ===== Админ-панель: состояние, сохранение в базу, кнопки и формы ===== */

const adminState = {
  tab: 'posts', // открытая вкладка
  draft: null, // пост в редакторе
  message: '', // сообщение под вкладками
  careFilter: 'new', // какие обращения в Службу заботы показывать
};

function adminPage() {
  return '<div id="admin-panel"></div>';
}

/** Строка заголовка панели; справа — кнопка «Выйти», когда админ вошёл. */
function adminHeaderHTML(withLogout) {
  const account = withLogout
    ? '<div class="admin-account"><span class="small-print">Вы вошли как администратор</span><button type="button" data-action="logout">Выйти</button></div>'
    : '';
  return `<div class="admin-top"><h1 class="page-title">Админ-панель</h1>${account}</div>`;
}

function loginFormHTML() {
  return `<form class="login-form form" data-admin-form="login">
      <p>Вход для администраторов сайта.</p>
      <label class="field-label" for="login-email">Почта</label>
      <input id="login-email" type="email" autocomplete="username" required>
      <label class="field-label" for="login-password">Пароль</label>
      <input id="login-password" type="password" autocomplete="current-password" required>
      <div class="form-status" id="login-error" role="alert"></div>
      <button class="btn" type="submit">Войти</button>
    </form>`;
}

const ADMIN_TAB_RENDERERS = {
  posts: postsTabHTML,
  thanks: thanksTabHTML,
  care: careTabHTML,
  quote: quoteTabHTML,
};

/** Рисует панель: проверку доступа, форму входа или вкладки. */
function renderAdmin() {
  const panel = $('#admin-panel');
  if (!panel) return;
  if (isAdmin === null) {
    panel.innerHTML = adminHeaderHTML(false) + '<p class="empty">Проверяем доступ…</p>';
    return;
  }
  if (!isLoggedIn) {
    if (!panel.querySelector('.login-form')) panel.innerHTML = adminHeaderHTML(false) + loginFormHTML();
    return;
  }
  const notAdminWarning = isAdmin
    ? ''
    : `<div class="warning">Вход выполнен, но этой учётной записи нет в списке администраторов: изменения не сохранятся. Добавьте в Firestore документ admins/${escapeHtml(userId || '')}.</div>`;
  panel.innerHTML =
    adminHeaderHTML(true) +
    notAdminWarning +
    adminTabsHTML() +
    ADMIN_TAB_RENDERERS[adminState.tab]();
}

/** Пользователь печатает в поле админки — тогда панель не перерисовываем, чтобы не сбить ввод. */
function isTypingInAdmin() {
  const active = document.activeElement;
  return !!(
    active &&
    active.closest &&
    active.closest('#admin-panel') &&
    /INPUT|TEXTAREA|SELECT/.test(active.tagName)
  );
}

let flashTimer = null;

/** Сообщение под вкладками; через 3,5 секунды исчезает. */
function flashMessage(message) {
  adminState.message = message;
  const flash = $('#admin-flash');
  if (flash) flash.textContent = message;
  if (!adminState.draft && !isTypingInAdmin()) renderAdmin();
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    adminState.message = '';
    const line = $('#admin-flash');
    if (line) line.textContent = '';
  }, 3500);
}

/* ----- Сохранение в базу ----- */

/** Записывает документ поста целиком: прежние поля плюс новые. */
async function savePostDoc(key, fields) {
  const doc = Object.assign({}, (store.posts || {})[key], fields);
  delete doc.id;
  await db.collection('posts').doc(key).set(doc);
}

async function createPostDoc(fields) {
  const id = 'p' + Date.now().toString(36);
  await db
    .collection('posts')
    .doc(id)
    .set(Object.assign({}, fields, { custom: true, ts: Date.now() }));
}

/** Кладёт фото в коллекцию photos и возвращает ссылку на него для поста («ph:<id>»). */
async function uploadPhoto(dataUrl) {
  const id = 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  store.photos = store.photos || {};
  store.photos[id] = { d: dataUrl };
  await db.collection('photos').doc(id).set({ d: dataUrl, ts: Date.now() });
  return 'ph:' + id;
}

/* ----- Входящие: обращения в Службу заботы и благодарности на модерации ----- */

const inboxItems = () => store.inbox || [];
const inboxKind = item => item.kind || 'care';
const inboxStatus = item => item.status || 'new';
const newThanksCount = () =>
  inboxItems().filter(item => inboxKind(item) === 'thanks' && inboxStatus(item) === 'new').length;
const newCareCount = () =>
  inboxItems().filter(item => inboxKind(item) === 'care' && inboxStatus(item) === 'new').length;

/* Обращения сотрудника лежат в care/<uid>/items/<id> */
const inboxItemsOf = uid => db.collection('care').doc(uid).collection('items');

/** Загружает входящие всех сотрудников, новые сверху. Только для админа. */
async function loadInbox() {
  if (!db || !isAdmin) return;
  try {
    const users = await db.collection('care').get();
    const items = [];
    for (const user of users.docs) {
      const userItems = await inboxItemsOf(user.id).get();
      userItems.docs.forEach(doc => items.push(Object.assign(doc.data(), { id: doc.id, uid: user.id })));
    }
    items.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    store.inbox = items;
    if ($('#admin-panel') && !adminState.draft && !isTypingInAdmin()) renderAdmin();
  } catch (error) {
    /* нет доступа или сети — оставляем прежний список */
  }
}

/* ----- Кнопки с data-action: имя действия → обработчик(параметры кнопки из data-атрибутов) ----- */

const ADMIN_ACTIONS = {
  /* посты */
  'post-new': () => {
    adminState.draft = {
      key: null,
      section: 'charity',
      sections: ['charity'],
      title: '',
      description: '',
      body: '',
      tag: '',
      photos: [],
      files: [],
      removedFiles: [],
      hidden: false,
    };
    renderAdmin();
  },
  'post-edit': ({ key }) => {
    const row = adminPostRows().find(item => item.key === key);
    adminState.draft = {
      key,
      section: row.section,
      sections: row.shownIn.slice(),
      originalSection: row.custom ? null : row.section, // встроенный пост всегда остаётся в своём разделе
      isCustom: row.custom,
      title: row.t,
      description: row.d || '',
      body: row.body || '',
      tag: row.tag || '',
      photos: [row.img, ...(row.imgs || [])].filter(Boolean),
      files: (row.files || []).slice(),
      removedFiles: [],
      hidden: !!row.hidden,
    };
    renderAdmin();
  },
  'post-toggle': async ({ key, section }) => {
    const post = postsInSection(section).find(item => item.key === key);
    await savePostDoc(key, { section, hidden: !post.hidden });
    flashMessage(post.hidden ? 'Показано на сайте' : 'Скрыто с сайта');
  },
  'post-delete': async ({ key }) => {
    await db.collection('posts').doc(key).delete();
    flashMessage('Удалено');
  },
  'post-reset': async ({ key }) => {
    await db.collection('posts').doc(key).delete();
    flashMessage('Возвращён исходный вариант');
  },
  'draft-cancel': () => {
    adminState.draft = null;
    renderAdmin();
  },

  /* фото и файлы в редакторе поста */
  'photo-crop': ({ index }) => {
    const position = Number(index);
    const url = imageUrl(adminState.draft.photos[position]);
    if (!url) return;
    openCropDialog(url, async dataUrl => {
      try {
        adminState.draft.photos[position] = await uploadPhoto(dataUrl);
        repaintEditorPhotos();
      } catch (error) {
        flashMessage('Не удалось сохранить фото.');
      }
    });
  },
  'photo-remove': ({ index }) => {
    adminState.draft.photos.splice(Number(index), 1);
    repaintEditorPhotos();
  },
  'photo-left': ({ index }) => movePhoto(Number(index), Number(index) - 1),
  'photo-right': ({ index }) => movePhoto(Number(index), Number(index) + 1),
  'file-remove': ({ index }) => {
    const [removed] = adminState.draft.files.splice(Number(index), 1);
    if (removed) adminState.draft.removedFiles.push(removed); // удалим из базы при сохранении поста
    repaintEditorFiles();
  },

  /* благодарности и Служба заботы */
  'thanks-approve': params => moderateThanks(params, true),
  'thanks-reject': params => moderateThanks(params, false),
  'thanks-unpublish': async ({ id }) => {
    await db.collection('thanks').doc(id).delete();
    flashMessage('Снято с публикации');
  },
  'care-status': async ({ uid, id, status }) => {
    await inboxItemsOf(uid).doc(id).update({ status });
    await loadInbox();
    flashMessage(status === 'done' ? 'Отмечено обработанным' : 'Возвращено в новые');
  },
  'inbox-reload': async () => {
    await loadInbox();
    flashMessage('Обновлено');
  },

  /* цитата, выход */
  'quote-reset': async () => {
    await db.collection('settings').doc('quote').delete();
    flashMessage('Возвращена исходная цитата');
  },
  logout: async () => {
    isLoggedIn = false;
    isAdmin = false;
    adminState.draft = null;
    location.hash = '#home';
    await auth.signOut();
  },
};

/** Ставит фото с места from на место to, остальные сдвигаются; первое фото — обложка. */
function movePhoto(from, to) {
  const photos = adminState.draft.photos;
  if (from === to || to < 0 || to >= photos.length) return;
  photos.splice(to, 0, ...photos.splice(from, 1));
  repaintEditorPhotos();
}

/* ----- Порядок фото перетаскиванием: карточку фото бросают на место другой ----- */

let draggedPhotoIndex = null;

/** Карточка фото под указателем (в Firefox событие может прийти от текстового узла). */
function photoItemAt(event) {
  const target = event.target instanceof Element ? event.target : event.target.parentElement;
  return target && target.closest('#post-photos .photo-item');
}

const clearDropTarget = () =>
  document
    .querySelectorAll('.photo-item.is-drop-target')
    .forEach(item => item.classList.remove('is-drop-target'));

document.addEventListener('dragstart', event => {
  const item = photoItemAt(event);
  if (!item) return;
  draggedPhotoIndex = Number(item.dataset.photoIndex);
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', ''); // без данных Firefox не начинает перетаскивание
  item.classList.add('is-dragging');
});
document.addEventListener('dragover', event => {
  const item = photoItemAt(event);
  if (!item || draggedPhotoIndex === null) return;
  event.preventDefault(); // разрешает бросить фото сюда
  event.dataTransfer.dropEffect = 'move';
  if (item.classList.contains('is-drop-target')) return;
  clearDropTarget();
  if (Number(item.dataset.photoIndex) !== draggedPhotoIndex) item.classList.add('is-drop-target');
});
document.addEventListener('drop', event => {
  const item = photoItemAt(event);
  if (!item || draggedPhotoIndex === null) return;
  event.preventDefault();
  const from = draggedPhotoIndex;
  draggedPhotoIndex = null; // после перерисовки исходной карточки нет, dragend до документа может не дойти
  movePhoto(from, Number(item.dataset.photoIndex));
});
document.addEventListener('dragend', () => {
  draggedPhotoIndex = null;
  clearDropTarget();
  document.querySelectorAll('.photo-item.is-dragging').forEach(item => item.classList.remove('is-dragging'));
});

/** Публикует записку (текст можно было поправить в поле) или отклоняет её. */
async function moderateThanks({ uid, id }, approve) {
  const item = inboxItems().find(entry => entry.id === id);
  const textarea = document.getElementById('thanks-edit-' + id);
  const text = (textarea ? textarea.value : item.text).trim();
  if (approve) await db.collection('thanks').add({ text, name: item.name || '', ts: Date.now(), src: id });
  await inboxItemsOf(uid)
    .doc(id)
    .update({ status: approve ? 'approved' : 'rejected' });
  await loadInbox();
  flashMessage(approve ? 'Записка опубликована' : 'Записка отклонена');
}

async function runAdminAction(button) {
  if (!db) return;
  const action = ADMIN_ACTIONS[button.dataset.action];
  if (!action) return;
  try {
    await action(button.dataset);
  } catch (error) {
    flashMessage('Не удалось сохранить. Проверьте доступ и попробуйте ещё раз.');
  }
}

/* Отмеченные разделы запоминаются в черновике, чтобы пережить перерисовку редактора */
document.addEventListener('change', event => {
  if (event.target.closest && event.target.closest('#post-sections') && adminState.draft) {
    adminState.draft.sections = selectedSections();
  }
});

onClick('[data-admin-tab]', button => {
  adminState.tab = button.dataset.adminTab;
  adminState.draft = null;
  renderAdmin();
});
onClick('[data-care-filter]', button => {
  adminState.careFilter = button.dataset.careFilter;
  renderAdmin();
});
onClick('[data-action]', runAdminAction);

/* ----- Загрузка файлов: вложения к посту и фото поста ----- */

document.addEventListener('change', async event => {
  const input = event.target;
  if (!input.matches || !input.matches('input[type=file]')) return;
  if (!input.files || !input.files[0]) return;
  if (input.id === 'post-file-input') {
    await attachFiles(input);
    return;
  }
  if (input.id !== 'post-photo-input') return;
  try {
    for (const photo of [...input.files]) {
      const dataUrl = await resizeImageFile(photo, 1000);
      adminState.draft.photos.push(await uploadPhoto(dataUrl));
      repaintEditorPhotos();
    }
    input.value = '';
  } catch (error) {
    flashMessage('Не удалось загрузить фото. Попробуйте другой файл.');
  }
});

/** Прикрепляет выбранные файлы к посту в редакторе (каждый загружается в базу сразу). */
async function attachFiles(input) {
  const files = [...input.files];
  input.value = '';
  if (!db) {
    flashMessage('Нет связи с базой данных');
    return;
  }
  for (const file of files) {
    try {
      flashMessage('Загружаем «' + file.name + '»…');
      adminState.draft.files.push(await uploadFile(file));
      repaintEditorFiles();
      flashMessage('Файл прикреплён: ' + file.name);
    } catch (error) {
      const reason = String((error && error.message) || '');
      if (reason.startsWith('ext:'))
        flashMessage('Формат .' + reason.slice(4) + ' не подходит для скачивания. Упакуйте файл в zip.');
      else if (reason === 'size') flashMessage('Файл больше 8 МБ.');
      else flashMessage('Не удалось загрузить файл.');
    }
  }
}

/* ----- Формы панели: вход и сохранение поста и цитаты ----- */

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-admin-form]');
  if (!form) return;
  event.preventDefault();
  const kind = form.dataset.adminForm;
  if (kind === 'login') return submitLogin();
  if (!db) return;
  try {
    if (ADMIN_FORM_SAVERS[kind]) await ADMIN_FORM_SAVERS[kind]();
  } catch (error) {
    flashMessage('Не удалось сохранить. Проверьте доступ и попробуйте ещё раз.');
  }
});

async function submitLogin() {
  const email = $('#login-email').value.trim();
  const password = $('#login-password').value;
  const errorText = $('#login-error');
  if (!auth) {
    errorText.textContent = 'Вход недоступен: база не подключена.';
    return;
  }
  try {
    await auth.signInWithEmailAndPassword(email, password);
  } catch (error) {
    errorText.textContent =
      error && error.code === 'auth/too-many-requests'
        ? 'Слишком много попыток. Попробуйте позже.'
        : 'Неверная почта или пароль.';
    $('#login-password').value = '';
  }
}

const ADMIN_FORM_SAVERS = {
  post: savePostDraft,
  quote: saveQuote,
};

const fieldValue = id => document.getElementById(id).value;

async function savePostDraft() {
  const draft = adminState.draft;
  const photos = draft.photos || [];
  const fields = {
    t: fieldValue('post-title').trim(),
    d: fieldValue('post-description').trim(),
    body: fieldValue('post-body').trim(),
    tag: fieldValue('post-tags')
      .split(',')
      .map(tag => tag.trim())
      .filter(Boolean)
      .join(', '),
    img: photos[0] || '',
    imgs: photos.slice(1),
    hidden: !document.getElementById('post-published').checked,
    files: draft.files || [],
  };
  if (!fields.t) return;
  const sections = selectedSections();
  if (!sections.length) {
    flashMessage('Выберите хотя бы один раздел');
    return;
  }
  // точки фокуса больше нет: обложка показывается по центру
  fields.fx = null;
  fields.fy = null;
  if (!draft.key) {
    await createPostDoc(Object.assign({ section: sections[0], sections }, fields));
  } else if (draft.isCustom) {
    await savePostDoc(draft.key, Object.assign({ section: sections[0], sections }, fields));
  } else {
    // встроенный пост живёт в своём разделе, а в остальных выбранных показывается через also
    const also = sections.filter(section => section !== draft.originalSection);
    await savePostDoc(draft.key, Object.assign({ section: draft.originalSection, also }, fields));
  }
  for (const file of draft.removedFiles || []) await deleteUploadedFile(file);
  adminState.draft = null;
  flashMessage('Сохранено. Пост уже на сайте.');
}

async function saveQuote() {
  const paragraphs = fieldValue('quote-text-input')
    .trim()
    .split(/\n+/)
    .map(line => line.trim())
    .filter(Boolean);
  if (!paragraphs.length) return;
  await db
    .collection('settings')
    .doc('quote')
    .set({
      label: fieldValue('quote-label-input').trim() || 'Еженедельная цитата',
      p: paragraphs,
      by: fieldValue('quote-author-input').trim(),
    });
  flashMessage('Цитата обновлена на главной');
}
