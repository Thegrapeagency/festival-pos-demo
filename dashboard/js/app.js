// Ingang van het dashboard: routering en het vaste kader.
import { hasSession, onSessionLost, logout, sessionEmail, BASE } from './api.js';
import { VOORBEELD } from './voorbeeld.js';
import { h, icon, toast, spinner, guard, brandMark, BRAND, setTitle } from './ui.js';
import { S, loadState, loadEvent, showPayouts, isPlatformAdmin, hasRegEvents } from './store.js';
import { viewAuth, viewReset, viewWelcome, viewNoOrg, needsWelcome } from './auth.js';
import { viewHome, viewSettings } from './home.js';
import { viewEvent } from './event.js';
import { viewPayouts } from './payouts.js';
import { viewCockpit, cockpitTitle } from './platformcockpit.js';
import { viewCredits } from './credits.js';
import { assistantSync, assistantReset } from './assistant.js';

const app = document.getElementById('app');
const mount = (node) => { app.replaceChildren(node); };
let seq = 0;

function shell(content, active) {
  const org = S.state && S.state.org ? S.state.org.name : '';
  const link = (hash, label, ic, key) => h('a', { href: hash, class: 'nav-link' + (active === key ? ' is-on' : ''), 'aria-current': active === key ? 'page' : null }, icon(ic, 17), h('span', null, label));
  const out = h('button', { class: 'nav-link nav-out', type: 'button', title: 'Uitloggen', onclick: () => guard(out, doLogout) }, icon('logout', 17), h('span', null, 'Uitloggen'));
  return h('div', { class: 'shell' },
    h('a', { class: 'skip', href: '#main' }, 'Naar de inhoud'),
    h('header', { class: 'top' }, h('div', { class: 'top-in' },
      h('a', { class: 'logo', href: '#/', 'aria-label': `${BRAND}, naar je events` }, brandMark()),
      h('nav', { class: 'top-nav', 'aria-label': 'Hoofdmenu' }, link('#/', 'Events', 'grid', 'home'),
        showPayouts() ? link('#/uitbetalingen', 'Uitbetalingen', 'wallet', 'payouts') : null,
        hasRegEvents() || active === 'credits' ? link('#/tegoed', 'Tegoed', 'coins', 'credits') : null,
        link('#/settings', 'Instellingen', 'settings', 'settings'),
        isPlatformAdmin() ? link('#/platform', 'Platformbeheer', 'shield', 'platform') : null),
      h('div', { class: 'top-right' }, org ? h('span', { class: 'org-name', title: sessionEmail() }, org) : null, window.EntreeTheme ? window.EntreeTheme.button() : null, out))),
    h('main', { id: 'main', class: 'main', tabindex: '-1' }, content));
}

export async function doLogout() {
  await logout();
  S.state = null; S.ev = null; S.evId = null; S.reg = null; S.evReg = null; S.payoutHistory = false; S.brandDrafts.clear(); S.fieldDrafts.clear();
  assistantReset();
  location.hash = '#/login';
  render();
  toast('Je bent uitgelogd.');
}

function errorView(e, retry) {
  return h('div', { class: 'card pad center-card' }, h('h2', null, 'Dit laden lukte niet'), h('p', { class: 'muted' }, (e && e.message) || 'Er ging iets mis.'),
    h('div', { class: 'row center' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: retry }, 'Opnieuw proberen'), h('a', { class: 'btn', href: '#/' }, 'Naar je events')));
}

// De assistent hoort bij elke ingelogde pagina van een organisator, niet bij inloggen of de welkomststap.
function assistantAllowed() {
  const hash = location.hash || '#/';
  if (hash.startsWith('#reset=') || /^#\/?(login|signup|forgot)\b/.test(hash)) return false;
  return hasSession() && !!S.state && S.state.role === 'admin' && !needsWelcome();
}
async function render() {
  try { await draw(); } finally { assistantSync(assistantAllowed()); }
}

let navigated = true;
async function draw() {
  const my = ++seq;
  const fromNav = navigated; navigated = false;
  const hash = location.hash || '#/';
  if (hash.startsWith('#reset=')) { setTitle('Nieuw wachtwoord'); return mount(viewReset(hash.slice(7))); }
  const parts = hash.replace(/^#\/?/, '').split('/');
  const page = parts[0] || 'home';

  if (['login', 'signup', 'forgot'].includes(page)) {
    if (hasSession()) { location.hash = '#/'; return; }
    setTitle({ login: 'Inloggen', signup: 'Account maken', forgot: 'Wachtwoord vergeten' }[page]);
    return mount(viewAuth(page));
  }
  if (!hasSession()) { setTitle('Inloggen'); return mount(viewAuth('login')); }

  if (!S.state) {
    mount(shell(spinner('Je gegevens laden')));
    try { await loadState(); } catch (e) {
      if (my !== seq || e.code === 'session') return;
      return mount(shell(errorView(e, render)));
    }
    if (my !== seq) return;
  }
  if (S.state.role !== 'admin') return mount(viewNoOrg());
  if (needsWelcome()) { setTitle('Welkom'); return mount(viewWelcome()); }

  if (page === 'settings') {
    setTitle('Instellingen');
    mount(shell(viewSettings(), 'settings'));
    return;
  }
  if (page === 'uitbetalingen') {
    setTitle('Uitbetalingen');
    mount(shell(viewPayouts(), 'payouts'));
    return;
  }
  // Tegoed voor zakelijke events. Mollie stuurt de koper na het betalen terug naar #tegoed.
  if (page === 'tegoed') {
    setTitle('Tegoed');
    mount(shell(viewCredits(), 'credits'));
    return;
  }
  // Platformbeheer bestaat alleen voor platformbeheerders; voor ieder ander is deze route er niet.
  // Het overzicht, de klanten, de berichten, de servicekosten, de uitbetalingen en het tegoed staan in platformcockpit.js.
  if (page === 'platform' && isPlatformAdmin()) {
    setTitle(cockpitTitle(parts.slice(1)));
    mount(shell(viewCockpit(parts.slice(1)), 'platform'));
    return;
  }
  if (page === 'event' && parts[1]) {
    const id = parts[1], tab = parts[2] || 'overzicht';
    let loadedNow = null;
    if (S.evId !== id) {
      loadedNow = id;
      mount(shell(spinner('Event laden'), 'home'));
      try { await loadEvent(id); } catch (e) {
        if (my !== seq || e.code === 'session') return;
        return mount(shell(errorView(e.code && String(e.code).includes('forbidden') ? { message: 'Dit event bestaat niet (meer) of hoort niet bij jouw organisatie.' } : e, render), 'home'));
      }
      if (my !== seq) return;
    }
    setTitle(S.ev && S.ev.event ? S.ev.event.name : 'Event');
    mount(shell(viewEvent(tab), 'home'));
    // Bij het openen van een tab met cijfers halen we op de achtergrond verse gegevens op.
    if (fromNav && loadedNow !== id && !['huisstijl', 'vragen', 'gasten', 'badges'].includes(tab)) {
      const before = JSON.stringify(S.ev);
      try { await loadEvent(id); } catch { return; }
      const typing = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
      if (my === seq && JSON.stringify(S.ev) !== before && !document.querySelector('.modal-back') && !typing) mount(shell(viewEvent(tab), 'home'));
    }
    return;
  }
  // home: toon wat we hebben en ververs op de achtergrond
  if (page !== 'home') { location.replace('#/'); return; }
  setTitle('Events');
  mount(shell(viewHome(), 'home'));
  try {
    await loadState();
    if (my === seq) mount(shell(viewHome(), 'home'));
  } catch { /* de oude gegevens blijven staan */ }
}

// ---------- klantweergave (voorbeeldmodus) ----------
// Een vaste balk boven het dashboard. De kop en de tabs schuiven eronder (zie --vb-h in app.css).
function voorbeeldBalk() {
  const sluit = h('button', { class: 'vb-close', type: 'button', onclick: () => {
    window.close();
    // Een tabblad dat je zelf hebt geopend, mag de pagina niet sluiten: ga dan naar het gewone dashboard.
    setTimeout(() => { if (!window.closed) location.href = location.pathname; }, 250);
  } }, icon('x', 16), h('span', null, 'Sluiten'));
  const bar = h('div', { class: 'vb-bar', role: 'region', 'aria-label': 'Voorbeeldweergave' },
    h('p', null, icon('eye', 17), h('span', null, h('strong', null, VOORBEELD === 'platform' ? 'Voorbeeld van platformbeheer met verzonnen klanten. ' : 'Voorbeeld: zo ziet een klant het. '), 'Er wordt niets opgeslagen.')), sluit);
  document.body.prepend(bar);
  document.body.classList.add('is-voorbeeld');
  const fit = () => document.documentElement.style.setProperty('--vb-h', bar.offsetHeight + 'px');
  fit();
  if ('ResizeObserver' in window) new ResizeObserver(fit).observe(bar);
  window.addEventListener('resize', fit);
  // De shop, de ticketpagina en de scanpagina van een voorbeeld-event bestaan niet echt.
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || !a.href.startsWith(BASE + '/t/')) return;
    e.preventDefault();
    toast('Dit is een voorbeeld; hier gebeurt niets. Bij een echte klant opent deze link de shop of de ticketpagina.', 'info');
  }, true);
}
if (VOORBEELD) {
  voorbeeldBalk();
  // Het voorbeeld van platformbeheer opent op het overzicht, tenzij het adres al een scherm van platformbeheer noemt.
  const start = { inloggen: '#/login', aanmelden: '#/signup', platform: location.hash.startsWith('#/platform') ? '' : '#/platform' }[VOORBEELD];
  if (start) history.replaceState(null, '', location.pathname + location.search + start);
}

S.render = render;
onSessionLost(() => {
  S.state = null; S.ev = null; S.evId = null; S.reg = null; S.evReg = null; S.payoutHistory = false;
  assistantReset();
  document.querySelectorAll('.modal-back').forEach((m) => m.remove());
  document.body.classList.remove('has-modal');
  render();
  toast('Je sessie is verlopen. Log opnieuw in.', 'err');
});
window.addEventListener('hashchange', () => { window.scrollTo(0, 0); navigated = true; render(); });
window.addEventListener('beforeunload', (e) => {
  const dirty = [...S.brandDrafts.values(), ...S.fieldDrafts.values()].some((d) => d && d.dirty);
  if (dirty) { e.preventDefault(); e.returnValue = ''; }
});
render();
