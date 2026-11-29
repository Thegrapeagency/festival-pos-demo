// Zakelijke events (gasten registreren): gedeelde bouwstenen voor het kiezen van het soort event
// en de instellingen van de aanmelding.
import { rpc, ApiError } from './api.js';
import { h, toast, guard, field, toggle, setError, notice, confirmDialog, choiceCards, toLocalInput, fromLocalInput } from './ui.js';
import { S, loadState, loadEvent, isReg, regSettings } from './store.js';

export const KIND_OPTS = [
  { value: 'tickets', icon: 'ticket', title: 'Tickets verkopen', text: 'Een shop met tickets, betalen en scannen aan de deur.' },
  { value: 'registratie', icon: 'idcard', title: 'Gasten registreren', text: 'Zakelijk event: uitnodigen, aanmelden, badges en inchecken.' },
];
// De keuze tonen we alleen als de server zakelijke events kent.
export const kindPicker = (value = 'tickets', onchange) => (S.reg ? choiceCards('Wat voor event is het', KIND_OPTS, value, onchange) : null);

// Een nieuw event omzetten naar registratie. Lukt dat niet, dan blijft het een ticket-event en zeggen we dat.
export async function makeRegistration(eventId) {
  const r = await rpc('entree_reg_save', { event_id: eventId, kind: 'registratie' });
  if (S.reg) { S.reg.kinds = S.reg.kinds || {}; S.reg.kinds[eventId] = (r && r.kind) || 'registratie'; }
  return r;
}

// De instellingen worden in hun geheel vervangen: altijd samenvoegen met wat er nu op de server staat.
export async function saveReg(eventId, patch) {
  const fresh = await rpc('entree_reg_get', { event_id: eventId });
  const now = regSettings(fresh && fresh.reg);
  const reg = { ...now, ...patch, badge: { ...now.badge, ...(patch.badge || {}) } };
  return rpc('entree_reg_save', { event_id: eventId, reg });
}

// Een rij knoppen waarvan er één aan staat. Geeft het element met .value terug.
export function segControl(label, opts, value, onchange) {
  let cur = value;
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, opts.map(([k, l]) => {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(cur === k), class: cur === k ? 'is-on' : '', onclick: () => {
      cur = k;
      el.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', String(on)); });
      if (onchange) onchange(k);
    } }, l);
    return b;
  }));
  Object.defineProperty(el, 'value', { get: () => cur });
  return el;
}
export const segField = (label, seg, hint) => h('div', { class: 'field' }, h('span', { class: 'label' }, label), seg, hint ? h('p', { class: 'hint' }, hint) : null);

const ASK = [['off', 'Niet vragen'], ['optional', 'Optioneel'], ['required', 'Verplicht']];

// Kaart "Aanmelden" op het tabblad Gegevens van een registratie-event.
export function regSettingsCard(refresh) {
  const e = S.ev.event;
  const reg = regSettings(S.evReg && S.evReg.reg);
  const company = segControl('Bedrijf', ASK, reg.company);
  const job = segControl('Functie', ASK, reg.job_title);
  const network = toggle('Deelnemerslijst voor gasten', reg.network, null, 'Aangemelde gasten zien wie er nog meer komt en kunnen elkaar een bericht sturen. Elke gast kiest zelf of hij op de lijst staat. E-mailadressen staan er nooit op.');
  const cancel = toggle('Gasten mogen zichzelf afmelden', reg.cancel, null, 'Met een knop in de bevestigingsmail. Bij een gratis aanmelding krijg je het tegoed dan terug.');
  const approval = toggle('Aanmeldingen eerst goedkeuren', reg.approval === true, null, 'Een gast doet een aanvraag en krijgt pas een bevestiging en QR-code als jij akkoord geeft. Je vindt de aanvragen op het tabblad Gasten. Geldt voor gratis types.');
  const waitlist = toggle('Wachtlijst als het vol is', reg.waitlist === true, null, 'Is een type of het event vol, dan kan een gast op de wachtlijst. Meldt iemand zich af, dan schuift de eerste vanzelf door. Geldt voor gratis types.');
  const nCol = Math.min(9, Math.max(0, parseInt(reg.colleagues, 10) || 0));
  const colleagues = h('select', null, Array.from({ length: 10 }, (_, i) => h('option', { value: String(i), selected: i === nCol }, i === 0 ? 'Uit' : i === 1 ? 'Maximaal 1 collega' : `Maximaal ${i} collega's`)));
  const deadline = h('input', { type: 'datetime-local', value: toLocalInput(reg.deadline) });
  const welcome = h('textarea', { rows: '4', maxlength: '600', value: reg.welcome || '', placeholder: 'Bijvoorbeeld: Parkeren kan gratis op P2. De inloop begint om 13:00 uur.' });
  const count = h('span', { class: 'char-count', 'aria-hidden': 'true' });
  const tick = () => { count.textContent = `${welcome.value.length} / 600`; };
  welcome.addEventListener('input', tick); tick();
  const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Opslaan');
  return h('form', { class: 'card pad reg-settings', novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const dl = fromLocalInput(deadline.value);
    const late = dl && e.ends_at && new Date(dl) > new Date(e.ends_at);
    setError(deadline, late ? 'Dit tijdstip ligt na het einde van je event.' : '');
    if (late) { deadline.focus(); return; }
    const ok = await guard(save, async () => {
      await saveReg(e.id, { company: company.value, job_title: job.value, network: network.input.checked, cancel: cancel.input.checked, deadline: dl, welcome: welcome.value.trim().slice(0, 600), approval: approval.input.checked, waitlist: waitlist.input.checked, colleagues: Math.min(9, Math.max(0, parseInt(colleagues.value, 10) || 0)) });
      return true;
    });
    if (ok) { toast('Instellingen voor aanmelden opgeslagen.'); await refresh(); }
  } },
    h('h2', null, 'Aanmelden'),
    h('p', { class: 'muted' }, 'Wat je van een gast vraagt en wat een gast na het aanmelden kan. Naam en e-mailadres vragen we altijd.'),
    S.evReg ? null : notice('warn', 'De instellingen laden lukte niet. Je ziet de standaardwaarden. Laad de pagina opnieuw voordat je iets opslaat.'),
    h('div', { class: 'grid2' }, segField('Bedrijf', company), segField('Functie', job)),
    h('div', { class: 'switches' }, network, cancel, approval, waitlist),
    field("Collega's mee aanmelden", colleagues, { hint: "Een gast meldt in één keer collega's aan. Iedereen krijgt een eigen bevestiging, QR-code en badge en telt als één aanmelding. Werkt alleen bij gratis types." }),
    field('Aanmelden kan tot', deadline, { optional: true, hint: 'Na dit moment sluit het aanmeldformulier. Leeg is tot je het zelf dichtzet.' }),
    field('Extra tekst in de bevestigingsmail', welcome, { optional: true, hint: 'Een korte alinea met praktische informatie, onder de bevestiging van de aanmelding.', wrap: (c) => h('div', { class: 'with-count' }, c, count) }),
    h('div', { class: 'form-actions' }, save));
}

// Kaart "Soort event": wisselen kan zolang er nog geen echte bestellingen of aanmeldingen zijn.
export function kindCard() {
  if (!S.reg) return null;
  const e = S.ev.event, reg = isReg(e.id);
  const to = reg ? 'tickets' : 'registratie';
  const btn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const yes = await confirmDialog({ title: reg ? 'Omzetten naar tickets verkopen' : 'Omzetten naar gasten registreren', confirmLabel: 'Omzetten',
      text: reg ? ['Dit event wordt een gewone ticketshop. De tabbladen Gasten en Badges verdwijnen.', 'Je registratietypes blijven staan als tickets. Dit kan alleen zolang er nog geen echte aanmeldingen zijn.']
        : ['Dit event wordt een zakelijk event: je nodigt gasten uit, zij melden zich aan en krijgen een badge.', 'Heb je nog geen tickets, dan maken we een gratis type Deelnemer aan. Dit kan alleen zolang er nog geen echte bestellingen zijn.'] });
    if (!yes) return;
    const ok = await guard(btn, async () => {
      try { await rpc('entree_reg_save', { event_id: e.id, kind: to }); }
      catch (ex) {
        if (String(ex.code || '').includes('has_orders')) throw new ApiError('has_orders', reg ? 'Er zijn al aanmeldingen voor dit event. Het soort kun je daarom niet meer wisselen.' : 'Er zijn al bestellingen voor dit event. Het soort kun je daarom niet meer wisselen.');
        throw ex;
      }
      await loadState();
      await loadEvent(e.id);
      return true;
    });
    if (ok) { toast(reg ? 'Dit event verkoopt nu tickets.' : 'Dit event registreert nu gasten.'); S.render(); }
  } }, reg ? 'Omzetten naar tickets verkopen' : 'Omzetten naar gasten registreren');
  return h('section', { class: 'card pad' }, h('h2', null, 'Soort event'),
    h('p', { class: 'muted' }, reg ? 'Dit is een zakelijk event: gasten melden zich aan in plaats van een ticket te kopen.' : 'Dit event verkoopt tickets. Organiseer je een zakelijk event met een gastenlijst, uitnodigingen en badges, zet het dan om.'),
    h('div', { class: 'form-actions' }, btn));
}
