// Tab Gasten van een registratie-event: de uitnodigingslijst en de aanmeldingen in één tabel,
// met toevoegen, importeren, uitnodigen, herinneren, mailen, inchecken, badges en export.
import { rpc, fn, ApiError } from './api.js';
import { h, icon, toast, guard, field, toggle, setError, badge, notice, empty, spinner, openModal, confirmDialog, num, fmtDate, fmtShort, debounce, copyRow, csvDownload } from './ui.js';
import { S, loadState, shopUrl, ticketUrl, creditBalance, regSettings } from './store.js';
import { segControl } from './reg.js';
import { printAndMark } from './badges.js';

const PAGE = 50;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
// Filters voor aanvragen: alleen zichtbaar als goedkeuren of de wachtlijst aan staat, of als er aanvragen zijn.
const REQ_FILTERS = [['pending', 'Wacht op goedkeuring'], ['waitlist', 'Wachtlijst'], ['rejected', 'Afgewezen']];
const FILTERS = [['all', 'Alle'], ['registered', 'Aangemeld'], ['checked_in', 'Ingecheckt'], ['not_checked_in', 'Nog niet binnen'], ['invited', 'Uitgenodigd'], ['new', 'Nog niet uitgenodigd'], ['declined', 'Afgemeld'], ['cancelled', 'Geannuleerd']];
export const GUEST_STATUS = { new: ['Op de lijst', 'grey'], invited: ['Uitgenodigd', 'amber'], declined: ['Afgemeld', 'grey'], registered: ['Aangemeld', 'blue'], checked_in: ['Ingecheckt', 'green'], cancelled: ['Geannuleerd', 'grey'],
  pending: ['Wacht op goedkeuring', 'amber'], waitlist: ['Wachtlijst', 'purple'], rejected: ['Afgewezen', 'grey'] };
const SOURCE = { shop: 'Aanmeldlink', embed: 'Formulier op je site', door: 'Aan de deur', manual: 'Door jou aangemeld', transfer: 'Overgedragen' };
const view = { evId: null, q: '', filter: 'all', offset: 0 };

const statusOf = (g) => GUEST_STATUS[g.status] || ['Onbekend', 'grey'];
const statusBadges = (g) => [badge(statusOf(g)[0], statusOf(g)[1]), g.is_test ? badge('Test', 'purple') : null];
const answer = (v) => (v === true ? 'Ja' : v === false ? 'Nee' : v == null ? '' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v));
const isIn = (g) => g.status === 'registered' || g.status === 'checked_in';
const isRequest = (g) => !!g.request_id;
function lastStep(g) {
  if (isRequest(g)) return [g.registered_at || null, 'aangevraagd'];
  if (g.status === 'checked_in' && g.checked_in_at) return [g.checked_in_at, 'ingecheckt'];
  if ((isIn(g) || g.status === 'cancelled') && g.registered_at) return [g.registered_at, 'aangemeld'];
  if (g.reminded_at) return [g.reminded_at, 'herinnerd'];
  if (g.invited_at) return [g.invited_at, 'uitgenodigd'];
  return [null, ''];
}
const people = (n, one = 'gast', many = 'gasten') => `${num(n)} ${Number(n) === 1 ? one : many}`;
// Foutcodes die op dit tabblad een eigen uitleg krijgen.
// Geeft de server zelf een Nederlandse melding mee (function-acties), dan tonen we die.
// Met own = true gaat onze eigen uitleg voor: de melding van de server is dan voor de gast geschreven, niet voor de organisator.
function explainHere(ex, map, own) {
  if (ex && ex.fromServer && !own) return ex;
  const code = Object.keys(map).find((k) => String((ex && ex.code) || '').includes(k));
  return code ? new ApiError(code, map[code]) : ex;
}

// ---------- een geplakte lijst of CSV-bestand lezen ----------
const DELIMS = [['\t', 'tab'], [';', 'puntkomma'], [',', 'komma']];
function countOutsideQuotes(line, ch) {
  let n = 0, q = false;
  for (const c of line) { if (c === '"') q = !q; else if (c === ch && !q) n++; }
  return n;
}
function detectDelimiter(text) {
  const lines = text.split(/\r\n|\n|\r/).filter((l) => l.trim()).slice(0, 10);
  let best = null, bestScore = 0;
  for (const [ch] of DELIMS) {
    const counts = lines.map((l) => countOutsideQuotes(l, ch));
    // Een echt scheidingsteken komt op (bijna) elke regel even vaak voor.
    const score = counts.filter((c) => c > 0).length * 10 + Math.min(...counts);
    if (counts[0] > 0 && score > bestScore) { best = ch; bestScore = score; }
  }
  return best;
}
function splitRows(text, delim) {
  const rows = [];
  let row = [], cell = '', q = false;
  const end = () => { row.push(cell.trim()); cell = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === '') q = true;
    else if (delim && c === delim) end();
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; end(); rows.push(row); row = []; }
    else cell += c;
  }
  end(); rows.push(row);
  return rows.filter((r) => r.some((x) => x !== ''));
}
const HEAD = {
  email: /^(e-?mail(adres)?|mailadres|e-?mail ?address|mail)$/i,
  name: /^(naam|name|volledige naam|full ?name|gast|contact(persoon)?|deelnemer)$/i,
  first: /^(voornaam|first ?name|given ?name|roepnaam)$/i,
  infix: /^(tussenvoegsel|infix)$/i,
  last: /^(achternaam|last ?name|surname|family ?name)$/i,
  company: /^(bedrijf|bedrijfsnaam|company|organisatie|organization|organisation|werkgever|firma)$/i,
  job_title: /^(functie|functietitel|functienaam|job ?title|title|titel|rol|role|position)$/i,
};
// Leest de tekst en geeft per regel een gast terug, met de reden als we hem overslaan.
export function parseGuestList(text) {
  const clean = String(text || '').replace(/^﻿/, '');
  const delim = detectDelimiter(clean);
  const rows = splitRows(clean, delim);
  const out = { delimiter: delim ? DELIMS.find((d) => d[0] === delim)[1] : null, header: false, guests: [], skipped: [], total: 0 };
  if (!rows.length) return out;
  const first = rows[0];
  const col = {};
  const header = !first.some((c) => EMAIL.test(c)) && first.some((c) => Object.values(HEAD).some((re) => re.test(c)));
  if (header) {
    out.header = true;
    first.forEach((c, i) => { for (const [k, re] of Object.entries(HEAD)) if (re.test(c) && !(k in col)) col[k] = i; });
    rows.shift();
  } else {
    // Zonder kopregel: de kolom met de meeste e-mailadressen is het e-mailadres, de rest staat in de volgorde naam, bedrijf, functie.
    const width = Math.max(...rows.map((r) => r.length));
    let emailIdx = -1, most = 0;
    for (let i = 0; i < width; i++) { const n = rows.filter((r) => EMAIL.test(r[i] || '')).length; if (n > most) { most = n; emailIdx = i; } }
    if (emailIdx >= 0) col.email = emailIdx;
    const rest = Array.from({ length: width }, (_, i) => i).filter((i) => i !== emailIdx);
    ['name', 'company', 'job_title'].forEach((k, n) => { if (rest[n] != null) col[k] = rest[n]; });
  }
  const at = (r, k) => (col[k] == null ? '' : String(r[col[k]] || '').trim());
  const seen = new Set();
  out.total = rows.length;
  rows.forEach((r, n) => {
    const name = (at(r, 'name') || [at(r, 'first'), at(r, 'infix'), at(r, 'last')].filter(Boolean).join(' ')).slice(0, 120);
    const g = { name, email: at(r, 'email').toLowerCase().slice(0, 200), company: at(r, 'company').slice(0, 120), job_title: at(r, 'job_title').slice(0, 120) };
    const line = n + (out.header ? 2 : 1);
    if (!EMAIL.test(g.email)) return out.skipped.push({ line, ...g, why: g.email ? 'Het e-mailadres klopt niet' : 'Geen e-mailadres' });
    if (seen.has(g.email)) return out.skipped.push({ line, ...g, why: 'Staat dubbel in deze lijst' });
    seen.add(g.email);
    out.guests.push(g);
  });
  return out;
}
// Een bestand uit Excel is soms niet in UTF-8 opgeslagen: dan lezen we het opnieuw als Windows-tekst.
async function readFile(file) {
  const buf = await file.arrayBuffer();
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.includes('�')) { try { text = new TextDecoder('windows-1252').decode(buf); } catch { /* de eerste lezing blijft staan */ } }
  return text;
}

// ---------- het tabblad ----------
export function tabGuests() {
  const d = S.ev, e = d.event;
  if (view.evId !== e.id) Object.assign(view, { evId: e.id, q: '', filter: 'all', offset: 0 });
  const statsEl = h('div', { class: 'statbar', 'aria-live': 'polite' });
  const warnEl = h('div', { class: 'g-warn' });
  const listEl = h('div', { class: 'orders-list', 'aria-live': 'polite' }, spinner('Gasten laden'));
  const pager = h('div', { class: 'pager' });
  let seq = 0, stats = (S.evReg && S.evReg.stats) || null, balance = S.evReg && S.evReg.credits ? Number(S.evReg.credits.balance) : creditBalance();
  let shown = [];

  function drawStats() {
    const st = stats || {};
    const cell = (label, value, filter) => h('button', { type: 'button', class: 'statbar-cell' + (view.filter === filter ? ' is-on' : ''), title: `Toon: ${label.toLowerCase()}`, onclick: () => setFilter(filter) },
      h('span', { class: 'statbar-value' }, stats ? num(value) : '...'), h('span', { class: 'statbar-label' }, label));
    statsEl.replaceChildren(
      cell('Op de lijst', st.listed, 'all'), cell('Uitgenodigd', st.invited, 'invited'), cell('Aangemeld', st.registered, 'registered'),
      cell('Ingecheckt', st.checked_in, 'checked_in'), cell('Geen reactie', st.no_response, 'invited'), cell('Afgemeld', (Number(st.declined) || 0) + (Number(st.cancelled) || 0), 'declined'));
    // "Uitgenodigd" en "Geen reactie" delen een filter; alleen de eerste licht op.
    const on = statsEl.querySelectorAll('.is-on'); if (on.length > 1) on[1].classList.remove('is-on');
    const set = regSettings(S.evReg && S.evReg.reg), nPend = Number(st.pending) || 0, nWait = Number(st.waitlist) || 0;
    const extra = [set.approval === true || nPend > 0 ? cell('Wacht op goedkeuring', nPend, 'pending') : null, set.waitlist === true || nWait > 0 ? cell('Wachtlijst', nWait, 'waitlist') : null].filter(Boolean);
    stats2El.hidden = !extra.length;
    stats2El.replaceChildren(...extra);
  }
  // Aanvragen bestaan alleen als een van de twee instellingen aan staat of er nog aanvragen liggen.
  const reqOn = () => { const set = regSettings(S.evReg && S.evReg.reg), st = stats || {}; return set.approval === true || set.waitlist === true || Number(st.pending) > 0 || Number(st.waitlist) > 0 || REQ_FILTERS.some(([k]) => k === view.filter); };
  function drawChips() {
    const list = reqOn() ? FILTERS.concat(REQ_FILTERS) : FILTERS;
    chips.replaceChildren(...list.map(([k, l]) =>
      h('button', { type: 'button', role: 'radio', 'data-k': k, 'aria-checked': String(view.filter === k), class: 'chip' + (view.filter === k ? ' is-on' : ''), onclick: () => setFilter(k) }, l)));
  }
  // Melding boven de tabel: open aanvragen en de wachtlijst, met de knoppen om ze af te handelen.
  function drawReq() {
    const st = stats || {}, nPend = Number(st.pending) || 0, nWait = Number(st.waitlist) || 0;
    const show = (k, label) => h('button', { class: 'btn btn-sm', type: 'button', onclick: () => setFilter(k) }, label);
    const all = h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => approveAll(ctx, all) }, icon('check', 15), 'Alles goedkeuren');
    const run = h('button', { class: 'btn btn-sm', type: 'button', onclick: async () => {
      const r = await guard(run, () => runWaitlist(ctx, false));
      if (r !== undefined) changed();
    } }, 'Wachtlijst doorschuiven');
    reqEl.replaceChildren(...[
      nPend ? notice('warn', h('p', null, h('strong', null, nPend === 1 ? '1 aanmelding wacht op je goedkeuring. ' : `${num(nPend)} aanmeldingen wachten op je goedkeuring. `), 'De gast krijgt pas een bevestiging en QR-code als jij akkoord geeft.'),
        h('p', { class: 'notice-actions row wrap' }, show('pending', nPend === 1 ? 'Bekijk de aanvraag' : 'Bekijk de aanvragen'), nPend > 1 ? all : null)) : null,
      nWait ? notice('info', h('p', null, h('strong', null, nWait === 1 ? '1 gast staat op de wachtlijst. ' : `${num(nWait)} gasten staan op de wachtlijst. `), 'Komt er een plek vrij doordat een gast zich afmeldt, dan schuift de eerste vanzelf door. Heb je zelf plekken vrijgemaakt, schuif de wachtlijst dan hier door.'),
        h('p', { class: 'notice-actions row wrap' }, show('waitlist', 'Bekijk de wachtlijst'), run)) : null,
    ].filter(Boolean));
  }
  function drawWarn() {
    const buy = h('a', { class: 'btn btn-sm', href: '#/tegoed' }, icon('coins', 15), 'Tegoed kopen');
    warnEl.replaceChildren(...[
      balance === 0 ? notice('danger', h('p', null, h('strong', null, 'Je tegoed is op. '), 'Het aanmeldformulier is gesloten: niemand kan zich nu aanmelden. Koop tegoed bij, dan gaat het formulier direct weer open.'), h('p', { class: 'notice-actions' }, buy))
        : balance != null && balance <= 10 ? notice('warn', h('p', null, h('strong', null, `Je hebt nog ${num(balance)} ${balance === 1 ? 'aanmelding' : 'aanmeldingen'} tegoed. `), 'Is het tegoed op, dan sluit het aanmeldformulier. Koop op tijd bij.'), h('p', { class: 'notice-actions' }, buy)) : null,
    ].filter(Boolean));
  }
  function setFilter(k) {
    view.filter = k; view.offset = 0;
    chips.querySelectorAll('.chip').forEach((c) => { const on = c.dataset.k === k; c.classList.toggle('is-on', on); c.setAttribute('aria-checked', String(on)); });
    load();
  }

  async function load() {
    const my = ++seq;
    listEl.classList.add('is-loading');
    let r, info;
    try {
      [r, info] = await Promise.all([
        rpc('entree_guests', { event_id: e.id, q: view.q, filter: view.filter, limit: PAGE, offset: view.offset }),
        rpc('entree_reg_get', { event_id: e.id }).catch((ex) => { if (ex.code === 'session') throw ex; return null; }),
      ]);
    } catch (ex) {
      if (my !== seq || ex.code === 'session') return;
      listEl.classList.remove('is-loading');
      listEl.replaceChildren(h('div', { class: 'card pad' }, notice('warn', ex.message), h('div', { class: 'form-actions start' }, h('button', { class: 'btn', type: 'button', onclick: load }, 'Opnieuw proberen'))));
      return;
    }
    if (my !== seq || !listEl.isConnected) return;
    listEl.classList.remove('is-loading');
    if (info) {
      S.evReg = info; stats = info.stats || stats;
      if (info.credits) { balance = Number(info.credits.balance); if (S.reg && S.reg.credits) S.reg.credits.balance = balance; }
    }
    drawStats(); drawWarn(); drawChips(); drawReq();
    shown = r.guests || [];
    if (!shown.length) {
      pager.replaceChildren();
      listEl.replaceChildren(h('div', { class: 'card' }, view.q || view.filter !== 'all'
        ? empty('search', 'Niets gevonden', 'Er zijn geen gasten die bij je zoekopdracht of filter passen.', h('button', { class: 'btn', type: 'button', onclick: () => { view.q = ''; search.value = ''; setFilter('all'); } }, 'Filters wissen'))
        : empty('users', 'Nog geen gasten', 'Zet je genodigden op de lijst en verstuur de uitnodigingen. Wie zich via de aanmeldlink aanmeldt, komt hier vanzelf bij.', h('button', { class: 'btn btn-primary', type: 'button', onclick: () => addModal(ctx) }, icon('plus', 17), 'Gasten toevoegen'))));
      return;
    }
    listEl.replaceChildren(h('div', { class: 'card gtable' },
      h('div', { class: 'grow ghead', 'aria-hidden': 'true' }, ['Naam', 'Bedrijf', 'Functie', 'Type', 'Status', 'Datum'].map((t) => h('span', null, t))),
      shown.map((g) => {
        const [when, what] = lastStep(g);
        return h('button', { class: 'grow', type: 'button', onclick: () => (isRequest(g) ? requestModal(ctx, g) : guestModal(ctx, g)) },
          h('span', { class: 'g-name' }, h('strong', null, g.name || 'Geen naam'), h('small', null, g.email || 'Geen e-mailadres')),
          h('span', { class: 'g-company' }, g.company || ''),
          h('span', { class: 'g-job' }, g.job_title || ''),
          h('span', { class: 'g-type' }, g.type || ''),
          h('span', { class: 'g-status' }, statusBadges(g)),
          h('span', { class: 'g-date' }, when ? [h('span', null, fmtShort(when)), h('small', null, what)] : null));
      })));
    const from = view.offset + 1, to = view.offset + shown.length;
    const prev = h('button', { class: 'btn btn-sm', type: 'button', disabled: view.offset === 0, onclick: () => { view.offset = Math.max(0, view.offset - PAGE); load(); } }, icon('left', 15), 'Vorige');
    const next = h('button', { class: 'btn btn-sm', type: 'button', disabled: to >= r.total, onclick: () => { view.offset += PAGE; load(); } }, 'Volgende', icon('right', 15));
    pager.replaceChildren(...[h('span', { class: 'muted' }, `${num(from)} tot ${num(to)} van ${num(r.total)}`), r.total > PAGE ? h('div', { class: 'row' }, prev, next) : null].filter(Boolean));
  }
  // Na een wijziging: lijst en tellers verversen, en het saldo in het menu en op de kaarten.
  const changed = async () => { await load(); loadState().catch(() => {}); };
  const ctx = { e, d, reload: changed, find: (key) => shown.find((g) => g.key === key), stats: () => stats || {}, balance: () => balance,
    waitlistOn: () => regSettings(S.evReg && S.evReg.reg).waitlist === true || Number((stats || {}).waitlist) > 0 };

  const search = h('input', { type: 'search', value: view.q, placeholder: 'Zoek op naam, e-mail of bedrijf', 'aria-label': 'Gasten zoeken' });
  search.addEventListener('input', debounce(() => { view.q = search.value.trim(); view.offset = 0; load(); }, 280));
  const chips = h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Filter op status' });
  const stats2El = h('div', { class: 'statbar statbar-req', 'aria-live': 'polite', hidden: true });
  const reqEl = h('div', { class: 'g-req' });
  const exp = h('button', { class: 'btn', type: 'button', onclick: () => guard(exp, () => exportCsv(e)) }, icon('download', 16), 'Exporteer CSV');
  const url = shopUrl(e.slug);
  drawStats(); drawWarn(); drawChips(); drawReq();
  load();
  return h('div', { class: 'stack' },
    h('div', { class: 'tab-head' }, h('div', null, h('h2', null, 'Gasten'), h('p', { class: 'muted' }, 'Iedereen op je uitnodigingslijst en iedereen die zich heeft aangemeld. Klik op een gast om te bewerken, in te checken of een badge te printen.')),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => addModal(ctx) }, icon('plus', 17), 'Gasten toevoegen')),
    warnEl,
    h('section', { class: 'card pad g-link' },
      copyRow('Algemene aanmeldlink', url, { toast: 'Aanmeldlink gekopieerd', hint: e.shop_live ? 'Iedereen met deze link kan zich aanmelden. Genodigden krijgen per mail een eigen link.' : 'Aanmelden staat nog niet open. Zet het open op het tabblad Overzicht; tot die tijd ziet een bezoeker dat aanmelden nog niet kan.',
        extra: h('a', { class: 'btn', href: url, target: '_blank', rel: 'noopener', 'aria-label': 'Aanmeldpagina openen in een nieuw tabblad' }, icon('external', 16)) })),
    statsEl, stats2El, reqEl,
    h('div', { class: 'g-actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => sendModal(ctx, 'new') }, icon('mail', 16), 'Uitnodigingen versturen'),
      h('button', { class: 'btn', type: 'button', onclick: () => sendModal(ctx, 'no_response') }, icon('undo', 16), 'Herinnering sturen'),
      h('button', { class: 'btn', type: 'button', onclick: () => mailingModal(ctx) }, icon('send', 16), 'Bericht aan gasten'),
      h('button', { class: 'btn', type: 'button', onclick: () => directModal(ctx, null) }, icon('userplus', 16), 'Direct aanmelden'),
      exp),
    h('div', { class: 'orders-tools' }, h('div', { class: 'search' }, icon('search', 17), search), chips),
    listEl, pager);
}

// ---------- gasten toevoegen aan de uitnodigingslijst ----------
function addModal(ctx) {
  const { e } = ctx;
  let mode = 'one', parsed = null, added = 0;
  const body = h('div', { class: 'g-add' });
  const foot = [];
  const m = openModal({ title: 'Gasten toevoegen', wide: true, body, footer: [h('span')], onClose: () => { if (added) ctx.reload(); } });
  const seg = segControl('Manier van toevoegen', [['one', 'Eén gast'], ['many', 'Lijst plakken of bestand']], mode, (k) => { mode = k; parsed = null; draw(); });
  const close = () => h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, added ? 'Klaar' : 'Annuleren');
  const intro = h('p', { class: 'muted' }, 'Je zet gasten op de uitnodigingslijst. Ze krijgen pas een mail als je de uitnodigingen verstuurt.');

  function drawOne() {
    const name = h('input', { type: 'text', maxlength: '120', autocomplete: 'off' });
    const email = h('input', { type: 'email', maxlength: '200', autocomplete: 'off', inputmode: 'email' });
    const company = h('input', { type: 'text', maxlength: '120', autocomplete: 'off' });
    const job = h('input', { type: 'text', maxlength: '120', autocomplete: 'off' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'g-add-one' }, 'Op de lijst zetten');
    const form = h('form', { id: 'g-add-one', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const n = name.value.trim(), em = email.value.trim().toLowerCase();
      setError(name, n.length >= 2 ? '' : 'Vul de naam van de gast in.');
      setError(email, EMAIL.test(em) ? '' : 'Vul een geldig e-mailadres in. Daar sturen we de uitnodiging naartoe.');
      if (n.length < 2) return name.focus();
      if (!EMAIL.test(em)) return email.focus();
      const r = await guard(save, () => rpc('entree_invite_save', { action: 'add', event_id: e.id, guests: [{ name: n, email: em, company: company.value.trim(), job_title: job.value.trim() }] }));
      if (!r) return;
      if (!Number(r.added)) { setError(email, 'Dit e-mailadres staat al op de lijst of is al aangemeld.'); return email.focus(); }
      added += 1;
      toast(`${n} staat op de lijst.`);
      [name, email, company, job].forEach((x) => { x.value = ''; });
      m.setFooter([close(), save]);
      name.focus();
    } },
      field('Naam', name), field('E-mailadres', email),
      h('div', { class: 'grid2' }, field('Bedrijf', company, { optional: true }), field('Functie', job, { optional: true })));
    body.replaceChildren(seg, intro, form);
    m.setFooter([close(), save]);
    name.focus();
  }

  function drawMany() {
    const ta = h('textarea', { rows: '8', class: 'mono g-paste', spellcheck: false, placeholder: 'Naam; E-mail; Bedrijf; Functie\nSanne de Boer; sanne@voorbeeld.nl; Bouwgroep Noord; Projectleider' });
    const file = h('input', { type: 'file', accept: '.csv,.txt,.tsv,text/csv,text/plain', class: 'sr', onchange: async () => {
      const f = file.files && file.files[0];
      if (!f) return;
      if (/\.(xlsx?|numbers|ods)$/i.test(f.name)) { toast('Een Excel-bestand kunnen we niet lezen. Kies in Excel Opslaan als en dan CSV, of kopieer de cellen en plak ze hier.', 'err'); file.value = ''; return; }
      if (f.size > 2 * 1024 * 1024) { toast('Dit bestand is te groot. Kies een bestand van maximaal 2 MB.', 'err'); file.value = ''; return; }
      try { ta.value = await readFile(f); setError(ta, ''); toast(`${f.name} geladen. Controleer de lijst hieronder.`, 'info'); check(); }
      catch { toast('Het bestand lezen lukte niet. Plak de lijst in het tekstvak.', 'err'); }
      file.value = '';
    } });
    const pick = h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, icon('upload', 16), 'CSV-bestand kiezen');
    const next = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => check() }, 'Controleer de lijst');
    function check() {
      const p = parseGuestList(ta.value);
      if (!p.guests.length && !p.skipped.length) { setError(ta, 'Plak eerst een lijst of kies een bestand.'); return ta.focus(); }
      parsed = p; drawPreview();
    }
    body.replaceChildren(seg, intro,
      field('Plak je lijst', ta, { hint: 'Eén gast per regel, met de kolommen naam, e-mail, bedrijf en functie. Kopiëren uit Excel of Google Sheets werkt direct. Een kopregel en het scheidingsteken (komma, puntkomma of tab) herkennen we zelf.' }),
      h('div', { class: 'row wrap' }, pick, file, h('span', { class: 'hint g-inline-hint' }, 'CSV of tekst, maximaal 2 MB.')));
    m.setFooter([close(), next]);
    if (parsed) ta.value = parsed.raw || '';
    ta.addEventListener('input', () => { if (parsed) parsed = null; });
    drawMany.text = () => ta.value;
  }

  function drawPreview() {
    const p = parsed;
    p.raw = drawMany.text ? drawMany.text() : '';
    const n = p.guests.length;
    const back = h('button', { class: 'btn', type: 'button', onclick: () => { drawMany(); } }, icon('left', 15), 'Terug');
    const go = h('button', { class: 'btn btn-primary', type: 'button', disabled: !n, onclick: async () => {
      const r = await guard(go, async () => {
        let ok = 0, skip = 0;
        // De server neemt maximaal 2000 gasten per keer aan.
        for (let i = 0; i < p.guests.length; i += 2000) {
          const part = await rpc('entree_invite_save', { action: 'add', event_id: e.id, guests: p.guests.slice(i, i + 2000) });
          ok += Number(part.added) || 0; skip += Number(part.skipped) || 0;
          if (ok) added += 1;
        }
        return { ok, skip };
      });
      if (!r) return;
      added += r.ok;
      body.replaceChildren(notice(r.ok ? 'ok' : 'warn',
        h('p', null, h('strong', null, `${people(r.ok)} toegevoegd aan de lijst. `), r.skip ? `${people(r.skip)} overgeslagen omdat het adres al op de lijst staat, al is aangemeld of niet klopt.` : ''),
        r.ok ? h('p', null, 'Ze hebben nog geen mail gekregen. Verstuur de uitnodigingen met de knop Uitnodigingen versturen.') : null));
      m.setFooter([h('button', { class: 'btn btn-primary', type: 'button', onclick: () => m.close() }, 'Klaar')]);
    } }, n ? `${people(n)} toevoegen` : 'Niets om toe te voegen');
    const why = new Map();
    p.skipped.forEach((s) => why.set(s.why, (why.get(s.why) || 0) + 1));
    const table = (rows, extra) => h('div', { class: 'table-wrap g-preview' }, h('table', { class: 'dtable' },
      h('thead', null, h('tr', null, ['Naam', 'E-mail', 'Bedrijf', 'Functie'].concat(extra ? ['Waarom'] : []).map((t) => h('th', null, t)))),
      h('tbody', null, rows.map((g) => h('tr', null,
        h('td', { 'data-label': 'Naam' }, g.name || h('span', { class: 'muted' }, 'Geen naam')), h('td', { 'data-label': 'E-mail' }, g.email || h('span', { class: 'muted' }, 'Leeg')),
        h('td', { 'data-label': 'Bedrijf' }, g.company), h('td', { 'data-label': 'Functie' }, g.job_title),
        extra ? h('td', { 'data-label': 'Waarom' }, `Regel ${g.line}: ${g.why}`) : null)))));
    body.replaceChildren(...[
      h('h3', null, 'Controleer voor je importeert'),
      notice(n ? 'info' : 'warn', h('p', null, h('strong', null, n ? `${people(n)} klaar om toe te voegen. ` : 'We vonden geen gasten met een geldig e-mailadres. '),
        p.skipped.length ? `${num(p.skipped.length)} ${p.skipped.length === 1 ? 'regel slaan' : 'regels slaan'} we over.` : ''),
        h('p', { class: 'small' }, [p.delimiter ? `Scheidingsteken: ${p.delimiter}.` : 'Eén kolom per regel.', p.header ? 'Kopregel herkend.' : 'Geen kopregel: de eerste regel is een gast.'].join(' '))),
      n ? [h('p', { class: 'g-preview-cap' }, n > 8 ? `De eerste 8 van ${num(n)} gasten` : 'Zo komen ze op de lijst'), table(p.guests.slice(0, 8), false)] : null,
      p.skipped.length ? [h('p', { class: 'g-preview-cap' }, `Overgeslagen: ${[...why].map(([k, c]) => `${k.toLowerCase()} (${c})`).join(', ')}`), table(p.skipped.slice(0, 6), true),
        p.skipped.length > 6 ? h('p', { class: 'hint' }, `En nog ${num(p.skipped.length - 6)} ${p.skipped.length - 6 === 1 ? 'regel' : 'regels'}.`) : null] : null,
      n && p.guests.some((g) => !g.name) ? h('p', { class: 'hint' }, 'Bij sommige gasten ontbreekt de naam. Staan de kolommen in een andere volgorde, zet er dan een kopregel boven met Naam, E-mail, Bedrijf en Functie.') : null].flat().filter(Boolean));
    m.setFooter([back, go]);
  }
  function draw() { if (mode === 'one') drawOne(); else drawMany(); }
  void foot;
  draw();
}

// ---------- iemand direct aanmelden ----------
const ADD_ERR = {
  bad_name: 'Vul de naam van de gast in.',
  bad_email: 'Vul een geldig e-mailadres in.',
  no_credits: 'Je tegoed is op. Koop eerst tegoed bij, daarna kun je weer gasten aanmelden.',
  already_registered: 'Dit e-mailadres is al aangemeld voor dit event.',
  sold_out: 'Er zijn geen plekken meer vrij voor dit type.',
};
function directModal(ctx, invite) {
  const { e, d } = ctx;
  const types = d.types.filter((t) => t.active);
  const g = invite || {};
  const name = h('input', { type: 'text', maxlength: '120', autocomplete: 'off', value: g.name || '' });
  const email = h('input', { type: 'email', maxlength: '200', autocomplete: 'off', inputmode: 'email', value: g.email || '' });
  const company = h('input', { type: 'text', maxlength: '120', autocomplete: 'off', value: g.company || '' });
  const job = h('input', { type: 'text', maxlength: '120', autocomplete: 'off', value: g.job_title || '' });
  const type = h('select', null, types.map((t) => h('option', { value: t.id }, t.price_cents > 0 ? `${t.name} (betaald type, hier zonder betaling)` : t.name)));
  const mail = toggle('Stuur een bevestigingsmail', !!g.email || !invite, null, 'Met de QR-code voor het inchecken en een agendabestand.');
  const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'g-direct' }, 'Aanmelden');
  const form = h('form', { id: 'g-direct', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const n = name.value.trim(), em = email.value.trim().toLowerCase(), wantsMail = mail.input.checked;
    const emailBad = em ? !EMAIL.test(em) : wantsMail;
    setError(name, n.length >= 2 ? '' : ADD_ERR.bad_name);
    setError(email, emailBad ? (em ? ADD_ERR.bad_email : 'Vul een e-mailadres in, of zet de bevestigingsmail uit.') : '');
    if (n.length < 2) return name.focus();
    if (emailBad) return email.focus();
    const payload = { event_id: e.id, name: n, email: em, company: company.value.trim(), job_title: job.value.trim(), mail: wantsMail };
    if (types.length > 1 || type.value) payload.ticket_type_id = type.value;
    if (g.invite_id) payload.invite_id = g.invite_id;
    const r = await guard(save, async () => { try { return await fn('guest-add', payload); } catch (ex) { throw explainHere(ex, ADD_ERR, true); } });
    if (!r) return;
    m.close();
    toast(wantsMail && r.mail && r.mail !== 'sent' && r.mail !== true ? `${n} is aangemeld, maar de bevestigingsmail versturen lukte niet.` : `${n} is aangemeld.`, wantsMail && r.mail && r.mail !== 'sent' && r.mail !== true ? 'info' : 'ok');
    ctx.reload();
  } },
    h('p', { class: 'muted' }, 'De gast staat meteen als aangemeld op de lijst, zonder zelf het formulier in te vullen. Een gratis aanmelding kost één tegoed.'),
    ctx.balance() === 0 ? notice('warn', 'Je tegoed is op. Aanmelden op een gratis type lukt pas weer als je tegoed bijkoopt. ', h('a', { href: '#/tegoed' }, 'Tegoed kopen')) : null,
    types.length ? null : notice('warn', 'Er staat geen registratietype aan. Zet eerst een type aan bij Registratietypes.'),
    field('Naam', name), field('E-mailadres', email, { hint: 'Mag leeg blijven als je geen bevestigingsmail stuurt.' }),
    h('div', { class: 'grid2' }, field('Bedrijf', company, { optional: true }), field('Functie', job, { optional: true })),
    types.length > 1 ? field('Registratietype', type) : null,
    h('div', { class: 'switches' }, mail));
  const m = openModal({ title: invite ? `${g.name || 'Gast'} aanmelden` : 'Direct aanmelden', body: form, footer: [h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuleren'), save] });
}

// ---------- uitnodigen en herinneren ----------
const SEND_ERR = {
  no_recipients: 'Er is niemand om dit naar te sturen.',
  mail_unavailable: 'Mailen lukt op dit moment niet. Er is niets verstuurd. Probeer het later opnieuw.',
  rate_limited: 'Je hebt vandaag al 5 berichten gestuurd voor dit event. Morgen kan het weer.',
};
function mailDefaults(e, kind) {
  const when = e.starts_at ? fmtDate(e.starts_at) : '', where = e.location || '';
  const what = [e.name, when ? `op ${when}` : '', where ? `(${where})` : ''].filter(Boolean).join(' ');
  if (kind === 'no_response') return { subject: `Herinnering: ${e.name}`, message: `Je hebt nog niet gereageerd op onze uitnodiging voor ${what}. Laat via de knop in deze mail weten of je erbij bent.` };
  return { subject: `Uitnodiging: ${e.name}`, message: `Graag nodigen we je uit voor ${what}. Laat via de knop in deze mail weten of je erbij bent.` };
}
async function sendInvites(ctx, payload, count) {
  let r;
  try { r = await fn('invite-send', payload); }
  catch (ex) {
    if (!ex.fromServer && String(ex.code || '').includes('invite_limit')) throw new ApiError('invite_limit', 'Zonder gekocht tegoed kun je maximaal 100 uitnodigingen versturen. Koop een bundel bij Tegoed, daarna kun je verder.');
    throw explainHere(ex, SEND_ERR);
  }
  const sent = Number(r.sent) || 0, failed = Number(r.failed) || 0, skipped = Number(r.skipped) || 0;
  const rest = [failed ? `${num(failed)} niet gelukt` : '', skipped ? `${num(skipped)} overgeslagen` : ''].filter(Boolean).join(', ');
  toast(`${sent === 1 ? '1 mail' : `${num(sent)} mails`} verstuurd${rest ? ` (${rest})` : ''}.`, failed || (!sent && count) ? 'info' : 'ok');
  return r;
}
function sendModal(ctx, audience) {
  const { e } = ctx;
  const reminder = audience === 'no_response';
  const def = mailDefaults(e, audience);
  const subject = h('input', { type: 'text', maxlength: '150', value: def.subject });
  const message = h('textarea', { rows: '6', maxlength: '2000', value: def.message });
  const countEl = h('div', { class: 'g-recipients' }, spinner('Ontvangers tellen'));
  const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'g-send', disabled: true }, reminder ? 'Herinnering versturen' : 'Uitnodigingen versturen');
  let count = null;
  const form = h('form', { id: 'g-send', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const s = subject.value.trim(), msg = message.value.trim();
    setError(subject, s ? '' : 'Vul een onderwerp in.');
    setError(message, msg.length >= 10 ? '' : 'Schrijf een bericht van minstens 10 tekens.');
    if (!s) return subject.focus();
    if (msg.length < 10) return message.focus();
    const yes = await confirmDialog({ title: reminder ? 'Herinnering versturen' : 'Uitnodigingen versturen', confirmLabel: `Verstuur naar ${people(count)}`,
      text: [`Je stuurt nu een mail naar ${people(count)}${reminder ? ' die zijn uitgenodigd en nog niet hebben gereageerd' : ' die nog geen uitnodiging hebben gekregen'}. Dit kun je niet terugdraaien.`, `Onderwerp: ${s}`] });
    if (!yes) return;
    const r = await guard(save, () => sendInvites(ctx, { event_id: e.id, audience, subject: s, message: msg }, count));
    if (!r) return;
    m.close();
    ctx.reload();
  } },
    countEl,
    e.shop_live ? null : notice('warn', h('strong', null, 'Aanmelden staat nog niet open. '), 'Wie op de knop in de mail klikt, kan zich pas aanmelden als je aanmelden openzet op het tabblad Overzicht.'),
    field('Onderwerp', subject),
    field('Bericht', message, { hint: 'De aanhef met de naam van de gast en de knoppen Aanmelden en Afmelden zetten we er zelf bij. Elke gast krijgt een eigen link.' }));
  const m = openModal({ title: reminder ? 'Herinnering sturen' : 'Uitnodigingen versturen', wide: true, body: form, footer: [h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuleren'), save] });
  // Het aantal ontvangers halen we vers op, zodat de bevestiging klopt.
  rpc('entree_guests', { event_id: e.id, filter: reminder ? 'invited' : 'new', limit: 1, offset: 0 }).then((r) => {
    count = Number(r.total) || 0;
    if (!count) {
      countEl.replaceChildren(notice('info', reminder ? 'Er is niemand die is uitgenodigd en nog niet heeft gereageerd.' : 'Iedereen op je lijst is al uitgenodigd. Voeg eerst gasten toe, of stuur een herinnering aan wie nog niet reageerde.'));
      return;
    }
    countEl.replaceChildren(h('p', { class: 'g-count' }, h('strong', null, people(count, 'ontvanger', 'ontvangers')),
      h('span', null, reminder ? 'Uitgenodigd, nog geen reactie' : 'Op de lijst, nog niet uitgenodigd')));
    save.disabled = false;
    save.replaceChildren(document.createTextNode(`Verstuur naar ${people(count)}`));
  }).catch((ex) => { if (ex.code !== 'session') countEl.replaceChildren(notice('warn', ex.message)); });
}

// ---------- bericht aan aangemelde gasten ----------
function mailingModal(ctx) {
  const { e } = ctx;
  const st = ctx.stats();
  const reg = Number(st.registered) || 0, inside = Number(st.checked_in) || 0;
  const counts = { registered: reg, checked_in: inside, not_checked_in: Math.max(0, reg - inside) };
  const LABEL = { registered: 'Alle aangemelde gasten', checked_in: 'Wie is ingecheckt', not_checked_in: 'Wie nog niet is ingecheckt' };
  const audience = h('select', null, Object.keys(LABEL).map((k) => h('option', { value: k }, `${LABEL[k]} (${num(counts[k])})`)));
  const subject = h('input', { type: 'text', maxlength: '150', placeholder: `Bijvoorbeeld: Praktische informatie over ${e.name}` });
  const message = h('textarea', { rows: '7', maxlength: '4000', placeholder: 'Bijvoorbeeld: Het programma begint om 14:00 uur. Parkeren kan op P2.' });
  const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'g-mailing' }, 'Bericht versturen');
  const form = h('form', { id: 'g-mailing', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const s = subject.value.trim(), msg = message.value.trim(), a = audience.value, n = counts[a];
    setError(audience, n ? '' : 'In deze groep zit niemand.');
    setError(subject, s ? '' : 'Vul een onderwerp in.');
    setError(message, msg.length >= 10 ? '' : 'Schrijf een bericht van minstens 10 tekens.');
    if (!n) return audience.focus();
    if (!s) return subject.focus();
    if (msg.length < 10) return message.focus();
    const yes = await confirmDialog({ title: 'Bericht versturen', confirmLabel: `Verstuur naar ${people(n)}`,
      text: [`Je stuurt nu een mail naar ${people(n)}: ${LABEL[a].toLowerCase()}. Dit kun je niet terugdraaien.`, `Onderwerp: ${s}`] });
    if (!yes) return;
    const r = await guard(save, async () => { try { return await fn('mailing', { event_id: e.id, audience: a, subject: s, message: msg }); } catch (ex) { throw explainHere(ex, SEND_ERR); } });
    if (!r) return;
    const sent = Number(r.sent) || 0, failed = Number(r.failed) || 0;
    m.close();
    toast(`Bericht verstuurd naar ${people(sent)}${failed ? `. Bij ${num(failed)} lukte het niet` : ''}.`, failed ? 'info' : 'ok');
  } },
    h('p', { class: 'muted' }, 'Een mail aan gasten die zijn aangemeld, met onderaan een knop naar hun eigen aanmelding. Je kunt per event maximaal 5 berichten per dag sturen.'),
    field('Aan wie', audience), field('Onderwerp', subject),
    field('Bericht', message, { hint: 'De aanhef met de naam van de gast zetten we er zelf bij.' }));
  const m = openModal({ title: 'Bericht aan gasten', wide: true, body: form, footer: [h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuleren'), save] });
}

// ---------- één gast ----------
function guestModal(ctx, first) {
  const { e } = ctx;
  let g = first, editing = false, dirty = false;
  const m = openModal({ title: 'Gast', side: true, body: spinner('Gast laden'), onClose: () => { if (dirty) ctx.reload(); } });
  // Na een actie: de lijst opnieuw ophalen en deze gast opnieuw tekenen. Staat hij niet meer op deze pagina, dan sluit het venster.
  const act = async (btn, job, msg) => {
    const r = await guard(btn, job);
    if (r === undefined) return undefined;
    if (msg) toast(msg);
    dirty = false;
    await ctx.reload();
    const again = ctx.find(g.key);
    if (!again) { m.close(); return r; }
    g = again; draw();
    return r;
  };

  function drawEdit() {
    const name = h('input', { type: 'text', maxlength: '120', value: g.name || '' });
    const email = h('input', { type: 'email', maxlength: '200', inputmode: 'email', value: g.email || '' });
    const company = h('input', { type: 'text', maxlength: '120', value: g.company || '' });
    const job = h('input', { type: 'text', maxlength: '120', value: g.job_title || '' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Opslaan');
    m.setBody(h('form', { class: 'guest', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const n = name.value.trim(), em = email.value.trim().toLowerCase();
      const needMail = !g.order_id || !!g.email;
      setError(name, n.length >= 2 ? '' : 'Vul de naam van de gast in.');
      setError(email, (em ? EMAIL.test(em) : !needMail) ? '' : 'Vul een geldig e-mailadres in.');
      if (n.length < 2) return name.focus();
      if (em ? !EMAIL.test(em) : needMail) return email.focus();
      const fields = { name: n, email: em, company: company.value.trim(), job_title: job.value.trim() };
      editing = false;
      const r = await act(save, () => (g.order_id ? rpc('entree_guest_update', { order_id: g.order_id, ...fields }) : rpc('entree_invite_save', { action: 'update', id: g.invite_id, ...fields })), 'Gast opgeslagen.');
      if (r === undefined) editing = true;
    } },
      h('h3', null, 'Gegevens bewerken'),
      field('Naam', name), field('E-mailadres', email, { hint: g.order_id ? 'Een nieuw adres krijgt niet vanzelf een mail. Stuur de bevestiging daarna opnieuw.' : null }),
      field('Bedrijf', company, { optional: true }), field('Functie', job, { optional: true }),
      isIn(g) && g.badge_printed_at ? notice('info', 'De badge van deze gast is al geprint. Print hem opnieuw als de naam of het bedrijf verandert.') : null,
      h('div', { class: 'form-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { editing = false; draw(); } }, 'Annuleren'), save)));
    name.focus();
  }

  function draw() {
    if (editing) return drawEdit();
    const row = (k, v) => (v == null || v === '' ? null : [h('dt', null, k), h('dd', null, v)]);
    const custom = Object.entries(g.custom || {}).filter(([, v]) => v !== '' && v != null);
    const sessions = Array.isArray(g.sessions) ? g.sessions.filter(Boolean).map(String) : [];
    const b = (label, ic, job, msg, cls) => { const x = h('button', { class: 'btn' + (cls ? ' ' + cls : ''), type: 'button', onclick: () => act(x, job, msg) }, ic ? icon(ic, 16) : null, label); return x; };
    const edit = h('button', { class: 'btn', type: 'button', onclick: () => { editing = true; draw(); } }, icon('edit', 16), 'Bewerken');
    const invite = (label) => { const x = h('button', { class: 'btn', type: 'button', onclick: async () => {
      const yes = await confirmDialog({ title: label, confirmLabel: 'Versturen', text: `Je stuurt de uitnodiging naar ${g.email}.` });
      if (!yes) return;
      const def = mailDefaults(e, 'new');
      await act(x, () => sendInvites(ctx, { event_id: e.id, audience: 'ids', ids: [g.invite_id], subject: def.subject, message: def.message }, 1));
    } }, icon('mail', 16), label); return x; };
    const direct = h('button', { class: 'btn', type: 'button', onclick: () => { m.close(); directModal(ctx, g); } }, icon('userplus', 16), g.status === 'cancelled' ? 'Opnieuw aanmelden' : 'Direct aanmelden');
    const remove = h('button', { class: 'btn btn-danger-ghost', type: 'button', onclick: async () => {
      const yes = await confirmDialog({ title: 'Uitnodiging verwijderen', danger: true, confirmLabel: 'Verwijderen', text: `${g.name || 'Deze gast'} verdwijnt van je uitnodigingslijst. De persoonlijke link in een eerder verstuurde mail werkt daarna niet meer.` });
      if (!yes) return;
      await act(remove, async () => { try { return await rpc('entree_invite_save', { action: 'delete', id: g.invite_id }); } catch (ex) { throw explainHere(ex, { already_registered: 'Deze gast is al aangemeld. Annuleer eerst de aanmelding.' }); } }, 'Uitnodiging verwijderd.');
    } }, icon('trash', 16), 'Uitnodiging verwijderen');
    const resend = h('button', { class: 'btn', type: 'button', onclick: async () => {
      const r = await guard(resend, () => fn('resend', { order_id: g.order_id }));
      if (!r) return;
      toast(r.ok ? `Bevestiging opnieuw gestuurd naar ${g.email}.` : 'De mail versturen lukte niet. Probeer het over een minuut opnieuw.', r.ok ? 'ok' : 'err');
    } }, icon('mail', 16), 'Bevestiging opnieuw sturen');
    const print = h('button', { class: 'btn', type: 'button', onclick: async () => { const done = await guard(print, () => printAndMark([g])); if (done) { dirty = true; await act(null, async () => true); } } }, icon('print', 16), g.badge_printed_at ? 'Badge opnieuw printen' : 'Badge printen');
    const open = g.order_token ? h('a', { class: 'btn', href: ticketUrl(g.order_token), target: '_blank', rel: 'noopener' }, icon('external', 16), 'Aanmelding openen') : null;
    const cancel = h('button', { class: 'btn btn-danger-ghost', type: 'button', onclick: async () => {
      const yes = await confirmDialog({ title: 'Aanmelding annuleren', danger: true, confirmLabel: 'Aanmelding annuleren', cancelLabel: 'Terug',
        text: [`De aanmelding van ${g.name || 'deze gast'} vervalt en de QR-code werkt niet meer.`, 'Bij een gratis aanmelding krijg je het tegoed terug. De gast krijgt hierover niet vanzelf bericht.'] });
      if (!yes) return;
      // Er is een plek vrij: staat er iemand op de wachtlijst, dan schuift die nu door.
      await act(cancel, async () => { const r = await rpc('entree_guest_cancel', { order_id: g.order_id }); toast('Aanmelding geannuleerd.'); if (ctx.waitlistOn()) await runWaitlist(ctx, true); return r; });
    } }, 'Aanmelding annuleren');
    const checkin = (action, label, msg) => b(label, action === 'checkin' ? 'check' : 'undo', () => rpc('entree_ticket_set', { ticket_id: g.ticket_id, action }), msg, action === 'checkin' ? 'btn-primary' : '');

    const actions = {
      new: [edit, g.email ? invite('Uitnodiging sturen') : null, direct, remove],
      invited: [edit, g.email ? invite('Uitnodiging opnieuw sturen') : null, direct, remove],
      declined: [edit, direct, remove],
      registered: [g.ticket_id ? checkin('checkin', 'Inchecken', `${g.name || 'Gast'} is ingecheckt.`) : null, edit, print, g.email ? resend : null, open, cancel],
      checked_in: [g.ticket_id ? checkin('undo_checkin', 'Inchecken terugdraaien', 'Inchecken teruggedraaid.') : null, edit, print, g.email ? resend : null, open],
      cancelled: [direct],
    }[g.status] || [];

    m.setBody(h('div', { class: 'order guest' },
      h('div', { class: 'order-top' }, h('div', null, h('p', { class: 'guest-name' }, g.name || 'Geen naam'), h('p', { class: 'muted' }, [g.job_title, g.company].filter(Boolean).join(' · '))), h('div', { class: 'row' }, statusBadges(g))),
      h('section', null, h('h3', null, 'Gegevens'),
        h('dl', { class: 'answers' },
          row('E-mailadres', g.email ? h('a', { href: 'mailto:' + g.email }, g.email) : null),
          row('Bedrijf', g.company), row('Functie', g.job_title), row('Registratietype', g.type),
          row('Aangemeld via', isIn(g) || g.status === 'cancelled' ? SOURCE[g.source] || '' : ''),
          row('Op de deelnemerslijst', isIn(g) ? (g.network ? 'Ja, zichtbaar voor andere gasten' : 'Nee') : ''),
          row('Aangemeld door', g.registered_by_name || null),
          row('Code', g.code ? h('span', { class: 'mono' }, g.code) : null))),
      sessions.length ? h('section', null, h('h3', null, sessions.length === 1 ? 'Gekozen sessie' : 'Gekozen sessies'), h('ul', { class: 'g-sessions' }, sessions.map((t) => h('li', null, t)))) : null,
      h('section', null, h('h3', null, 'Verloop'),
        h('dl', { class: 'answers' },
          row('Uitgenodigd', g.invited_at ? fmtDate(g.invited_at) : g.invite_id && !g.order_id ? 'Nog niet' : ''),
          row('Herinnerd', g.reminded_at ? fmtDate(g.reminded_at) : ''),
          row('Aangemeld', g.registered_at ? fmtDate(g.registered_at) : ''),
          row('Ingecheckt', g.checked_in_at ? fmtDate(g.checked_in_at) : ''),
          row('Badge geprint', g.badge_printed_at ? fmtDate(g.badge_printed_at) : isIn(g) ? 'Nog niet' : ''))),
      custom.length ? h('section', null, h('h3', null, 'Antwoorden'), h('dl', { class: 'answers' }, custom.map(([k, v]) => [h('dt', null, k), h('dd', null, answer(v))]))) : null,
      g.is_test ? notice('info', 'Dit is een testaanmelding via de voorbeeldlink. Die kost geen tegoed en telt niet mee.') : null,
      h('section', { class: 'order-actions' }, actions.filter(Boolean))));
  }
  draw();
}

// ---------- aanvragen: goedkeuren, afwijzen en de wachtlijst ----------
const DECIDE_ERR = {
  no_credits: 'Je tegoed is op. Koop eerst tegoed bij, daarna kun je weer aanvragen goedkeuren.',
  already_registered: 'Dit e-mailadres is intussen al aangemeld voor dit event.',
  not_allowed: 'Deze aanvraag is al afgehandeld. De lijst is ververst.',
  forbidden: 'Deze aanvraag hoort niet bij jouw organisatie.',
};
const hasCode = (ex, code) => String((ex && ex.code) || '').includes(code);
const decide = async (g, action, mail) => { try { return await fn('request-decide', { request_id: g.request_id, action, mail: !!mail }); } catch (ex) { throw explainHere(ex, DECIDE_ERR, true); } };
const mailFailed = (r) => r && r.mail != null && r.mail !== 'sent' && r.mail !== true && r.mail !== 'skipped' && r.mail !== false;

// Schuift de wachtlijst door en meldt het resultaat. Met quiet = true (na een annulering) alleen een melding als er iemand is doorgeschoven.
async function runWaitlist(ctx, quiet) {
  let r;
  try { r = await fn('waitlist-run', { event_id: ctx.e.id }); }
  catch (ex) { if (quiet && ex.code !== 'session') return null; throw ex; }
  const n = Number(r && r.promoted) || 0;
  if (n) toast(n === 1 ? '1 gast is doorgeschoven van de wachtlijst en heeft een bevestiging gekregen.' : `${num(n)} gasten zijn doorgeschoven van de wachtlijst en hebben een bevestiging gekregen.`);
  else if (!quiet) toast('Er is niemand doorgeschoven. Er is geen plek vrij of je tegoed is op.', 'info');
  return r;
}

// Alle open aanvragen goedkeuren: één voor één, met de voortgang in beeld. Stoppen kan tussendoor; bij een leeg tegoed stoppen we zelf.
async function approveAll(ctx, btn) {
  const list = await guard(btn, async () => {
    const all = [];
    for (let offset = 0; ; offset += 1000) {
      const r = await rpc('entree_guests', { event_id: ctx.e.id, filter: 'pending', limit: 1000, offset });
      all.push(...(r.guests || []).filter((g) => g.request_id && g.status === 'pending'));
      if (offset + 1000 >= Number(r.total) || !(r.guests || []).length) break;
    }
    return all;
  });
  if (!list) return;
  if (!list.length) { toast('Er zijn geen aanvragen die op goedkeuring wachten.', 'info'); ctx.reload(); return; }
  const n = list.length, bal = ctx.balance();
  const yes = await confirmDialog({ title: 'Alles goedkeuren', confirmLabel: `${people(n, 'aanvraag', 'aanvragen')} goedkeuren`,
    text: [`Je keurt ${people(n, 'aanvraag', 'aanvragen')} goed. Elke gast krijgt een bevestiging met QR-code per mail. Dit kun je niet in één keer terugdraaien.`,
      `Elke goedkeuring op een gratis type kost één tegoed.${bal != null ? ` Je hebt nu ${num(bal)} tegoed.` : ''}${bal != null && bal < n ? ' Dat is niet genoeg voor alle aanvragen: we stoppen als het op is.' : ''}`] });
  if (!yes) return;
  let stop = false, running = true, closed = false, ok = 0, skipped = 0, failed = 0, outOfCredits = false, mailMiss = 0;
  const bar = h('progress', { max: String(n), value: '0' });
  const line = h('p', { 'aria-live': 'polite' }, `0 van ${num(n)} goedgekeurd`);
  const stopBtn = h('button', { class: 'btn', type: 'button', onclick: () => { stop = true; stopBtn.disabled = true; } }, 'Stoppen');
  const m = openModal({ title: 'Aanvragen goedkeuren', body: h('div', { class: 'g-progress' }, line, bar), footer: [stopBtn], onClose: () => { stop = true; closed = true; if (!running) ctx.reload(); } });
  for (let i = 0; i < n && !stop; i++) {
    try { const r = await decide(list[i], 'approve', true); ok++; if (mailFailed(r)) mailMiss++; }
    catch (ex) {
      if (ex.code === 'session') { stop = true; break; }
      if (hasCode(ex, 'no_credits')) { outOfCredits = true; break; }
      if (hasCode(ex, 'not_allowed') || hasCode(ex, 'already_registered')) skipped++; else failed++;
    }
    bar.value = i + 1;
    line.textContent = `${num(ok)} van ${num(n)} goedgekeurd`;
  }
  running = false;
  const rest = n - ok - skipped - failed;
  // Het venster is tussendoor gesloten: de uitkomst kort melden en de lijst verversen.
  if (closed) { toast(`${people(ok, 'aanvraag', 'aanvragen')} goedgekeurd${rest > 0 ? `, ${num(rest)} nog open` : ''}.`, 'info'); ctx.reload(); return; }
  m.setBody(h('div', { class: 'g-progress' },
    notice(ok && !outOfCredits && !failed ? 'ok' : 'warn', h('p', null, h('strong', null, `${people(ok, 'aanvraag', 'aanvragen')} goedgekeurd. `),
      [skipped ? `${num(skipped)} overgeslagen omdat ze al waren afgehandeld of al zijn aangemeld.` : '', failed ? `Bij ${num(failed)} lukte het niet. Probeer die apart.` : '', mailMiss ? `Bij ${num(mailMiss)} lukte het versturen van de bevestiging niet.` : ''].filter(Boolean).join(' ')),
      outOfCredits ? h('p', null, `Je tegoed is op. Er ${rest === 1 ? 'staat' : 'staan'} nog ${people(rest, 'aanvraag', 'aanvragen')} open. `, h('a', { href: '#/tegoed', onclick: () => m.close() }, 'Tegoed kopen')) : null,
      !outOfCredits && rest > 0 ? h('p', null, `Je bent gestopt. Er ${rest === 1 ? 'staat' : 'staan'} nog ${people(rest, 'aanvraag', 'aanvragen')} open.`) : null)));
  m.setFooter([h('button', { class: 'btn btn-primary', type: 'button', onclick: () => m.close() }, 'Klaar')]);
}

// Eén aanvraag: de gegevens van de aanvrager en de beslissing.
function requestModal(ctx, g) {
  const wait = g.status === 'waitlist', open = g.status === 'pending' || wait;
  const who = g.name || 'Deze gast';
  let rejecting = false;
  const m = openModal({ title: wait ? 'Wachtlijst' : 'Aanvraag', side: true, body: spinner('Aanvraag laden') });
  const finish = async (btn, action, mail) => {
    let gone = false;
    const r = await guard(btn, async () => {
      try { return await decide(g, action, mail); }
      catch (ex) { if (hasCode(ex, 'not_allowed')) gone = true; throw ex; }
    });
    if (gone) { m.close(); ctx.reload(); return; }
    if (!r) return;
    m.close();
    if (action === 'approve') toast(mailFailed(r) ? `${who} is aangemeld, maar de bevestigingsmail versturen lukte niet.` : `${who} is aangemeld en krijgt een bevestiging met QR-code.`, mailFailed(r) ? 'info' : 'ok');
    else toast(`${wait ? `${who} is van de wachtlijst gehaald` : `De aanvraag van ${who} is afgewezen`}${mail ? (mailFailed(r) ? ', maar het bericht versturen lukte niet.' : '. De gast krijgt daarvan bericht.') : '.'}`, mail && mailFailed(r) ? 'info' : 'ok');
    ctx.reload();
  };
  function draw() {
    const row = (k, v) => (v == null || v === '' ? null : [h('dt', null, k), h('dd', null, v)]);
    const custom = Object.entries(g.custom || {}).filter(([, v]) => v !== '' && v != null);
    const approve = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => finish(approve, 'approve', true) }, icon('check', 16), wait ? 'Plek geven' : 'Goedkeuren');
    const reject = h('button', { class: 'btn btn-danger-ghost', type: 'button', onclick: () => { rejecting = true; draw(); } }, wait ? 'Van de wachtlijst halen' : 'Afwijzen');
    const mail = toggle('Stuur de gast een bericht', !!g.email, null, wait ? 'Een korte mail dat de plek op de wachtlijst is vervallen.' : 'Een korte mail dat de aanmelding niet is bevestigd.');
    if (!g.email) mail.input.disabled = true;
    const confirm = h('button', { class: 'btn btn-danger', type: 'button', onclick: () => finish(confirm, 'reject', mail.input.checked && !!g.email) }, wait ? 'Van de wachtlijst halen' : 'Aanvraag afwijzen');
    m.setBody(h('div', { class: 'order guest' },
      h('div', { class: 'order-top' }, h('div', null, h('p', { class: 'guest-name' }, g.name || 'Geen naam'), h('p', { class: 'muted' }, [g.job_title, g.company].filter(Boolean).join(' · '))), h('div', { class: 'row' }, statusBadges(g))),
      open ? notice('info', wait ? 'Deze gast staat op de wachtlijst en heeft nog geen plek. Geef je een plek, dan wordt het een aanmelding, ook als het type vol is. Dat kost één tegoed.'
        : 'Deze gast heeft een aanvraag gedaan en heeft nog geen bevestiging. Keur je de aanvraag goed, dan wordt het een aanmelding en krijgt de gast een bevestiging met QR-code. Dat kost één tegoed.')
        : notice('info', 'Deze aanvraag is afgewezen. Wil je deze gast toch erbij hebben, meld hem dan aan met Direct aanmelden.'),
      open && ctx.balance() === 0 ? notice('warn', 'Je tegoed is op. Goedkeuren lukt pas weer als je tegoed bijkoopt. ', h('a', { href: '#/tegoed', onclick: () => m.close() }, 'Tegoed kopen')) : null,
      h('section', null, h('h3', null, 'Gegevens'),
        h('dl', { class: 'answers' },
          row('Naam', g.name), row('E-mailadres', g.email ? h('a', { href: 'mailto:' + g.email }, g.email) : null),
          row('Bedrijf', g.company), row('Functie', g.job_title), row('Registratietype', g.type),
          row(wait ? 'Op de wachtlijst sinds' : 'Aangevraagd op', g.registered_at ? fmtDate(g.registered_at) : ''))),
      custom.length ? h('section', null, h('h3', null, 'Antwoorden'), h('dl', { class: 'answers' }, custom.map(([k, v]) => [h('dt', null, k), h('dd', null, answer(v))]))) : null,
      !open ? null : rejecting
        ? h('section', { class: 'g-reject' }, h('h3', null, wait ? 'Van de wachtlijst halen' : 'Aanvraag afwijzen'),
          h('p', { class: 'muted' }, wait ? `${who} verliest de plek op de wachtlijst. Dit kun je niet terugdraaien.` : `${who} wordt niet aangemeld. Dit kun je niet terugdraaien.`),
          h('div', { class: 'switches' }, mail),
          h('div', { class: 'form-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => { rejecting = false; draw(); } }, 'Terug'), confirm))
        : h('section', { class: 'order-actions' }, approve, reject)));
  }
  draw();
}

// ---------- export ----------
const stamp = (iso) => { if (!iso) return ''; const dt = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return isNaN(dt) ? '' : `${p(dt.getDate())}-${p(dt.getMonth() + 1)}-${dt.getFullYear()} ${p(dt.getHours())}:${p(dt.getMinutes())}`; };
// Alle gasten van het event, ongeacht zoekveld en filter.
export async function allGuests(eventId) {
  const all = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await rpc('entree_guests', { event_id: eventId, filter: 'all', limit: 1000, offset });
    all.push(...(r.guests || []));
    if (all.length >= r.total || !(r.guests || []).length) break;
  }
  return all;
}
async function exportCsv(e) {
  const all = await allGuests(e.id);
  // Afgewezen aanvragen staan alleen onder hun eigen filter: die halen we er apart bij.
  if (all.some(isRequest) || regSettings(S.evReg && S.evReg.reg).approval === true || regSettings(S.evReg && S.evReg.reg).waitlist === true) {
    try {
      for (let offset = 0; ; offset += 1000) {
        const r = await rpc('entree_guests', { event_id: e.id, filter: 'rejected', limit: 1000, offset });
        all.push(...(r.guests || []).filter((g) => g.request_id && g.status === 'rejected'));
        if (offset + 1000 >= Number(r.total) || !(r.guests || []).length) break;
      }
    } catch (ex) { if (ex.code === 'session') throw ex; }
  }
  const req = all.some(isRequest);
  if (!all.length) { toast('Er zijn nog geen gasten om te exporteren.', 'err'); return; }
  const questions = [];
  all.forEach((g) => Object.keys(g.custom || {}).forEach((k) => { if (!questions.includes(k)) questions.push(k); }));
  const yn = (v) => (v == null ? '' : v ? 'Ja' : 'Nee');
  const head = ['Naam', 'E-mail', 'Bedrijf', 'Functie', 'Registratietype', 'Status', 'Uitgenodigd op', 'Herinnerd op', ...(req ? ['Aangevraagd op'] : []), 'Aangemeld op', 'Ingecheckt op', 'Aangemeld via', 'Op deelnemerslijst', 'Sessies', 'Aangemeld door', 'Code', 'Badge geprint op', 'Testaanmelding', ...questions];
  const rows = all.map((g) => [g.name, g.email, g.company, g.job_title, g.type, statusOf(g)[0], stamp(g.invited_at), stamp(g.reminded_at), ...(req ? [isRequest(g) ? stamp(g.registered_at) : ''] : []), isRequest(g) ? '' : stamp(g.registered_at), stamp(g.checked_in_at),
    g.order_id ? SOURCE[g.source] || g.source || '' : '', g.order_id ? yn(g.network) : '', Array.isArray(g.sessions) ? g.sessions.join(' | ') : '', g.registered_by_name || '', g.code || '', stamp(g.badge_printed_at), g.is_test ? 'Ja' : '', ...questions.map((q) => answer((g.custom || {})[q]))]);
  csvDownload(`gasten-${e.slug}-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...rows]);
  toast(`${people(all.length)} geëxporteerd.`);
}
