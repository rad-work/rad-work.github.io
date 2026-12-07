/* ===== Календари: сетка месяца, списки событий, переключение месяцев ===== */

let planFilter = 'all'; // фильтр по типу событий на странице плана
const shownMonth = { year: new Date().getFullYear(), month: new Date().getMonth() }; // первый показанный месяц

/* Если в один день несколько событий, цвет дня берём по самому важному типу */
const CATEGORY_PRIORITY = { prof: 0, charity: 1, sport: 1, learn: 2, corp: 3 };
const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];
const TONE_COLORS = {
  grey: 'var(--color-gray-tint)',
  blue: 'var(--color-accent-tint)',
  green: 'var(--color-green-tint)',
};

/** Сетка месяца: дни с событиями выделены цветом; scope — какой это календарь (для окошка с событиями дня). */
function monthGridHTML(year, month, events, scope) {
  const daysBefore = (new Date(year, month, 1).getDay() + 6) % 7; // дни прошлого месяца до первого понедельника
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPreviousMonth = new Date(year, month, 0).getDate();
  const byDay = eventsByDay(events);

  let html =
    `<div class="month-days" data-day-scope="${scope}">` +
    WEEKDAYS.map(name => `<span>${name}</span>`).join('');
  for (let i = daysBefore - 1; i >= 0; i--) html += `<i class="other-month">${daysInPreviousMonth - i}</i>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${year}-${pad2(month + 1)}-${pad2(day)}`;
    const dayEvents = byDay[date];
    const todayClass = date === TODAY_ISO ? ' is-today' : '';
    if (!dayEvents) {
      html += `<i class="${todayClass.trim()}">${day}</i>`;
      continue;
    }
    const main = dayEvents.slice().sort((a, b) => CATEGORY_PRIORITY[a.cat] - CATEGORY_PRIORITY[b.cat])[0];
    const label = `${day} ${MONTH_NAMES_GENITIVE[month]}: ${dayEvents.map(event => event.t).join('; ')}`;
    html += `<i class="has-events tone-${EVENT_CATEGORIES[main.cat].tone}${todayClass}" data-day="${date}" tabindex="0" role="button" aria-label="${escapeHtml(label)}">${day}</i>`;
  }
  const daysAfter = (7 - ((daysBefore + daysInMonth) % 7)) % 7;
  for (let day = 1; day <= daysAfter; day++) html += `<i class="other-month">${day}</i>`;
  return html + '</div>';
}

/**
 * Название события; если у события есть ссылка (url, например анкета в Анкетологе) — название кликабельное.
 * Благотворительное событие без внешней ссылки ведёт на свою страницу #ev-<id>.
 */
function eventTitleHTML(event) {
  const url = (event.url || '').trim();
  if (/^https?:/.test(url)) {
    return `<a class="event-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(event.t)}</a>`;
  }
  if (hasEventPage(event)) {
    const target = 'ev-' + event.id;
    return `<a class="event-link" href="#${escapeHtml(target)}" data-route="${escapeHtml(target)}">${escapeHtml(event.t)}</a>`;
  }
  return escapeHtml(event.t);
}

/** Есть ли у события своя страница на сайте (пока — у благотворительных). */
const hasEventPage = event => event.cat === 'charity';

/** Даты события словами: «7–13 декабря 2026», «28 декабря 2026 – 3 января 2027». */
function eventDatesText(event) {
  const start = parseIsoDate(event.date);
  const end = event.end && event.end !== event.date ? parseIsoDate(event.end) : null;
  const dayMonth = date => `${date.getDate()} ${MONTH_NAMES_GENITIVE[date.getMonth()]}`;
  if (!end) return `${dayMonth(start)} ${start.getFullYear()}`;
  if (start.getFullYear() !== end.getFullYear()) {
    return `${dayMonth(start)} ${start.getFullYear()} – ${dayMonth(end)} ${end.getFullYear()}`;
  }
  if (start.getMonth() !== end.getMonth()) return `${dayMonth(start)} – ${dayMonth(end)} ${end.getFullYear()}`;
  return `${start.getDate()}–${dayMonth(end)} ${end.getFullYear()}`;
}

/** Строка события в списке: даты, название и время или тип события. */
function eventRowHTML(event) {
  const start = parseIsoDate(event.date);
  const end = event.end && event.end !== event.date ? parseIsoDate(event.end) : null;
  const category = EVENT_CATEGORIES[event.cat];
  const days = end ? `${start.getDate()}–${end.getDate()}` : start.getDate();
  const months =
    end && end.getMonth() !== start.getMonth()
      ? `${MONTH_NAMES_SHORT[start.getMonth()]}–${MONTH_NAMES_SHORT[end.getMonth()]}`
      : MONTH_NAMES_SHORT[start.getMonth()];
  const subtitle = event.time ? `${event.time} · ${event.place}` : event.sub || category.singular;
  return `<li>
      <div class="event-row tone-${category.tone}">
        <div class="event-date">${days}<small>${months}</small></div>
        <div><h3>${eventTitleHTML(event)}</h3><p>${escapeHtml(subtitle)}</p></div>
      </div>
    </li>`;
}

/** Список событий; full — без собственной прокрутки (на внутренних страницах). */
const eventListHTML = (events, full) =>
  `<ul class="event-list ${full ? 'is-full' : ''}">${events.map(eventRowHTML).join('')}</ul>`;

/** Выравнивает высоту всех ячеек событий внутри контейнера по самой высокой из них. */
function syncEventRowHeights(container) {
  if (!container) return;
  const rows = container.querySelectorAll('.event-row');
  container.style.removeProperty('--event-row-height');
  if (rows.length < 2) return;
  let maxHeight = 0;
  rows.forEach(row => {
    const height = row.getBoundingClientRect().height;
    if (height > maxHeight) maxHeight = height;
  });
  if (maxHeight > 0) container.style.setProperty('--event-row-height', `${Math.ceil(maxHeight)}px`);
}

function syncAllEventRowHeights() {
  syncEventRowHeights($('#home-events'));
  document.querySelectorAll('[data-calendar-list]').forEach(syncEventRowHeights);
}

/** Перерисовывает календарь главной и все календари внутренних страниц. */
function drawCalendars() {
  drawHomeCalendar();
  document.querySelectorAll('[data-calendar]').forEach(drawPageCalendar);
}

/* Главная: один месяц и список его событий */
function drawHomeCalendar() {
  const box = $('#home-month');
  if (!box) return;
  const { year, month } = shownMonth;
  const events = eventsForCalendar('home');
  box.innerHTML =
    `<div class="month-head">
        <button data-month-step="-1" aria-label="Предыдущий месяц">←</button>
        <b>${MONTH_NAMES[month]} ${year}</b>
        <button data-month-step="1" aria-label="Следующий месяц">→</button>
      </div>` + monthGridHTML(year, month, events, 'home');
  const monthEvents = events.filter(event =>
    eventOverlaps(event, new Date(year, month, 1), new Date(year, month + 1, 0)),
  );
  const eventsBox = $('#home-events');
  eventsBox.innerHTML = monthEvents.length
    ? eventListHTML(monthEvents)
    : '<p class="empty">В этом месяце событий пока нет.</p>';
  syncEventRowHeights(eventsBox);
}

/* Внутренние страницы: два месяца подряд и под ними списки событий каждого месяца */
function drawPageCalendar(box) {
  const scope = box.dataset.calendar;
  const events = eventsForCalendar(scope);
  const { year, month } = shownMonth;
  const nextMonth = month === 11 ? 0 : month + 1;
  const nextYear = month === 11 ? year + 1 : year;
  box.innerHTML = `<div class="month-nav"><button data-month-step="-1" aria-label="Предыдущий месяц">←</button></div>
    <div class="month-pane"><b>${MONTH_NAMES[month]} ${year}</b>${monthGridHTML(year, month, events, scope)}</div>
    <div class="month-pane second-month"><b>${MONTH_NAMES[nextMonth]} ${nextYear}</b>${monthGridHTML(nextYear, nextMonth, events, scope)}</div>
    <div class="month-nav" style="text-align:right"><button data-month-step="1" aria-label="Следующий месяц">→</button></div>`;

  const list = document.querySelector(`[data-calendar-list="${scope}"]`);
  if (!list) return;
  const columnHTML = (columnYear, columnMonth) => {
    const from = new Date(columnYear, columnMonth, 1);
    const to = new Date(columnYear, columnMonth + 1, 0);
    const columnEvents = events.filter(event => eventOverlaps(event, from, to));
    const content = columnEvents.length
      ? eventListHTML(columnEvents, true)
      : '<p class="empty">Событий нет</p>';
    return `<div class="event-column">${content}</div>`;
  };
  const nothingShown = !events.some(event =>
    eventOverlaps(event, new Date(year, month, 1), new Date(nextYear, nextMonth + 1, 0)),
  );
  const jumpButton = nothingShown
    ? `<div class="calendar-empty"><button data-jump-calendar="${scope}">К ближайшему событию</button></div>`
    : '';
  list.innerHTML =
    `<div class="event-columns">${columnHTML(year, month)}${columnHTML(nextYear, nextMonth)}</div>` +
    jumpButton;
  syncEventRowHeights(list);
}

/** Легенда цветов календаря для перечисленных типов событий. */
function legendHTML(categories) {
  const items = categories.map(key => {
    const category = EVENT_CATEGORIES[key];
    return `<span><i style="background:${TONE_COLORS[category.tone]}"></i>${category.label}</span>`;
  });
  const today = '<span><i style="box-shadow:inset 0 0 0 1px var(--color-red)"></i>Сегодня</span>';
  return `<div class="legend">${items.join('')}${today}</div>`;
}

/**
 * Месяц, с которого открывается календарь внутренней страницы: текущий,
 * а для благотворительности — месяц ближайшего события.
 */
function showCalendarMonth(page) {
  const now = new Date();
  shownMonth.year = now.getFullYear();
  shownMonth.month = now.getMonth();
  if (page === 'charity-cal') {
    const today = toIsoDate(now);
    const events = eventsForCalendar('charity');
    const next = events.find(event => (event.end || event.date) >= today) || events[0];
    if (next) {
      const date = parseIsoDate(next.date < today ? today : next.date);
      shownMonth.year = date.getFullYear();
      shownMonth.month = date.getMonth();
    }
  }
  drawCalendars();
}

/** После обновления событий в базе: перерисовать календари. */
function refreshAfterEventsChange() {
  if ($('#admin-panel')) return;
  if (/^#(charity-cal|plan|learning|ev-)/.test(location.hash)) route(false);
  else {
    drawCalendars(); // в том числе календарь главной
    if ($('#charity-events')) $('#charity-events').innerHTML = charityEventsHTML();
  }
}

/* ----- Действия в календарях ----- */

onClick('[data-plan-filter]', button => {
  planFilter = button.dataset.planFilter;
  document
    .querySelectorAll('[data-plan-filter]')
    .forEach(other => other.setAttribute('aria-pressed', other === button));
  drawCalendars();
});

onClick('[data-month-step]', button => {
  shownMonth.month += Number(button.dataset.monthStep);
  if (shownMonth.month < 0) {
    shownMonth.month = 11;
    shownMonth.year--;
  }
  if (shownMonth.month > 11) {
    shownMonth.month = 0;
    shownMonth.year++;
  }
  drawCalendars();
});

/* «К ближайшему событию»: первое событие после показанных месяцев, а если такого нет — самое первое */
onClick('[data-jump-calendar]', button => {
  const events = eventsForCalendar(button.dataset.jumpCalendar);
  const firstShown = new Date(shownMonth.year, shownMonth.month, 1);
  const lastShown = new Date(shownMonth.year, shownMonth.month + 2, 0);
  const next =
    events.find(
      event => parseIsoDate(event.date) > firstShown && !eventOverlaps(event, firstShown, lastShown),
    ) || events[0];
  if (!next) return;
  const date = parseIsoDate(next.date);
  shownMonth.year = date.getFullYear();
  shownMonth.month = date.getMonth();
  drawCalendars();
});

addEventListener('resize', syncAllEventRowHeights);
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(syncAllEventRowHeights);
}

/* ----- Окошко с событиями дня: при наведении — рядом с мышкой, по клику — закрепляется (ссылки в нём кликабельны) ----- */

const dayPopup = { box: null, pinnedDay: null };

function dayPopupBox() {
  if (!dayPopup.box) {
    dayPopup.box = document.createElement('div');
    dayPopup.box.className = 'day-popup';
    dayPopup.box.setAttribute('role', 'dialog');
    dayPopup.box.hidden = true;
    document.body.appendChild(dayPopup.box);
  }
  return dayPopup.box;
}

function dayPopupHTML(date, scope) {
  const day = parseIsoDate(date);
  const events = eventsForCalendar(scope).filter(event => eventOverlaps(event, day, day));
  const rows = events.map(event => {
    const category = EVENT_CATEGORIES[event.cat];
    const subtitle = event.time ? `${event.time} · ${event.place}` : event.sub || category.singular;
    return `<li class="tone-${category.tone}"><b>${eventTitleHTML(event)}</b><small>${escapeHtml(subtitle)}</small></li>`;
  });
  return `<div class="day-popup-date">${day.getDate()} ${MONTH_NAMES_GENITIVE[day.getMonth()]}</div><ul>${rows.join('')}</ul>`;
}

/** Показывает окошко дня рядом с точкой (x, y) страницы, не выходя за края окна. */
function showDayPopup(cell, pageX, pageY) {
  const box = dayPopupBox();
  box.innerHTML = dayPopupHTML(cell.dataset.day, cell.closest('[data-day-scope]').dataset.dayScope);
  box.hidden = false;
  const gap = 14;
  const maxLeft = scrollX + document.documentElement.clientWidth - box.offsetWidth - 8;
  const maxTop = scrollY + document.documentElement.clientHeight - box.offsetHeight - 8;
  let left = pageX + gap;
  let top = pageY + gap;
  if (left > maxLeft) left = Math.max(scrollX + 8, pageX - gap - box.offsetWidth);
  if (top > maxTop) top = Math.max(scrollY + 8, pageY - gap - box.offsetHeight);
  box.style.left = left + 'px';
  box.style.top = top + 'px';
}

function hideDayPopup() {
  if (!dayPopup.box) return;
  dayPopup.box.hidden = true;
  dayPopup.box.classList.remove('is-pinned');
  dayPopup.pinnedDay = null;
}

document.addEventListener('mousemove', event => {
  if (dayPopup.pinnedDay) return;
  const cell = event.target.closest && event.target.closest('[data-day]');
  if (cell) showDayPopup(cell, event.pageX, event.pageY);
  else if (dayPopup.box && !dayPopup.box.hidden) hideDayPopup();
});

document.addEventListener('click', event => {
  const cell = event.target.closest && event.target.closest('[data-day]');
  if (cell) {
    if (dayPopup.pinnedDay === cell) return hideDayPopup();
    let { pageX, pageY } = event;
    if (!event.detail) {
      /* нажали Enter на клавиатуре — окошко у ячейки */
      const rect = cell.getBoundingClientRect();
      pageX = rect.right + scrollX;
      pageY = rect.top + scrollY;
    }
    showDayPopup(cell, pageX, pageY);
    dayPopup.box.classList.add('is-pinned');
    dayPopup.pinnedDay = cell;
    return;
  }
  if (dayPopup.box && !dayPopup.box.contains(event.target)) hideDayPopup();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideDayPopup();
  if (
    (event.key === 'Enter' || event.key === ' ') &&
    event.target.matches &&
    event.target.matches('[data-day]')
  ) {
    event.preventDefault();
    event.target.click();
  }
});
addEventListener('resize', hideDayPopup);
addEventListener('hashchange', hideDayPopup);
