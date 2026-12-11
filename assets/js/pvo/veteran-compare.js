// Compare Profiles (/veterans-directory/compare/?id=<user id>): your profile next to another
// veteran's in six categories, from /api/directory/compare/<id>. What you share is highlighted;
// differences are written out plainly. Nothing is ranked or scored.
import { apiFetch, escapeHtml, icon, messageFrom } from './api.js';
import {
  LOCATION_KINDS, avatarHtml, checkAccess, formatMonth, idFromUrl, missing, profileUrl, tagHtml, tagListHtml, wireAvatars,
} from './veterans.js';

const $ = (selector) => document.querySelector(selector);
const els = {
  loading: $('[data-cmp-loading]'),
  missing: $('[data-cmp-missing]'),
  missingTitle: $('[data-cmp-missing-title]'),
  missingText: $('[data-cmp-missing-text]'),
  page: $('[data-cmp]'),
  intro: $('[data-cmp-intro]'),
  incomplete: $('[data-cmp-incomplete]'),
  caption: $('[data-cmp-caption]'),
  meHead: $('[data-cmp-me-head]'),
  themHead: $('[data-cmp-them-head]'),
  rows: $('[data-cmp-rows]'),
  profile: $('[data-cmp-profile]'),
};

const NOT_ENOUGH = 'Not enough details to compare';
const lower = (list) => new Set(list.map((item) => String(item).toLowerCase()));

/** One value, outlined and marked when both veterans share it. */
function valueHtml(text, shared) {
  if (!shared) return escapeHtml(text);
  return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold border-2 border-indigo-500">${icon('check', 'w-4 h-4')}${escapeHtml(text)}<span class="sr-only"> (in common)</span></span>`;
}

function tagsHtml(items, sharedSet) {
  return tagListHtml(items.map((item) => tagHtml(item, { shared: sharedSet.has(item.toLowerCase()) })));
}

/** Places, with their kind on wider screens (phones have three narrow columns). */
function placesHtml(places, sharedSet) {
  return tagListHtml(places.map((place) => tagHtml(place.name, {
    shared: sharedSet.has(place.name.toLowerCase()), detail: LOCATION_KINDS[place.kind] || place.kind, detailClass: 'hidden sm:inline',
  })));
}

/** The line under a category: what is shared (check mark), what differs, or that it cannot be compared. */
function summaryHtml(kind, text) {
  if (kind === 'same') return `<span class="mt-1 inline-flex items-start gap-1 text-sm font-bold">${icon('check', 'w-4 h-4 mt-0.5')}<span>${escapeHtml(text)}</span></span>`;
  if (kind === 'different') return `<span class="mt-1 block text-sm">${escapeHtml(text)}</span>`;
  return `<span class="mt-1 block text-sm text-neutral-400">${escapeHtml(text)}</span>`;
}

function servicePeriod(vet) {
  if (!vet.service_start) return '';
  return `${formatMonth(vet.service_start)} – ${vet.service_end ? formatMonth(vet.service_end) : 'present'}`;
}

function listSummary(sharedItems, mine, theirs, none) {
  if (sharedItems.length) return ['same', `In common: ${sharedItems.join(', ')}`];
  if (mine.length && theirs.length) return ['different', none];
  return ['unknown', NOT_ENOUGH];
}

function rows(me, them, comparison, themName) {
  const notShared = missing('Not shared');
  const notAdded = missing('Not added');
  const sameBranch = comparison.branch.same;
  const sameRank = comparison.rank.same;
  const overlap = comparison.service.overlap;

  const branch = sameBranch === true ? ['same', 'Same branch']
    : sameBranch === false ? ['different', 'Different branches'] : ['unknown', NOT_ENOUGH];
  const rank = sameRank === true ? ['same', 'Same rank']
    : sameRank === false ? ['different', 'Different ranks'] : ['unknown', NOT_ENOUGH];
  let years = ['unknown', NOT_ENOUGH];
  if (overlap) {
    const range = `${formatMonth(overlap.start)} – ${overlap.end ? formatMonth(overlap.end) : 'present'}`;
    years = ['same', `Served at the same time: ${range}`];
  } else if (comparison.service.comparable) {
    years = ['different', 'Served at different times'];
  }

  const placesShared = lower(comparison.locations.shared);
  const erasShared = lower(comparison.eras.shared);
  const hobbiesShared = lower(comparison.hobbies.shared);
  const places = listSummary(comparison.locations.shared, me.locations, them.locations, 'No places in common');
  const eras = listSummary(comparison.eras.shared, me.eras, them.eras, 'Different eras');
  const hobbies = listSummary(comparison.hobbies.shared, me.hobbies, them.hobbies, 'No hobbies in common yet');

  return [
    {
      name: 'Military Branch', summary: branch,
      me: me.branch ? valueHtml(me.branch, sameBranch) : notAdded,
      them: them.branch ? valueHtml(them.branch, sameBranch) : notAdded,
    },
    {
      name: 'Years Served', summary: years,
      me: me.service_start ? valueHtml(servicePeriod(me), Boolean(overlap)) : notAdded,
      them: them.service_start ? valueHtml(servicePeriod(them), Boolean(overlap)) : notShared,
    },
    {
      name: 'Rank', summary: rank,
      me: me.rank ? valueHtml(me.rank, sameRank) : notAdded,
      them: them.rank ? valueHtml(them.rank, sameRank) : notAdded,
    },
    {
      name: 'Locations Served', summary: places,
      me: me.locations.length ? placesHtml(me.locations, placesShared) : notAdded,
      them: them.locations.length ? placesHtml(them.locations, placesShared) : notShared,
    },
    {
      name: 'Military Era', summary: eras,
      me: me.eras.length ? tagsHtml(me.eras, erasShared) : notAdded,
      them: them.eras.length ? tagsHtml(them.eras, erasShared) : notAdded,
    },
    {
      name: 'Hobbies & Interests', summary: hobbies,
      me: me.hobbies.length ? tagsHtml(me.hobbies, hobbiesShared) : notAdded,
      them: them.hobbies.length ? tagsHtml(them.hobbies, hobbiesShared) : missing(`None shared by ${themName}`),
    },
  ];
}

function headHtml(vet, title) {
  return `<span class="flex flex-col sm:flex-row sm:items-center gap-2 font-normal">
    ${avatarHtml(vet, 'w-10 h-10', 'text-sm')}
    <span class="min-w-0 break-words"><span class="block font-bold">${escapeHtml(title)}</span><span class="block text-sm">${escapeHtml(vet.name)}</span></span>
  </span>`;
}

function render({ me, them, comparison }) {
  const themName = them.first_name || them.name;
  document.title = `${me.name} and ${them.name} | Compare Profiles | Poway Veterans Organization`;
  els.intro.textContent = `Your profile and ${them.name}'s, side by side.`;
  els.caption.textContent = `Your profile compared with ${them.name}'s profile`;
  els.meHead.innerHTML = headHtml(me, 'You');
  els.themHead.innerHTML = headHtml(them, themName);
  els.profile.href = profileUrl(them.id);
  els.profile.textContent = `Back to ${themName}'s profile`;

  const table = rows(me, them, comparison, themName);
  els.rows.innerHTML = table.map((row) => `<tr data-cmp-row="${escapeHtml(row.name)}">
    <th class="text-left align-top p-2 sm:p-3 font-normal text-neutral-50" scope="row"><span class="block font-bold">${escapeHtml(row.name)}</span>${summaryHtml(...row.summary)}</th>
    <td class="text-left align-top p-2 sm:p-3 break-words text-neutral-50" data-cmp-cell="me">${row.me}</td>
    <td class="text-left align-top p-2 sm:p-3 break-words text-neutral-50" data-cmp-cell="them">${row.them}</td>
  </tr>`).join('');
  wireAvatars(els.meHead);
  wireAvatars(els.themHead);
  els.incomplete.hidden = !table.some((row) => row.summary[0] === 'unknown');
}

function showMissing(title, text) {
  els.loading.hidden = true;
  if (title) els.missingTitle.textContent = title;
  if (text) els.missingText.textContent = text;
  els.missing.hidden = false;
}

async function load() {
  const session = await checkAccess();
  if (!session) {
    els.loading.hidden = true;
    return;
  }
  const id = idFromUrl();
  if (!id) {
    showMissing('Choose a veteran to compare', 'Open a veteran\'s profile from the directory and press Compare Profiles.');
    return;
  }
  const result = await apiFetch(`/api/directory/compare/${id}`);
  if (result.status === 400) {
    showMissing('This is your own profile', 'Open another veteran\'s profile from the directory and press Compare Profiles to see what you have in common.');
    return;
  }
  if (!result.ok) {
    showMissing(result.status === 404 ? '' : 'The comparison could not be loaded',
      result.status === 404 ? '' : messageFrom(result, 'Please try again in a moment.'));
    return;
  }
  els.loading.hidden = true;
  render(result.data);
  els.page.hidden = false;
}

load();
