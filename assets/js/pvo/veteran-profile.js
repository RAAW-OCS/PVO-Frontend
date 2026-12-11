// A veteran's profile page (/veterans-directory/profile/?id=<user id>), and your own profile
// (no id, or your own id): Personal Information, Military Service, Hobbies & Interests, and
// Profile Actions. On your own profile you choose whether you are listed and what is shown, edit
// your details (PUT /api/directory/me), upload a picture (the OCS profile picture API, PUT /api/id/pfp),
// and add, edit, or remove hobbies (PUT /api/directory/me/hobbies).
import { apiFetch, escapeHtml, icon, messageFrom } from './api.js';
import { setStatus, whileBusy } from './auth.js';
import {
  LOCATION_KINDS, avatarHtml, checkAccess, compareUrl, formatDay, idFromUrl, missing, tagHtml, tagListHtml,
  wireAvatars,
} from './veterans.js';

const HOBBY_IDEAS = ['Sports', 'Fishing', 'Traveling', 'Music', 'Reading', 'Volunteering', 'Outdoor activities'];
const MAX_HOBBIES = 20;
const MAX_HOBBY = 40;
const PHOTO_SIDE = 600;
const PHOTO_BYTES = 2_000_000;
const SECTION_NAMES = {
  photo: 'profile picture', bio: 'biography', dates: 'service dates', locations: 'places served', hobbies: 'hobbies',
};

const $ = (selector) => document.querySelector(selector);
const els = {
  title: $('[data-vp-title]'),
  loading: $('[data-vp-loading]'),
  missing: $('[data-vp-missing]'),
  missingText: $('[data-vp-missing-text]'),
  page: $('[data-vp]'),
  own: $('[data-vp-own]'),
  ownTitle: $('[data-vp-own-title]'),
  ownText: $('[data-vp-own-text]'),
  saved: $('[data-vp-saved]'),
  view: $('[data-vp-view]'),
  photo: $('[data-vp-photo]'),
  fullName: $('[data-vp-fullname]'),
  bio: $('[data-vp-bio]'),
  actionsText: $('[data-vp-actions-text]'),
  compare: $('[data-vp-compare]'),
  compareWrap: $('[data-vp-compare-wrap]'),
  editOpen: $('[data-vp-edit-open]'),
  editWrap: $('[data-vp-edit-wrap]'),
  branch: $('[data-vp-branch]'),
  rank: $('[data-vp-rank]'),
  start: $('[data-vp-start]'),
  end: $('[data-vp-end]'),
  locations: $('[data-vp-locations]'),
  eras: $('[data-vp-eras]'),
  hobbyEdit: $('[data-hobby-edit]'),
  hobbyEditWrap: $('[data-hobby-edit-wrap]'),
  hobbyView: $('[data-hobby-view]'),
  hobbyEditor: $('[data-hobby-editor]'),
  hobbyChips: $('[data-hobby-chips]'),
  hobbyNone: $('[data-hobby-none]'),
  hobbyLabel: $('[data-hobby-label]'),
  hobbyInput: document.getElementById('hobby-input'),
  hobbyAdd: $('[data-hobby-add]'),
  hobbyEditCancel: $('[data-hobby-edit-cancel]'),
  hobbyEditCancelWrap: $('[data-hobby-edit-cancel-wrap]'),
  hobbyIdeasWrap: $('[data-hobby-ideas-wrap]'),
  hobbyIdeas: $('[data-hobby-ideas]'),
  hobbySave: $('[data-hobby-save]'),
  hobbyCancel: $('[data-hobby-cancel]'),
  hobbyStatus: $('[data-hobby-status]'),
  form: $('[data-vp-form]'),
  formWrap: $('[data-vp-form-wrap]'),
  formTitle: document.getElementById('vp-form-title'),
  formStatus: $('[data-vp-form-status]'),
  formCancel: $('[data-vp-form-cancel]'),
  photoInput: document.getElementById('vp-photo'),
  photoPreview: $('[data-vp-photo-preview]'),
  bioInput: document.getElementById('vp-bio'),
  bioCount: $('[data-vp-bio-count]'),
  rankList: $('[data-vp-rank-list]'),
  erasHint: $('[data-vp-eras-hint]'),
  locationRows: $('[data-location-rows]'),
  locationAdd: $('[data-location-add]'),
  locationTemplate: $('template[data-location-template]'),
};

const state = {
  vet: null,        // the profile shown
  hobbies: [],      // the hobby list being edited
  editing: null,    // index of the hobby being changed, or null when adding
  photo: null,      // a new picture (base64) waiting for Save profile
  ranksLoaded: false,
};

// ---- showing a profile ------------------------------------------------------------

function showMissing(text) {
  els.loading.hidden = true;
  if (text) els.missingText.textContent = text;
  els.missing.hidden = false;
}

function placesHtml(places) {
  return `<ul class="p-0 m-0 list-none grid gap-1">${places.map((place) => `<li class="m-0 flex items-start gap-2">${icon('pin', 'w-4 h-4 mt-1')}<span>${escapeHtml(place.name)} <span class="text-neutral-400">(${escapeHtml(LOCATION_KINDS[place.kind] || place.kind)})</span></span></li>`).join('')}</ul>`;
}

function renderOwnBanner(vet) {
  els.own.hidden = !vet.is_me;
  if (!vet.is_me) return;
  const hidden = (vet.hidden || []).map((section) => SECTION_NAMES[section]);
  if (vet.listed) {
    els.ownTitle.textContent = 'You are listed in the Veterans Directory';
    els.ownText.textContent = hidden.length
      ? `Signed-in members can find this profile. Only you can see your ${hidden.join(', ')}.`
      : 'Signed-in members can find this profile and see everything below.';
  } else {
    els.ownTitle.textContent = 'You are not listed in the Veterans Directory';
    els.ownText.textContent = 'Only you can see this profile. Press Edit profile to add your details and turn on listing when you are ready.';
  }
}

function renderHobbyView(vet) {
  const hobbies = vet.hobbies || [];
  if (hobbies.length) {
    els.hobbyView.innerHTML = tagListHtml(hobbies.map((hobby) => tagHtml(hobby)));
  } else if (vet.is_me) {
    els.hobbyView.innerHTML = '<p class="m-0 text-neutral-400">You have not added any hobbies yet. Press Edit hobbies to add some, such as fishing, music, or volunteering.</p>';
  } else {
    els.hobbyView.innerHTML = `<p class="m-0">${missing('No hobbies shared')}</p>`;
  }
}

function render(vet) {
  state.vet = vet;
  const own = vet.is_me;
  const notShared = own ? 'Not added' : 'Not shared';
  els.title.textContent = own ? 'Your directory profile' : vet.name;
  document.title = `${vet.name} | Veterans Directory | Poway Veterans Organization`;
  renderOwnBanner(vet);

  els.photo.innerHTML = avatarHtml(vet, 'w-24 h-24', 'text-3xl');
  wireAvatars(els.photo);
  els.fullName.textContent = vet.name;
  els.bio.innerHTML = vet.bio ? escapeHtml(vet.bio) : missing(own ? 'No biography yet' : 'No biography shared');

  els.branch.innerHTML = vet.branch ? escapeHtml(vet.branch) : missing();
  els.rank.innerHTML = vet.rank ? escapeHtml(vet.rank) : missing();
  els.start.innerHTML = vet.service_start ? escapeHtml(formatDay(vet.service_start)) : missing(notShared);
  if (vet.service_end) els.end.innerHTML = escapeHtml(formatDay(vet.service_end));
  else els.end.innerHTML = vet.service_start ? 'Still serving' : missing(notShared);
  els.locations.innerHTML = vet.locations.length ? placesHtml(vet.locations) : missing(notShared);
  els.eras.innerHTML = vet.eras.length ? tagListHtml(vet.eras.map((era) => tagHtml(era))) : missing();
  renderHobbyView(vet);

  els.compareWrap.hidden = own;
  els.editWrap.hidden = !own;
  els.hobbyEditWrap.hidden = !own;
  if (own) {
    els.actionsText.textContent = 'Choose whether you are listed and what other members see, and add your service details.';
  } else {
    els.compare.href = compareUrl(vet.id);
    els.actionsText.textContent = `See your profile and ${vet.first_name || vet.name}'s side by side, with what you have in common.`;
  }
}

// ---- hobbies & interests (your own profile) --------------------------------------------

const sameHobby = (a, b) => a.toLowerCase() === b.toLowerCase();
const tidy = (text) => text.trim().replace(/\s+/g, ' ');

function chipHtml(hobby, index) {
  const name = escapeHtml(hobby);
  const iconButton = 'small secondary !min-w-0 !w-8 !h-8 !p-0 !rounded-full inline-flex items-center justify-center';
  return `<li class="m-0 inline-flex items-center gap-1 pl-3 pr-1 py-1 rounded-full text-sm border${state.editing === index ? '-2 border-indigo-500' : ' border-neutral-600'}" data-hobby-chip>
    <span>${name}</span>
    <button class="${iconButton}" type="button" aria-label="Edit ${name}" title="Edit" data-hobby-change="${index}">${icon('pencil', 'w-4 h-4')}</button>
    <button class="${iconButton}" type="button" aria-label="Remove ${name}" title="Remove" data-hobby-remove="${index}">${icon('close', 'w-4 h-4')}</button>
  </li>`;
}

function renderChips() {
  els.hobbyChips.innerHTML = state.hobbies.map(chipHtml).join('');
  els.hobbyNone.hidden = state.hobbies.length > 0;
  const ideas = [...HOBBY_IDEAS, ...(state.vet.survey_interests || [])]
    .filter((idea, index, all) => all.findIndex((other) => sameHobby(other, idea)) === index)
    .filter((idea) => idea.length <= MAX_HOBBY && !state.hobbies.some((hobby) => sameHobby(hobby, idea)));
  els.hobbyIdeas.innerHTML = ideas.map((idea) => `<li class="m-0"><button class="small secondary inline-flex items-center gap-1" type="button" data-hobby-idea="${escapeHtml(idea)}">${icon('plus', 'w-4 h-4')}<span class="sr-only">Add </span>${escapeHtml(idea)}</button></li>`).join('');
  els.hobbyIdeasWrap.hidden = ideas.length === 0;
}

function setHobbyMode(index) {
  state.editing = index;
  const changing = index !== null;
  els.hobbyLabel.textContent = changing ? `Change "${state.hobbies[index]}" to` : 'Add a hobby or interest';
  els.hobbyAdd.textContent = changing ? 'Update' : 'Add';
  els.hobbyEditCancelWrap.hidden = !changing;
  els.hobbyInput.value = changing ? state.hobbies[index] : '';
  renderChips();
}

/** Add the text in the box (or update the hobby being changed). Returns false when it was not added. */
function addHobby(text = els.hobbyInput.value) {
  const hobby = tidy(text);
  if (!hobby) {
    setStatus(els.hobbyStatus, 'Type a hobby or interest first.');
    els.hobbyInput.focus();
    return false;
  }
  if (hobby.length > MAX_HOBBY) {
    setStatus(els.hobbyStatus, `Please keep each hobby to ${MAX_HOBBY} characters or fewer.`);
    return false;
  }
  if (state.hobbies.some((other, index) => index !== state.editing && sameHobby(other, hobby))) {
    setStatus(els.hobbyStatus, `"${hobby}" is already in your list.`, 'info');
    return false;
  }
  if (state.editing !== null) {
    const before = state.hobbies[state.editing];
    state.hobbies[state.editing] = hobby;
    setStatus(els.hobbyStatus, `Changed "${before}" to "${hobby}". Press Save hobbies to keep your changes.`, 'info');
  } else {
    if (state.hobbies.length >= MAX_HOBBIES) {
      setStatus(els.hobbyStatus, `You can add up to ${MAX_HOBBIES} hobbies. Remove one to add another.`);
      return false;
    }
    state.hobbies.push(hobby);
    setStatus(els.hobbyStatus, `Added "${hobby}". Press Save hobbies to keep your changes.`, 'info');
  }
  setHobbyMode(null);
  return true;
}

function openHobbies() {
  state.hobbies = [...(state.vet.hobbies || [])];
  setStatus(els.hobbyStatus, '');
  setHobbyMode(null);
  els.hobbyView.hidden = true;
  els.hobbyEditWrap.hidden = true;
  els.hobbyEditor.hidden = false;
  els.hobbyInput.focus();
}

function closeHobbies() {
  els.hobbyEditor.hidden = true;
  els.hobbyView.hidden = false;
  els.hobbyEditWrap.hidden = false;
  state.editing = null;
}

async function saveHobbies() {
  // a hobby typed but not yet added is saved too
  if (tidy(els.hobbyInput.value) && !addHobby()) return;
  const result = await whileBusy(els.hobbySave, 'Saving…', () => apiFetch('/api/directory/me/hobbies', {
    method: 'PUT', body: { hobbies: state.hobbies },
  }));
  if (!result.ok) {
    setStatus(els.hobbyStatus, messageFrom(result, 'Your hobbies could not be saved. Please try again.'));
    return;
  }
  state.vet.hobbies = result.data.hobbies;
  renderHobbyView(state.vet);
  closeHobbies();
  setStatus(els.hobbyStatus, result.data.hobbies.length ? 'Your hobbies and interests are saved.' : 'Your hobbies are saved. The list is empty.', 'success');
  els.hobbyEdit.focus();
}

function initHobbies() {
  els.hobbyEdit.addEventListener('click', openHobbies);
  els.hobbyAdd.addEventListener('click', () => {
    if (addHobby()) els.hobbyInput.focus();
  });
  els.hobbyInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addHobby();
    } else if (event.key === 'Escape' && state.editing !== null) {
      setHobbyMode(null);
    }
  });
  els.hobbyEditCancel.addEventListener('click', () => {
    setHobbyMode(null);
    setStatus(els.hobbyStatus, '');
    els.hobbyInput.focus();
  });
  els.hobbyChips.addEventListener('click', (event) => {
    const change = event.target.closest('[data-hobby-change]');
    const remove = event.target.closest('[data-hobby-remove]');
    if (change) {
      setHobbyMode(Number(change.dataset.hobbyChange));
      setStatus(els.hobbyStatus, '');
      els.hobbyInput.focus();
      els.hobbyInput.select();
    } else if (remove) {
      const index = Number(remove.dataset.hobbyRemove);
      const [gone] = state.hobbies.splice(index, 1);
      setHobbyMode(null);
      setStatus(els.hobbyStatus, `Removed "${gone}". Press Save hobbies to keep your changes.`, 'info');
      const next = els.hobbyChips.querySelectorAll('[data-hobby-remove]')[Math.min(index, state.hobbies.length - 1)];
      (next || els.hobbyInput).focus();
    }
  });
  els.hobbyIdeas.addEventListener('click', (event) => {
    const idea = event.target.closest('[data-hobby-idea]');
    if (!idea) return;
    const editing = state.editing;
    state.editing = null; // an idea is always added, never swapped for the hobby being changed
    if (!addHobby(idea.dataset.hobbyIdea)) state.editing = editing;
    els.hobbyInput.focus();
  });
  els.hobbySave.addEventListener('click', saveHobbies);
  els.hobbyCancel.addEventListener('click', () => {
    closeHobbies();
    setStatus(els.hobbyStatus, '');
    els.hobbyEdit.focus();
  });
}

// ---- editing your profile ------------------------------------------------------------

function renumberLocations() {
  [...els.locationRows.children].forEach((row, index) => {
    const number = index + 1;
    const kind = row.querySelector('[data-location-kind]');
    const name = row.querySelector('[data-location-name]');
    kind.id = `vp-place-kind-${number}`;
    name.id = `vp-place-name-${number}`;
    row.querySelector('[data-location-kind-label]').htmlFor = kind.id;
    row.querySelector('[data-location-name-label]').htmlFor = name.id;
    row.querySelector('[data-location-kind-label]').innerHTML = `Type of place<span class="sr-only"> ${number}</span>`;
    row.querySelector('[data-location-name-label]').innerHTML = `Name of place<span class="sr-only"> ${number}</span>`;
    row.querySelector('[data-location-remove]').setAttribute('aria-label', `Remove place ${number}`);
  });
}

function addLocationRow(place = { kind: 'country', name: '' }) {
  const row = els.locationTemplate.content.firstElementChild.cloneNode(true);
  row.querySelector('[data-location-kind]').value = place.kind in LOCATION_KINDS ? place.kind : 'country';
  row.querySelector('[data-location-name]').value = place.name || '';
  els.locationRows.append(row);
  renumberLocations();
  return row;
}

async function loadRanks() {
  if (state.ranksLoaded) return;
  const result = await apiFetch('/api/directory/filters');
  if (!result.ok) return;
  state.ranksLoaded = true;
  els.rankList.replaceChildren(...result.data.ranks.map((rank) => {
    const option = document.createElement('option');
    option.value = rank;
    return option;
  }));
}

function showPhotoPreview(vet, dataUrl = null) {
  els.photoPreview.innerHTML = dataUrl
    ? `<img class="w-20 h-20 shrink-0 rounded-full object-cover border border-neutral-600" src="${dataUrl}" alt="Your new profile picture">`
    : avatarHtml(vet, 'w-20 h-20', 'text-2xl');
  wireAvatars(els.photoPreview);
}

function openForm() {
  const vet = state.vet;
  const form = els.form;
  form.listed.checked = Boolean(vet.listed);
  form.querySelectorAll('[name="show"]').forEach((box) => {
    box.checked = !(vet.hidden || []).includes(box.value);
  });
  form.first_name.value = vet.first_name || '';
  form.last_name.value = vet.last_name || '';
  form.bio.value = vet.bio || '';
  els.bioCount.textContent = `${form.bio.value.length} / 1000`;
  form.branch.value = [...form.branch.options].some((item) => item.value === vet.branch) ? vet.branch : '';
  form.rank.value = vet.rank || '';
  form.service_start.value = vet.service_start || '';
  form.service_end.value = vet.service_end || '';
  const today = new Date();
  const max = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  form.service_start.max = max;
  form.service_end.max = max;

  els.locationRows.replaceChildren();
  (vet.locations.length ? vet.locations : [undefined]).forEach((place) => addLocationRow(place));

  const suggest = !vet.eras.length && (vet.suggested_eras || []).length;
  const eras = suggest ? vet.suggested_eras : vet.eras;
  form.querySelectorAll('[name="eras"]').forEach((box) => {
    box.checked = eras.includes(box.value);
  });
  els.erasHint.hidden = !suggest;

  state.photo = null;
  els.photoInput.value = '';
  showPhotoPreview(vet);
  setStatus(els.formStatus, '');
  setStatus(els.saved, '');
  loadRanks();

  els.view.hidden = true;
  els.formWrap.hidden = false;
  els.formTitle.setAttribute('tabindex', '-1');
  els.formTitle.focus();
}

function closeForm() {
  els.formWrap.hidden = true;
  els.view.hidden = false;
  state.photo = null;
}

function readDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('That file could not be read.'));
    reader.readAsDataURL(blob);
  });
}

/** A smaller JPEG copy of the chosen picture, as a data: URL (the same approach as Admin Tools event pictures). */
async function preparePhoto(file) {
  if (!/^image\/(jpeg|png|gif|webp)$/.test(file.type)) throw new Error('Please choose a JPEG, PNG, GIF, or WebP picture.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That picture could not be opened. Please choose another one.');
  }
  const scale = Math.min(1, PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  for (const quality of [0.86, 0.75, 0.6]) {
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if ((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75 <= PHOTO_BYTES) return dataUrl;
  }
  throw new Error('That picture is too large. Please choose a smaller one.');
}

/** The form as the API wants it, or { problem, field } when something needs fixing first. */
function readForm() {
  const form = els.form;
  const start = form.service_start.value;
  const end = form.service_end.value;
  const today = new Date();
  const todayText = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  if ((start && start > todayText) || (end && end > todayText)) {
    return { problem: 'Service dates cannot be in the future.', field: start > todayText ? form.service_start : form.service_end };
  }
  if (start && start < '1900-01-01') return { problem: 'Please check the service start date.', field: form.service_start };
  if (end && !start) return { problem: 'Add the date your service started, or clear the end date.', field: form.service_start };
  if (start && end && end < start) return { problem: 'The service end date should be after the start date.', field: form.service_end };

  return {
    body: {
      listed: form.listed.checked,
      hidden: [...form.querySelectorAll('[name="show"]')].filter((box) => !box.checked).map((box) => box.value),
      first_name: tidy(form.first_name.value),
      last_name: tidy(form.last_name.value),
      bio: form.bio.value.trim(),
      branch: form.branch.value,
      rank: tidy(form.rank.value),
      service_start: start || null,
      service_end: end || null,
      locations: [...els.locationRows.children]
        .map((row) => ({ kind: row.querySelector('[data-location-kind]').value, name: tidy(row.querySelector('[data-location-name]').value) }))
        .filter((place) => place.name),
      eras: [...form.querySelectorAll('[name="eras"]:checked')].map((box) => box.value),
    },
  };
}

async function saveForm(event) {
  event.preventDefault();
  const { body, problem, field } = readForm();
  [els.form.service_start, els.form.service_end].forEach((input) => input.removeAttribute('aria-invalid'));
  if (problem) {
    setStatus(els.formStatus, problem);
    field?.setAttribute('aria-invalid', 'true');
    field?.focus();
    return;
  }
  const button = els.form.querySelector('[type="submit"]');
  const result = await whileBusy(button, 'Saving…', async () => {
    if (state.photo) {
      const photo = await apiFetch('/api/id/pfp', { method: 'PUT', body: { pfp: state.photo.split(',')[1] }, timeout: 60000 });
      if (!photo.ok) return { ...photo, photoFailed: true };
    }
    return apiFetch('/api/directory/me', { method: 'PUT', body });
  });
  if (!result.ok) {
    setStatus(els.formStatus, result.photoFailed
      ? messageFrom(result, 'Your picture could not be uploaded. Please try a different one.')
      : messageFrom(result, 'Your profile could not be saved. Please try again.'));
    return;
  }
  closeForm();
  render(result.data);
  setStatus(els.saved, result.data.listed
    ? 'Your directory profile is saved. You are listed in the Veterans Directory.'
    : 'Your directory profile is saved. You are not listed, so only you can see it.', 'success');
  els.saved.focus();
}

function initForm() {
  els.editOpen.addEventListener('click', openForm);
  els.formCancel.addEventListener('click', () => {
    closeForm();
    els.editOpen.focus();
  });
  els.form.addEventListener('submit', saveForm);
  els.bioInput.addEventListener('input', () => {
    els.bioCount.textContent = `${els.bioInput.value.length} / 1000`;
  });
  els.locationAdd.addEventListener('click', () => {
    if (els.locationRows.children.length >= 20) {
      setStatus(els.formStatus, 'You can list up to 20 places.', 'info');
      return;
    }
    addLocationRow().querySelector('[data-location-name]').focus();
  });
  els.locationRows.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-location-remove]');
    if (!remove) return;
    const row = remove.closest('[data-location-row]');
    const index = [...els.locationRows.children].indexOf(row);
    row.remove();
    if (!els.locationRows.children.length) addLocationRow();
    renumberLocations();
    const rows = els.locationRows.children;
    rows[Math.min(index, rows.length - 1)].querySelector('[data-location-name]').focus();
  });
  els.photoInput.addEventListener('change', async () => {
    const file = els.photoInput.files[0];
    state.photo = null;
    if (!file) {
      showPhotoPreview(state.vet);
      return;
    }
    try {
      state.photo = await preparePhoto(file);
      showPhotoPreview(state.vet, state.photo);
      setStatus(els.formStatus, 'Your new picture will be uploaded when you press Save profile.', 'info');
    } catch (error) {
      els.photoInput.value = '';
      showPhotoPreview(state.vet);
      setStatus(els.formStatus, error.message);
    }
  });
}

// ---- loading ---------------------------------------------------------------------

async function load() {
  const session = await checkAccess();
  if (!session) {
    els.loading.hidden = true;
    return;
  }
  const asked = new URLSearchParams(window.location.search).get('id');
  const id = idFromUrl();
  if (asked !== null && id === null) {
    showMissing('That link does not point to a veteran. Please open a profile from the directory.');
    return;
  }
  const result = await apiFetch(id ? `/api/directory/veterans/${id}` : '/api/directory/me');
  if (!result.ok) {
    showMissing(result.status === 404 ? '' : messageFrom(result, 'This profile could not be loaded. Please try again in a moment.'));
    return;
  }
  els.loading.hidden = true;
  render(result.data);
  els.page.hidden = false;
  if (result.data.is_me) {
    initHobbies();
    initForm();
    if (window.location.hash === '#edit') openForm();
  }
}

load();
