/* ===== Файлы к постам =====
 * Загруженный файл лежит на сервере API: /api/files/<id>.
 * Файл из папки сайта (у файла есть поле src) скачивается прямо оттуда.
 */

// prettier-ignore
const ALLOWED_FILE_EXTENSIONS = [
  'gif', 'png', 'jpg', 'jpeg', 'webp', 'mp4', 'webm', 'txt', 'json', 'md',
  'docx', 'pptx', 'epub', 'csv', 'ttf', 'html', 'svg', 'pdf', 'xlsx', 'zip',
];
const MAX_FILE_SIZE = 8 * 1024 * 1024;

/* Файлы, встроенные прямо в код (у файла есть поле emb). Сейчас таких нет. */
const EMBEDDED_FILES = {};

/* Файлы, показанные на открытой странице, по id — для кнопки «Скачать» */
const shownFiles = {};

const fileExtension = name => (String(name).split('.').pop() || '').toLowerCase();

function formatFileSize(bytes) {
  if (bytes >= 1048576) return (bytes / 1048576).toFixed(1).replace('.', ',') + ' МБ';
  return Math.max(1, Math.round(bytes / 1024)) + ' КБ';
}

/** Получает содержимое файла: из папки сайта, встроенное в код или с сервера API. */
async function loadFileBlob(file) {
  if (file.src || !file.emb) {
    if (!file.src && !API_BASE) throw new Error('api');
    const response = await fetch(file.src || API_BASE + '/api/files/' + encodeURIComponent(file.id));
    if (!response.ok) throw new Error('download');
    return response.blob();
  }
  const binary = atob(EMBEDDED_FILES[file.emb] || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes]);
}

async function downloadFile(fileId) {
  const file = shownFiles[fileId];
  if (!file) return;
  showToast('Готовим файл…');
  try {
    const url = URL.createObjectURL(await loadFileBlob(file));
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (error) {
    showToast('Не удалось получить файл. Попробуйте ещё раз.');
  }
}

/** Блок «Файлы» на странице поста. */
function filesListHTML(files) {
  const list = (files || []).filter(file => file && file.name);
  if (!list.length) return '';
  list.forEach(file => (shownFiles[file.id] = file));
  const rows = list.map(
    file => `<div class="file-row">
        <div><b>${escapeHtml(file.name)}</b><small>${escapeHtml(fileExtension(file.name).toUpperCase())} · ${formatFileSize(file.size || 0)}</small></div>
        <button type="button" data-download="${escapeHtml(file.id)}">Скачать</button>
      </div>`,
  );
  return `<div class="post-files">
      <h3>Файлы</h3>
      ${rows.join('')}
    </div>`;
}

/** Загружает файл на сервер и возвращает его описание для поста: { id, name, size }. */
async function uploadFile(file) {
  const extension = fileExtension(file.name);
  if (!ALLOWED_FILE_EXTENSIONS.includes(extension)) throw new Error('ext:' + extension);
  if (file.size > MAX_FILE_SIZE) throw new Error('size');
  const form = new FormData();
  form.append('file', file, file.name);
  return apiRequest('POST', '/api/admin/files', form);
}

/** Удаляет загруженный файл с сервера (ошибки игнорируем — файл просто останется). */
async function deleteUploadedFile(file) {
  if (!file || file.emb || file.src || !apiOnline) return;
  try {
    await apiRequest('DELETE', '/api/admin/files/' + encodeURIComponent(file.id));
  } catch (error) {
    /* не удалось удалить — не страшно */
  }
}

onClick('[data-download]', button => downloadFile(button.dataset.download));
