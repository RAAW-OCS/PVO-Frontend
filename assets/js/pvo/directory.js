// Veterans Directory page (/veterans-directory/): search by name and five filters, with results
// from the backend (/api/directory/veterans) as the person types. The search is kept in the address
// (?q=&branch=...), so Back from a profile returns to the same results.
import { apiFetch, escapeHtml, icon, messageFrom } from './api.js';
import {
  OWN_PROFILE_URL, avatarHtml, checkAccess, missing, placeText, profileUrl, wireAvatars, yearsServed,
} from './veterans.js';

const TYPING_DELAY_MS = 250;
const PARAMS = ['q', 'branch', 'location', 'location_type', 'from_year', 'to_year', 'rank', 'era'];
const FILTER_NAMES = ['branch', 'location', 'years', 'rank', 'era'];

const els = {
  loading: document.querySelector('[data-dir-loading]'),
  error: document.querySelector('[data-dir-error]'),
  errorText: document.querySelector('[data-dir-error-text]'),
  page: document.querySelector('[data-directory]'),
  meTitle: document.querySelector('[data-dir-me-title]'),
  meText: document.querySelector('[data-dir-me-text]'),
  meLink: document.querySelector('[data-dir-me-link]'),
  form: document.querySelector('[data-dir-form]'),
  search: document.getElementById('dir-search'),
  branch: document.getElementById('dir-branch'),
  location: document.getElementById('dir-location'),
  from: document.getElementById('dir-from'),
  to: document.getElementById('dir-to'),
  rank: document.getElementById('dir-rank'),
  era: document.getElementById('dir-era'),
  active: document.querySelector('[data-dir-active]'),
  count: document.querySelector('[data-dir-count]'),
  problem: document.querySelector('[data-dir-problem]'),
  results: document.querySelector('[data-dir-results]'),
  empty: document.querySelector('[data-dir-empty]'),
  emptyText: document.querySelector('[data-dir-empty-text]'),
  clearSearch: document.querySelector('[data-dir-clear-search]'),
};

let latestRequest = 0;
let typingTimer = null;

// ---- filter choices ------------------------------------------------------------

function option(value, label) {
  const element = document.createElement('option');
  element.value = value;
  element.textContent = label;
  return element;
}

/** Ranks and places come from the profiles in the directory, so every choice finds someone. */
function fillChoices(choices) {
  els.rank.append(...choices.ranks.map((rank) => option(rank, rank)));
  const groups = { country: 'Countries', state: 'States', base: 'Military bases', deployment: 'Deployment locations' };
  Object.entries(groups).forEach(([kind, label]) => {
    const places = choices.locations.filter((place) => place.kind === kind);
    if (!places.length) return;
    const group = document.createElement('optgroup');
    group.label = label;
    group.append(...places.map((place) => option(`${kind}|${place.name}`, place.name)));
    els.location.append(group);
  });
}

/** Choose a value in a select, adding it when it is not offered (an old link, a profile since changed). */
function choose(select, value, label = value) {
  if (!value) {
    select.value = '';
    return;
  }
  if (![...select.options].some((item) => item.value === value)) select.append(option(value, label));
  select.value = value;
}

// ---- the search in the address ----------------------------------------------------

function readAddress() {
  const params = new URLSearchParams(window.location.search);
  els.search.value = params.get('q') || '';
  choose(els.branch, params.get('branch'));
  choose(els.rank, params.get('rank'));
  choose(els.era, params.get('era'));
  els.from.value = /^\d{4}$/.test(params.get('from_year') || '') ? params.get('from_year') : '';
  els.to.value = /^\d{4}$/.test(params.get('to_year') || '') ? params.get('to_year') : '';
  const place = params.get('location');
  if (place) {
    let kind = params.get('location_type') || '';
    if (!kind) {
      const offered = [...els.location.options].find((item) => item.value.split('|').slice(1).join('|') === place);
      kind = offered ? offered.value.split('|')[0] : 'country';
    }
    choose(els.location, `${kind}|${place}`, place);
  }
}

/** The search as API parameters, or { problem } when the years do not make sense. */
function currentSearch() {
  const params = {};
  const q = els.search.value.trim().replace(/\s+/g, ' ');
  if (q) params.q = q;
  if (els.branch.value) params.branch = els.branch.value;
  if (els.location.value) {
    const split = els.location.value.indexOf('|');
    params.location_type = els.location.value.slice(0, split);
    params.location = els.location.value.slice(split + 1);
  }
  if (els.rank.value) params.rank = els.rank.value;
  if (els.era.value) params.era = els.era.value;

  const thisYear = new Date().getFullYear();
  for (const [input, name, label] of [[els.from, 'from_year', 'From year'], [els.to, 'to_year', 'To year']]) {
    const text = input.value.trim();
    if (!text) continue;
    const year = Number(text);
    if (!/^\d{4}$/.test(text) || year < 1900 || year > thisYear) {
      return { problem: `${label} should be a year from 1900 to ${thisYear}.`, focus: input };
    }
    params[name] = String(year);
  }
  if (params.from_year && params.to_year && Number(params.from_year) > Number(params.to_year)) {
    return { problem: 'The From year should not be after the To year.', focus: els.from };
  }
  return { params };
}

function activeFilters(params) {
  return FILTER_NAMES.filter((name) => (name === 'years' ? params.from_year || params.to_year : params[name])).length;
}

function writeAddress(params) {
  const query = new URLSearchParams();
  PARAMS.forEach((name) => {
    if (params[name]) query.set(name, params[name]);
  });
  const text = query.toString();
  const url = `${window.location.pathname}${text ? `?${text}` : ''}`;
  if (url !== window.location.pathname + window.location.search) window.history.replaceState(null, '', url);
}

// ---- results ------------------------------------------------------------------

function cardHtml(vet) {
  const link = profileUrl(vet.id);
  const years = yearsServed(vet);
  const facts = [
    ['Branch', vet.branch ? escapeHtml(vet.branch) : missing()],
    ['Rank', vet.rank ? escapeHtml(vet.rank) : missing()],
    ['Years served', years ? escapeHtml(years) : missing('Not shared')],
    ['Primary location', vet.primary_location ? escapeHtml(placeText(vet.primary_location)) : missing('Not shared')],
  ];
  return `<li class="m-0 p-4 rounded-lg bg-neutral-800 border border-neutral-700 flex flex-col gap-4" data-vet-card="${vet.id}">
    <div class="flex items-center gap-4 min-w-0">
      ${avatarHtml(vet)}
      <div class="min-w-0">
        <h2 class="text-lg font-bold m-0 break-words"><a href="${link}" data-vet-name>${escapeHtml(vet.name)}</a></h2>
        ${vet.eras.length ? `<p class="text-sm text-neutral-400 m-0">${escapeHtml(vet.eras.join(', '))}</p>` : ''}
      </div>
    </div>
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm m-0">
      ${facts.map(([term, value]) => `<dt class="text-neutral-400">${term}</dt><dd class="m-0 min-w-0 break-words">${value}</dd>`).join('')}
    </dl>
    <a class="medium filledTinted primary inline-flex items-center justify-center gap-2 mt-auto" href="${link}">View Profile<span class="sr-only"> of ${escapeHtml(vet.name)}</span>${icon('arrow')}</a>
  </li>`;
}

function showCount(count, params) {
  const filters = activeFilters(params);
  const narrowed = params.q || filters;
  if (count === 0) els.count.textContent = 'No veterans match.';
  else if (narrowed) els.count.textContent = `${count} matching veteran${count === 1 ? '' : 's'}`;
  else els.count.textContent = `${count} veteran${count === 1 ? '' : 's'} listed in the directory`;
  els.active.textContent = filters ? `${filters} filter${filters === 1 ? '' : 's'} on` : '';
}

function render(data, params) {
  els.results.innerHTML = data.veterans.map(cardHtml).join('');
  wireAvatars(els.results);
  showCount(data.count, params);
  els.empty.hidden = data.count > 0;
  if (data.count === 0) {
    els.emptyText.textContent = params.q || activeFilters(params)
      ? 'No listed veterans match your search and filters. Try fewer filters, or check the spelling of the name.'
      : 'No veterans are listed in the directory yet. Add your profile so others can find you.';
    els.clearSearch.parentElement.hidden = !params.q; // hidden on a plain wrapper (see the page)
  }
}

async function search() {
  window.clearTimeout(typingTimer);
  const { params, problem, focus } = currentSearch();
  els.problem.hidden = !problem;
  els.problem.textContent = problem || '';
  focus?.setAttribute('aria-invalid', 'true');
  [els.from, els.to].filter((input) => input !== focus).forEach((input) => input.removeAttribute('aria-invalid'));
  if (problem) return;

  writeAddress(params);
  const request = ++latestRequest;
  els.results.setAttribute('aria-busy', 'true');
  const result = await apiFetch(`/api/directory/veterans?${new URLSearchParams(params)}`);
  if (request !== latestRequest) return; // a newer search has started: its results win
  els.results.removeAttribute('aria-busy');
  if (!result.ok) {
    els.problem.hidden = false;
    els.problem.textContent = messageFrom(result, 'The search did not work. Please try again.');
    return;
  }
  render(result.data, params);
}

function searchSoon() {
  window.clearTimeout(typingTimer);
  typingTimer = window.setTimeout(search, TYPING_DELAY_MS);
}

function clearFilters() {
  [els.branch, els.location, els.rank, els.era].forEach((select) => {
    select.value = '';
  });
  els.from.value = '';
  els.to.value = '';
  search();
}

function bindEvents() {
  els.form.addEventListener('submit', (event) => {
    event.preventDefault();
    search();
  });
  els.search.addEventListener('input', searchSoon);
  [els.branch, els.location, els.rank, els.era].forEach((select) => select.addEventListener('change', search));
  [els.from, els.to].forEach((input) => {
    input.addEventListener('input', () => {
      // wait for a whole year before searching, but searching again at once when it is cleared
      if (input.value === '' || /^\d{4}$/.test(input.value)) searchSoon();
    });
    input.addEventListener('change', search);
  });
  document.querySelectorAll('[data-dir-clear]').forEach((button) => button.addEventListener('click', () => {
    clearFilters();
    if (button.closest('[data-dir-empty]')) els.search.focus();
  }));
  els.clearSearch.addEventListener('click', () => {
    els.search.value = '';
    search();
    els.search.focus();
  });
}

function renderMe(me) {
  if (!me) {
    els.meText.textContent = 'Add your service, the places you served, and your hobbies so other veterans can find you.';
    return;
  }
  if (me.listed) {
    els.meTitle.textContent = 'You are listed in the directory';
    els.meText.textContent = 'Other members can find you here. You choose what your profile shows.';
  } else {
    els.meTitle.textContent = 'You are not listed in the directory';
    els.meText.textContent = 'Add your service details and turn on listing so other veterans can find you. Until then, your profile stays private.';
    els.meLink.textContent = 'Set up my directory profile';
  }
  els.meLink.href = OWN_PROFILE_URL;
}

async function init() {
  const session = await checkAccess();
  if (!session) {
    els.loading.hidden = true;
    return;
  }
  const [choices, me] = await Promise.all([apiFetch('/api/directory/filters'), apiFetch('/api/directory/me')]);
  els.loading.hidden = true;
  if (!choices.ok) {
    els.errorText.textContent = messageFrom(choices, 'The directory could not be loaded right now. Please try again in a moment.');
    els.error.hidden = false;
    return;
  }
  fillChoices(choices.data);
  renderMe(me.ok ? me.data : null);
  readAddress();
  els.page.hidden = false;
  bindEvents();
  search();
}

init();
