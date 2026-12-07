/* ===== Внутренние страницы: план, благотворительность, обучение ===== */

const backLinkHTML = (target, label) =>
  `<a class="back-link" href="#${target}" data-route="${target}">← ${label || 'На главную'}</a>`;

const PLAN_FILTERS = [
  ['all', 'Все'],
  ['corp', 'Корпоративные мероприятия'],
  ['prof', 'Профессиональные праздники'],
  ['sport', 'Спорт'],
  ['charity', 'Благотворительность'],
];

/** Блок «Календарь событий» внутренней страницы: легенда, два месяца и списки событий. */
function pageCalendarHTML(scope, filtersHTML) {
  return `<div class="filter-bar">${filtersHTML}</div>
    <div class="months-card" data-calendar="${scope}"></div>
    <div data-calendar-list="${scope}" style="margin-top:0.75rem"></div>`;
}

function planPage() {
  const filters = PLAN_FILTERS.map(
    ([key, label]) =>
      `<button data-plan-filter="${key}" aria-pressed="${planFilter === key}">${label}</button>`,
  ).join('');
  return (
    backLinkHTML('home') +
    `<h1 class="page-title with-rule">План внутренних коммуникаций</h1>
    ${pageCalendarHTML('plan', `<div class="chips" role="group" aria-label="Фильтр событий">${filters}</div>`)}
    <div class="band band-sport">
      <div class="band-columns">
        <div class="band-text">
          <h2>Спорт VR</h2>
          <p>Направление компании в спорте: спортивный клуб сотрудников, киберспорт, турниры между подразделениями и компаниями, марафоны и корпоративный фитнес.</p>
          <a class="more-link" href="#sport" data-route="sport">Открыть Спорт VR →</a>
        </div>
        ${pictureHTML('sport1', 'Спорт VR')}
      </div>
    </div>` +
    charitySectionHTML() +
    homeSectionHTML('surveys')
  );
}

function charityPage() {
  const directions = PLAN_2027.char.filter(row => row.t && !/Единый порядок/.test(row.t));
  const cards = directions.map(
    row => `<div class="info-card" style="border:1px solid var(--color-line)">
          <h3>${escapeHtml(row.t)}</h3>
          <p>${escapeHtml(row.x || 'Формат уточняется.')}</p>
          <span class="badge">Точные даты — в календаре</span>
        </div>`,
  );
  return (
    backLinkHTML('plan', 'К плану коммуникаций') +
    `<h1 class="page-title with-rule">Благотворительность</h1>
    <p class="lede">Когда можно принести вещи и на какие акции мы собираем помощь. Отмеченные в календаре даты — дни сбора.</p>
    ${pageCalendarHTML('charity', '<span></span>', ['charity'])}
    <section>
      <div class="section-head"><h2>На что и как помогаем</h2></div>
      <div class="info-grid">${cards.join('')}</div>
    </section>`
  );
}

/* ----- Страница события календаря (#ev-<id>): пока заглушка с датами и кратким описанием ----- */

/** Событие для страницы #ev-<id>: только нескрытые события, у которых есть страница. */
const findEventPage = id => visibleEvents.find(event => event.id === id && hasEventPage(event)) || null;

function eventPage(event) {
  const category = EVENT_CATEGORIES[event.cat];
  const place = event.time ? `${event.time} · ${event.place}` : event.place;
  return (
    backLinkHTML('plan', 'К плану коммуникаций') +
    `<div class="post-page event-page">
      <span class="badge">${escapeHtml(category.singular)}</span>
      <h1 class="page-title" style="font-size:clamp(32px,5vw,max(60px,3rem))">${escapeHtml(event.t)}</h1>
      <p class="event-page-when">${escapeHtml(eventDatesText(event))}${place ? ' · ' + escapeHtml(place) : ''}</p>
      ${event.d ? `<p>${escapeHtml(event.d)}</p>` : ''}
      <div class="event-page-stub">Подробности об акции, фото и отчёт появятся здесь позже.</div>
      <a class="more-link" href="#charity-cal" data-route="charity-cal">Все благотворительные акции →</a>
    </div>`
  );
}

/** Базы знаний в Битрикс24: карточки-ссылки (открываются в новой вкладке). */
function knowledgeBasesHTML() {
  const cards = SITE.knowledgeBases.map(base => {
    const url = (base.url || '').trim();
    const link = url
      ? `href="${escapeHtml(url)}" target="_blank" rel="noopener"`
      : `href="#" data-coming-soon-text="Ссылка на «${escapeHtml(base.t)}» скоро появится."`;
    return `<a class="info-card knowledge-base" ${link}>
          <h3>${escapeHtml(base.t)}</h3>
          <p>${escapeHtml(base.d || '')}</p>
          <span class="more-link">Открыть →</span>
        </a>`;
  });
  return `<section class="knowledge-bases">
      <div class="section-head"><h2>Базы знаний</h2></div>
      <div class="info-grid three-columns">${cards.join('')}</div>
    </section>`;
}

function learningPage() {
  const items = SITE.learning.map(
    item =>
      `<div class="learning-item">${pictureHTML(item.img, item.t)}<p style="margin-top:1.125rem">${escapeHtml(item.d)}</p></div>`,
  );
  return (
    backLinkHTML('home') +
    `<h1 class="page-title">Обучение</h1>
    ${knowledgeBasesHTML()}
    ${pageCalendarHTML('learn', '<span></span>', ['learn'])}
    <section>
      <div class="section-head"><h2>Вебинары, внутренние лекции и митапы</h2></div>
      ${items.join('')}
    </section>`
  );
}