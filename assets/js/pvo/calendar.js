// Homepage calendar: FullCalendar styled by OCS (calendar.scss), as on the OCS Calendar page.
// Three views: Month, Cards (picture cards of what is coming up) and List. Pointing at an event in
// Month or List shows its details in a hover card; choosing it opens the OCS modal.
// FullCalendar itself is loaded by index.md from the same CDN version the OCS Calendar page uses.
import { escapeHtml, formatLongDate, formatTimeRange, icon, mediaHtml, mediaInfo, sameDay } from './api.js';
import { saveButtonHtml } from './favorites.js';
import { openModal } from './modal.js';

export { icon };

const monthShort = new Intl.DateTimeFormat(undefined, { month: 'short' });
const monthLong = new Intl.DateTimeFormat(undefined, { month: 'long' });
const monthYear = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const weekdayShort = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const weekdayLong = new Intl.DateTimeFormat(undefined, { weekday: 'long' });

/** "Today", "Tomorrow" or "In 3 days" (within a week), otherwise ''. */
export function relativeDay(date, now = new Date()) {
  const midnight = (value) => new Date(value.getFullYear(), value.getMonth(), value.getDate());
  const days = Math.round((midnight(date) - midnight(now)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days > 1 && days < 7) return `In ${days} days`;
  return '';
}

/** A calendar-page date tile: short month over the day number (decorative; the text says the date too). */
export function dateTile(date, size = 'md') {
  const box = { sm: 'w-11 h-11', md: 'w-14 h-14', lg: 'w-16 h-16' }[size];
  const day = { sm: 'text-lg', md: 'text-2xl', lg: 'text-3xl' }[size];
  return `
    <span class="inline-flex flex-col items-center justify-center shrink-0 ${box} rounded-lg border-2 border-indigo-500 bg-neutral-900 leading-none" aria-hidden="true">
      <span class="text-xs font-bold uppercase tracking-wider">${escapeHtml(monthShort.format(date))}</span>
      <span class="${day} font-bold">${date.getDate()}</span>
    </span>`;
}

// ---- add to calendar (.ics) and directions ------------------------------------

function icsDate(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function icsText(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** A data: link that downloads the event as an .ics file (Apple, Google and Outlook calendars open it). */
function calendarFileLink(event) {
  const end = event.end || new Date(event.start.getTime() + 60 * 60 * 1000);
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Poway Veterans Organization//Events//EN', 'BEGIN:VEVENT',
    `UID:pvo-event-${event.id}@pvoteam.opencodingsociety.com`,
    `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(event.start)}`, `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(event.title)}`,
    event.location ? `LOCATION:${icsText(event.location)}` : '',
    event.description ? `DESCRIPTION:${icsText(event.description)}` : '',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean);
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`;
}

function fileName(event) {
  const slug = String(event.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
  return `${slug || 'pvo-event'}.ics`;
}

function directionsLink(location) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

// ---- the event modal ---------------------------------------------------------

/**
 * Event details for the OCS modal (also used by the photo gallery).
 * saveAs: what its Save button saves it as, 'event' (calendar) or 'photo' (photos and videos).
 */
export function eventDetailsHtml(event, { saveAs = 'event' } = {}) {
  // OCS .modal-content restyles every button (full width, bold, larger padding), so this one gets the
  // size and weight of the medium links beside it back
  const save = saveButtonHtml({ type: saveAs, key: String(event.id), title: event.title }, {
    size: 'medium', extra: '!w-auto !h-auto !font-normal !text-[15px] !py-[7px] !px-[14px] !gap-2 !border-0',
  });
  const soon = relativeDay(event.start);
  const ended = (event.end || event.start) < new Date();
  return `
    ${mediaHtml(mediaInfo(event.image_url), event.title)}
    <div class="flex items-start gap-4 pr-12 sm:pr-10">
      ${dateTile(event.start, 'lg')}
      <div class="min-w-0">
        <span class="block text-xs font-bold uppercase tracking-wider text-neutral-400">${escapeHtml(ended ? 'Past event' : soon || weekdayLong.format(event.start))}</span>
        <h2 id="pvo-modal-title" class="text-2xl font-bold mt-1 mb-0 leading-tight">${escapeHtml(event.title)}</h2>
      </div>
    </div>
    <ul class="list-none m-0 mt-4 p-3 grid gap-2 rounded-lg border border-neutral-700">
      <li class="m-0 flex items-start gap-2">${icon('clock', 'w-5 h-5 mt-0.5')}<span>${escapeHtml(formatLongDate(event.start))}<br>${escapeHtml(formatTimeRange(event.start, event.end))}</span></li>
      ${event.location ? `<li class="m-0 flex items-start gap-2">${icon('pin', 'w-5 h-5 mt-0.5')}<span>${escapeHtml(event.location)}</span></li>` : ''}
    </ul>
    ${event.description ? `<div class="mt-4 whitespace-pre-line leading-relaxed">${escapeHtml(event.description)}</div>` : ''}
    <div class="flex flex-wrap gap-2 mt-6">
      ${ended ? '' : `<a class="medium filledTinted primary inline-flex items-center gap-2" href="${escapeHtml(calendarFileLink(event))}" download="${escapeHtml(fileName(event))}">${icon('calendar')}Add to my calendar</a>`}
      ${event.location ? `<a class="medium primary inline-flex items-center gap-2" href="${escapeHtml(directionsLink(event.location))}" target="_blank" rel="noopener">${icon('pin')}Directions<span class="sr-only"> (opens in a new tab)</span></a>` : ''}
      ${save}
    </div>`;
}

export function openEvent(event) {
  openModal(eventDetailsHtml(event));
}

// ---- hover cards (Month and List) ----------------------------------------------

let tipCount = 0;

/**
 * The details card shown while the pointer is on an event, or it has keyboard focus. Pure CSS: it sits
 * inside the event (FullCalendar renders it with the event) and Tailwind group-hover shows it.
 * placement: Tailwind classes that put it below/above and left/right-aligned.
 */
function hoverCardHtml(event, placement) {
  tipCount += 1;
  const media = mediaInfo(event.image_url);
  const picture = media?.thumb
    ? `<span class="relative block w-full aspect-video bg-neutral-900"><img class="w-full h-full object-cover" src="${escapeHtml(media.thumb)}" alt="" loading="lazy">${media.type === 'image' ? '' : `<span class="absolute bottom-2 left-2 px-2 py-0.5 rounded text-xs font-bold bg-neutral-900 text-neutral-50">Video</span>`}</span>`
    : '';
  return `
    <span role="tooltip" id="pvo-tip-${tipCount}" data-hover-card
          class="hidden group-hover:block group-focus-visible:block group-has-[:focus-visible]:block absolute ${placement} z-50 w-72 max-w-[80vw] overflow-hidden rounded-lg border border-neutral-700 bg-neutral-800 text-neutral-50 text-left whitespace-normal font-normal shadow-2xl pointer-events-none origin-top animate-[scaleIn_0.15s_ease-out] motion-reduce:animate-none">
      ${picture}
      <span class="block p-3">
        <span class="block text-xs font-bold uppercase tracking-wider text-neutral-400">${escapeHtml(weekdayShort.format(event.start))}, ${escapeHtml(monthShort.format(event.start))} ${event.start.getDate()} &middot; ${escapeHtml(formatTimeRange(event.start, event.end))}</span>
        <span class="block text-base font-bold leading-snug mt-1">${escapeHtml(event.title)}</span>
        ${event.location ? `<span class="flex items-center gap-1 text-sm text-neutral-400 mt-1">${icon('pin')}${escapeHtml(event.location)}</span>` : ''}
        ${event.description ? `<span class="block text-sm mt-2 line-clamp-3">${escapeHtml(event.description)}</span>` : ''}
        <span class="block text-xs text-neutral-400 mt-2">Select the event for full details</span>
      </span>
    </span>`;
}

/**
 * Where a month-grid hover card goes: below the event in the top half of the month and above it in
 * the bottom half; left-aligned in the first four columns and right-aligned in the last three, so it
 * stays over the calendar.
 */
function monthPlacement(arg) {
  const start = new Date(Math.max(arg.event.start, arg.view.activeStart));
  const row = Math.floor((start - arg.view.activeStart) / (7 * 86400000));
  const column = Math.round((start - arg.view.activeStart) / 86400000) % 7;
  return `${row < 3 ? 'top-full mt-1' : 'bottom-full mb-1'} ${column < 4 ? 'left-0' : 'right-0'}`;
}

/** Event content: FullCalendar's own markup (so OCS calendar.scss still styles it) plus the hover card. */
function eventContent(arg, events) {
  const match = events.find((event) => String(event.id) === arg.event.id);
  if (!match) return true; // FullCalendar's default
  const title = escapeHtml(arg.event.title);
  const time = arg.timeText ? `<div class="fc-event-time">${escapeHtml(arg.timeText)}</div>` : '';
  if (arg.view.type.startsWith('list')) {
    // FullCalendar's list puts the title in a link; makeKeyboardFriendly makes that link the tab stop
    return { html: `<a class="relative inline-block">${title}${hoverCardHtml(match, 'top-full mt-1 left-0')}</a>` };
  }
  const tip = hoverCardHtml(match, monthPlacement(arg));
  const multiDay = match.end && !sameDay(match.start, new Date(match.end.getTime() - 1));
  if (multiDay) {
    return { html: `<div class="fc-event-main-frame">${time}<div class="fc-event-title-container"><div class="fc-event-title fc-sticky">${title}</div></div></div>${tip}` };
  }
  return { html: `<div class="fc-daygrid-event-dot"></div>${time}<div class="fc-event-title">${title}</div>${tip}` };
}

// ---- Cards view ------------------------------------------------------------------

function cardHtml(event, now) {
  const media = mediaInfo(event.image_url);
  const soon = relativeDay(event.start, now);
  const happening = event.start <= now && now < (event.end || event.start);
  const chip = happening ? 'Happening now' : soon;
  const top = media?.thumb
    ? `<img class="w-full h-full object-cover" src="${escapeHtml(media.thumb)}" alt="" loading="lazy">
       <span class="absolute top-3 left-3">${dateTile(event.start, 'sm')}</span>
       ${media.type === 'image' ? '' : '<span class="absolute bottom-3 left-3 px-2 py-0.5 rounded text-xs font-bold bg-neutral-900 text-neutral-50">Video</span>'}`
    : `<span class="flex h-full flex-col items-center justify-center gap-1" aria-hidden="true">
         <span class="text-xs font-bold uppercase tracking-widest text-neutral-400">${escapeHtml(weekdayLong.format(event.start))}</span>
         <span class="text-5xl font-bold leading-none">${event.start.getDate()}</span>
         <span class="text-sm font-bold uppercase tracking-widest text-neutral-400">${escapeHtml(monthLong.format(event.start))}</span>
       </span>`;
  return `
    <li class="m-0">
      <button type="button" class="glowOnHover rounded-xl w-full h-full text-left flex flex-col" data-event-card="${escapeHtml(event.id)}">
        <span class="relative block w-full aspect-video overflow-hidden rounded-t-xl bg-neutral-900">
          ${top}
          ${chip ? `<span class="absolute top-3 right-3 px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-600 text-white">${escapeHtml(chip)}</span>` : ''}
        </span>
        <span class="flex flex-1 flex-col gap-1 p-4">
          <span class="text-xs font-bold uppercase tracking-wider text-neutral-400">${escapeHtml(weekdayShort.format(event.start))}, ${escapeHtml(monthShort.format(event.start))} ${event.start.getDate()} &middot; ${escapeHtml(formatTimeRange(event.start, event.end))}</span>
          <span class="text-lg font-bold leading-snug">${escapeHtml(event.title)}</span>
          ${event.location ? `<span class="flex items-center gap-1 text-sm text-neutral-400">${icon('pin')}${escapeHtml(event.location)}</span>` : ''}
          ${event.description ? `<span class="text-sm line-clamp-2">${escapeHtml(event.description)}</span>` : ''}
          <span class="mt-auto pt-2 text-sm font-bold">See details &rarr;</span>
        </span>
      </button>
    </li>`;
}

/** Cards grouped under month headings. */
function cardsHtml(list, emptyText) {
  if (!list.length) return `<div class="px-4 py-10 text-center text-neutral-400">${escapeHtml(emptyText)}</div>`;
  const now = new Date();
  const groups = [];
  list.forEach((event) => {
    const label = monthYear.format(event.start);
    if (groups.at(-1)?.label !== label) groups.push({ label, events: [] });
    groups.at(-1).events.push(event);
  });
  return `<div class="p-2 sm:p-4">${groups.map((group) => `
    <h3 class="text-sm font-bold uppercase tracking-wider text-neutral-400 mt-2 mb-3">${escapeHtml(group.label)}</h3>
    <ul class="grid gap-5 sm:grid-cols-2 2xl:grid-cols-3 p-0 m-0 mb-6 list-none">${group.events.map((event) => cardHtml(event, now)).join('')}</ul>`).join('')}</div>`;
}

/** FullCalendar custom view: the events in the current date range, as cards. */
function cardsPlugin(events, emptyText) {
  return window.FullCalendar.createPlugin({
    views: {
      cards: {
        content: (props) => {
          const ids = new Set(window.FullCalendar.sliceEvents(props, true).map((seg) => seg.def.publicId));
          return { html: cardsHtml(events.filter((event) => ids.has(String(event.id))), emptyText()) };
        },
      },
    },
  });
}

// ---- the calendar ------------------------------------------------------------------

const VIEWS = ['dayGridMonth', 'cardsUpcoming', 'listUpcoming'];
const VIEW_KEY = 'pvoCalendarView';

function savedView() {
  try {
    const view = window.localStorage.getItem(VIEW_KEY);
    return VIEWS.includes(view) ? view : null;
  } catch {
    return null; // storage blocked (private window, previews): use the default
  }
}

function saveView(view) {
  try {
    window.localStorage.setItem(VIEW_KEY, view);
  } catch {
    // not remembered; nothing else depends on it
  }
}

/** Make an event in the calendar reachable and usable with the keyboard. */
function makeKeyboardFriendly(info) {
  // list view: the link inside the title cell (one tab stop, no button role on a table cell)
  const target = info.el.querySelector('.fc-list-event-title a') || info.el;
  target.setAttribute('tabindex', '0');
  target.setAttribute('role', 'button');
  const end = info.event.end || null;
  target.setAttribute('aria-label', `${info.event.title}, ${formatLongDate(info.event.start)}, ${formatTimeRange(info.event.start, end)}`);
  const tip = info.el.querySelector('[data-hover-card]');
  if (tip) target.setAttribute('aria-describedby', tip.id);
  target.addEventListener('keydown', (keyEvent) => {
    if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
      keyEvent.preventDefault();
      target.click();
    }
  });
}

/**
 * Render the calendar into element. Phones start on Cards, larger screens on the month; after that
 * the view someone last chose is remembered on their device.
 * Returns the FullCalendar instance, or null when FullCalendar could not be loaded.
 */
export function initCalendar(element, events, { ok = true } = {}) {
  if (!window.FullCalendar) {
    element.innerHTML = '<p class="overall-status partial">The calendar could not be shown. Please refresh the page.</p>';
    return null;
  }
  const narrow = window.matchMedia('(max-width: 639px)').matches;
  let viewType = savedView() || (narrow ? 'cardsUpcoming' : 'dayGridMonth');
  const emptyText = () => (ok
    ? 'No events are posted for these dates yet. New workdays and gatherings appear here as soon as they are scheduled.'
    : 'The calendar is temporarily unavailable. Please try again later.');
  // Cards and List start at midnight, so on their current page they would still show events that
  // ended earlier today. Those are left out there (the month grid and earlier pages keep them).
  const eventsFor = ({ start, end }) => {
    const now = Date.now();
    const hideEnded = viewType !== 'dayGridMonth' && start.valueOf() <= now && now < end.valueOf();
    return events
      .filter((event) => !hideEnded || new Date(event.end || event.start).valueOf() >= now)
      .map((event) => ({ id: String(event.id), title: event.title, start: event.start, end: event.end || undefined }));
  };
  const calendar = new window.FullCalendar.Calendar(element, {
    plugins: [cardsPlugin(events, emptyText)],
    initialView: viewType,
    // on phones index.md wraps this: the title on its own line, then the arrows and the views
    headerToolbar: { left: 'prev,next today', center: 'title', right: 'dayGridMonth,cardsUpcoming,listUpcoming' },
    buttonText: { today: 'Today' },
    views: {
      dayGridMonth: { buttonText: 'Month' },
      cardsUpcoming: { type: 'cards', duration: { days: 120 }, buttonText: 'Cards' },
      listUpcoming: { type: 'list', duration: { days: 120 }, buttonText: 'List' },
    },
    height: 'auto',
    // a sticky day-name row gets FullCalendar's white "page" background and would sit under the fixed OCS top bar
    stickyHeaderDates: false,
    dayMaxEvents: 3,
    events: (range, success) => success(eventsFor(range)),
    // FullCalendar fetches for a new view before reporting it, so fetch again once the view has changed
    datesSet: (info) => {
      if (info.view.type === viewType) return;
      viewType = info.view.type;
      saveView(viewType);
      calendar.refetchEvents();
    },
    noEventsContent: emptyText(),
    eventClassNames: ['group', 'hover:!z-50', 'focus-visible:!z-50'],
    eventContent: (arg) => eventContent(arg, events),
    eventClick: (info) => {
      info.jsEvent.preventDefault();
      const match = events.find((event) => String(event.id) === info.event.id);
      if (!match) return;
      // FullCalendar stops the browser focusing a clicked event, so focus it here:
      // the modal returns focus to whatever had it when it opened
      (info.el.querySelector('[role="button"]') || info.el).focus({ preventScroll: true });
      openEvent(match);
    },
    eventDidMount: makeKeyboardFriendly,
  });
  // Cards are plain buttons in the custom view, so their clicks are handled here
  element.addEventListener('click', (clickEvent) => {
    const card = clickEvent.target.closest('[data-event-card]');
    const match = card && events.find((event) => String(event.id) === card.dataset.eventCard);
    if (match) openEvent(match);
  });
  calendar.render();
  return calendar;
}
