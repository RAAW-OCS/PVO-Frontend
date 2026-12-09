// "My saved" page (/saved/): the member's saved events, photos, resources, and jobs, with a filter by
// kind, a count, a Remove button on each, and an empty state. The list itself is kept by
// favorites.js, so a Save or Remove anywhere on the page (or the count in the account menu) stays
// in step with it.
import { escapeHtml, formatLongDate, formatTimeRange, icon, mediaInfo, normaliseEvents } from './api.js';
import {
  FAVORITE_TYPES, announce, favoriteLink, onFavoritesChange, setFavorite, showFavoritesPrompt,
} from './favorites.js';

const page = document.querySelector('[data-saved]');
const loadingNote = document.querySelector('[data-saved-loading]');
const gates = [...document.querySelectorAll('[data-saved-gate]')];
const list = document.querySelector('[data-saved-list]');
const empty = document.querySelector('[data-saved-empty]');
const summary = document.querySelector('[data-saved-summary]');
const filters = [...document.querySelectorAll('[data-saved-filter]')];
const savedDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
let kind = '';
let items = [];

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const isExternal = (url) => /^https?:\/\//i.test(url);
const idOf = (item) => `${item.type}:${item.key}`;

function whenText(item) {
  const [event] = normaliseEvents(item.event ? [item.event] : []);
  if (!event) return { text: '', ended: false };
  const ended = (event.end || event.start) < new Date();
  return { text: `${formatLongDate(event.start)} · ${formatTimeRange(event.start, event.end)}`, ended };
}

function itemHtml(item) {
  const type = FAVORITE_TYPES[item.type] || FAVORITE_TYPES.resource;
  const link = favoriteLink(item);
  const external = isExternal(link);
  const when = whenText(item);
  // events and photos with a picture show it; everything else shows its kind's icon
  const thumb = mediaInfo(item.event?.image_url)?.thumb;
  const marker = thumb
    ? `<img class="hidden sm:block w-24 h-16 shrink-0 object-cover rounded-lg border border-neutral-700" src="${escapeHtml(thumb)}" alt="" loading="lazy">`
    : `<span class="hidden sm:flex w-10 h-10 shrink-0 rounded-lg border-2 border-indigo-500 items-center justify-center" aria-hidden="true">${icon(type.icon, 'w-5 h-5')}</span>`;
  const lines = [];
  if (when.text) lines.push(escapeHtml(when.text));
  if (item.event?.location) lines.push(`${icon('pin', 'w-4 h-4 inline-block align-[-2px]')} ${escapeHtml(item.event.location)}`);
  if (item.detail) lines.push(escapeHtml(item.detail));
  const saved = item.saved_at ? new Date(item.saved_at) : null;
  return `
    <li class="m-0 p-4 rounded-lg bg-neutral-800 border border-neutral-700 flex flex-col sm:flex-row sm:items-start gap-3" data-saved-item="${escapeHtml(idOf(item))}">
      ${marker}
      <div class="min-w-0 flex-1">
        <span class="block text-xs font-bold uppercase tracking-wider text-neutral-400">${escapeHtml(type.label)}${when.ended ? ' · Past event' : ''}</span>
        <a class="block font-bold text-lg leading-snug mt-1" href="${escapeHtml(link)}"${external ? ' target="_blank" rel="noopener"' : ''}>${escapeHtml(item.title)}${external ? '<span class="sr-only"> (opens in a new tab)</span>' : ''}</a>
        ${lines.map((line) => `<span class="block text-sm mt-1">${line}</span>`).join('')}
        ${saved && !Number.isNaN(saved.getTime()) ? `<small class="block mt-2 text-neutral-400">Saved ${escapeHtml(savedDate.format(saved))}</small>` : ''}
      </div>
      <button type="button" class="small secondary inline-flex items-center gap-1 self-start shrink-0" data-saved-remove="${escapeHtml(idOf(item))}">
        ${icon('trash', 'w-4 h-4')}Remove<span class="sr-only"> ${escapeHtml(item.title)}</span>
      </button>
    </li>`;
}

function render() {
  const counts = { '': items.length };
  Object.keys(FAVORITE_TYPES).forEach((type) => {
    counts[type] = items.filter((item) => item.type === type).length;
  });
  document.querySelectorAll('[data-saved-count]').forEach((badge) => {
    const count = counts[badge.dataset.savedCount] || 0;
    badge.textContent = `(${count})`;
  });

  const shown = kind ? items.filter((item) => item.type === kind) : items;
  list.innerHTML = shown.map(itemHtml).join('');
  empty.hidden = shown.length > 0;
  if (!shown.length) {
    const nothingAtAll = items.length === 0;
    const words = kind ? FAVORITE_TYPES[kind].plural.toLowerCase() : 'items';
    empty.querySelector('[data-saved-empty-title]').textContent = nothingAtAll ? 'Nothing saved yet' : `No saved ${words}`;
    empty.querySelector('[data-saved-empty-text]').innerHTML = nothingAtAll
      ? 'Press <strong>Save</strong> on anything you want to come back to. It will be listed here.'
      : `You have not saved any ${escapeHtml(words)} yet. Choose <strong>All</strong> to see everything you saved.`;
  }
  summary.textContent = kind
    ? `Showing ${plural(shown.length, 'saved item')} of ${items.length}`
    : `${plural(items.length, 'saved item')}`;
}

function show(state) {
  loadingNote.hidden = state.status !== 'loading';
  const gate = state.status === 'member' ? '' : (['signed-out', 'guest'].includes(state.status) ? state.status : 'error');
  gates.forEach((part) => {
    part.hidden = part.dataset.savedGate !== gate;
  });
  page.hidden = state.status !== 'member';
  if (state.status === 'offline') {
    document.querySelector('[data-saved-error]').textContent = 'We could not reach the PVO server. Please try again in a moment.';
  }
  if (state.status !== 'member') return;
  items = state.items;
  render();
}

filters.forEach((button) => {
  button.addEventListener('click', () => {
    kind = button.dataset.savedFilter;
    filters.forEach((other) => {
      const pressed = other === button;
      other.setAttribute('aria-pressed', String(pressed));
      other.classList.toggle('primary', pressed); // OCS buttons: the chosen filter is primary
      other.classList.toggle('secondary', !pressed);
    });
    render();
  });
});

list.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-saved-remove]');
  if (!button || button.disabled) return;
  const item = items.find((saved) => idOf(saved) === button.dataset.savedRemove);
  if (!item) return;
  // after removing, keyboard focus moves to the next item's Remove button (or the filters)
  const buttons = [...list.querySelectorAll('[data-saved-remove]')];
  const nextId = (buttons[buttons.indexOf(button) + 1] || buttons[buttons.indexOf(button) - 1])?.dataset.savedRemove;
  button.disabled = true;
  const result = await setFavorite(item, false);
  if (!result.ok) {
    button.disabled = false;
    showFavoritesPrompt(result.reason, { opener: button, message: result.message });
    return;
  }
  announce(`Removed ${item.title} from My saved.`);
  const next = nextId && list.querySelector(`[data-saved-remove="${CSS.escape(nextId)}"]`);
  (next || filters.find((filter) => filter.getAttribute('aria-pressed') === 'true'))?.focus();
});

onFavoritesChange(show);
