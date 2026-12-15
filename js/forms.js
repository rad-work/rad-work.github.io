/* ===== Формы сотрудников: благодарность, обращение в Службу заботы ===== */

const OFFLINE_TEXT = 'Нет связи с сервером. Попробуйте позже.';
const sendErrorText = error =>
  error && error.status === 429
    ? 'Слишком много отправок подряд. Попробуйте через несколько минут.'
    : 'Не удалось отправить. Попробуйте ещё раз.';

/* Благодарность уходит на модерацию: появится на стене, когда её одобрит админ */
document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-form="thanks"]');
  if (!form) return;
  event.preventDefault();
  const status = form.querySelector('.form-status');
  const text = form.elements.namedItem('text').value.trim();
  const name = form.elements.namedItem('name').value.trim();
  if (!text) return;
  if (!apiOnline) {
    status.textContent = OFFLINE_TEXT;
    return;
  }
  const button = form.querySelector('button');
  button.disabled = true;
  try {
    await apiRequest('POST', '/api/thanks', { text, name });
    form.reset();
    status.textContent = 'Спасибо! Записка появится на стене после проверки администратором.';
  } catch (error) {
    status.textContent = sendErrorText(error);
  }
  button.disabled = false;
});

/* Обращение в Службу заботы видят только админы */
document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-form="care"]');
  if (!form) return;
  event.preventDefault();
  const field = name => form.elements.namedItem(name);
  const status = form.querySelector('.form-status');
  const text = field('text').value.trim();
  if (!text) return;
  if (!apiOnline) {
    status.textContent = OFFLINE_TEXT;
    return;
  }
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    await apiRequest('POST', '/api/care', {
      text,
      topic: field('topic').value,
      contact: field('wantContact').checked ? field('contact').value.trim() : '',
    });
    form.reset();
    status.textContent = 'Спасибо, обращение отправлено.';
  } catch (error) {
    status.textContent = sendErrorText(error);
  }
  button.disabled = false;
});
