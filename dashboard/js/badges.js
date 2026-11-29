// Tab Badges van een registratie-event: instellen hoe de badge eruitziet, een live voorbeeld en printen.
// Tekenen en printen doet de gedeelde module /t/badge.js (dezelfde als in de scanner). Die laden we pas
// als hij nodig is; ontbreekt hij, dan blijven de instellingen gewoon werken.
import { rpc } from './api.js';
import { h, icon, toast, guard, toggle, notice, spinner, confirmDialog, num } from './ui.js';
import { S, regSettings, BADGE_DEFAULTS } from './store.js';
import { saveReg, segControl, segField } from './reg.js';

// Formaten zoals in het contract, voor het geval de module (nog) niet te laden is.
const FORMATS = { a6: { label: 'A6 staand', w_mm: 105, h_mm: 148 }, card: { label: 'Kaart', w_mm: 86, h_mm: 54 }, label: { label: 'Etiket', w_mm: 100, h_mm: 62 } };
const SAMPLE = { name: 'Sanne de Boer', company: 'Bouwgroep Noord', job_title: 'Projectleider', code: 'VOORBEELD123' };

let modPromise = null;
// Geeft de module terug, of null als hij ontbreekt of niet klopt. Een mislukte poging onthouden we niet.
export function loadBadgeModule() {
  if (!modPromise) {
    modPromise = import('../../t/badge.js').then((m) => (m && typeof m.badgeHtml === 'function' && typeof m.badgeCss === 'function' && typeof m.printBadges === 'function' ? m : null)).catch(() => null);
    modPromise.then((m) => { if (!m) modPromise = null; });
  }
  return modPromise;
}
const formatsOf = (mod) => (mod && mod.BADGE_FORMATS && typeof mod.BADGE_FORMATS === 'object' ? mod.BADGE_FORMATS : FORMATS);
const sizeText = (f) => `${f.w_mm} × ${f.h_mm} mm`;
// De naam van een formaat met de maat erbij, tenzij de maat al in de naam staat.
const withSize = (f, key) => { const label = String((f && f.label) || FORMATS[key].label); return /mm/.test(label) ? label : `${label}, ${sizeText(f && f.w_mm ? f : FORMATS[key])}`; };
function badgeCtx(settings) {
  const e = S.ev.event;
  return { eventName: e.name, brand: (e.shop || {}).brand || {}, settings: settings || regSettings(S.evReg && S.evReg.reg).badge, types: S.ev.types.filter((t) => t.active || t.sold > 0).map((t) => t.name) };
}
const toBadge = (g) => ({ name: g.name || '', company: g.company || '', job_title: g.job_title || '', type: g.type || '', code: g.code || '' });
const printable = (g) => (g.status === 'registered' || g.status === 'checked_in') && !!g.ticket_id;

// Print de badges van deze gasten en legt daarna vast dat ze geprint zijn. Geeft true als dat is vastgelegd.
export async function printAndMark(guests, settings) {
  const list = guests.filter(printable);
  if (!list.length) { toast('Er zijn geen aangemelde gasten om een badge voor te printen.', 'info'); return false; }
  const mod = await loadBadgeModule();
  if (!mod) { toast('Badges printen is nog niet beschikbaar. Probeer het later opnieuw.', 'err'); return false; }
  await mod.printBadges(list.map(toBadge), badgeCtx(settings));
  const n = list.length;
  const yes = await confirmDialog({ title: 'Zijn de badges geprint', confirmLabel: n === 1 ? 'Ja, markeer als geprint' : `Ja, markeer ${num(n)} als geprint`, cancelLabel: 'Nee, nog niet',
    text: [n === 1 ? `De badge van ${list[0].name || 'deze gast'} is naar het printvenster gestuurd.` : `${num(n)} badges zijn naar het printvenster gestuurd.`,
      'Kwamen ze goed uit de printer, dan markeren we ze als geprint. Zo print je ze later niet dubbel.'] });
  if (!yes) return false;
  await rpc('entree_badge_printed', { ticket_ids: list.map((g) => g.ticket_id) });
  toast(n === 1 ? 'Badge gemarkeerd als geprint.' : `${num(n)} badges gemarkeerd als geprint.`);
  return true;
}

export function tabBadges() {
  const d = S.ev, e = d.event;
  const server = { ...BADGE_DEFAULTS, ...regSettings(S.evReg && S.evReg.reg).badge };
  const draft = { ...server };
  const types = d.types.filter((t) => t.active || t.sold > 0);
  let mod = null, modState = 'loading', sampleType = types[0] ? types[0].name : 'Deelnemer';
  let guests = null, guestsErr = null;

  // ----- voorbeeld -----
  const stage = h('div', { class: 'bd-stage' }, spinner('Voorbeeld laden'));
  const sizeEl = h('p', { class: 'hint bd-size' });
  let fitNow = null;
  function drawPreview() {
    const f = formatsOf(mod)[draft.format] || FORMATS.a6;
    sizeEl.textContent = `${withSize(f, draft.format)}. Het voorbeeld is verkleind.`;
    if (modState === 'loading') return;
    if (!mod) {
      stage.replaceChildren(notice('info', h('strong', null, 'Het voorbeeld is nog niet beschikbaar. '), 'Je instellingen kun je wel al opslaan. Printen kan zodra de badgemodule klaarstaat.'));
      return;
    }
    const ctx = badgeCtx({ ...draft });
    let html = '', css = '';
    try { html = String(mod.badgeHtml({ ...SAMPLE, type: sampleType }, ctx)); css = String(mod.badgeCss(ctx)); }
    catch { stage.replaceChildren(notice('warn', 'Het voorbeeld tekenen lukte niet. Laad de pagina opnieuw.')); return; }
    // De badge staat in een eigen schaduwboom: zijn opmaak en die van het dashboard raken elkaar niet.
    const host = h('div', { class: 'bd-host' });
    const root = host.attachShadow({ mode: 'open' });
    // De HTML komt uit onze eigen module /t/badge.js en bevat hier alleen de vaste voorbeeldgast.
    root.innerHTML = `<style>${css}</style><div id="fit" style="transform-origin:top left;display:inline-block">${html}</div>`;
    stage.replaceChildren(host);
    const fit = () => {
      const box = root.getElementById('fit');
      if (!box || !host.isConnected) return;
      box.style.transform = '';
      const w = box.offsetWidth, hgt = box.offsetHeight;
      if (!w || !hgt) return;
      // De ruimte binnen de rand van het vak: clientWidth telt de padding mee.
      const cs = getComputedStyle(stage);
      const room = stage.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const scale = Math.min(1, room / w, 440 / hgt);
      box.style.transform = `scale(${scale})`;
      host.style.width = `${Math.round(w * scale)}px`; host.style.height = `${Math.round(hgt * scale)}px`;
    };
    fitNow = fit;
    requestAnimationFrame(fit);
    setTimeout(fit, 250);
    // De module kan de lettertypes van de huisstijl laden en te lange regels kleiner maken (beide optioneel).
    const tidy = () => { try { if (typeof mod.fitBadges === 'function' && host.isConnected) mod.fitBadges(root.getElementById('fit')); } catch { /* het voorbeeld blijft staan */ } fit(); };
    requestAnimationFrame(tidy);
    if (typeof mod.loadBadgeFonts === 'function') Promise.resolve().then(() => mod.loadBadgeFonts(ctx)).then(tidy).catch(() => {});
  }

  // ----- instellingen -----
  const state = h('span', { class: 'savebar-state' });
  const save = h('button', { class: 'btn btn-primary', type: 'button' }, 'Opslaan');
  const reset = h('button', { class: 'btn', type: 'button' }, 'Terugzetten');
  const bar = h('div', { class: 'savebar' }, state, h('div', { class: 'row' }, reset, save));
  const form = h('div', { class: 'bd-form' });
  const dirty = () => JSON.stringify(draft) !== JSON.stringify(server);
  const sync = () => {
    const dty = dirty();
    state.textContent = dty ? 'Je hebt onopgeslagen wijzigingen' : 'Alles is opgeslagen';
    bar.classList.toggle('is-dirty', dty);
    save.disabled = !dty; reset.disabled = !dty;
    drawPreview();
  };
  function drawForm() {
    const F = formatsOf(mod);
    const set = (k) => (v) => { draft[k] = v; sync(); };
    const format = segControl('Formaat', Object.keys(FORMATS).map((k) => [k, (F[k] && F[k].label) || FORMATS[k].label]), draft.format, set('format'));
    const accent = segControl('Kleurbalk', [['brand', 'Je huisstijlkleur'], ['type', 'Een kleur per type']], draft.accent, set('accent'));
    const pick = types.length > 1 ? h('select', { 'aria-label': 'Voorbeeld voor type', onchange: () => { sampleType = pick.value; drawPreview(); } }, types.map((t) => h('option', { value: t.name, selected: t.name === sampleType }, t.name))) : null;
    form.replaceChildren(...[
      segField('Formaat', format, Object.keys(FORMATS).some((k) => /mm/.test(String((F[k] || {}).label || ''))) ? null : Object.keys(FORMATS).map((k) => withSize(F[k] || FORMATS[k], k)).join(' · ')),
      h('div', { class: 'field' }, h('span', { class: 'label' }, 'Wat staat erop'),
        h('div', { class: 'switches' },
          toggle('Bedrijf', draft.show_company, set('show_company')),
          toggle('Functie', draft.show_job, set('show_job')),
          toggle('Registratietype', draft.show_type, set('show_type'), 'Bijvoorbeeld Deelnemer, Spreker of Pers.'),
          toggle('QR-code', draft.show_qr, set('show_qr'), 'Daarmee kun je een gast ook op zijn badge scannen.')),
        h('p', { class: 'hint' }, 'De naam van de gast en de naam van je event staan er altijd op.')),
      segField('Kleurbalk', accent, 'Met een kleur per type zie je bij de deur in één oogopslag wie spreker, pers of deelnemer is.'),
      pick ? h('div', { class: 'field' }, h('label', { for: (pick.id = 'bd-sample') }, 'Voorbeeld voor type'), pick) : null].filter(Boolean));
  }
  reset.onclick = () => { Object.assign(draft, server); drawForm(); sync(); };
  save.onclick = async () => {
    const ok = await guard(save, async () => { const r = await saveReg(e.id, { badge: { ...draft } }); if (S.evReg && r && r.reg) S.evReg.reg = r.reg; else if (S.evReg) S.evReg.reg = { ...(S.evReg.reg || {}), badge: { ...draft } }; return true; });
    if (ok) { Object.assign(server, draft); toast('Badge opgeslagen.'); sync(); }
  };

  // ----- printen -----
  const printEl = h('div', { class: 'bd-print' }, spinner('Gasten tellen'));
  async function loadGuests() {
    try {
      const all = [];
      for (let offset = 0; ; offset += 1000) {
        const r = await rpc('entree_guests', { event_id: e.id, filter: 'all', limit: 1000, offset });
        all.push(...(r.guests || []));
        if (all.length >= r.total || !(r.guests || []).length) break;
      }
      guests = all.filter((g) => printable(g) && !g.is_test); guestsErr = null;
    } catch (ex) { if (ex.code === 'session') return; guests = null; guestsErr = ex.message; }
    if (printEl.isConnected) drawPrint();
  }
  function drawPrint() {
    if (guestsErr) { printEl.replaceChildren(notice('warn', guestsErr), h('div', { class: 'form-actions start' }, h('button', { class: 'btn', type: 'button', onclick: () => { printEl.replaceChildren(spinner('Gasten tellen')); loadGuests(); } }, 'Opnieuw proberen'))); return; }
    if (!guests) return;
    const todo = guests.filter((g) => !g.badge_printed_at);
    const run = (btn, list) => guard(btn, async () => {
      if (dirty()) { toast('Sla eerst je wijzigingen op, dan print je met de nieuwe instellingen.', 'info'); return false; }
      const done = await printAndMark(list, { ...server });
      if (done) await loadGuests();
      return done;
    });
    const off = !mod || !guests.length;
    const all = h('button', { class: 'btn btn-primary', type: 'button', disabled: off, onclick: () => run(all, guests) }, icon('print', 16), `Alle badges printen (${num(guests.length)})`);
    const rest = h('button', { class: 'btn', type: 'button', disabled: !mod || !todo.length, onclick: () => run(rest, todo) }, icon('print', 16), `Alleen nog niet geprinte (${num(todo.length)})`);
    const names = [...new Set(guests.map((g) => g.type || ''))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'nl'));
    const perType = names.length > 1 ? h('div', { class: 'bd-types' }, h('p', { class: 'label' }, 'Per type'),
      h('div', { class: 'row wrap' }, names.map((nm) => { const list = guests.filter((g) => g.type === nm); const x = h('button', { class: 'btn btn-sm', type: 'button', disabled: !mod, onclick: () => run(x, list) }, `${nm} (${num(list.length)})`); return x; }))) : null;
    printEl.replaceChildren(...[
      modState === 'missing' ? notice('info', h('strong', null, 'Printen is nog niet beschikbaar. '), 'De badgemodule staat nog niet klaar. Je instellingen kun je al wel opslaan.') : null,
      guests.length ? h('p', { class: 'muted' }, `${num(guests.length)} aangemelde ${guests.length === 1 ? 'gast' : 'gasten'}, waarvan ${num(todo.length)} nog zonder geprinte badge. Elke badge komt op een eigen pagina.`)
        : h('p', { class: 'muted' }, 'Er zijn nog geen aangemelde gasten. Zodra iemand zich aanmeldt, kun je hier de badge printen.'),
      h('div', { class: 'row wrap bd-print-main' }, all, rest), perType,
      h('p', { class: 'hint' }, 'Kies in het printvenster het papierformaat van je badge en zet de marges op geen. Eén badge print je ook vanaf het tabblad Gasten of uit de scanner aan de deur.')].filter(Boolean));
  }

  loadBadgeModule().then((m) => { mod = m; modState = m ? 'ok' : 'missing'; if (form.isConnected || stage.isConnected) { drawForm(); drawPreview(); drawPrint(); } });
  loadGuests();
  drawForm(); sync();
  // Bij een andere breedte alleen opnieuw passend maken, niet opnieuw tekenen.
  if ('ResizeObserver' in window) { let lastW = 0; new ResizeObserver(() => { const w = stage.clientWidth; if (w !== lastW) { lastW = w; if (fitNow) fitNow(); } }).observe(stage); }

  return h('div', { class: 'stack' },
    h('div', { class: 'tab-head' }, h('div', null, h('h2', null, 'Badges'), h('p', { class: 'muted' }, 'Kies het formaat en wat erop staat. De badge gebruikt de kleuren en het logo van je huisstijl. Dezelfde badge print je aan de deur vanuit de scanner.'))),
    S.evReg ? null : notice('warn', 'De instellingen laden lukte niet. Je ziet de standaardwaarden. Laad de pagina opnieuw voordat je iets opslaat.'),
    h('div', { class: 'bd-grid' },
      h('section', { class: 'card pad' }, h('h2', null, 'Instellingen'), form),
      h('section', { class: 'card pad bd-preview' }, h('h2', null, 'Voorbeeld'), stage, sizeEl)),
    h('section', { class: 'card pad' }, h('h2', null, 'Printen'), printEl),
    bar);
}
