// Inloggen, account maken, wachtwoord vergeten en de welkomststap.
import { login, signup, logout, fnPublic, rpc, sessionEmail } from './api.js';
import { h, icon, toast, guard, field, setError, fromLocalInput, BRAND, brandMark, ornament, decoRule } from './ui.js';
import { S, loadState, local, startKind, setStartKind } from './store.js';
import { assistantAsk } from './assistant.js';
import { kindPicker, makeRegistration, KIND_OPTS } from './reg.js';
import { choiceCards } from './ui.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

// Het voorbeeldgesprek naast het formulier: zo bouw je een shop door te typen.
function chatDemo() {
  const me = (text) => h('p', { class: 'cd-msg is-me' }, text);
  const bot = (...kids) => h('div', { class: 'cd-msg is-bot' }, kids);
  return h('div', { class: 'cd', 'aria-hidden': 'true' },
    h('div', { class: 'cd-head' }, h('span', null, `${BRAND} assistent`), h('i')),
    h('div', { class: 'cd-body' },
      me('Zomerfeest op 26 juni in het Stadspark. Tickets € 25, early bird € 19,50 tot 1 mei.'),
      bot(h('p', null, 'Je shop staat klaar als concept:'),
        h('ul', null, h('li', null, 'Event met datum en locatie'), h('li', null, 'Regulier € 25,00'), h('li', null, 'Early bird € 19,50, tot 1 mei'))),
      me('Maak de shop donkergroen met een crème achtergrond.'),
      bot(h('p', null, 'Gedaan. Bekijk het voorbeeld en zet de verkoop live als het klopt.'))),
    h('div', { class: 'cd-foot' }, h('span', null, 'Typ wat je wilt regelen'), h('i')));
}

// De zijkant naast het formulier. Voor een zakelijk event: wat erbij zit en wat het kost.
function sideContent(kind) {
  if (kind === 'registratie') {
    const li = (t) => h('li', null, icon('check', 17), h('span', null, t));
    return h('div', { class: 'auth-side-in' },
      h('p', { class: 'eyebrow' }, 'Zakelijke events'),
      h('h2', null, 'Van gastenlijst tot badge'),
      h('ul', { class: 'plain auth-list' },
        li('Zet je gasten op de lijst of plak ze uit Excel.'),
        li('Verstuur uitnodigingen en een herinnering aan wie niet reageert.'),
        li('Gasten melden zich aan op een pagina in je eigen huisstijl.'),
        li('Print badges en check in met de scanner in je browser.')),
      h('p', { class: 'auth-foot' }, 'Geen abonnement en geen opstartkosten. De eerste 25 aanmeldingen zijn gratis, daarna koop je tegoed per bundel.'));
  }
  return h('div', { class: 'auth-side-in' },
    h('p', { class: 'eyebrow' }, 'Ticketverkoop met een assistent'),
    h('h2', null, 'Bouw je ticketshop door te chatten'),
    chatDemo(),
    h('p', { class: 'auth-foot' }, 'Geen abonnement en geen opstartkosten. De servicekosten betaalt de koper, per ticket.'));
}
function frame(card, kind) {
  const side = h('aside', { class: 'auth-side' }, sideContent(kind));
  const el = h('div', { class: 'auth' },
    h('main', { class: 'auth-main' },
      h('a', { class: 'logo', href: kind === 'registratie' ? '../zakelijk/' : '../start/', 'aria-label': `${BRAND}, naar de website` }, brandMark()),
      card),
    side);
  el.setKind = (k) => side.replaceChildren(sideContent(k));
  return el;
}

function pwField(label, auto) {
  const input = h('input', { type: 'password', autocomplete: auto, required: true, minlength: '8' });
  const eye = h('button', { class: 'icon-btn pw-eye', type: 'button', 'aria-label': 'Wachtwoord tonen', 'aria-pressed': 'false', onclick: () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    eye.setAttribute('aria-pressed', String(show));
  } }, icon('eye', 17));
  return { input, node: field(label, input, { hint: auto === 'new-password' ? 'Minimaal 8 tekens.' : null, wrap: (c) => h('div', { class: 'pw-wrap' }, c, eye) }) };
}

export function viewAuth(mode) {
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const fail = (m) => { err.textContent = m; err.hidden = false; };

  if (mode === 'forgot') {
    const email = h('input', { type: 'email', autocomplete: 'email', required: true });
    const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Stuur me een link');
    const form = h('form', { class: 'auth-card', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.hidden = true;
      const v = email.value.trim();
      if (!EMAIL.test(v)) return setError(email, 'Vul een geldig e-mailadres in.');
      setError(email, '');
      const ok = await guard(btn, async () => { await fnPublic('reset-request', { email: v }); return true; });
      if (ok) form.replaceChildren(h('h1', null, 'Kijk in je inbox'),
        h('p', { class: 'muted' }, 'Als dit adres bij ons bekend is, krijg je binnen een paar minuten een mail met een link om een nieuw wachtwoord te kiezen. De link is een uur geldig.'),
        h('a', { class: 'btn btn-block', href: '#/login' }, 'Terug naar inloggen'));
    } },
      h('h1', null, 'Wachtwoord vergeten'), decoRule('is-short'),
      h('p', { class: 'muted' }, 'Vul je e-mailadres in. Je krijgt een link om een nieuw wachtwoord te kiezen.'),
      field('E-mailadres', email), err, btn,
      h('p', { class: 'auth-alt' }, h('a', { href: '#/login' }, 'Terug naar inloggen')));
    return frame(form);
  }

  if (mode === 'signup') {
    const org = h('input', { type: 'text', autocomplete: 'organization', required: true, maxlength: '80' });
    const email = h('input', { type: 'email', autocomplete: 'email', required: true });
    const pw = pwField('Wachtwoord', 'new-password');
    const hp = h('input', { type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off' });
    const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Account maken');
    // Wat je hier kiest, staat straks voorgekozen bij je eerste event.
    let kind = startKind();
    const introText = () => (kind === 'registratie' ? 'Gratis en zonder contract. Je kunt direct je eerste zakelijke event inrichten en gasten uitnodigen.' : 'Gratis en zonder contract. Je kunt direct je eerste event inrichten.');
    const orgHintText = () => (kind === 'registratie' ? 'Deze naam zien je gasten in de uitnodiging en op de aanmeldpagina.' : 'Deze naam zien kopers bij je tickets.');
    const intro = h('p', { class: 'muted' }, introText());
    const orgField = field('Naam van je organisatie', org, { hint: orgHintText() });
    let page = null;
    const pick = choiceCards('Wat ga je organiseren', KIND_OPTS, kind, (k) => {
      kind = k; setStartKind(k);
      intro.textContent = introText();
      orgField.querySelector('.hint').textContent = orgHintText();
      if (page) page.setKind(k);
    });
    const form = h('form', { class: 'auth-card', novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.hidden = true;
      const o = org.value.trim(), m = email.value.trim().toLowerCase(), p = pw.input.value;
      setError(org, o ? '' : 'Vul de naam van je organisatie in.');
      setError(email, EMAIL.test(m) ? '' : 'Vul een geldig e-mailadres in.');
      setError(pw.input, p.length >= 8 ? '' : 'Kies een wachtwoord van minimaal 8 tekens.');
      if (!o || !EMAIL.test(m) || p.length < 8) return;
      if (btn.disabled) return;
      btn.disabled = true; btn.classList.add('is-busy');
      try {
        setStartKind(kind);
        await signup(o, m, p, hp.value);
        await login(m, p);
        S.state = null;
        await loadState();
        toast('Je account is gemaakt.');
        location.hash = '#/';
        S.render();
      } catch (ex) { fail(ex.message); }
      finally { btn.disabled = false; btn.classList.remove('is-busy'); }
    } },
      h('h1', null, 'Maak je account'), decoRule('is-short'),
      intro,
      pick,
      orgField,
      field('E-mailadres', email),
      pw.node,
      h('div', { class: 'hp', 'aria-hidden': 'true' }, h('label', null, 'Laat dit veld leeg', hp)),
      err, btn,
      h('p', { class: 'auth-alt' }, 'Heb je al een account? ', h('a', { href: '#/login' }, 'Log in')));
    page = frame(form, kind);
    return page;
  }

  const email = h('input', { type: 'email', autocomplete: 'username', required: true });
  const pw = pwField('Wachtwoord', 'current-password');
  const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Inloggen');
  const form = h('form', { class: 'auth-card', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.hidden = true;
    const m = email.value.trim().toLowerCase(), p = pw.input.value;
    setError(email, EMAIL.test(m) ? '' : 'Vul een geldig e-mailadres in.');
    setError(pw.input, p ? '' : 'Vul je wachtwoord in.');
    if (!EMAIL.test(m) || !p) return;
    if (btn.disabled) return;
    btn.disabled = true; btn.classList.add('is-busy');
    try {
      await login(m, p);
      S.state = null;
      if (/^#\/(login|signup|forgot)/.test(location.hash)) location.hash = '#/'; else S.render();
    } catch (ex) { fail(ex.message); }
    finally { btn.disabled = false; btn.classList.remove('is-busy'); }
  } },
    h('h1', null, 'Inloggen'), decoRule('is-short'),
    h('p', { class: 'muted' }, 'Welkom terug. Log in om je events te beheren.'),
    field('E-mailadres', email), pw.node,
    h('p', { class: 'auth-forgot' }, h('a', { href: '#/forgot' }, 'Wachtwoord vergeten')),
    err, btn,
    h('p', { class: 'auth-alt' }, 'Nog geen account? ', h('a', { href: '#/signup' }, 'Maak er gratis een')));
  return frame(form);
}

export function viewReset(token) {
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const pw = pwField('Nieuw wachtwoord', 'new-password');
  const btn = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Wachtwoord opslaan');
  const form = h('form', { class: 'auth-card', novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); err.hidden = true;
    const p = pw.input.value;
    if (p.length < 8) return setError(pw.input, 'Kies een wachtwoord van minimaal 8 tekens.');
    setError(pw.input, '');
    if (btn.disabled) return;
    btn.disabled = true; btn.classList.add('is-busy');
    try {
      const r = await fnPublic('reset-confirm', { token, password: p });
      await logout();
      S.state = null; S.ev = null; S.evId = null;
      if (r.email) await login(r.email, p);
      toast('Je wachtwoord is aangepast.');
      location.hash = r.email ? '#/' : '#/login';
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    finally { btn.disabled = false; btn.classList.remove('is-busy'); }
  } },
    h('h1', null, 'Kies een nieuw wachtwoord'), decoRule('is-short'),
    h('p', { class: 'muted' }, 'Daarna ben je direct ingelogd.'),
    pw.node, err, btn,
    h('p', { class: 'auth-alt' }, h('a', { href: '#/login' }, 'Terug naar inloggen')));
  return frame(form);
}

export function viewNoOrg() {
  const btn = h('button', { class: 'btn btn-primary btn-block', type: 'button', onclick: () => guard(btn, async () => {
    await logout(); S.state = null; location.hash = '#/signup'; S.render();
  }) }, 'Uitloggen en een account maken');
  return frame(h('div', { class: 'auth-card' },
    h('h1', null, 'Geen organisatie gevonden'), decoRule('is-short'),
    h('p', { class: 'muted' }, `Je bent ingelogd als ${sessionEmail() || 'dit account'}, maar aan dit account hangt geen organisatie. Dat gebeurt als het account is gemaakt voor iets anders dan ticketverkoop.`),
    h('p', { class: 'muted' }, 'Log uit en maak een nieuw account met een ander e-mailadres. Daarna kun je direct je eerste event inrichten.'),
    btn));
}

// De aanmelding maakt één event met de naam van de organisatie. Zolang dat nog
// zo heet en geen datum heeft, vragen we eerst om de echte gegevens.
const doneKey = () => 'entree_welcome_' + S.state.org.id;
export function needsWelcome() {
  const s = S.state;
  if (!s || !s.org || !s.events || s.events.length !== 1) return false;
  const e = s.events[0];
  return e.name === s.org.name && !e.starts_at && !e.shop_live && !e.archived && !local.get(doneKey());
}

export function viewWelcome() {
  const ev = S.state.events[0];
  // Wat al is ingevuld blijft staan als je van soort wisselt.
  const keep = { name: '', start: '', loc: '' };
  let kindNow = S.reg ? startKind() : 'tickets';
  const stack = h('div', { class: 'welcome-stack' });
  const skipNow = () => { local.set(doneKey(), '1'); location.hash = '#/'; S.render(); };

  function manualForm() {
    const reg = kindNow === 'registratie';
    const name = h('input', { type: 'text', required: true, maxlength: '80', value: keep.name, placeholder: reg ? 'Bijvoorbeeld: Relatiedag 2027' : 'Bijvoorbeeld: Zomerfeest 2027', oninput: () => { keep.name = name.value; } });
    const start = h('input', { type: 'datetime-local', value: keep.start, oninput: () => { keep.start = start.value; } });
    const loc = h('input', { type: 'text', maxlength: '160', value: keep.loc, placeholder: reg ? 'Bijvoorbeeld: Jaarbeurs, Utrecht' : 'Bijvoorbeeld: Griftpark, Utrecht', oninput: () => { keep.loc = loc.value; } });
    const btn = h('button', { class: 'btn btn-block' + (reg ? ' btn-primary' : ''), type: 'submit' }, 'Aan de slag');
    const skip = h('button', { class: 'link-btn', type: 'button', onclick: skipNow }, 'Dit vul ik later in');
    const kind = kindPicker(kindNow, (k) => { kindNow = k; setStartKind(k); draw(); });
    return h('form', { class: 'auth-card welcome', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const n = name.value.trim();
      if (!n) return setError(name, 'Geef je event een naam.');
      setError(name, '');
      let regFailed = false;
      const ok = await guard(btn, async () => {
        await rpc('entree_event_save', { id: ev.id, name: n, starts_at: fromLocalInput(start.value), location: loc.value.trim() });
        if (reg) { try { await makeRegistration(ev.id); } catch (ex) { if (ex && ex.code === 'session') throw ex; regFailed = true; } }
        local.set(doneKey(), '1');
        setStartKind('tickets');
        await loadState();
        return true;
      });
      if (ok) {
        if (regFailed) toast('Je event staat klaar, maar omzetten naar gasten registreren lukte niet. Probeer het opnieuw bij Gegevens.', 'err');
        else toast(reg ? 'Je event staat klaar. Zet nu je gasten op de lijst.' : 'Je event staat klaar. Voeg nu je tickets toe.');
        location.hash = `#/event/${ev.id}/${reg && !regFailed ? 'gasten' : 'overzicht'}`; S.render();
      }
    } },
      h('p', { class: 'eyebrow' }, reg ? `Welkom bij ${BRAND}` : 'Liever zelf invullen'),
      reg ? h('h1', null, 'Je zakelijke event') : h('h2', null, 'De gegevens van je event'),
      h('p', { class: 'muted' }, reg ? `Je account voor ${S.state.org.name} is klaar. Met deze drie gegevens maken we je event aan. Daarna zet je je gasten op de lijst en verstuur je de uitnodigingen. De eerste 25 aanmeldingen zijn gratis.`
        : `Je account voor ${S.state.org.name} is klaar. Met deze drie gegevens maken we je event aan. Alles kun je later nog aanpassen.`),
      kind,
      field('Naam van je event', name),
      field('Wanneer begint het', start, { optional: true }),
      field('Waar is het', loc, { optional: true }),
      btn, h('p', { class: 'auth-alt' }, skip));
  }

  // Chat eerst: beschrijf je event in één zin en de assistent richt het in. Alleen voor ticketverkoop:
  // gasten registreren regelt de assistent niet, dus bij een zakelijk event tonen we dit kaartje niet.
  function chatCard() {
    const START = 'actigate_start_prompt';
    let seed = '';
    try { seed = String(localStorage.getItem(START) || '').slice(0, 800); } catch { /* geen opslag */ }
    const say = h('textarea', { rows: '3', maxlength: '800', placeholder: 'Bijvoorbeeld: Zomerfeest op 26 juni in het Stadspark. Tickets € 25, early bird € 19,50 tot 1 mei.', 'aria-label': 'Vertel wat je organiseert' });
    say.value = seed;
    const build = h('button', { class: 'btn btn-primary btn-block', type: 'submit' }, 'Bouw mijn shop', icon('right', 16));
    return h('form', { class: 'auth-card welcome welcome-chat', novalidate: true, onsubmit: (e) => {
      e.preventDefault();
      const v = say.value.trim();
      if (!v) return say.focus();
      try { localStorage.removeItem(START); } catch { /* geen opslag */ }
      local.set(doneKey(), '1');
      setStartKind('tickets');
      assistantAsk(v, { eventId: ev.id, prefix: `Dit is mijn eerste event. Het lege concept-event "${ev.name}" is hiervoor bedoeld: gebruik dat, geef het de juiste naam, datum en locatie en maak de tickets erin aan. ` });
      location.hash = `#/event/${ev.id}/overzicht`; S.render();
    } },
      h('p', { class: 'eyebrow' }, `Welkom bij ${BRAND}`),
      h('h1', null, 'Vertel wat je organiseert'),
      h('p', { class: 'muted' }, 'Eén of twee zinnen is genoeg: wat, wanneer, waar en wat een ticket kost. Je assistent maakt het event en de tickets aan. Daarna kun je alles nog aanpassen.'),
      say, build);
  }
  function draw() { stack.replaceChildren(...(kindNow === 'registratie' ? [manualForm()] : [chatCard(), manualForm()])); }
  draw();
  return h('div', { class: 'auth auth-solo' }, h('main', { class: 'auth-main' }, h('span', { class: 'logo' }, brandMark()), stack));
}
