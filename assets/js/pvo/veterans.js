// Shared by the Veterans Directory pages (directory.js, veteran-profile.js, veteran-compare.js):
// who may use them, links between them, and how a veteran's details are written out.
// Markup uses OCS classes for components and Tailwind for arrangement, like every PVO page.
import { baseurl, escapeHtml, getSession, icon, initials, isGuest, pythonURI } from './api.js';

export const DIRECTORY_URL = `${baseurl}/veterans-directory/`;
export const OWN_PROFILE_URL = `${baseurl}/veterans-directory/profile/`;
export const profileUrl = (id) => `${baseurl}/veterans-directory/profile/?id=${encodeURIComponent(id)}`;
export const compareUrl = (id) => `${baseurl}/veterans-directory/compare/?id=${encodeURIComponent(id)}`;

export const LOCATION_KINDS = {
  country: 'Country',
  state: 'State',
  base: 'Military base',
  deployment: 'Deployment location',
};

/** The id in ?id=, when it is a whole number. */
export function idFromUrl() {
  const id = new URLSearchParams(window.location.search).get('id');
  return id && /^[1-9][0-9]{0,9}$/.test(id) ? Number(id) : null;
}

/**
 * Directory pages are for members: show the right message ([data-dir-gate]) to anyone else.
 * Resolves to the session when the page may load, otherwise null.
 */
export async function checkAccess() {
  const session = await getSession();
  let gate = null;
  if (session.state === 'offline') gate = 'offline';
  else if (session.state !== 'signed-in') gate = 'signed-out';
  else if (isGuest(session)) gate = 'guest';
  if (!gate) return session;

  const here = window.location.pathname + window.location.search;
  document.querySelectorAll('[data-dir-login]').forEach((link) => {
    const hash = link.dataset.dirLogin === 'create' ? '#create' : '';
    link.href = `${baseurl}/member-login/?next=${encodeURIComponent(here)}${hash}`;
  });
  document.querySelectorAll('[data-pvo-signout][data-signout-next]').forEach((button) => {
    button.dataset.signoutNext = `${baseurl}/member-login/?next=${encodeURIComponent(here)}#create`;
  });
  const element = document.querySelector(`[data-dir-gate="${gate}"]`);
  if (element) element.hidden = false;
  return null;
}

// ---- dates ------------------------------------------------------------------

/** "1998-06-01" as a local date (new Date("1998-06-01") would be midnight UTC, the day before in California). */
export function parseDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

const longDay = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
const shortMonth = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' });

export function formatDay(value) {
  const day = parseDay(value);
  return day ? longDay.format(day) : '';
}

export function formatMonth(value) {
  const day = parseDay(value);
  return day ? shortMonth.format(day) : '';
}

/** "1990 – 1998", "2005 – present", or "" when the dates are not shared. */
export function yearsServed(vet) {
  const start = parseDay(vet.service_start);
  if (!start) return '';
  const end = parseDay(vet.service_end);
  return `${start.getFullYear()} – ${end ? end.getFullYear() : 'present'}`;
}

// ---- small pieces of markup ------------------------------------------------------

/** A muted placeholder for something a veteran has not added or keeps private. */
export function missing(text = 'Not added') {
  return `<span class="text-neutral-400">${escapeHtml(text)}</span>`;
}

/**
 * The round profile picture, or initials when there is none (or it cannot be loaded: see wireAvatars).
 * size: Tailwind width/height classes.
 */
export function avatarHtml(vet, size = 'w-16 h-16', text = 'text-xl') {
  const letters = escapeHtml(initials(vet.name));
  const round = `${size} shrink-0 rounded-full`;
  const fallback = `<span class="${round} bg-neutral-700 border border-neutral-600 flex items-center justify-center ${text} font-bold" aria-hidden="true">${letters}</span>`;
  if (!vet.photo_url) return fallback;
  return `<img class="${round} object-cover border border-neutral-600" src="${escapeHtml(pythonURI + vet.photo_url)}" alt="Photo of ${escapeHtml(vet.name)}" loading="lazy" data-avatar data-fallback="${escapeHtml(fallback)}">`;
}

/** Swap any picture that fails to load (a removed file, an expired login) for the initials. */
export function wireAvatars(root) {
  root.querySelectorAll('img[data-avatar]').forEach((image) => {
    image.addEventListener('error', () => {
      const holder = document.createElement('span');
      holder.innerHTML = image.dataset.fallback;
      image.replaceWith(holder.firstElementChild);
    }, { once: true });
  });
}

/**
 * A tag (a hobby, an era, a place). shared marks it as something two veterans have in common:
 * the indigo outline the OCS sidebar uses for the current item, a check mark, and words for screen readers.
 */
export function tagHtml(text, { shared = false, detail = '', detailClass = '' } = {}) {
  // one span, so the space before the detail survives (the tag is a flex box)
  const label = detail
    ? `<span>${escapeHtml(text)}<span class="${detailClass ? `${detailClass} ` : ''}font-normal"> (${escapeHtml(detail)})</span></span>`
    : escapeHtml(text);
  if (shared) {
    return `<li class="m-0 inline-flex items-center gap-1 px-3 py-0.5 rounded-full text-sm font-bold border-2 border-indigo-500">${icon('check', 'w-4 h-4')}${label}<span class="sr-only"> (in common)</span></li>`;
  }
  return `<li class="m-0 inline-flex items-center px-3 py-0.5 rounded-full text-sm border border-neutral-600">${label}</li>`;
}

export function tagListHtml(items) {
  return `<ul class="flex flex-wrap gap-2 p-0 m-0 list-none">${items.join('')}</ul>`;
}

/** "Fort Hood (Military base)" */
export function placeText(place) {
  return place ? `${place.name} (${LOCATION_KINDS[place.kind] || place.kind})` : '';
}
