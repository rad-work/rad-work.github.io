/* ===== Карьера в VR: правила и вакансии с поиском и фильтром; «Карьерные треки» и «Доска почёта» ===== */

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
const searchableText = text =>
  String(text || '')
    .toLowerCase()
    .replace(/ё/g, 'е');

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

/** «Откликнуться»: письмо рекрутеру с названием вакансии в теме. Пока адреса нет — подсказка. */
function vacancyReplyAttrs(vacancy) {
  const email = (vacancy.email || SITE.career.recruiterEmail || '').trim();
  if (!email) return `href="#" data-coming-soon-text="Адрес рекрутера скоро появится здесь."`;
  const subject = encodeURIComponent(`Отклик на вакансию «${vacancy.t}»`);
  return `href="mailto:${escapeHtml(email)}?subject=${subject}"`;
}

const vacancyHTML = vacancy => `<article class="vacancy">
        <div class="vacancy-head">
          <h3><a href="#a-${vacancy.id}" data-route="a-${vacancy.id}">${escapeHtml(vacancy.t)}</a></h3>
          <div class="vacancy-tags">${vacancyTags(vacancy)
            .map(tag => `<span class="badge">${escapeHtml(tag)}</span>`)
            .join('')}</div>
        </div>
        <p>${escapeHtml(vacancy.d || '')}</p>
        <a class="more-link is-filled" ${vacancyReplyAttrs(vacancy)}>Откликнуться</a>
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

/** «Правила»: раскрывающийся блок над вакансиями, открывается по стрелке. */
function careerRulesHTML() {
  const rules = SITE.career.rules.map(rule => `<li>${inlineHTML(rule)}</li>`).join('');
  return `<details class="career-rules">
      <summary>Правила<span class="career-rules-arrow" aria-hidden="true"></span></summary>
      <ul>${rules}</ul>
    </details>`;
}

function careerPage() {
  return (
    backLinkHTML('home') +
    `<div class="career-page">
      <h1 class="sport-title">${SITE.career.title}</h1>
      ${careerRulesHTML()}
      ${vacanciesSectionHTML()}
    </div>`
  );
}

/** После изменения постов в базе: перерисовать вакансии (если страница открыта) и страницы из постов. */
function repaintCareerPage() {
  drawVacancies();
  ['careertracks', 'honor'].forEach(section => {
    const box = document.getElementById(section);
    if (box) box.outerHTML = postsPageSectionHTML(section);
  });
}

/* ----- «Карьерные треки» и «Доска почёта»: посты из админ-панели, пока их нет — заглушка ----- */

function postsPageSectionHTML(section) {
  const page = section === 'honor' ? SITE.honor : SITE.tracks;
  const posts = visiblePosts(section);
  const content = posts.length ? cardsHTML(posts) : `<p class="empty">${escapeHtml(page.soon)}</p>`;
  return `<section id="${section}" class="posts-page${section === 'honor' ? ' honor-board' : ''}">${content}</section>`;
}

function tracksPage() {
  return (
    backLinkHTML('home') +
    `<h1 class="page-title with-rule">${SITE.tracks.title}</h1>${postsPageSectionHTML('careertracks')}`
  );
}

function honorPage() {
  return (
    backLinkHTML('home') +
    `<h1 class="page-title with-rule">${SITE.honor.title}</h1>${postsPageSectionHTML('honor')}`
  );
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
