// Favorites ("My saved"): members save events, photos, resources, and jobs to a list kept by the
// backend (/api/favorites), so it follows them to any device. Used on every PVO page by site.js.
//
//  - Save buttons: any <button data-fav> with data-fav-type, data-fav-key, data-fav-title and, for
//    resources and jobs, data-fav-url and data-fav-detail. Liquid pages draw them with
//    _includes/pvo/save-button.html; scripts with saveButtonHtml(). One click handler serves all.
//    Saved buttons are OCS `primary` with a filled bookmark and the word "Saved"; others are
//    `secondary` with an outline and "Save".
//  - Count badges: [data-fav-count] in the account menu and the sidebar show how many are saved.
//  - Logged-out visitors and guests get a prompt to log in or create an account
//    (_includes/pvo/favorites-prompt.html) instead of an error.
import { apiFetch, baseurl, escapeHtml, getSession, icon, isGuest } from './api.js';

/** What each kind of saved item is called, and its OCS icon. */
export const FAVORITE_TYPES = {
  event: { label: 'Event', plural: 'Events', icon: 'calendar' },
  photo: { label: 'Photo or video', plural: 'Photos & videos', icon: 'image' },
  resource: { label: 'Resource', plural: 'Resources', icon: 'book' },
  job: { label: 'Job', plural: 'Jobs', icon: 'briefcase' },
};

// status: member (can save), signed-out, guest, offline (server not reached), error (other failure)
let snapshot = { status: 'loading', items: [] };
let loading = null;
const listeners = new Set();

const idOf = (type, key) => `${type}:${key}`;

function publish(next) {
  snapshot = next;
  listeners.forEach((listener) => listener(snapshot));
}

/** Call listener(state) now and every time the saved list changes. Returns an unsubscribe function. */
export function onFavoritesChange(listener) {
  listeners.add(listener);
  if (snapshot.status !== 'loading') listener(snapshot);
  return () => listeners.delete(listener);
}

/** The saved list: { status, items }. Pass refresh: true after the login may have changed. */
export function loadFavorites({ refresh = false } = {}) {
  if (!loading || refresh) {
    loading = (async () => {
      const session = await getSession();
      let next;
      if (session.state === 'offline') next = { status: 'offline', items: [] };
      else if (session.state !== 'signed-in') next = { status: 'signed-out', items: [] };
      else if (isGuest(session)) next = { status: 'guest', items: [] };
      else {
        const result = await apiFetch('/api/favorites');
        if (result.ok && Array.isArray(result.data)) next = { status: 'member', items: result.data };
        else if (result.status === 401) next = { status: 'signed-out', items: [] };
        else if (result.status === 403) next = { status: 'guest', items: [] };
        else next = { status: result.status === 0 ? 'offline' : 'error', items: [] };
      }
      publish(next);
      return next;
    })();
  }
  return loading;
}

export function isSaved(type, key, items = snapshot.items) {
  return items.some((item) => idOf(item.type, item.key) === idOf(type, String(key)));
}

/** Where a saved item opens on this site. */
export function favoriteLink(item) {
  if (item.type === 'event') return `${baseurl}/?event=${encodeURIComponent(item.key)}#calendar`;
  if (item.type === 'photo') return `${baseurl}/gallery/?photo=${encodeURIComponent(item.key)}`;
  return item.url || `${baseurl}/`;
}

/**
 * Save or remove one item. item: { type, key, title, url, detail }.
 * Resolves to { ok, saved, reason, message }; reason is set when the visitor cannot save
 * (signed-out, guest, offline, error).
 */
export async function setFavorite(item, save) {
  const state = await loadFavorites();
  if (state.status !== 'member') return { ok: false, reason: state.status };
  const key = String(item.key);
  const result = save
    ? await apiFetch('/api/favorites', {
      method: 'POST',
      body: { type: item.type, key, title: item.title, url: item.url, detail: item.detail },
    })
    : await apiFetch(`/api/favorites/${encodeURIComponent(item.type)}/${encodeURIComponent(key)}`, { method: 'DELETE' });

  if (result.status === 401) {
    publish({ status: 'signed-out', items: [] });
    return { ok: false, reason: 'signed-out' };
  }
  if (result.status === 403 && result.data?.error === 'guest') {
    publish({ status: 'guest', items: [] });
    return { ok: false, reason: 'guest' };
  }
  // removing something already gone (another tab) is fine: it is not saved either way
  const done = result.ok || (!save && result.status === 404);
  if (!done) {
    const fallback = save ? 'This could not be saved right now. Please try again.' : 'This could not be removed right now. Please try again.';
    return {
      ok: false,
      reason: result.status === 0 ? 'offline' : 'error',
      message: result.status === 0 ? 'We could not reach the PVO server. Please try again in a moment.' : (result.data?.message || fallback),
    };
  }
  const others = snapshot.items.filter((saved) => idOf(saved.type, saved.key) !== idOf(item.type, key));
  const items = save ? [result.data || { ...item, key }, ...others] : others;
  publish({ status: 'member', items });
  loading = Promise.resolve(snapshot);
  return { ok: true, saved: save };
}

// ---- save buttons -------------------------------------------------------------------

/**
 * A save button for an item, drawn the same way as _includes/pvo/save-button.html.
 * size: an OCS button size (small, medium). extra: more classes (e.g. for the OCS modal).
 */
export function saveButtonHtml(item, { size = 'small', extra = '' } = {}) {
  const data = Object.entries({ type: item.type, key: item.key, title: item.title, url: item.url, detail: item.detail })
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `data-fav-${name}="${escapeHtml(value)}"`)
    .join(' ');
  const button = `
    <button type="button" class="${size} secondary inline-flex items-center gap-1 ${extra}" data-fav ${data}>
      ${icon('bookmark', 'w-4 h-4')}<span data-fav-label>Save</span><span class="sr-only"> ${escapeHtml(item.title)}</span>
    </button>`;
  const holder = document.createElement('div');
  holder.innerHTML = button.trim();
  drawButton(holder.firstElementChild, isSaved(item.type, item.key));
  return holder.innerHTML;
}

function drawButton(button, saved) {
  button.classList.toggle('primary', saved); // OCS: primary = chosen, secondary = not
  button.classList.toggle('secondary', !saved);
  button.dataset.saved = String(saved);
  const label = button.querySelector('[data-fav-label]');
  if (label) label.textContent = saved ? 'Saved' : 'Save';
  // filled bookmark when saved (the shape changes too, so the state is not shown by colour alone)
  button.querySelector('svg')?.classList.toggle('fill-current', saved);
  button.title = saved ? 'Saved. Select to remove it from My saved' : 'Save to My saved';
}

/** Bring every save button under root up to date. */
export function syncSaveButtons(root = document) {
  root.querySelectorAll('[data-fav]').forEach((button) => {
    drawButton(button, isSaved(button.dataset.favType, button.dataset.favKey));
  });
}

function itemFrom(button) {
  const { favType: type, favKey: key, favTitle: title, favUrl: url, favDetail: detail } = button.dataset;
  return { type, key, title, url, detail };
}

// ---- messages: spoken status and the log in prompt ---------------------------------

/** Say something to screen readers (the polite status region in the favorites prompt include). */
export function announce(text) {
  const region = document.querySelector('[data-fav-announce]');
  if (!region) return;
  region.textContent = '';
  window.setTimeout(() => {
    region.textContent = text;
  }, 50);
}

let promptOpener = null;

export function closeFavoritesPrompt() {
  const prompt = document.querySelector('[data-fav-prompt]');
  if (!prompt || prompt.hidden) return;
  prompt.hidden = true;
  if (promptOpener && document.contains(promptOpener)) promptOpener.focus();
  promptOpener = null;
}

/** Explain why the item was not saved: reason is signed-out, guest, offline, or error. */
export function showFavoritesPrompt(reason, { opener = document.activeElement, message = '' } = {}) {
  const prompt = document.querySelector('[data-fav-prompt]');
  if (!prompt) return;
  const variant = ['signed-out', 'guest'].includes(reason) ? reason : 'error';
  prompt.querySelectorAll('[data-fav-variant]').forEach((part) => {
    part.hidden = part.dataset.favVariant !== variant;
  });
  if (variant === 'error') {
    prompt.querySelector('[data-fav-error-text]').textContent = message
      || (reason === 'offline' ? 'We could not reach the PVO server. Please try again in a moment.' : 'Saving is not available right now. Please try again later.');
  }
  // the log in link brings people back to this page afterwards
  const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  prompt.querySelectorAll('[data-fav-login]').forEach((link) => {
    link.href = `${baseurl}/member-login/?next=${encodeURIComponent(next)}`;
  });
  prompt.querySelector('[role="dialog"]').setAttribute('aria-labelledby', `pvo-fav-prompt-${variant}`);
  promptOpener = opener;
  prompt.hidden = false;
  prompt.querySelector(`[data-fav-variant="${variant}"] [data-fav-heading]`)?.focus();
}

// ---- count badges -----------------------------------------------------------------

function drawCounts(state) {
  const member = state.status === 'member';
  const count = state.items.length;
  document.querySelectorAll('[data-fav-count]').forEach((badge) => {
    badge.hidden = !member;
    badge.textContent = String(count);
    badge.setAttribute('aria-label', `${count} saved item${count === 1 ? '' : 's'}`);
  });
}

// ---- set up -------------------------------------------------------------------------

export function initFavorites() {
  onFavoritesChange((state) => {
    drawCounts(state);
    syncSaveButtons();
  });

  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-fav]');
    if (!button || button.disabled) return;
    event.preventDefault();
    const item = itemFrom(button);
    const save = button.dataset.saved !== 'true';
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    const result = await setFavorite(item, save);
    button.disabled = false;
    button.removeAttribute('aria-busy');
    if (result.ok) {
      announce(save ? `Saved ${item.title} to My saved.` : `Removed ${item.title} from My saved.`);
      return;
    }
    showFavoritesPrompt(result.reason, { opener: button, message: result.message });
  });

  const prompt = document.querySelector('[data-fav-prompt]');
  prompt?.querySelectorAll('[data-fav-prompt-close]').forEach((button) => {
    button.addEventListener('click', closeFavoritesPrompt);
  });
  // capture phase, so Escape closes only the prompt and not the event pop-up underneath it
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !prompt || prompt.hidden) return;
    event.stopPropagation();
    closeFavoritesPrompt();
  }, true);

  // site.js loads it again when the tab is shown again, in case another tab changed the list
  loadFavorites();
}
