// Runs on every PVO page: login state, log out, the accessibility toolbar, site search, saved items
// (favorites), and the assistant.
// The page layout, sidebar menu and accessibility preferences come from OCS
// (_layouts/aesthetihawk.html and assets/js/user-preferences.js).
import { baseurl, canManageEvents, getSession, initials, isAdmin, isGuest, roleLabel, signOut } from './api.js';
import { initA11y } from './a11y.js';
import { initChat } from './chat.js';
import { initFavorites, loadFavorites } from './favorites.js';
import { initSearch } from './search.js';

/**
 * Show or hide elements by their data-show attribute:
 * signed-in, signed-out, admin, not-admin (everyone except admins), non-admin (signed in, not admin),
 * staff (administrators and event organizers, who can open Admin Tools), not-staff,
 * guest, member (signed in, not a guest). Also fills in [data-pvo-name], [data-pvo-initials],
 * [data-pvo-role] ("administrator", inside a sentence) and [data-pvo-role-label] ("Administrator").
 */
export function applySession(session, root = document) {
  const signedIn = session.state === 'signed-in';
  const rules = {
    'signed-in': signedIn,
    'signed-out': !signedIn,
    admin: isAdmin(session),
    'not-admin': !isAdmin(session),
    'non-admin': signedIn && !isAdmin(session),
    staff: canManageEvents(session),
    'not-staff': !canManageEvents(session),
    guest: isGuest(session),
    member: signedIn && !isGuest(session),
  };
  root.querySelectorAll('[data-show]').forEach((element) => {
    element.hidden = !rules[element.dataset.show];
  });
  root.querySelectorAll('[data-pvo-name]').forEach((element) => {
    element.textContent = signedIn ? session.user.name : '';
  });
  root.querySelectorAll('[data-pvo-initials]').forEach((element) => {
    element.textContent = signedIn ? initials(session.user.name) : '';
  });
  root.querySelectorAll('[data-pvo-role]').forEach((element) => {
    element.textContent = signedIn ? roleLabel(session.user.role).toLowerCase() : '';
  });
  root.querySelectorAll('[data-pvo-role-label]').forEach((element) => {
    element.textContent = signedIn ? roleLabel(session.user.role) : '';
  });
}

/** Re-check the login with the backend and update the page (and the saved list, which depends on it). */
export async function refreshSession() {
  const session = await getSession({ refresh: true });
  applySession(session);
  loadFavorites({ refresh: true });
  return session;
}

function initLogOut() {
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-pvo-signout]');
    if (!button) return;
    const label = button.innerHTML; // may hold an icon
    button.disabled = true;
    button.textContent = 'Logging out…';
    const result = await signOut();
    if (result.ok) {
      // data-signout-next: where to go afterwards (a page on this site), the homepage otherwise
      const next = button.dataset.signoutNext;
      window.location.assign(next && next.startsWith(`${baseurl}/`) && !next.startsWith('//') ? next : `${baseurl}/`);
      return;
    }
    button.disabled = false;
    button.innerHTML = label;
    window.alert(result.message);
  });
}

/**
 * OCS drop-downs ([data-menu]: .dropdown with a .dropdown-content panel). OCS opens them on hover;
 * this adds click, touch and keyboard: the button toggles the panel, and Escape or a click
 * elsewhere closes it. The open state is the data-open attribute, which Tailwind group-data-[open]
 * classes in the markup turn into "shown".
 */
function initMenus() {
  const menus = () => [...document.querySelectorAll('[data-menu]')];
  const isOpen = (menu) => menu.hasAttribute('data-open');
  const setOpen = (menu, open) => {
    menu.toggleAttribute('data-open', open);
    menu.querySelector('[data-menu-button]')?.setAttribute('aria-expanded', String(open));
  };
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-menu-button]');
    menus().forEach((menu) => {
      if (button && menu.contains(button)) setOpen(menu, !isOpen(menu));
      else if (!menu.contains(event.target)) setOpen(menu, false);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    menus().filter(isOpen).forEach((menu) => {
      setOpen(menu, false);
      menu.querySelector('[data-menu-button]')?.focus();
    });
  });
  // keyboard: leaving the menu with Tab closes it
  document.addEventListener('focusin', (event) => {
    menus().forEach((menu) => {
      if (isOpen(menu) && !menu.contains(event.target)) setOpen(menu, false);
    });
  });
}

initLogOut();
initMenus();
initA11y();
initSearch();
initFavorites();
initChat();
getSession().then((session) => applySession(session));

// Like the old homepage: re-check the login when the page is shown again
// (back/forward navigation) or the tab becomes visible.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) refreshSession();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshSession();
});
