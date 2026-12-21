// Gedeelde toestand van het dashboard.
import { rpc, BASE } from './api.js';
import { VOORBEELD } from './voorbeeld.js';

export const S = {
  state: null,        // antwoord van entree_state
  ev: null,           // antwoord van entree_event_get voor het open event
  evId: null,
  render: () => {},   // wordt gezet door app.js
  brandDrafts: new Map(),   // onopgeslagen huisstijl per event
  fieldDrafts: new Map(),   // onopgeslagen vragen per event
  payoutHistory: false,     // er zijn eerdere uitbetalingen (ook als de organisator nu eigen Mollie gebruikt)
  reg: null,          // antwoord van entree_reg_state (soort per event, tegoed, bundels); null als de server dat nog niet kent
  evReg: null,        // antwoord van entree_reg_get voor het open event, alleen bij een registratie-event
};

// Soort event en tegoed. Kent de server dit nog niet, dan werkt alles als voorheen: elk event verkoopt tickets.
export async function loadReg() {
  try { S.reg = await rpc('entree_reg_state'); }
  catch (e) { if (e && e.code === 'session') throw e; S.reg = null; }
  return S.reg;
}
export const kindOf = (id) => (S.reg && S.reg.kinds && S.reg.kinds[id] === 'registratie' ? 'registratie' : 'tickets');
export const isReg = (id) => kindOf(id || S.evId) === 'registratie';
export const hasRegEvents = () => !!(S.reg && S.reg.kinds && Object.values(S.reg.kinds).includes('registratie'));
export const creditBalance = () => (S.reg && S.reg.credits ? Number(S.reg.credits.balance) || 0 : null);
// De instellingen van een registratie-event, aangevuld met de standaardwaarden van de server.
export const REG_DEFAULTS = { company: 'required', job_title: 'optional', network: true, cancel: true, deadline: null, welcome: '', approval: false, waitlist: false, colleagues: 0 };
export const BADGE_DEFAULTS = { format: 'a6', show_company: true, show_job: true, show_type: true, show_qr: true, accent: 'brand' };
export function regSettings(reg) {
  const r = reg && typeof reg === 'object' ? reg : {};
  return { ...REG_DEFAULTS, ...r, badge: { ...BADGE_DEFAULTS, ...(r.badge && typeof r.badge === 'object' ? r.badge : {}) } };
}

// Wie via de pagina voor zakelijke events binnenkomt (?soort=zakelijk, of de sleutel die die pagina zet),
// krijgt "Gasten registreren" voorgekozen bij het aanmelden en bij zijn eerste event.
const START_KIND = 'actigate_start_kind';
const soortParam = () => { try { return new URLSearchParams(location.search).get('soort') === 'zakelijk'; } catch { return false; } };
// In het voorbeeld alleen in het geheugen, zodat de echte opslag onaangeroerd blijft.
let startMem = soortParam() ? 'registratie' : null;
if (!VOORBEELD && startMem) { try { localStorage.setItem(START_KIND, 'registratie'); } catch { /* geen opslag: het geheugen telt */ } }
// De keuze is nu onthouden: haal de parameter uit het adres, anders kiest elke herlaadbeurt opnieuw voor een zakelijk event.
if (!VOORBEELD && startMem) { try { const u = new URL(location.href); u.searchParams.delete('soort'); history.replaceState(null, '', u.pathname + u.search + u.hash); } catch { /* het adres blijft zoals het was */ } }
export function startKind() {
  if (startMem) return startMem;
  if (VOORBEELD) return 'tickets';
  try { return localStorage.getItem(START_KIND) === 'registratie' ? 'registratie' : 'tickets'; } catch { return 'tickets'; }
}
export function setStartKind(kind) {
  startMem = kind === 'registratie' ? 'registratie' : 'tickets';
  if (VOORBEELD) return;
  try { if (kind === 'registratie') localStorage.setItem(START_KIND, 'registratie'); else localStorage.removeItem(START_KIND); } catch { /* geen opslag */ }
}

export async function loadState() {
  const [state] = await Promise.all([rpc('entree_state'), loadReg()]);
  S.state = state;
  // Wie eerder via het platform is uitbetaald en nu eigen Mollie gebruikt, houdt zijn uitbetalingen in het menu.
  const p = S.state.payments || {};
  if (!S.payoutHistory && !S.payoutChecked && p.payout_mode !== 'platform' && p.iban) {
    S.payoutChecked = true;
    rpc('entree_payouts').then((d) => {
      if (d && ((d.history && d.history.length) || d.balance_cents)) { S.payoutHistory = true; if (!document.querySelector('.modal-back') && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) S.render(); }
    }).catch(() => {});
  }
  return S.state;
}
export async function loadEvent(id) {
  const [d, r] = await Promise.all([
    rpc('entree_event_get', { event_id: id }),
    kindOf(id) === 'registratie' ? rpc('entree_reg_get', { event_id: id }).catch((e) => { if (e && e.code === 'session') throw e; return null; }) : null,
  ]);
  S.ev = d; S.evId = id; S.evReg = r;
  if (r && r.credits && S.reg && S.reg.credits) S.reg.credits.balance = r.credits.balance;
  return d;
}
// Betalingen zijn geregeld bij een eigen Mollie-sleutel (test of live) of bij uitbetaling via het platform.
export const payReady = (mode) => mode === 'live' || mode === 'test' || mode === 'platform';
export const showPayouts = () => !!(S.state && S.state.payments && (S.state.payments.payout_mode === 'platform' || S.payoutHistory));
// In de klantweergave bestaat platformbeheer niet: een klant ziet dat ook niet. Alleen ?voorbeeld=platform toont het, met verzonnen klanten.
export const isPlatformAdmin = () => (!VOORBEELD || VOORBEELD === 'platform') && !!(S.state && S.state.is_platform === true);
export function go(hash) { if (location.hash === hash) S.render(); else location.hash = hash; }
export const shopUrl = (slug) => `${BASE}/t/?e=${encodeURIComponent(slug)}`;
export const previewUrl = (ev) => `${shopUrl(ev.slug)}&preview=${encodeURIComponent(ev.preview_token || '')}`;
export const scanUrl = (token) => `${BASE}/t/scan.html?k=${encodeURIComponent(token)}`;
export const ticketUrl = (token) => `${BASE}/t/ticket.html?order=${encodeURIComponent(token)}`;

// Kleine voorkeuren van deze browser. In het voorbeeld alleen in het geheugen, zodat de echte opslag onaangeroerd blijft.
const mem = {};
export const local = {
  get(k) { if (VOORBEELD) return mem[k] || null; try { return localStorage.getItem(k); } catch { return mem[k] || null; } },
  set(k, v) { mem[k] = v; if (VOORBEELD) return; try { localStorage.setItem(k, v); } catch { /* alleen in geheugen */ } },
};
