// Tab Programma van een registratie-event: sessies (workshop, lezing, rondleiding) waaruit gasten kiezen.
// Sessies met dezelfde ronde sluiten elkaar uit; per sessie zie je de bezetting en wie hem heeft gekozen.
import { rpc, ApiError } from './api.js';
import { h, icon, toast, guard, field, toggle, setError, badge, notice, empty, spinner, openModal, confirmDialog, num, intOrNull, fmtDate, fmtShort, toLocalInput, fromLocalInput, csvDownload } from './ui.js';
import { S } from './store.js';

const ERR = {
  name_required: 'Geef de sessie een titel.',
  bad_date: 'Het begin of het einde klopt niet. Kies de datum en tijd opnieuw.',
  too_many: 'Een event heeft maximaal 100 sessies. Verwijder er eerst een.',
  not_registration: 'Een programma kan alleen bij een event waar gasten zich aanmelden.',
  forbidden: 'Deze sessie bestaat niet meer. De lijst is ververst.',
};
// Een foutcode van de server vertalen naar een zin die bij dit scherm past.
function explainHere(ex) {
  if (!ex || ex.code === 'session') return ex;
  const c = String(ex.code || '');
  for (const k of Object.keys(ERR)) if (c.includes(k)) return new ApiError(k, ERR[k]);
  return ex;
}
const clock = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }); };
const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return !isNaN(x) && !isNaN(y) && x.toDateString() === y.toDateString(); };
// "13:30 tot 14:15 uur"; op een andere dag dan het event staat de datum erbij.
export function sessionWhen(s, e) {
  if (!s.starts_at) return '';
  const start = e && e.starts_at && sameDay(s.starts_at, e.starts_at) ? clock(s.starts_at) : fmtShort(s.starts_at);
  if (!s.ends_at) return `${start} uur`;
  return `${start} tot ${sameDay(s.starts_at, s.ends_at) ? clock(s.ends_at) : fmtShort(s.ends_at)} uur`;
}
const people = (n, one = 'gast', many = 'gasten') => `${num(n)} ${Number(n) === 1 ? one : many}`;
const taken = (s) => Number(s.taken) || 0;

// ---------- één sessie toevoegen of bewerken ----------
function sessionModal(ctx, s) {
  const { e } = ctx;
  const isNew = !s;
  // Een nieuwe sessie begint op de dag en het uur van het event en duurt een uur.
  const startDefault = e.starts_at || null;
  const endDefault = startDefault ? new Date(new Date(startDefault).getTime() + 36e5).toISOString() : null;
  s = s || { title: '', description: '', speaker: '', location: '', round: '', starts_at: startDefault, ends_at: endDefault, capacity: null, active: true, taken: 0 };
  const rounds = [...new Set(ctx.sessions().map((x) => String(x.round || '').trim()).filter(Boolean))];
  const title = h('input', { type: 'text', maxlength: '120', value: s.title || '', placeholder: 'Bijvoorbeeld: Workshop houtbouw' });
  const desc = h('textarea', { rows: '3', maxlength: '1000', value: s.description || '', placeholder: 'Waar gaat de sessie over en voor wie is hij bedoeld.' });
  const speaker = h('input', { type: 'text', maxlength: '160', value: s.speaker || '', placeholder: 'Naam, eventueel met functie of bedrijf' });
  const loc = h('input', { type: 'text', maxlength: '120', value: s.location || '', placeholder: 'Bijvoorbeeld: Zaal 2' });
  const listId = 'pr-rounds';
  const round = h('input', { type: 'text', maxlength: '60', value: s.round || '', placeholder: 'Bijvoorbeeld: Ronde 1', list: listId, autocomplete: 'off' });
  const roundList = h('datalist', { id: listId }, rounds.map((r) => h('option', { value: r })));
  const st = h('input', { type: 'datetime-local', value: toLocalInput(s.starts_at) });
  const en = h('input', { type: 'datetime-local', value: toLocalInput(s.ends_at) });
  // Schuift het begin, dan schuift het einde mee zolang je dat zelf nog niet hebt aangepast.
  let endTouched = !isNew;
  en.addEventListener('input', () => { endTouched = true; });
  st.addEventListener('input', () => { if (endTouched || !st.value) return; const d = new Date(st.value); if (!isNaN(d)) en.value = toLocalInput(new Date(d.getTime() + 36e5).toISOString()); });
  const cap = h('input', { type: 'text', inputmode: 'numeric', value: s.capacity == null ? '' : String(s.capacity), placeholder: 'Onbeperkt' });
  const active = toggle('Aan', s.active !== false, null, 'Een sessie die uit staat, zien gasten niet en kunnen ze niet kiezen. Wie hem al koos, houdt zijn keuze.');
  const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'pr-form' }, isNew ? 'Sessie toevoegen' : 'Opslaan');
  const form = h('form', { id: 'pr-form', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const t = title.value.trim(), c = intOrNull(cap.value), a = fromLocalInput(st.value), b = fromLocalInput(en.value);
    const errs = [
      [title, t ? '' : 'Geef de sessie een titel.'],
      [en, a && b && new Date(b) <= new Date(a) ? 'Het einde ligt voor het begin.' : !a && b ? 'Vul ook het begin in.' : ''],
      [cap, Number.isNaN(c) || c === 0 ? 'Vul een heel getal in vanaf 1, of laat het veld leeg voor onbeperkt.' : c != null && c > 100000 ? 'Dit aantal is te groot.' : ''],
    ];
    let bad = null;
    for (const [el, msg] of errs) { setError(el, msg); if (msg && !bad) bad = el; }
    if (bad) { bad.focus(); return; }
    const fields = { title: t, description: desc.value.trim(), speaker: speaker.value.trim(), location: loc.value.trim(), round: round.value.trim(), starts_at: a, ends_at: b, capacity: c, active: active.input.checked };
    const ok = await guard(save, async () => {
      try { await rpc('entree_session_save', isNew ? { action: 'create', event_id: e.id, ...fields } : { action: 'update', id: s.id, ...fields }); }
      catch (ex) { throw explainHere(ex); }
      return true;
    });
    if (ok) { m.close(); toast(isNew ? 'Sessie toegevoegd.' : 'Sessie opgeslagen.'); ctx.reload(); }
  } },
    field('Titel', title),
    field('Omschrijving', desc, { optional: true }),
    h('div', { class: 'grid2' }, field('Spreker', speaker, { optional: true }), field('Zaal of locatie', loc, { optional: true })),
    field('Ronde', round, { optional: true, hint: 'Sessies met dezelfde ronde lopen tegelijk: een gast kiest per ronde één sessie. Laat je dit leeg, dan kan een gast deze sessie altijd erbij kiezen.', wrap: (c) => h('div', null, c, roundList) }),
    h('div', { class: 'grid2' }, field('Begin', st, { optional: true }), field('Einde', en, { optional: true })),
    field('Maximum aantal gasten', cap, { hint: !isNew && taken(s) ? `Leeg is onbeperkt. Nu hebben ${people(taken(s))} deze sessie gekozen. Een lager maximum haalt niemand eruit.` : 'Leeg is onbeperkt. Is de sessie vol, dan kan een gast hem niet meer kiezen.' }),
    h('div', { class: 'switches' }, active));
  const m = openModal({ title: isNew ? 'Nieuwe sessie' : 'Sessie bewerken', side: true, body: form, footer: [h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuleren'), save] });
}

// ---------- deelnemers van één sessie ----------
const PRINT_CSS = `
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; font-size: 11pt; margin: 0; }
  header { border-bottom: 2px solid #111; padding-bottom: 8pt; margin-bottom: 12pt; }
  .kicker { font-size: 9pt; letter-spacing: .08em; text-transform: uppercase; color: #444; margin: 0 0 3pt; }
  h1 { font-size: 20pt; margin: 0 0 4pt; }
  .meta { margin: 0; color: #333; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 8.5pt; letter-spacing: .06em; text-transform: uppercase; border-bottom: 1px solid #111; padding: 5pt 6pt; }
  td { border-bottom: 1px solid #bbb; padding: 7pt 6pt; vertical-align: middle; }
  tr { break-inside: avoid; }
  thead { display: table-header-group; }
  .n { width: 22pt; color: #555; text-align: right; }
  .box { width: 52pt; text-align: center; }
  .box span { display: inline-block; width: 11pt; height: 11pt; border: 1px solid #111; }
  .in { width: 62pt; }
  footer { margin-top: 10pt; font-size: 9pt; color: #555; }
  .none { padding: 14pt 0; }
`;
// De presentielijst staat in een verborgen iframe en wordt met losse elementen opgebouwd: namen komen er altijd als tekst in.
function printList(e, s, guests) {
  const frame = h('iframe', { class: 'print-frame', title: 'Presentielijst', 'aria-hidden': 'true', tabindex: '-1' });
  document.body.append(frame);
  const doc = frame.contentDocument, win = frame.contentWindow;
  if (!doc || !win) { frame.remove(); toast('Afdrukken lukte niet in deze browser. Exporteer de lijst als CSV.', 'err'); return; }
  doc.open(); doc.write('<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Presentielijst</title></head><body></body></html>'); doc.close();
  const el = (tag, text, cls) => { const x = doc.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const style = el('style', PRINT_CSS); doc.head.append(style);
  doc.title = `Presentielijst ${s.title || ''}`.trim();
  const head = el('header');
  head.append(el('p', `Presentielijst · ${e.name || ''}`, 'kicker'), el('h1', s.title || 'Sessie'));
  const meta = [s.starts_at ? (sameDay(s.starts_at, e.starts_at) ? `${fmtDate(s.starts_at, false)}, ${sessionWhen(s, e)}` : sessionWhen(s, null)) : '', s.location, s.speaker].filter(Boolean).join(' · ');
  if (meta) head.append(el('p', meta, 'meta'));
  doc.body.append(head);
  if (!guests.length) doc.body.append(el('p', 'Nog niemand heeft deze sessie gekozen.', 'none'));
  else {
    const table = el('table'), thead = el('thead'), hr = el('tr'), tbody = el('tbody');
    [['', 'n'], ['Naam'], ['Bedrijf'], ['Functie'], ['Ingecheckt', 'in'], ['Aanwezig', 'box']].forEach(([t, c]) => hr.append(el('th', t, c)));
    thead.append(hr);
    guests.forEach((g, i) => {
      const tr = el('tr'), box = el('td', null, 'box');
      box.append(el('span'));
      tr.append(el('td', String(i + 1), 'n'), el('td', g.name || ''), el('td', g.company || ''), el('td', g.job_title || ''), el('td', g.checked_in ? 'Ja' : '', 'in'), box);
      tbody.append(tr);
    });
    table.append(thead, tbody); doc.body.append(table);
  }
  const inside = guests.filter((g) => g.checked_in).length;
  doc.body.append(el('footer', `${people(guests.length, 'deelnemer', 'deelnemers')}${s.capacity != null ? ` van maximaal ${num(s.capacity)}` : ''}, waarvan ${num(inside)} ingecheckt bij het event. Afgedrukt op ${fmtDate(new Date().toISOString())}.`));
  let gone = false;
  const done = () => { if (gone) return; gone = true; setTimeout(() => frame.remove(), 300); };
  win.addEventListener('afterprint', done);
  setTimeout(done, 120000);
  setTimeout(() => { try { win.focus(); win.print(); } catch { done(); toast('Afdrukken lukte niet in deze browser. Exporteer de lijst als CSV.', 'err'); } }, 60);
}

function guestsModal(ctx, first) {
  const { e } = ctx;
  let s = first, guests = null;
  const body = h('div', { class: 'pr-guests' }, spinner('Deelnemers laden'));
  const csv = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => {
    csvDownload(`sessie-${String(s.title || 'deelnemers').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'deelnemers'}-${new Date().toISOString().slice(0, 10)}.csv`,
      [['Naam', 'E-mail', 'Bedrijf', 'Functie', 'Ingecheckt'], ...guests.map((g) => [g.name, g.email, g.company, g.job_title, g.checked_in ? 'Ja' : 'Nee'])]);
    toast(`${people(guests.length, 'deelnemer', 'deelnemers')} geëxporteerd.`);
  } }, icon('download', 16), 'Exporteer CSV');
  const print = h('button', { class: 'btn btn-primary', type: 'button', disabled: true, onclick: () => printList(e, s, guests) }, icon('print', 16), 'Presentielijst afdrukken');
  const m = openModal({ title: 'Deelnemers', wide: true, body, footer: [h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Sluiten'), csv, print] });
  m.panel.classList.add('modal-xwide');
  const draw = () => {
    const inside = guests.filter((g) => g.checked_in).length;
    const meta = [sessionWhen(s, e), s.location, s.speaker].filter(Boolean).join(' · ');
    body.replaceChildren(...[
      h('div', { class: 'pr-guests-head' },
        h('div', null, h('p', { class: 'guest-name' }, s.title || 'Sessie'), meta ? h('p', { class: 'muted' }, meta) : null),
        h('p', { class: 'g-count' }, h('strong', null, s.capacity != null ? `${num(guests.length)} van ${num(s.capacity)}` : people(guests.length, 'deelnemer', 'deelnemers')), h('span', null, guests.length ? `${num(inside)} ingecheckt bij het event` : 'Nog geen keuzes'))),
      guests.length
        ? h('div', { class: 'table-wrap pr-table' }, h('table', { class: 'dtable' },
          h('thead', null, h('tr', null, h('th', null, 'Naam'), h('th', null, 'Bedrijf'), h('th', null, 'Functie'), h('th', null, 'Ingecheckt'))),
          h('tbody', null, guests.map((g) => h('tr', null,
            h('td', { class: 'strong', 'data-label': 'Naam' }, g.name || 'Geen naam'),
            h('td', { 'data-label': 'Bedrijf' }, g.company || ''),
            h('td', { 'data-label': 'Functie' }, g.job_title || ''),
            h('td', { 'data-label': 'Ingecheckt' }, g.checked_in ? badge('Ingecheckt', 'green') : badge('Nog niet', 'grey')))))))
        : notice('info', 'Nog niemand heeft deze sessie gekozen. Gasten kiezen bij het aanmelden en kunnen hun keuze wijzigen tot de start van je event.'),
      guests.length ? h('p', { class: 'hint' }, 'Testaanmeldingen en geannuleerde aanmeldingen staan niet op deze lijst.') : null].filter(Boolean));
    csv.disabled = !guests.length; print.disabled = false;
  };
  rpc('entree_session_guests', { session_id: first.id }).then((r) => {
    s = (r && r.session) || first; guests = (r && r.guests) || [];
    if (body.isConnected) draw();
  }).catch((ex) => {
    if (ex.code === 'session' || !body.isConnected) return;
    body.replaceChildren(notice('warn', explainHere(ex).message));
  });
}

// ---------- het tabblad ----------
export function tabProgram() {
  const e = S.ev.event;
  let sessions = null;
  const listEl = h('div', { class: 'pr-list', 'aria-live': 'polite' }, spinner('Programma laden'));
  const ctx = { e, sessions: () => sessions || [], reload: load };
  const addBtn = (primary = true) => h('button', { class: 'btn' + (primary ? ' btn-primary' : ''), type: 'button', onclick: () => sessionModal(ctx, null) }, icon('plus', 17), 'Nieuwe sessie');

  function occupancy(s) {
    const n = taken(s);
    if (s.capacity == null) return h('div', { class: 'pr-occ' }, h('span', null, n === 1 ? '1 aanmelding' : `${num(n)} aanmeldingen`), h('small', null, 'Onbeperkt'));
    const pct = s.capacity > 0 ? Math.min(100, (n / s.capacity) * 100) : 100, full = n >= s.capacity;
    return h('div', { class: 'pr-occ' }, h('span', null, `${num(n)} van ${num(s.capacity)}`, full ? badge('Vol', 'amber') : null),
      h('div', { class: 'progress', role: 'img', 'aria-label': `${num(n)} van ${num(s.capacity)} plekken bezet` }, h('span', { class: full ? 'is-full' : '', style: { width: pct + '%' } })));
  }
  function row(s) {
    const sw = toggle('', s.active !== false, async (on) => {
      sw.input.disabled = true;
      try { await rpc('entree_session_save', { action: 'update', id: s.id, active: on }); toast(on ? `${s.title} staat aan.` : `${s.title} staat uit.`); await load(); }
      catch (ex) { sw.input.checked = !on; sw.input.disabled = false; if (ex.code !== 'session') toast(explainHere(ex).message, 'err'); }
    });
    sw.input.setAttribute('aria-label', `${s.title} aan`);
    const del = h('button', { class: 'icon-btn icon-danger', type: 'button', 'aria-label': `${s.title} verwijderen`, title: 'Verwijderen', onclick: async () => {
      const n = taken(s);
      const yes = await confirmDialog({ title: `${s.title} verwijderen`, danger: true, confirmLabel: 'Verwijderen',
        text: n ? [`${n === 1 ? '1 gast heeft' : `${num(n)} gasten hebben`} deze sessie gekozen. Verwijder je hem, dan vervalt die keuze. De gasten blijven aangemeld voor je event.`, 'Zij krijgen hierover niet vanzelf bericht. Wil je de keuzes bewaren, zet de sessie dan uit.']
          : 'Nog niemand heeft deze sessie gekozen. Hij verdwijnt uit het programma.' });
      if (!yes) return;
      const ok = await guard(del, async () => { try { await rpc('entree_session_save', { action: 'delete', id: s.id }); } catch (ex) { throw explainHere(ex); } return true; });
      if (ok) toast('Sessie verwijderd.');
      await load();
    } }, icon('trash', 17));
    const meta = [sessionWhen(s, e) || 'Nog geen tijd', s.location, s.speaker].filter(Boolean);
    return h('li', { class: 'prow' + (s.active === false ? ' is-off' : '') },
      h('div', { class: 'prow-main' },
        h('div', { class: 'trow-name' }, h('strong', null, s.title || 'Zonder titel'), s.active === false ? badge('Uit', 'grey') : null),
        h('p', { class: 'prow-meta' }, meta.map((t, i) => [i ? ' · ' : null, i === 0 ? h('span', { class: 'prow-time' }, t) : t])),
        s.description ? h('p', { class: 'trow-desc' }, s.description) : null),
      occupancy(s),
      h('div', { class: 'trow-actions' }, sw,
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => guestsModal(ctx, s) }, icon('users', 15), 'Deelnemers bekijken'),
        h('button', { class: 'btn btn-sm', type: 'button', onclick: () => sessionModal(ctx, s) }, icon('edit', 15), 'Bewerken'), del));
  }
  function draw() {
    if (!sessions.length) {
      listEl.replaceChildren(h('div', { class: 'card' }, empty('clock', 'Nog geen programma',
        'Zet hier de onderdelen neer waaruit je gasten kiezen, zoals een workshop, lezing of rondleiding. Per sessie zie je wie komt en kun je een maximum instellen. Zonder sessies verandert er niets aan je aanmeldformulier.', addBtn())));
      return;
    }
    // Groepen op volgorde van begintijd: elke ronde is een groep, sessies zonder ronde staan los ertussen.
    const groups = [];
    for (const s of sessions) {
      const r = String(s.round || '').trim();
      let g = r ? groups.find((x) => x.round === r) : groups[groups.length - 1];
      if (!g || (!r && g.round)) { g = { round: r, items: [] }; groups.push(g); }
      g.items.push(s);
    }
    const hasRounds = groups.some((g) => g.round);
    const on = sessions.filter((s) => s.active !== false).length;
    listEl.replaceChildren(
      h('p', { class: 'muted pr-sum' }, `${on === 1 ? '1 sessie staat' : `${num(on)} sessies staan`} aan${sessions.length > on ? `, ${num(sessions.length - on)} uit` : ''}. Samen ${num(sessions.reduce((a, s) => a + taken(s), 0))} keuzes van gasten.`),
      ...groups.map((g) => h('section', { class: 'pr-group' },
        hasRounds ? h('div', { class: 'pr-group-head' }, h('h3', null, g.round || 'Vrij te kiezen'),
          h('span', { class: 'muted' }, g.round ? (g.items.length > 1 ? 'Een gast kiest één van deze sessies' : 'Enige sessie in deze ronde') : 'Kan een gast naast zijn rondes kiezen')) : null,
        h('ul', { class: 'card list' }, g.items.map(row)))));
  }
  async function load() {
    try { const r = await rpc('entree_sessions', { event_id: e.id }); sessions = (r && r.sessions) || []; }
    catch (ex) {
      if (ex.code === 'session' || !listEl.isConnected) return;
      listEl.replaceChildren(h('div', { class: 'card pad' }, notice('warn', ex.message), h('div', { class: 'form-actions start' }, h('button', { class: 'btn', type: 'button', onclick: () => { listEl.replaceChildren(spinner('Programma laden')); load(); } }, 'Opnieuw proberen'))));
      return;
    }
    if (listEl.isConnected) draw();
  }
  load();
  return h('div', { class: 'stack' },
    h('div', { class: 'tab-head' }, h('div', null, h('h2', null, 'Programma'),
      h('p', { class: 'muted' }, 'De sessies waaruit je gasten kiezen. Gasten kiezen bij het aanmelden en kunnen hun keuze wijzigen tot de start van je event. De gekozen sessies staan in de bevestigingsmail.')), addBtn()),
    listEl);
}
