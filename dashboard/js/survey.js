// Tab Enquête van een registratie-event, in drie delen: de vragen (met een live voorbeeld), versturen na afloop
// en de resultaten. De balken zijn gewone HTML en CSS met de kleurrollen van het ontwerpsysteem.
import { rpc, fn, ApiError } from './api.js';
import { h, icon, toast, guard, field, toggle, setError, notice, empty, spinner, confirmDialog, num, fmtDate, csvDownload } from './ui.js';
import { S } from './store.js';
import { segControl, segField } from './reg.js';

const MAX_Q = 12, MAX_OPT = 10;
const TYPES = [['rating', 'Sterren, 1 tot 5'], ['nps', 'Aanbevelingsscore, 0 tot 10'], ['choice', 'Keuze uit opties'], ['text', 'Open antwoord']];
const TYPE_KEYS = TYPES.map((t) => t[0]);
const NPS_LABEL = 'Hoe waarschijnlijk is het dat je dit event aanbeveelt aan een collega?';
const SEND_ERR = {
  survey_off: 'De enquête staat uit. Zet hem aan bij Vragen en sla op.',
  no_recipients: 'Er is niemand om de enquête naar te sturen. In deze groep zit niemand, of iedereen heeft hem al ingevuld.',
  rate_limited: 'Je hebt de enquête net al verstuurd. Probeer het later opnieuw.',
  mail_unavailable: 'Mailen lukt op dit moment niet. Probeer het later opnieuw.',
};
const SAVE_ERR = {
  has_responses: 'Er zijn al reacties binnen. Een vraag verwijderen of van soort wisselen kan daarom niet meer. De tekst aanpassen, vragen toevoegen en de enquête aan of uit zetten kan wel.',
  not_registration: 'Een enquête kan alleen bij een event waar gasten zich aanmelden.',
};
function explainHere(ex, map) {
  if (!ex || ex.code === 'session') return ex;
  const c = String(ex.code || '');
  for (const k of Object.keys(map)) if (c.includes(k)) return new ApiError(k, map[k]);
  return ex;
}
const newKey = () => 'v' + Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x');
const cleanSurvey = (s) => {
  const x = s && typeof s === 'object' ? s : {};
  return { enabled: x.enabled === true, anonymous: x.anonymous === true, intro: String(x.intro || ''),
    questions: (Array.isArray(x.questions) ? x.questions : []).map((q) => ({ key: String(q.key || newKey()), label: String(q.label || ''), type: TYPE_KEYS.includes(q.type) ? q.type : 'text', options: Array.isArray(q.options) ? q.options.map(String) : [], required: q.required === true })) };
};
const copy = (v) => JSON.parse(JSON.stringify(v));
const dec1 = (n) => Number(n).toLocaleString('nl-NL', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const pctOf = (n, total) => (total > 0 ? Math.round((n / total) * 100) : 0);
const people = (n, one = 'gast', many = 'gasten') => `${num(n)} ${Number(n) === 1 ? one : many}`;
const stamp = (iso) => { if (!iso) return ''; const dt = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return isNaN(dt) ? '' : `${p(dt.getDate())}-${p(dt.getMonth() + 1)}-${dt.getFullYear()} ${p(dt.getHours())}:${p(dt.getMinutes())}`; };

// Onopgeslagen wijzigingen en het open onderdeel per event: die overleven het opnieuw tekenen van het scherm.
const drafts = new Map();
const parts = new Map();

// ---------- bouwstenen voor de resultaten ----------
// Eén liggende balk met het getal erachter. `tone` kleurt de balk: accent, warm of neutraal.
function barRow(label, n, total, tone = '') {
  const pct = pctOf(n, total);
  return h('li', { class: 'sv-bar' + (tone ? ' is-' + tone : ''), title: `${label}: ${num(n)} (${pct}%)` },
    h('span', { class: 'sv-bar-label' }, label),
    h('span', { class: 'sv-bar-track', 'aria-hidden': 'true' }, h('span', { class: 'sv-bar-fill', style: { width: (total > 0 ? (n / total) * 100 : 0) + '%' } })),
    h('span', { class: 'sv-bar-val' }, h('strong', null, num(n)), h('span', null, `${pct}%`)));
}
function stars(avg) {
  const pct = Math.max(0, Math.min(100, (Number(avg) / 5) * 100));
  return h('span', { class: 'sv-stars', role: 'img', 'aria-label': `${dec1(avg)} van 5 sterren` }, h('span', { class: 'sv-stars-off', 'aria-hidden': 'true' }, '★★★★★'), h('span', { class: 'sv-stars-on', 'aria-hidden': 'true', style: { width: pct + '%' } }, '★★★★★'));
}
const distOf = (r) => { const d = r && r.distribution && typeof r.distribution === 'object' ? r.distribution : {}; const out = {}; for (const k of Object.keys(d)) out[k] = Number(d[k]) || 0; return out; };
const answersText = (n) => (n === 1 ? '1 antwoord' : `${num(n)} antwoorden`);

function ratingResult(r) {
  const d = distOf(r), total = [1, 2, 3, 4, 5].reduce((a, k) => a + (d[k] || 0), 0);
  const avg = r.average != null ? Number(r.average) : total ? [1, 2, 3, 4, 5].reduce((a, k) => a + k * (d[k] || 0), 0) / total : 0;
  return h('div', { class: 'sv-res-body sv-split' },
    h('div', { class: 'sv-hero' }, h('span', { class: 'sv-hero-n' }, dec1(avg)), stars(avg), h('span', { class: 'sv-hero-sub' }, `Gemiddeld, van 5 sterren`)),
    h('ul', { class: 'sv-bars' }, [5, 4, 3, 2, 1].map((k) => barRow(k === 1 ? '1 ster' : `${k} sterren`, d[k] || 0, total))));
}
function npsResult(r) {
  const d = distOf(r), vals = Array.from({ length: 11 }, (_, i) => d[i] || 0), total = vals.reduce((a, b) => a + b, 0);
  const sum = (a, b) => vals.slice(a, b + 1).reduce((x, y) => x + y, 0);
  const det = sum(0, 6), pas = sum(7, 8), pro = sum(9, 10);
  const score = r.nps_score != null ? Number(r.nps_score) : total ? Math.round((100 * (pro - det)) / total) : 0;
  const avg = r.average != null ? Number(r.average) : total ? vals.reduce((a, n, i) => a + n * i, 0) / total : 0;
  const max = Math.max(1, ...vals);
  const tone = (i) => (i <= 6 ? 'warm' : i <= 8 ? 'neutral' : '');
  const groups = [['Criticasters', '0 tot 6', det, 'warm'], ['Passief', '7 en 8', pas, 'neutral'], ['Promotors', '9 en 10', pro, '']];
  return h('div', { class: 'sv-res-body' },
    h('div', { class: 'sv-split' },
      h('div', { class: 'sv-hero' }, h('span', { class: 'sv-hero-n' }, (score > 0 ? '+' : score < 0 ? '−' : '') + num(Math.abs(score))), h('span', { class: 'sv-hero-sub' }, 'NPS, van −100 tot +100'), h('span', { class: 'sv-hero-sub' }, `Gemiddeld cijfer ${dec1(avg)}`)),
      h('div', { class: 'sv-nps-groups' },
        h('div', { class: 'sv-stack', 'aria-hidden': 'true' }, groups.filter((g) => g[2] > 0).map(([, , n, t]) => h('span', { class: 'sv-stack-seg' + (t ? ' is-' + t : ''), style: { 'flex-grow': String(n) } }))),
        h('ul', { class: 'sv-legend' }, groups.map(([name, range, n, t]) => h('li', null, h('span', { class: 'sv-swatch' + (t ? ' is-' + t : ''), 'aria-hidden': 'true' }), h('span', { class: 'sv-legend-name' }, name, h('small', null, ` ${range}`)), h('span', { class: 'sv-bar-val' }, h('strong', null, num(n)), h('span', null, `${pctOf(n, total)}%`))))))),
    h('div', { class: 'sv-cols-wrap' },
      h('p', { class: 'sv-cap' }, 'Verdeling van de cijfers'),
      h('ol', { class: 'sv-cols' }, vals.map((n, i) => h('li', { class: 'sv-col' + (tone(i) ? ' is-' + tone(i) : ''), title: `Cijfer ${i}: ${num(n)} (${pctOf(n, total)}%)`, 'aria-label': `Cijfer ${i}: ${num(n)}` },
        h('span', { class: 'sv-col-n', 'aria-hidden': 'true' }, num(n)),
        h('span', { class: 'sv-col-bar', 'aria-hidden': 'true' }, h('span', { class: n ? '' : 'is-zero', style: { height: n ? Math.max(4, (n / max) * 100) + '%' : '2px' } })),
        h('span', { class: 'sv-col-k', 'aria-hidden': 'true' }, String(i)))))),
    h('p', { class: 'hint' }, 'De NPS is het percentage promotors min het percentage criticasters.'));
}
function choiceResult(r, q) {
  const d = distOf(r), opts = ((q && q.options) || []).slice();
  Object.keys(d).forEach((k) => { if (!opts.includes(k)) opts.push(k); });   // een optie die later is weggehaald, telt nog mee
  const total = opts.reduce((a, k) => a + (d[k] || 0), 0);
  return h('div', { class: 'sv-res-body' }, h('ul', { class: 'sv-bars is-wide' }, opts.map((k) => barRow(k, d[k] || 0, total))));
}
function textResult(r) {
  const texts = Array.isArray(r.texts) ? r.texts.filter((t) => String(t || '').trim()) : [];
  const FIRST = 8;
  const list = h('ul', { class: 'sv-texts' }, texts.slice(0, FIRST).map((t) => h('li', null, String(t))));
  const more = texts.length > FIRST ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => { list.append(...texts.slice(FIRST).map((t) => h('li', null, String(t)))); more.remove(); } }, `Toon alle ${num(texts.length)} antwoorden`) : null;
  return h('div', { class: 'sv-res-body' }, list, more);
}

// ---------- het voorbeeld van de vragen ----------
function previewOf(draft) {
  const qs = draft.questions.filter((q) => q.label.trim());
  const one = (q, i) => {
    let input;
    if (q.type === 'rating') input = h('div', { class: 'sv-pv-stars', 'aria-hidden': 'true' }, [1, 2, 3, 4, 5].map(() => h('span', null, '★')));
    else if (q.type === 'nps') input = h('div', null, h('div', { class: 'sv-pv-nps', 'aria-hidden': 'true' }, Array.from({ length: 11 }, (_, n) => h('span', null, String(n)))), h('div', { class: 'sv-pv-ends' }, h('span', null, 'Zeer onwaarschijnlijk'), h('span', null, 'Zeer waarschijnlijk')));
    else if (q.type === 'choice') input = h('div', { class: 'sv-pv-opts' }, (q.options.length ? q.options : ['Eerste optie', 'Tweede optie']).map((o) => h('span', { class: 'sv-pv-opt' }, h('span', { class: 'sv-pv-radio', 'aria-hidden': 'true' }), o)));
    else input = h('div', { class: 'sv-pv-text', 'aria-hidden': 'true' });
    return h('div', { class: 'sv-pv-q' }, h('p', { class: 'sv-pv-label' }, `${i + 1}. ${q.label.trim()}`, q.required ? h('span', { class: 'sv-pv-req' }, ' verplicht') : null), input);
  };
  return h('div', { class: 'sv-pv' },
    draft.intro.trim() ? h('p', { class: 'sv-pv-intro' }, draft.intro.trim()) : null,
    draft.anonymous ? h('p', { class: 'sv-pv-anon' }, icon('lock', 14), 'Je antwoorden worden anoniem opgeslagen.') : null,
    qs.length ? qs.map(one) : h('p', { class: 'muted' }, 'Voeg een vraag toe om het voorbeeld te zien.'),
    qs.length ? h('div', { class: 'sv-pv-send', 'aria-hidden': 'true' }, 'Versturen') : null);
}

// ---------- het tabblad ----------
export function tabSurvey() {
  const e = S.ev.event;
  let data = null, server = null, draft = null, counts = null;
  let part = parts.get(e.id) || 'vragen';
  const bodyEl = h('div', { class: 'sv-body' }, spinner('Enquête laden'));
  const subEl = h('div', { class: 'sv-sub' });
  const dirty = () => !!(draft && server && JSON.stringify(draft) !== JSON.stringify(server));
  const locked = (q) => !!(data && Number(data.responses) > 0 && server.questions.some((x) => x.key === q.key));

  function drawSub() {
    const n = data ? Number(data.responses) || 0 : 0;
    subEl.replaceChildren(segControl('Onderdeel van de enquête', [['vragen', 'Vragen'], ['versturen', 'Versturen'], ['resultaten', n ? `Resultaten (${num(n)})` : 'Resultaten']], part, (k) => { part = k; parts.set(e.id, k); draw(); }));
  }
  const goto = (k) => { part = k; parts.set(e.id, k); drawSub(); draw(); };

  // ----- deel 1: vragen -----
  function drawQuestions() {
    const state = h('span', { class: 'savebar-state' });
    const save = h('button', { class: 'btn btn-primary', type: 'button' }, 'Opslaan');
    const reset = h('button', { class: 'btn', type: 'button' }, 'Terugzetten');
    const add = h('button', { class: 'btn', type: 'button' }, icon('plus', 17), 'Vraag toevoegen');
    const bar = h('div', { class: 'savebar' }, state, h('div', { class: 'row' }, reset, save));
    const listEl = h('div', { class: 'qlist' });
    const pvEl = h('div');
    const warnEl = h('div', { class: 'g-warn' });
    const hasResp = Number(data.responses) > 0;
    const sync = () => {
      const dty = dirty();
      if (dty) drafts.set(e.id, draft); else drafts.delete(e.id);
      state.textContent = dty ? 'Je hebt onopgeslagen wijzigingen' : 'Alles is opgeslagen';
      bar.classList.toggle('is-dirty', dty);
      save.disabled = !dty; reset.disabled = !dty;
      add.disabled = draft.questions.length >= MAX_Q;
      addHint.textContent = draft.questions.length >= MAX_Q ? `Je hebt het maximum van ${MAX_Q} vragen bereikt.` : `${draft.questions.length} van ${MAX_Q} vragen.`;
      pvEl.replaceChildren(previewOf(draft));
    };
    const addHint = h('span', { class: 'muted sv-add-hint' });
    const enabled = toggle('Enquête aan', draft.enabled, (on) => { draft.enabled = on; sync(); }, 'Staat hij uit, dan kun je niet versturen en werkt de link in een eerder verstuurde mail niet.');
    const anonymous = toggle('Anoniem', draft.anonymous, (on) => { draft.anonymous = on; sync(); },
      'Bij anoniem slaan we de antwoorden op zonder koppeling aan de gast. Je ziet dan niet wie wat heeft ingevuld en ook niet wie de enquête nog niet heeft ingevuld. We houden alleen bij dat een gast heeft ingevuld, zodat hij dat één keer kan doen en geen tweede mail krijgt.'
      + (hasResp ? ' Wissel je dit nu, dan geldt het alleen voor nieuwe reacties.' : ''));
    const intro = h('textarea', { rows: '3', maxlength: '600', value: draft.intro, placeholder: 'Bijvoorbeeld: Bedankt dat je erbij was. Met je antwoorden maken we de volgende editie beter.', oninput: () => { draft.intro = intro.value; tick(); sync(); } });
    const count = h('span', { class: 'char-count', 'aria-hidden': 'true' });
    const tick = () => { count.textContent = `${intro.value.length} / 600`; };
    tick();
    const drawList = () => {
      listEl.replaceChildren(...(draft.questions.length ? draft.questions.map((q, i) => {
        const lock = locked(q);
        const label = h('input', { type: 'text', maxlength: '200', value: q.label, placeholder: q.type === 'nps' ? NPS_LABEL : 'Bijvoorbeeld: Wat vond je van de locatie?', oninput: () => { q.label = label.value; sync(); } });
        const type = h('select', { disabled: lock, onchange: () => { q.type = type.value; if (q.type === 'nps' && !q.label.trim()) q.label = NPS_LABEL; drawList(); sync(); } }, TYPES.map(([k, l]) => h('option', { value: k, selected: q.type === k }, l)));
        const opts = h('textarea', { rows: '4', value: q.options.join('\n'), placeholder: 'Eén optie per regel', oninput: () => { q.options = opts.value.split('\n').map((x) => x.trim().slice(0, 80)).filter(Boolean).slice(0, MAX_OPT); sync(); } });
        const req = toggle('Verplicht', q.required, (on) => { q.required = on; sync(); });
        const mv = (dir) => { const j = i + dir; [draft.questions[i], draft.questions[j]] = [draft.questions[j], draft.questions[i]]; drawList(); sync(); };
        return h('div', { class: 'card pad qcard' },
          h('div', { class: 'qcard-head' }, h('span', { class: 'qcard-n' }, `Vraag ${i + 1}`),
            h('div', { class: 'row' },
              h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Vraag ${i + 1} omhoog`, disabled: i === 0, onclick: () => mv(-1) }, icon('up', 17)),
              h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Vraag ${i + 1} omlaag`, disabled: i === draft.questions.length - 1, onclick: () => mv(1) }, icon('down', 17)),
              h('button', { class: 'icon-btn icon-danger', type: 'button', 'aria-label': `Vraag ${i + 1} verwijderen`, disabled: lock, title: lock ? 'Op deze vraag zijn al antwoorden binnen' : 'Verwijderen', onclick: () => { draft.questions.splice(i, 1); drawList(); sync(); } }, icon('trash', 17)))),
          h('div', { class: 'grid2 sv-qgrid' }, field('Vraag', label), field('Soort antwoord', type, { hint: lock ? 'Er zijn al antwoorden: het soort staat vast.' : null })),
          q.type === 'choice' ? field('Opties', opts, { hint: `De gast kiest er één. Maximaal ${MAX_OPT} opties, elk op een eigen regel.` + (lock ? ' Een optie die je weghaalt, blijft in de resultaten staan.' : '') }) : null,
          req);
      }) : [h('div', { class: 'card' }, empty('help', 'Nog geen vragen', 'Voeg een vraag toe. Een waardering in sterren en een open vraag is vaak al genoeg.'))]));
    };
    add.onclick = () => { if (draft.questions.length >= MAX_Q) return; draft.questions.push({ key: newKey(), label: '', type: 'rating', options: [], required: false }); drawList(); sync(); const inputs = listEl.querySelectorAll('.qcard input[type=text]'); if (inputs.length) inputs[inputs.length - 1].focus(); };
    reset.onclick = () => { draft = copy(server); drafts.delete(e.id); draw(); };
    save.onclick = async () => {
      const cards = [...listEl.querySelectorAll('.qcard')];
      let bad = null;
      draft.questions.forEach((q, i) => {
        const label = cards[i].querySelector('input[type=text]');
        const msg = q.label.trim() ? '' : 'Typ de vraag die je wilt stellen.';
        setError(label, msg); if (msg && !bad) bad = label;
        if (q.type === 'choice') { const ta = cards[i].querySelector('textarea'); const m2 = q.options.length >= 2 ? '' : 'Geef minstens twee opties, elk op een eigen regel.'; setError(ta, m2); if (m2 && !bad) bad = ta; }
      });
      if (bad) { bad.focus(); return; }
      if (draft.enabled && !draft.questions.length) { toast('Voeg minstens één vraag toe voordat je de enquête aanzet.', 'err'); return; }
      const survey = { enabled: draft.enabled, anonymous: draft.anonymous, intro: draft.intro.trim().slice(0, 600),
        questions: draft.questions.map((q) => ({ key: q.key, label: q.label.trim(), type: q.type, options: q.type === 'choice' ? q.options : [], required: q.required })) };
      warnEl.replaceChildren();
      const r = await guard(save, async () => {
        try { return await rpc('entree_survey_save', { event_id: e.id, survey }); }
        catch (ex) {
          const mine = explainHere(ex, SAVE_ERR);
          if (mine.code === 'has_responses') warnEl.replaceChildren(notice('warn', h('strong', null, 'Opslaan lukte niet. '), SAVE_ERR.has_responses, ' Kies Terugzetten en doe alleen die wijzigingen opnieuw.'));
          throw mine;
        }
      });
      if (!r) return;
      // De server schoont de enquête op (lege vragen weg, sleutels netjes): wat terugkomt is de waarheid.
      server = cleanSurvey(r.survey || survey); data.survey = copy(server); draft = copy(server); drafts.delete(e.id);
      toast('Enquête opgeslagen.');
      draw();
      load(true);
    };
    drawList();
    bodyEl.replaceChildren(...[
      hasResp ? notice('info', h('strong', null, `Er ${Number(data.responses) === 1 ? 'is al 1 reactie' : `zijn al ${num(data.responses)} reacties`} binnen. `), 'Een bestaande vraag verwijderen of van soort wisselen kan daarom niet meer. De tekst aanpassen en vragen toevoegen kan wel.') : null,
      warnEl,
      h('div', { class: 'sv-grid' },
        h('div', { class: 'stack' },
          h('section', { class: 'card pad' }, h('h2', null, 'Instellingen'),
            h('div', { class: 'switches' }, enabled, anonymous),
            field('Introductie boven de vragen', intro, { optional: true, wrap: (c) => h('div', { class: 'with-count' }, c, count) })),
          listEl,
          h('div', { class: 'row wrap sv-add' }, add, addHint)),
        h('section', { class: 'card pad sv-preview' }, h('h2', null, 'Voorbeeld'), h('p', { class: 'muted' }, 'Zo staan de vragen op de pagina van de gast. Die pagina krijgt de kleuren en het logo van je huisstijl.'), pvEl)),
      bar].filter(Boolean));
    sync();
  }

  // ----- deel 2: versturen -----
  function drawSend() {
    const st = counts || (S.evReg && S.evReg.stats) || {};
    const nReg = Number(st.registered) || 0, nIn = Number(st.checked_in) || 0;
    const n = { checked_in: nIn, registered: nReg };
    const LABEL = { checked_in: 'Ingecheckte gasten', registered: 'Alle aangemelde gasten' };
    const ready = server.enabled && !dirty();
    const audience = segControl('Aan wie', [['checked_in', `${LABEL.checked_in} (${num(nIn)})`], ['registered', `${LABEL.registered} (${num(nReg)})`]], nIn > 0 || !nReg ? 'checked_in' : 'registered');
    const subject = h('input', { type: 'text', maxlength: '150', value: `Je mening over ${e.name}` });
    const message = h('textarea', { rows: '6', maxlength: '2000', value: `Bedankt dat je erbij was bij ${e.name}. We horen graag wat je ervan vond. Invullen kost een paar minuten en met je antwoorden maken we de volgende editie beter.` });
    const send = h('button', { class: 'btn btn-primary', type: 'submit', disabled: !ready }, icon('mail', 16), 'Enquête versturen');
    const sent = Number(data.sent_count) || 0;
    const notYet = e.starts_at && new Date(e.starts_at) > new Date();
    const form = h('form', { class: 'card pad sv-send', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      if (!ready) return;
      const s = subject.value.trim(), msg = message.value.trim(), a = audience.value, count = n[a];
      setError(subject, s ? '' : 'Vul een onderwerp in.');
      setError(message, msg.length >= 10 ? '' : 'Schrijf een bericht van minstens 10 tekens.');
      if (!count) { toast(a === 'checked_in' ? 'Er is nog niemand ingecheckt. Kies alle aangemelde gasten, of verstuur na afloop.' : 'Er zijn nog geen aangemelde gasten.', 'err'); return; }
      if (!s) return subject.focus();
      if (msg.length < 10) return message.focus();
      const yes = await confirmDialog({ title: 'Enquête versturen', confirmLabel: 'Versturen',
        text: [`Je stuurt de enquête naar ${LABEL[a].toLowerCase()}: hoogstens ${people(count)}. Wie hem al heeft ingevuld of geen e-mailadres heeft, slaan we over. Dit kun je niet terugdraaien.`, `Onderwerp: ${s}`] });
      if (!yes) return;
      const r = await guard(send, async () => {
        try { return await fn('survey-send', { event_id: e.id, audience: a, subject: s, message: msg }); }
        catch (ex) {
          if (ex && !ex.fromServer && /^http_(404|400|501)$|unknown|bad_action/.test(String(ex.code || ''))) throw new ApiError('unavailable', 'Versturen is nog niet beschikbaar. Probeer het later opnieuw.');
          throw explainHere(ex, SEND_ERR);
        }
      });
      if (!r) return;
      const ok = Number(r.sent) || 0, failed = Number(r.failed) || 0;
      toast(`Enquête verstuurd naar ${people(ok)}${failed ? `. Bij ${num(failed)} lukte het niet` : ''}.`, failed || !ok ? 'info' : 'ok');
      await load(true);
    } },
      h('h2', null, 'Versturen'),
      h('p', { class: 'muted' }, 'Elke gast krijgt een mail met een eigen link naar de enquête en kan hem één keer invullen. Wie al heeft ingevuld, slaan we over. Je kunt dus later nog een keer versturen als herinnering.'),
      !server.enabled ? notice('warn', h('p', null, h('strong', null, 'De enquête staat uit. '), 'Zet hem aan bij Vragen en sla op. Daarna kun je versturen.'), h('p', { class: 'notice-actions' }, h('button', { class: 'btn btn-sm', type: 'button', onclick: () => goto('vragen') }, 'Naar Vragen')))
        : dirty() ? notice('warn', h('p', null, h('strong', null, 'Je hebt onopgeslagen wijzigingen. '), 'Sla de enquête eerst op, dan krijgen je gasten de juiste vragen.'), h('p', { class: 'notice-actions' }, h('button', { class: 'btn btn-sm', type: 'button', onclick: () => goto('vragen') }, 'Naar Vragen'))) : null,
      ready && notYet ? notice('info', h('strong', null, 'Je event moet nog beginnen. '), 'Een enquête verstuur je meestal na afloop.') : null,
      data.sent_at ? h('p', { class: 'g-count sv-sent' }, h('strong', null, `Laatst verstuurd op ${fmtDate(data.sent_at)}`), h('span', null, `In totaal ${sent === 1 ? 'is er 1 enquêtemail' : `zijn er ${num(sent)} enquêtemails`} verstuurd. ${Number(data.responses) === 1 ? '1 gast heeft' : `${num(data.responses)} gasten hebben`} hem ingevuld.`))
        : h('p', { class: 'muted sv-sent-none' }, 'Deze enquête is nog niet verstuurd.'),
      segField('Aan wie', audience, 'Testaanmeldingen en geannuleerde aanmeldingen krijgen geen mail.'),
      field('Onderwerp', subject),
      field('Bericht', message, { hint: 'De knop naar de enquête zetten we er zelf onder. Elke gast krijgt een eigen link.' }),
      h('div', { class: 'form-actions' }, send));
    if (!ready) form.querySelectorAll('input, textarea, .seg button').forEach((x) => { x.disabled = true; });
    bodyEl.replaceChildren(h('div', { class: 'narrow' }, form));
  }

  // ----- deel 3: resultaten -----
  async function exportCsv() {
    const r = await rpc('entree_survey_responses', { event_id: e.id });
    const rows = (r && r.responses) || [], qs = (r && r.questions) || [];
    if (!rows.length) { toast('Er zijn nog geen reacties om te exporteren.', 'err'); return; }
    const named = rows.some((x) => x.name || x.email || x.company);
    const head = ['Ingevuld op', ...(named ? ['Naam', 'E-mail', 'Bedrijf'] : []), ...qs.map((q) => q.label || q.key)];
    csvDownload(`enquete-${e.slug}-${new Date().toISOString().slice(0, 10)}.csv`, [head, ...rows.map((x) => [stamp(x.created_at), ...(named ? [x.name || '', x.email || '', x.company || ''] : []), ...qs.map((q) => { const v = (x.answers || {})[q.key]; return v == null ? '' : String(v); })])]);
    toast(`${num(rows.length)} ${rows.length === 1 ? 'reactie' : 'reacties'} geëxporteerd.`);
  }
  function drawResults() {
    const total = Number(data.responses) || 0, sent = Number(data.sent_count) || 0;
    const refresh = h('button', { class: 'btn', type: 'button', onclick: () => guard(refresh, () => load(true)) }, icon('undo', 16), 'Verversen');
    if (!total) {
      bodyEl.replaceChildren(h('div', { class: 'card' }, empty('star', 'Nog geen reacties',
        data.sent_at ? `De enquête is verstuurd op ${fmtDate(data.sent_at)}. Zodra een gast hem invult, zie je hier de resultaten.` : 'Verstuur de enquête na afloop van je event. Zodra een gast hem invult, zie je hier per vraag de resultaten.',
        data.sent_at ? refresh : h('button', { class: 'btn btn-primary', type: 'button', onclick: () => goto('versturen') }, 'Naar Versturen'))));
      return;
    }
    const exp = h('button', { class: 'btn', type: 'button', onclick: () => guard(exp, exportCsv) }, icon('download', 16), 'Exporteer CSV');
    const rate = sent > 0 ? Math.min(100, Math.round((total / sent) * 100)) : null;
    const byKey = new Map(server.questions.map((q) => [q.key, q]));
    const results = Array.isArray(data.results) ? data.results : [];
    bodyEl.replaceChildren(...[
      h('div', { class: 'sv-top' },
        h('div', { class: 'statbar sv-kpis' },
          h('div', { class: 'statbar-cell' }, h('span', { class: 'statbar-value' }, num(total)), h('span', { class: 'statbar-label' }, total === 1 ? 'Reactie' : 'Reacties')),
          h('div', { class: 'statbar-cell' }, h('span', { class: 'statbar-value' }, rate == null ? '·' : `${rate}%`), h('span', { class: 'statbar-label' }, rate == null ? 'Nog niet verstuurd' : `Van ${num(sent)} verstuurd`))),
        h('div', { class: 'row wrap' }, refresh, exp)),
      server.anonymous ? h('p', { class: 'muted' }, 'Deze enquête is anoniem: in de export staan geen namen.') : null,
      ...results.map((r, i) => {
        const cnt = Number(r.count) || 0;
        const body = !cnt ? h('p', { class: 'muted sv-none' }, 'Nog geen antwoorden op deze vraag.')
          : r.type === 'rating' ? ratingResult(r) : r.type === 'nps' ? npsResult(r) : r.type === 'choice' ? choiceResult(r, byKey.get(r.key)) : textResult(r);
        return h('section', { class: 'card pad sv-res' },
          h('div', { class: 'sv-res-head' }, h('div', null, h('p', { class: 'sv-res-n' }, `Vraag ${i + 1} · ${(TYPES.find((t) => t[0] === r.type) || TYPES[3])[1]}`), h('h3', null, r.label || '')), h('span', { class: 'muted sv-res-count' }, answersText(cnt))),
          body);
      })].filter(Boolean));
  }

  function draw() {
    if (!data) return;
    if (part === 'versturen') drawSend(); else if (part === 'resultaten') drawResults(); else drawQuestions();
  }
  // quiet: op de achtergrond verversen na opslaan of versturen, zonder het scherm leeg te maken.
  async function load(quiet) {
    try {
      const [r, info] = await Promise.all([rpc('entree_survey_get', { event_id: e.id }), rpc('entree_reg_get', { event_id: e.id }).catch((ex) => { if (ex.code === 'session') throw ex; return null; })]);
      data = r || {}; server = cleanSurvey(data.survey);
      if (info && info.stats) counts = info.stats;
      const kept = drafts.get(e.id);
      // Typ je net in het voorbeeld van de vragen, dan laten we dat scherm met rust.
      if (quiet && part === 'vragen' && draft && dirty()) { drawSub(); return true; }
      draft = kept ? cleanSurvey(kept) : copy(server);
    } catch (ex) {
      if (ex.code === 'session') return undefined;
      if (quiet) throw ex;
      if (bodyEl.isConnected) bodyEl.replaceChildren(h('div', { class: 'card pad' }, notice('warn', ex.message), h('div', { class: 'form-actions start' }, h('button', { class: 'btn', type: 'button', onclick: () => { bodyEl.replaceChildren(spinner('Enquête laden')); load(); } }, 'Opnieuw proberen'))));
      return undefined;
    }
    if (bodyEl.isConnected) { drawSub(); draw(); }
    return true;
  }
  load();
  return h('div', { class: 'stack' },
    h('div', { class: 'tab-head' }, h('div', null, h('h2', null, 'Enquête'), h('p', { class: 'muted' }, 'Vraag je gasten na afloop wat ze van je event vonden. Je stelt de vragen in, verstuurt de enquête per mail en ziet hier de resultaten.'))),
    subEl, bodyEl);
}
