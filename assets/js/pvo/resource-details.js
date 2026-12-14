// One Resource Hub resource on PVO's own site (/resources/details/?id=<key>), so veterans do not
// have to leave PVO: a short overview, who can get it, how to apply, phone, address, and hours.
//
// The facts come from the backend (GET /api/resources/<key>), which reads them from the resource's
// official pages with PVO-Backend/scraper.py. The Resource Hub's own entry (_data/pvo_resources.yml,
// drawn into the page as JSON) is shown first, so the page is still useful before the facts have been
// gathered, or when the server cannot be reached. Each fact is shown with where it came from and the
// date PVO last read it.
import { apiFetch, escapeHtml } from './api.js';
import { setStatus } from './auth.js';
import { saveButtonHtml } from './favorites.js';

const $ = (selector) => document.querySelector(selector);
const els = {
  title: $('[data-rd-title]'),
  category: $('[data-rd-category]'),
  save: $('[data-rd-save]'),
  loading: $('[data-rd-loading]'),
  missing: $('[data-rd-missing]'),
  page: $('[data-rd]'),
  lead: $('[data-rd-lead]'),
  notice: $('[data-rd-notice]'),
  overview: $('[data-rd-overview]'),
  summary: $('[data-rd-summary]'),
  eligibility: $('[data-rd-eligibility]'),
  eligibilityList: $('[data-rd-eligibility-list]'),
  apply: $('[data-rd-apply]'),
  applyList: $('[data-rd-apply-list]'),
  contact: $('[data-rd-contact]'),
  phoneWrap: $('[data-rd-phone-wrap]'),
  phone: $('[data-rd-phone]'),
  addressWrap: $('[data-rd-address-wrap]'),
  address: $('[data-rd-address]'),
  hoursWrap: $('[data-rd-hours-wrap]'),
  hours: $('[data-rd-hours]'),
  sourceText: $('[data-rd-source-text]'),
  dates: $('[data-rd-dates]'),
  official: $('[data-rd-official]'),
};

// What each page the backend read is called (scraper.py page names).
const PAGE_ROLES = {
  main: 'Overview',
  eligibility: 'Eligibility',
  apply: 'How to apply',
  contact: 'Local office',
};

const longDate = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' });

function hubEntries() {
  try {
    return JSON.parse($('[data-rd-hub]').textContent);
  } catch {
    return [];
  }
}

/** "www.va.gov/health-care/eligibility" — a link's address, short enough to read. */
function shortUrl(url) {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname.replace(/^www\./, '')}${parsed.pathname.replace(/\/$/, '')}`;
  } catch {
    return url;
  }
}

function telHref(phone) {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `tel:+1${digits}` : `tel:${digits}`;
}

/** One scraped line. "Option 1: Online — You can apply online" gets its heading in bold. */
function lineHtml(text) {
  const at = text.indexOf(' — ');
  if (at > 0 && at <= 120) {
    return `<strong>${escapeHtml(text.slice(0, at))}</strong> — ${escapeHtml(text.slice(at + 3))}`;
  }
  return escapeHtml(text);
}

function fillList(section, list, lines) {
  const items = Array.isArray(lines) ? lines.filter(Boolean) : [];
  list.innerHTML = items.map((line) => `<li class="m-0">${lineHtml(line)}</li>`).join('');
  section.hidden = items.length === 0;
}

function newTabLink(url, text) {
  return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(text)}<span class="sr-only"> (opens in a new tab)</span></a>`;
}

/** The Resource Hub's own entry: title, one-line description, phone, and the official link. */
function drawEntry(entry) {
  document.title = `${entry.title} | Poway Veterans Organization`;
  els.title.textContent = entry.title;
  els.category.textContent = entry.category;
  els.lead.textContent = entry.text;
  els.official.href = entry.url;
  els.save.innerHTML = saveButtonHtml({
    type: 'resource',
    key: entry.key,
    title: entry.title,
    url: `${window.location.pathname}?id=${encodeURIComponent(entry.key)}`,
    detail: entry.text,
  }, { size: 'medium' });
  drawContact({ phone: entry.phone, phoneLabel: entry.phone_label });
  els.sourceText.innerHTML = `<p class="m-0">Learn more on the official site: ${newTabLink(entry.url, shortUrl(entry.url))}.</p>`;
}

function drawContact({ phone = '', phoneLabel = '', address = '', place = '', hours = [] }) {
  els.phoneWrap.hidden = !phone;
  els.phone.innerHTML = phone
    ? `<a class="text-lg font-bold" href="${escapeHtml(telHref(phone))}">${escapeHtml(phone)}</a>${phoneLabel ? `<span class="block text-sm text-neutral-300">${escapeHtml(phoneLabel)}</span>` : ''}`
    : '';

  els.addressWrap.hidden = !address;
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
  els.address.innerHTML = address
    ? `${place ? `<span class="block font-bold">${escapeHtml(place)}</span>` : ''}<span class="block">${escapeHtml(address)}</span><span class="block text-sm mt-1">${newTabLink(map, 'Map and directions')}</span>`
    : '';

  const lines = Array.isArray(hours) ? hours.filter(Boolean) : [];
  els.hoursWrap.hidden = lines.length === 0;
  els.hours.innerHTML = lines.map((line) => `<span class="block">${escapeHtml(line)}</span>`).join('');

  els.contact.hidden = !phone && !address && lines.length === 0;
}

/** The facts the backend gathered from the official pages. */
function drawFacts(entry, facts) {
  els.summary.textContent = facts.summary || '';
  els.overview.hidden = !facts.summary;
  fillList(els.eligibility, els.eligibilityList, facts.eligibility);
  fillList(els.apply, els.applyList, facts.how_to_apply);
  drawContact({
    phone: facts.phone || entry.phone,
    phoneLabel: facts.phone ? '' : entry.phone_label,
    address: facts.address,
    place: facts.location_name,
    hours: facts.hours,
  });

  const pages = (facts.source_pages || []).map((page) => `
    <li class="m-0"><span class="text-neutral-300">${escapeHtml(PAGE_ROLES[page.role] || 'Page')}:</span> ${newTabLink(page.url, shortUrl(page.url))}</li>`).join('');
  els.sourceText.innerHTML = `
    <p class="m-0">PVO gathered these details from the official ${facts.source_pages?.length > 1 ? 'pages' : 'page'} below. Programs can change, so check with them before you apply.</p>
    <ul class="list-none p-0 mt-3 mb-0 space-y-1 break-words">${pages}</ul>`;

  const dates = [];
  if (facts.last_updated) dates.push(['PVO last checked', longDate.format(new Date(facts.last_updated))]);
  if (facts.source_updated) dates.push(['Source last updated', facts.source_updated]);
  els.dates.innerHTML = dates.map(([label, value]) => `
    <div class="flex flex-wrap gap-x-2"><dt class="text-neutral-400">${label}:</dt><dd class="m-0">${escapeHtml(value)}</dd></div>`).join('');
}

async function init() {
  const key = new URLSearchParams(window.location.search).get('id') || '';
  const entry = hubEntries().find((item) => item.key === key);
  els.loading.hidden = true;
  if (!entry) {
    els.missing.hidden = false;
    return;
  }
  if (!entry.external) {
    window.location.replace(entry.url); // a PVO page already (Employment Board, Request help)
    return;
  }

  drawEntry(entry);
  els.page.hidden = false;

  const result = await apiFetch(`/api/resources/${encodeURIComponent(key)}`);
  if (result.ok && result.data?.gathered) {
    drawFacts(entry, result.data);
    return;
  }
  if (result.status === 0) {
    setStatus(els.notice, 'We could not reach the PVO server, so only the basic details are shown. Please try again in a moment.', 'info');
  } else {
    setStatus(els.notice, 'PVO has not gathered the full details for this resource yet. The official site below has them.', 'info');
  }
}

init();
