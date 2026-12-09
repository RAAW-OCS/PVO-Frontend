// Site search (_includes/pvo/search.html): one box that finds pages, calendar events, photos and
// videos, resources, and jobs. Opened from the Search button in the top bar, or with Ctrl+K / Cmd+K
// or "/" anywhere a text field does not have focus.
//  - Pages, resources, and jobs come from /pvo-search.json, built with the site (pvo-search.json,
//    _data/pvo_search.yml). Events, and photos and videos from past events, come live from the backend.
//  - Every word typed has to match (in the title, text, section, or keywords); title matches rank first.
import { baseurl, escapeHtml, formatLongDate, icon, loadEvents, mediaInfo } from './api.js';

const KINDS = {
  page: { label: 'Pages', one: 'Page', icon: 'arrow' },
  event: { label: 'Events', one: 'Event', icon: 'calendar' },
  photo: { label: 'Photos & videos', one: 'Photo or video', icon: 'image' },
  resource: { label: 'Resources', one: 'Resource', icon: 'book' },
  job: { label: 'Jobs', one: 'Job', icon: 'briefcase' },
};
const ORDER = ['page', 'event', 'resource', 'job', 'photo'];
const PER_KIND = 6;

/** Lowercase, without accents, so "Español" finds "espanol". */
export function fold(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function queryWords(query) {
  return [...new Set(fold(query).split(/[^a-z0-9]+/).filter(Boolean))];
}

/** Each word in the text; a plural also matches its singular ("jobs" finds "job"). */
function contains(haystack, word) {
  if (haystack.includes(word)) return true;
  return word.length > 3 && word.endsWith('s') && haystack.includes(word.slice(0, -1));
}

/**
 * How well an entry matches the words: 0 when any word is missing, otherwise higher is better.
 * Title matches count most, then the section, keywords, and text.
 */
export function scoreEntry(entry, words, phrase = words.join(' ')) {
  const title = fold(entry.title);
  const rest = { group: fold(entry.group), keywords: fold(entry.keywords), text: fold(entry.text) };
  let score = 0;
  for (const word of words) {
    if (contains(title, word)) score += new RegExp(`(^|[^a-z0-9])${word}`).test(title) ? 10 : 6;
    else if (contains(rest.group, word)) score += 4;
    else if (contains(rest.keywords, word)) score += 4;
    else if (contains(rest.text, word)) score += 2;
    else return 0;
  }
  if (phrase && title.startsWith(phrase)) score += 12;
  else if (phrase && title.includes(phrase)) score += 6;
  if (entry.upcoming) score += 1;
  return score;
}

/** Best matches for the query, grouped by kind in display order: [{ kind, results: [...] }]. */
export function searchEntries(entries, query, { perKind = PER_KIND } = {}) {
  const words = queryWords(query);
  if (!words.length) return [];
  const scored = entries
    .map((entry) => ({ entry, score: scoreEntry(entry, words) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
  return ORDER
    .map((kind) => ({ kind, results: scored.filter((item) => item.entry.type === kind).slice(0, perKind).map((item) => item.entry) }))
    .filter((group) => group.results.length);
}

/** The text with each matched word in bold (escaped for HTML). */
export function highlight(text, words) {
  const source = String(text || '');
  if (!words.length) return escapeHtml(source);
  const folded = fold(source);
  const marks = new Array(source.length).fill(false);
  words.forEach((word) => {
    let at = folded.indexOf(word);
    while (at !== -1) {
      for (let i = at; i < at + word.length && i < marks.length; i += 1) marks[i] = true;
      at = folded.indexOf(word, at + word.length);
    }
  });
  let html = '';
  let open = false;
  for (let i = 0; i < source.length; i += 1) {
    if (marks[i] && !open) { html += '<mark class="bg-transparent text-inherit font-bold underline underline-offset-2">'; open = true; }
    if (!marks[i] && open) { html += '</mark>'; open = false; }
    html += escapeHtml(source[i]);
  }
  return open ? `${html}</mark>` : html;
}

/** A short piece of the text around the first matched word. */
export function snippet(text, words, size = 140) {
  const source = String(text || '');
  if (source.length <= size) return source;
  const folded = fold(source);
  const at = Math.min(...words.map((word) => folded.indexOf(word)).filter((index) => index >= 0), Infinity);
  const start = Number.isFinite(at) ? Math.max(0, at - 40) : 0;
  const end = Math.min(source.length, start + size);
  return `${start > 0 ? '…' : ''}${source.slice(start, end).trim()}${end < source.length ? '…' : ''}`;
}

/** Calendar events as search entries: past events with a picture or video are photos. */
export function eventEntries(events, now = new Date()) {
  return events.map((event) => {
    const ended = (event.end || event.start) < now;
    const photo = ended && Boolean(mediaInfo(event.image_url));
    return {
      type: photo ? 'photo' : 'event',
      title: event.title,
      url: photo ? `${baseurl}/gallery/?photo=${event.id}` : `${baseurl}/?event=${event.id}#calendar`,
      text: event.description || '',
      group: `${formatLongDate(event.start)}${ended ? ' (past)' : ''}${event.location ? ` · ${event.location}` : ''}`,
      keywords: `${event.location || ''} ${photo ? 'photo picture video' : 'event'}`,
      upcoming: !ended,
    };
  });
}

// ---- the dialog -----------------------------------------------------------------

export function initSearch() {
  const holder = document.querySelector('[data-search]');
  const openButtons = [...document.querySelectorAll('[data-search-open]')];
  if (!holder) return;
  const dialog = holder.querySelector('[data-search-dialog]');
  const input = holder.querySelector('[data-search-input]');
  const results = holder.querySelector('[data-search-results]');
  const status = holder.querySelector('[data-search-status]');
  let opener = null;
  let index = null; // Promise of { entries, suggestions, eventsOk }
  let lastQuery = null;
  let statusTimer = 0;

  function loadIndex() {
    if (!index) {
      index = Promise.all([
        fetch(`${baseurl}/pvo-search.json`, { cache: 'no-cache' }).then((response) => (response.ok ? response.json() : null)).catch(() => null),
        loadEvents(),
      ]).then(([site, events]) => ({
        entries: [...(site?.entries || []), ...eventEntries(events.events)],
        suggestions: site?.suggestions || [],
        siteOk: Boolean(site),
        eventsOk: events.ok,
      }));
    }
    return index;
  }

  const say = (text) => {
    window.clearTimeout(statusTimer);
    // wait for typing to pause, so a screen reader is not interrupted after every letter
    statusTimer = window.setTimeout(() => { status.textContent = text; }, 600);
  };

  function resultHtml(entry, words) {
    const kind = KINDS[entry.type] || KINDS.page;
    const external = /^https?:\/\//i.test(entry.url);
    const meta = entry.type === 'page' ? entry.group : `${kind.one}${entry.group ? ` · ${entry.group}` : ''}`;
    return `
      <li class="m-0">
        <a class="flex items-start gap-3 p-3 rounded-lg border border-transparent hover:border-indigo-500 focus-visible:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 !no-underline" href="${escapeHtml(entry.url)}"${external ? ' target="_blank" rel="noopener"' : ''} data-search-result>
          <span class="mt-0.5" aria-hidden="true">${icon(kind.icon, 'w-5 h-5')}</span>
          <span class="min-w-0 flex-1">
            <span class="block font-bold leading-snug">${highlight(entry.title, words)}${external ? '<span class="sr-only"> (opens in a new tab)</span>' : ''}</span>
            ${entry.text ? `<span class="block text-sm mt-0.5 text-neutral-300">${highlight(snippet(entry.text, words), words)}</span>` : ''}
            ${meta ? `<span class="block text-xs text-neutral-400 mt-1">${escapeHtml(meta)}</span>` : ''}
          </span>
        </a>
      </li>`;
  }

  function groupHtml(title, entries, words, id) {
    return `
      <section class="mb-3" aria-labelledby="${id}">
        <h3 class="text-xs font-bold uppercase tracking-wider text-neutral-400 mt-0 mb-1 px-1" id="${id}">${escapeHtml(title)}</h3>
        <ul class="list-none m-0 p-0">${entries.map((entry) => resultHtml(entry, words)).join('')}</ul>
      </section>`;
  }

  async function run() {
    const query = input.value.trim();
    if (query === lastQuery) return;
    lastQuery = query;
    const data = await loadIndex();
    if (input.value.trim() !== query) return; // typing went on while the index loaded
    const words = queryWords(query);
    const notes = [];
    if (!data.siteOk) notes.push('Pages, resources, and jobs could not be searched right now.');
    if (!data.eventsOk) notes.push('Events could not be searched right now, because the PVO server did not answer.');
    const noteHtml = notes.length ? `<p class="overall-status partial text-sm mt-0">${escapeHtml(notes.join(' '))}</p>` : '';

    if (!words.length) {
      const picks = data.suggestions
        .map((id) => data.entries.find((entry) => entry.id === id))
        .concat(data.entries.filter((entry) => entry.suggest))
        .filter(Boolean);
      results.innerHTML = noteHtml + (picks.length ? groupHtml('Popular', picks, [], 'pvo-search-popular') : '');
      say('');
      return;
    }
    const groups = searchEntries(data.entries, query);
    const total = groups.reduce((sum, group) => sum + group.results.length, 0);
    if (!total) {
      results.innerHTML = `${noteHtml}
        <div class="p-1">
          <p class="font-bold mt-0 mb-2">No results for “${escapeHtml(query)}”</p>
          <p class="text-sm mt-0 mb-3">Check the spelling, try a shorter or more general word, or ask the assistant.</p>
          <div class="flex flex-wrap gap-2">
            <a class="small filledTinted primary inline-flex items-center gap-1" href="${baseurl}/pvo-chatbot/">${icon('chat')}Ask the assistant</a>
            <a class="small primary inline-flex items-center" href="tel:+18582068854">Call PVO at (858) 206-8854</a>
          </div>
        </div>`;
      say(`No results for ${query}.`);
      return;
    }
    results.innerHTML = noteHtml + groups.map((group) => groupHtml(KINDS[group.kind].label, group.results, words, `pvo-search-${group.kind}`)).join('');
    say(`${total} result${total === 1 ? '' : 's'}. Press the down arrow to move to them.`);
  }

  function setOpen(open) {
    holder.hidden = !open;
    openButtons.forEach((button) => button.setAttribute('aria-expanded', String(open)));
    document.body.classList.toggle('overflow-hidden', open);
    if (open) {
      input.focus();
      input.select();
      lastQuery = null;
      run();
    } else if (opener && document.contains(opener)) {
      opener.focus();
    }
  }

  function open(from) {
    if (!holder.hidden) { input.focus(); return; }
    opener = from || document.activeElement;
    setOpen(true);
  }

  const close = () => { if (!holder.hidden) setOpen(false); };

  openButtons.forEach((button) => button.addEventListener('click', () => open(button)));
  holder.querySelector('[data-search-close]').addEventListener('click', close);
  holder.querySelector('[data-search-backdrop]').addEventListener('click', close);
  holder.querySelector('[data-search-form]').addEventListener('submit', (event) => {
    event.preventDefault();
    holder.querySelector('[data-search-result]')?.click(); // Enter opens the best match
  });
  input.addEventListener('input', run);
  // a result on this same page (a link with only a different #part) leaves the page as it is, so close
  results.addEventListener('click', (event) => {
    if (event.target.closest('a[href]')) close();
  });

  const typing = (target) => target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]');

  document.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      open();
      return;
    }
    if (event.key === '/' && holder.hidden && !event.ctrlKey && !event.metaKey && !event.altKey && !typing(event.target)) {
      event.preventDefault();
      open();
      return;
    }
    if (holder.hidden) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    const links = [...results.querySelectorAll('a[href]')];
    const at = links.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!links.length) return;
      event.preventDefault();
      const down = event.key === 'ArrowDown';
      if (document.activeElement === input) {
        if (down) links[0].focus();
        return;
      }
      if (at === -1) return;
      if (!down && at === 0) input.focus();
      else links[Math.min(links.length - 1, Math.max(0, at + (down ? 1 : -1)))].focus();
      return;
    }
    if (event.key === 'Tab') {
      // keep keyboard focus inside the search while it is open
      const items = [...dialog.querySelectorAll('button:not([disabled]), input, a[href]')];
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  // remember nothing between pages, but keep what was typed while the page stays open
  window.addEventListener('pageshow', () => { lastQuery = null; });
}
