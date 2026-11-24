/* ===== Карьера в VR: вакансии с поиском и фильтром, «Свой профессиональный путь», «Карьерные лайфхаки» ===== */

const VACANCIES_SHOWN = 5; // сколько вакансий видно до «Смотреть все вакансии»

const groupTitle = sectionId => SITE.groups.find(group => group.id === sectionId).title;

/* Поиск и фильтр вакансий сохраняются, пока страница открыта */
const vacancySearch = { text: '', tag: '', filtersOpen: false, showAll: false };

const vacancyTags = vacancy =>
  String(vacancy.tag || '')
    .split(',')
    .map(tag => tag.trim())
    .filter(Boolean);

/* для поиска: без учёта регистра и разницы между «е» и «ё» */
const searchableText = text => String(text || '').toLowerCase().replace(/ё/g, 'е');

/** Вакансии, подходящие под строку поиска (все слова) и выбранную метку. */
function foundVacancies() {
  const words = searchableText(vacancySearch.text).split(/\s+/).filter(Boolean);
  return visiblePosts('vacancies').filter(vacancy => {
    const tags = vacancyTags(vacancy);
    if (vacancySearch.tag && !tags.includes(vacancySearch.tag)) return false;
    const text = searchableText([vacancy.t, vacancy.d, vacancy.body, ...tags].join(' '));
    return words.every(word => text.includes(word));
  });
}

/** «Откликнуться»: внешняя ссылка вакансии (url) или её страница на сайте. */
function vacancyLinkAttrs(vacancy) {
  if (vacancy.url && /^https?:/.test(vacancy.url)) {
    return `href="${escapeHtml(vacancy.url)}" target="_blank" rel="noopener"`;
  }
  return `href="#a-${vacancy.id}" data-route="a-${vacancy.id}"`;
}

const vacancyHTML = vacancy => `<article class="vacancy">
        <div class="vacancy-head">
          <h3>${escapeHtml(vacancy.t)}</h3>
          <div class="vacancy-tags">${vacancyTags(vacancy)
            .map(tag => `<span class="badge">${escapeHtml(tag)}</span>`)
            .join('')}</div>
        </div>
        <p>${escapeHtml(vacancy.d || '')}</p>
        <a class="more-link is-filled" ${vacancyLinkAttrs(vacancy)}>Откликнуться</a>
      </article>`;

function vacancyListHTML() {
  const vacancies = foundVacancies();
  if (!vacancies.length) {
    const isFiltered = vacancySearch.text.trim() || vacancySearch.tag;
    return `<p class="empty">${isFiltered ? 'Ничего не нашлось. Попробуйте изменить запрос или фильтр.' : 'Скоро здесь появятся вакансии.'}</p>`;
  }
  const shown = vacancySearch.showAll ? vacancies : vacancies.slice(0, VACANCIES_SHOWN);
  return shown.map(vacancyHTML).join('');
}

/** Метки всех вакансий (компании и направления) — кнопки фильтра. */
function vacancyFilterHTML() {
  const tags = [...new Set(visiblePosts('vacancies').flatMap(vacancyTags))];
  return [['', 'Все'], ...tags.map(tag => [tag, tag])]
    .map(
      ([tag, label]) =>
        `<button type="button" data-vacancy-tag="${escapeHtml(tag)}" aria-pressed="${vacancySearch.tag === tag}">${escapeHtml(label)}</button>`,
    )
    .join('');
}

const FILTER_ICON = '<svg viewBox="0 0 10 8" aria-hidden="true"><path d="M0 1h10M0 4h10M0 7h10"/></svg>';

function vacanciesSectionHTML() {
  const hasMore = !vacancySearch.showAll && foundVacancies().length > VACANCIES_SHOWN;
  return `<section id="vacancies">
      <div class="section-head"><h2>${escapeHtml(groupTitle('vacancies'))}</h2></div>
      <form class="vacancy-search" role="search" data-vacancy-search>
        <input type="search" name="q" value="${escapeHtml(vacancySearch.text)}" placeholder="Поиск" aria-label="Поиск по вакансиям" autocomplete="off">
        <button type="button" class="is-outline" data-vacancy-filters aria-expanded="${vacancySearch.filtersOpen}" aria-controls="vacancy-filters"${vacancySearch.tag ? ' aria-pressed="true"' : ''}>Фильтр ${FILTER_ICON}</button>
        <button type="submit">Найти</button>
      </form>
      <div class="chips vacancy-filters" id="vacancy-filters" role="group" aria-label="Фильтр вакансий"${vacancySearch.filtersOpen ? '' : ' hidden'}>${vacancyFilterHTML()}</div>
      <div class="vacancy-list" id="vacancy-list">${vacancyListHTML()}</div>
      <div class="vacancy-more"${hasMore ? '' : ' hidden'}><button type="button" class="more-link" data-vacancy-more>Смотреть все вакансии</button></div>
    </section>`;
}

/** Карусель карточек: стрелки справа от заголовка, если карточек больше, чем помещается в ряд (perRow). */
function careerCarouselHTML(sectionId, perRow, cardsMarkup) {
  const posts = visiblePosts(sectionId);
  const isCarousel = posts.length > perRow;
  const arrows = `<div class="carousel-nav">
        <button type="button" data-carousel-step="-1" aria-label="Назад">←</button>
        <button type="button" data-carousel-step="1" aria-label="Вперёд">→</button>
      </div>`;
  const classes = ['career-cards', perRow === 2 ? 'two-up' : '', isCarousel ? 'carousel is-scrollable' : '']
    .filter(Boolean)
    .join(' ');
  return `<section id="${sectionId}" class="${classes}">
      <div class="section-head"><h2>${escapeHtml(groupTitle(sectionId))}</h2>${isCarousel ? arrows : ''}</div>
      ${cardsMarkup(posts)}
    </section>`;
}

/* «Свой профессиональный путь»: по две карточки в ряд, кнопка «Узнать подробнее» */
function careerPathCardsHTML(posts) {
  if (!posts.length) return '<p class="empty">Скоро здесь появятся материалы.</p>';
  const cards = posts.map(
    post => `<div class="card">
          ${pictureHTML(post.img, post.t, post.fx, post.fy)}
          <div class="card-body">
            <h3>${escapeHtml(post.t)}</h3>
            <p>${escapeHtml(post.d || '')}</p>
            <a class="more-link" href="#a-${post.id}" data-route="a-${post.id}">Узнать подробнее</a>
          </div>
        </div>`,
  );
  return `<div class="card-grid">${cards.join('')}</div>`;
}

function careerPage() {
  const career = SITE.career;
  return (
    backLinkHTML('home') +
    `<div class="career-page">
      <div class="sport-media" aria-hidden="true"></div>
      <h1 class="sport-title">${career.title}</h1>
      <p class="lede career-lede">${career.lede.join('<br>')}</p>
      ${vacanciesSectionHTML()}
      ${careerCarouselHTML('careerpath', 2, careerPathCardsHTML)}
      ${careerCarouselHTML('careerhacks', 4, cardsHTML)}
    </div>`
  );
}

/** После изменения постов в базе: перерисовать разделы страницы (если она открыта); поле поиска не трогаем. */
function repaintCareerPage() {
  if (!document.getElementById('vacancies')) return;
  drawVacancies();
  $('#careerpath').outerHTML = careerCarouselHTML('careerpath', 2, careerPathCardsHTML);
  $('#careerhacks').outerHTML = careerCarouselHTML('careerhacks', 4, cardsHTML);
}

/** Перерисовать список вакансий, метки фильтра и кнопку «Смотреть все вакансии», не трогая поле поиска. */
function drawVacancies() {
  const section = document.getElementById('vacancies');
  if (!section) return;
  section.querySelector('#vacancy-list').innerHTML = vacancyListHTML();
  section.querySelector('#vacancy-filters').innerHTML = vacancyFilterHTML();
  const toggle = section.querySelector('[data-vacancy-filters]');
  if (vacancySearch.tag) toggle.setAttribute('aria-pressed', 'true');
  else toggle.removeAttribute('aria-pressed');
  section.querySelector('.vacancy-more').hidden =
    vacancySearch.showAll || foundVacancies().length <= VACANCIES_SHOWN;
}

/* Поиск — по мере ввода и по кнопке «Найти» */
document.addEventListener('input', event => {
  if (!event.target.matches || !event.target.matches('[data-vacancy-search] input')) return;
  vacancySearch.text = event.target.value;
  drawVacancies();
});
document.addEventListener('submit', event => {
  const form = event.target.closest('[data-vacancy-search]');
  if (!form) return;
  event.preventDefault();
  vacancySearch.text = form.elements.namedItem('q').value;
  drawVacancies();
});

onClick('[data-vacancy-filters]', button => {
  vacancySearch.filtersOpen = !vacancySearch.filtersOpen;
  button.setAttribute('aria-expanded', vacancySearch.filtersOpen);
  $('#vacancy-filters').hidden = !vacancySearch.filtersOpen;
});
onClick('[data-vacancy-tag]', button => {
  vacancySearch.tag = button.dataset.vacancyTag;
  drawVacancies();
});
onClick('[data-vacancy-more]', () => {
  vacancySearch.showAll = true;
  drawVacancies();
});
