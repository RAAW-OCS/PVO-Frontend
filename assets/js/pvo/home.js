// Homepage: member login bar, "next event" card, recent photos, and the community calendar.
import { escapeHtml, formatLongDate, formatTimeRange, loadEvents, mediaInfo } from './api.js';
import { enableWhenReady, logIn, setStatus, startGuest, whileBusy } from './auth.js';
import { dateTile, icon, initCalendar, openEvent, relativeDay } from './calendar.js';
import { renderRecaps } from './gallery.js';
import { initModal } from './modal.js';
import { refreshSession } from './site.js';

function initMemberBar() {
  const form = document.querySelector('[data-quick-login]');
  const status = document.querySelector('[data-quick-status]');
  const guestButton = document.querySelector('[data-quick-guest]');
  if (!form) return;

  const signedIn = async (name) => {
    form.reset();
    setStatus(status, '');
    await refreshSession(); // the bar switches to "Welcome back, <name>"
    document.querySelector('[data-welcome-title]')?.focus();
    return name;
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus(status, '');
    const uid = form.uid.value.trim();
    const button = form.querySelector('[type="submit"]');
    const result = await whileBusy(button, 'Logging in…', () => logIn(uid, form.password.value));
    if (!result.ok) {
      setStatus(status, result.message);
      (uid ? form.password : form.uid).focus();
      return;
    }
    await signedIn(result.name);
  });

  guestButton?.addEventListener('click', async () => {
    setStatus(status, '');
    const result = await whileBusy(guestButton, 'Starting…', startGuest);
    if (!result.ok) {
      setStatus(status, result.message);
      return;
    }
    await signedIn(result.name);
  });
  enableWhenReady(form.querySelector('[type="submit"]'), guestButton);
}

function renderNextEvent(slot, events, ok) {
  if (!slot) return;
  if (!ok) {
    slot.innerHTML = '<p class="m-0">The calendar could not be loaded right now. Please check back soon.</p>';
    return;
  }
  const now = new Date();
  const next = events.find((event) => (event.end || event.start) >= now);
  if (!next) {
    slot.innerHTML = '<p class="m-0">Nothing is scheduled yet. New workdays, fundraisers, and get-togethers are posted here first.</p>';
    return;
  }
  const media = mediaInfo(next.image_url);
  const soon = next.start <= now ? 'Happening now' : relativeDay(next.start, now);
  slot.innerHTML = `
    <button type="button" class="w-full text-left flex items-center gap-4" data-next-id="${next.id}">
      ${dateTile(next.start)}
      <span class="min-w-0 flex-1">
        ${soon ? `<span class="inline-block mb-1 px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-600 text-white">${escapeHtml(soon)}</span>` : ''}
        <span class="block text-lg font-bold leading-snug" data-next-title>${escapeHtml(next.title)}</span>
        <span class="flex items-center gap-1 text-sm text-neutral-400">${icon('clock')}${escapeHtml(formatLongDate(next.start))} &middot; ${escapeHtml(formatTimeRange(next.start, next.end))}</span>
        ${next.location ? `<span class="flex items-center gap-1 text-sm text-neutral-400">${icon('pin')}${escapeHtml(next.location)}</span>` : ''}
      </span>
      ${media?.thumb ? `<img class="hidden md:block w-40 aspect-video object-cover rounded-lg shrink-0" src="${escapeHtml(media.thumb)}" alt="" loading="lazy">` : ''}
    </button>`;
  slot.querySelector('[data-next-id]').addEventListener('click', () => openEvent(next));
}

async function init() {
  initMemberBar();
  initModal();
  const { ok, events } = await loadEvents();
  renderNextEvent(document.querySelector('[data-next-event]'), events, ok);
  const recaps = document.querySelector('[data-home-recaps]');
  if (recaps && ok && renderRecaps(recaps.querySelector('[data-recaps]'), events, { limit: 3 }) > 0) {
    recaps.hidden = false;
  }
  const calendar = document.querySelector('[data-pvo-calendar]');
  if (calendar) {
    const fullCalendar = initCalendar(calendar, events, { ok });
    if (!ok) {
      setStatus(document.querySelector('[data-calendar-status]'), 'The calendar is temporarily unavailable. Please try again later.', 'info');
    }
    if (ok) openLinkedEvent(events, fullCalendar);
  }
}

/** Open one event when the address names it (?event=<id>, from "My saved" or site search). */
function openLinkedEvent(events, fullCalendar) {
  const id = new URLSearchParams(window.location.search).get('event');
  if (!id) return;
  const match = events.find((event) => String(event.id) === id);
  if (!match) {
    setStatus(document.querySelector('[data-calendar-status]'), 'That event is no longer on the calendar.', 'info');
    return;
  }
  fullCalendar?.gotoDate(match.start); // the calendar shows the event's month behind the pop-up
  openEvent(match);
}

init();
