// Voorbeeldmodus ("klantweergave"): het echte dashboard met verzonnen gegevens.
// Aan met ?voorbeeld=nieuw|actief|zakelijk|inloggen|aanmelden|platform op de dashboard-URL. In deze modus
// gaat er geen enkel verzoek naar de server en blijft de echte sessie onaangeroerd:
// api.js stuurt alle aanroepen naar dit bestand, dat antwoordt uit gegevens in het geheugen.
// Alle cijfers (omzet, tellers, saldo) worden uit dezelfde lijst bestellingen berekend,
// met dezelfde regels als de server, zodat ze onderling altijd kloppen.
// Na herladen is alles weer zoals het begon.
// ?voorbeeld=platform is geen klantweergave maar platformbeheer met verzonnen klanten (zie voorbeeld-platform.js).
import { PLATFORM_RPC, PLATFORM_FN } from './voorbeeld-platform.js';

const WAARDEN = ['nieuw', 'actief', 'zakelijk', 'inloggen', 'aanmelden', 'platform'];
let gekozen = null;
try { gekozen = new URLSearchParams(location.search).get('voorbeeld'); } catch { /* geen adres: gewone modus */ }
export const VOORBEELD = WAARDEN.includes(gekozen) ? gekozen : null;
export const VOORBEELD_EMAIL = 'organisator@example.com';
const MELDING = 'Dit is een voorbeeld; hier gebeurt niets.';

// Een fout zoals de server hem zou geven. api.js maakt er een ApiError van.
class Fout { constructor(code, message) { this.code = code; this.message = message || ''; } }
const alleenVoorbeeld = (uitleg) => new Fout('voorbeeld', uitleg ? `${MELDING} ${uitleg}` : MELDING);

// ---------- kleine hulpjes ----------
const UUR = 36e5, DAG = 864e5;
const iso = (ms) => new Date(ms).toISOString();
const kopie = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const pauze = () => new Promise((r) => setTimeout(r, 90));
let teller = 0;
const nieuwId = (soort) => `vb-${soort}-${(++teller).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
// Vaste reeks "toevallige" getallen: elk tabblad begint met precies hetzelfde voorbeeld.
function reeks(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const middernacht = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
// De weekgrens van de uitbetaling: maandag 00:00.
const maandag = (ms) => { const d = new Date(middernacht(ms)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
const ymd = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
// De eerste zaterdag op of na een vaste dag, minstens een aantal dagen vooruit.
function zaterdag(maand, dag, uur, vooruit) {
  for (let jaar = new Date().getFullYear(); ; jaar++) {
    const d = new Date(jaar, maand, dag, uur, 0, 0, 0);
    d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
    if (d.getTime() > Date.now() + vooruit * DAG) return d.getTime();
  }
}
const slugify = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const tekens = (r, n, set) => Array.from({ length: n }, () => set[Math.floor(r() * set.length)]).join('');
const HEX = '0123456789abcdef', CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// ---------- de gegevens ----------
let db = null;
let sessieMail = VOORBEELD_EMAIL;
function data() {
  if (!db) db = VOORBEELD === 'actief' ? bouwActief() : VOORBEELD === 'zakelijk' || VOORBEELD === 'platform' ? bouwZakelijk() : bouwNieuw('Stichting Zomerfeest');
  // Platformbeheer: de ingelogde organisatie is het platform zelf; de aankopen van tegoed blijven van de klant.
  if (VOORBEELD === 'platform' && !db.klantNaam) { db.klantNaam = db.org.name; db.org.name = 'The Grape Agency'; }
  return db;
}

function leeg(orgNaam) {
  return {
    org: { id: 'vb-org', name: orgNaam, slug: slugify(orgNaam) || 'organisatie', contact_email: '' },
    payments: { payout_mode: 'own', has_key: false, key_mode: null, iban: '', holder: '' },
    fee_cents: 100,
    events: [], types: [], codes: [], scan_links: [], orders: [], links: [], payouts: [],
    // Zakelijke events: soort en instellingen per event, de uitnodigingslijst en het tegoed (elke wijziging is een regel).
    kinds: {}, regs: {}, invites: [], mailings: [], requests: [],
    // Programma (sessies en de keuzes van gasten) en de enquête per event (instellingen, reacties, wie heeft ingevuld, wanneer verstuurd).
    sessions: [], choices: [], surveys: {}, surveyAnswers: [], surveyDone: [], surveySent: {}, platformMollie: null,
    credits: { ledger: [{ created_at: iso(Date.now() - 40 * DAG), delta: GRATIS, reason: 'admin', label: `${GRATIS} gratis aanmeldingen bij je account` }], purchases: [] },
  };
}
function nieuwEvent(d, velden) {
  const basis = slugify(velden.name) || 'event';
  let slug = basis, n = 1;
  while (d.events.some((e) => e.slug === slug)) slug = `${basis}-${++n}`;
  const e = { id: nieuwId('event'), name: velden.name, slug, starts_at: null, ends_at: null, location: '', description: '', capacity: null,
    shop_live: false, archived: false, created_at: iso(Date.now()), shop: {}, preview_token: 'voorbeeld', ...velden, slug };
  d.events.push(e);
  return e;
}

// Direct na het aanmelden: één leeg concept met de naam van de organisatie, nog geen betaalkeuze.
function bouwNieuw(orgNaam) {
  const d = leeg(orgNaam);
  nieuwEvent(d, { name: orgNaam });
  return d;
}

const LOGO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="22" fill="#c8553d"/><circle cx="60" cy="60" r="20" fill="#fbf6ec"/><g stroke="#fbf6ec" stroke-width="7" stroke-linecap="round"><path d="M60 16v12M60 92v12M16 60h12M92 60h12M29 29l8 8M83 83l8 8M91 29l-8 8M37 83l-8 8"/></g></svg>');
const VOORNAMEN = ['Sanne', 'Daan', 'Noor', 'Thijs', 'Lotte', 'Ruben', 'Fleur', 'Jesse', 'Iris', 'Bram', 'Maud', 'Koen', 'Esmee', 'Stijn', 'Yara', 'Luuk', 'Nina', 'Joris', 'Femke', 'Sem', 'Hanna', 'Tim', 'Merel', 'Gijs'];
const ACHTERNAMEN = ['de Boer', 'Visser', 'Bakker', 'van Dam', 'Smit', 'Mulder', 'de Groot', 'Bos', 'Vos', 'Peters', 'Hendriks', 'van Leeuwen', 'Dekker', 'Brouwer', 'de Wit', 'Dijkstra', 'Smits', 'de Graaf', 'van der Meer', 'Kok', 'Jacobs', 'Vermeulen', 'van den Berg', 'Postma'];
const DIEET = ['Vegetarisch', 'Geen noten', 'Glutenvrij', 'Veganistisch'];
const VRAAG_DIEET = 'Heb je dieetwensen?', VRAAG_NIEUWS = 'Houd me op de hoogte van volgende edities';

// Een bestelling doorrekenen zoals de server dat doet: korting over de regels waar de code voor geldt,
// servicekosten per persoon op betaalde tickets, en geen servicekosten als er niets te betalen is.
function reken(d, regels, code) {
  const type = (id) => d.types.find((t) => t.id === id);
  const sub = regels.reduce((s, i) => s + i.qty * i.unit_price_cents, 0);
  let korting = 0;
  if (code) {
    const geldig = regels.filter((i) => !code.applies_to || code.applies_to.includes(i.type_id)).reduce((s, i) => s + i.qty * i.unit_price_cents, 0);
    korting = code.kind === 'percent' ? Math.round(geldig * code.value / 100) : Math.min(code.value, geldig);
  }
  const personen = regels.filter((i) => i.unit_price_cents > 0).reduce((s, i) => s + i.qty * (type(i.type_id).admits || 1), 0);
  const fee = sub - korting > 0 ? personen * d.fee_cents : 0;
  return { discount_cents: korting, fee_cents: fee, total_cents: sub - korting + fee };
}

// Een actieve klant: een live event met verkopen via het platform, en een tweede event als concept.
function bouwActief() {
  const r = reeks(20270620);
  const nu = Date.now(), vandaag = middernacht(nu);
  const d = leeg('Stichting Zomerfeest');
  d.org.contact_email = 'info@example.com';
  d.payments = { payout_mode: 'platform', has_key: false, key_mode: null, iban: 'NL91ABNA0417164300', holder: 'Stichting Zomerfeest' };

  const start = zaterdag(5, 20, 14, 30);
  const dagLabel = new Date(start).toLocaleDateString('nl-NL', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, (c) => c.toUpperCase());
  const ev = nieuwEvent(d, {
    id: 'vb-event-zomerfeest', name: 'Zomerfeest in het Park', starts_at: iso(start), ends_at: iso(start + 9 * UUR), location: 'Stadspark, Parkweg 1, Voorbeeldstad',
    description: 'Een middag en avond met livemuziek, eten van lokale koks en spelletjes voor jong en oud. Neem je eigen kleed mee.',
    capacity: 600, shop_live: true, created_at: iso(vandaag - 31 * DAG + 10 * UUR),
    shop: {
      brand: { primary: '#c8553d', bg: '#fbf6ec', surface: '#ffffff', text: '#23302b', font_heading: 'Fraunces', font_body: 'DM Sans', radius: 14, logo_url: LOGO, layout: 'list' },
      intro: 'Koop hier je tickets voor het Zomerfeest. Kinderen tot en met 12 jaar mogen gratis mee, maar hebben wel een eigen ticket nodig.',
      ticket_note: 'Laat je ticket bij de ingang scannen. Het terrein gaat om 13:30 uur open.',
      website_url: 'https://example.com', contact_email: 'info@example.com', lang: 'nl', show_remaining: true,
      fields: [{ key: 'vdieet', label: VRAAG_DIEET, type: 'text', required: false, options: [] }, { key: 'vnieuws', label: VRAAG_NIEUWS, type: 'checkbox', required: false, options: [] }],
    },
  });
  const soort = (id, name, price_cents, capacity, extra) => {
    const t = { id, event_id: ev.id, name, description: '', price_cents, capacity, min_per_order: 1, max_per_order: 10, admits: 1, hidden: false, vat_rate: 9,
      valid_label: dagLabel, active: true, sort: d.types.length + 1, sale_starts_at: null, sale_ends_at: null, ...extra };
    d.types.push(t);
    return t;
  };
  const vroeg = soort('vb-type-vroeg', 'Early bird', 1750, 60, { description: 'Voor de snelle beslissers. Op is op.' });
  const regulier = soort('vb-type-regulier', 'Regulier', 2250, 400, { description: 'Toegang voor één persoon.' });
  const duo = soort('vb-type-duo', 'Duoticket', 4000, 50, { description: 'Eén ticket voor twee personen.', admits: 2, max_per_order: 5 });
  const kind = soort('vb-type-kind', 'Kinderticket', 0, 100, { description: 'Voor kinderen tot en met 12 jaar, alleen samen met een volwassene.', max_per_order: 6 });
  const gast = soort('vb-type-gast', 'Gastenlijst', 0, 40, { description: 'Alleen zichtbaar met de code voor genodigden.', hidden: true, max_per_order: 2 });

  const vroeg10 = { id: 'vb-code-vroeg10', event_id: ev.id, code: 'VROEG10', kind: 'percent', value: 10, max_uses: null, used_count: 0, active: true, starts_at: null, ends_at: iso(vandaag - 16 * DAG), applies_to: null };
  const zomer5 = { id: 'vb-code-zomer5', event_id: ev.id, code: 'ZOMER5', kind: 'amount', value: 500, max_uses: 25, used_count: 0, active: true, starts_at: null, ends_at: null, applies_to: [regulier.id] };
  const gasten = { id: 'vb-code-gasten', event_id: ev.id, code: 'GENODIGD', kind: 'percent', value: 100, max_uses: 40, used_count: 0, active: true, starts_at: null, ends_at: null, applies_to: [gast.id] };
  d.codes.push(vroeg10, zomer5, gasten);

  d.scan_links.push(
    { id: 'vb-scan-1', event_id: ev.id, label: 'Hoofdingang', token: tekens(r, 24, HEX), active: true, last_used_at: null },
    { id: 'vb-scan-2', event_id: ev.id, label: 'Ingang parkeerterrein', token: tekens(r, 24, HEX), active: true, last_used_at: null });

  const link = (code, label, clicks, dagen) => ({ id: 'vb-link-' + code, event_id: ev.id, code, label, clicks, created_at: iso(vandaag - dagen * DAG + 9 * UUR) });
  d.links.push(link('instagram-bio', 'Instagram-bio', 438, 27), link('nieuwsbrief', 'Nieuwsbrief', 264, 27), link('poster-met-qr', 'Poster met QR', 92, 24), link('partnerpagina', 'Partnerpagina', 57, 20));

  const bestelling = (wanneer, regels, opt = {}) => {
    const naam = `${VOORNAMEN[Math.floor(r() * VOORNAMEN.length)]} ${ACHTERNAMEN[Math.floor(r() * ACHTERNAMEN.length)]}`;
    const som = reken(d, regels, opt.code);
    const betaald = opt.status === 'pending' ? null : wanneer + (40 + Math.floor(r() * 140)) * 1000;
    const o = {
      id: nieuwId('order'), event_id: ev.id, order_token: tekens(r, 32, HEX), status: opt.status || 'paid', is_test: !!opt.test,
      buyer_name: naam, buyer_email: slugify(naam).replace(/-/g, '.') + '@example.com', ...som, discount_code: opt.code ? opt.code.code : null,
      created_at: iso(wanneer), paid_at: betaald ? iso(betaald) : null, refunded_at: null, custom: opt.custom || {}, source: opt.source || 'shop',
      tracking_code: opt.via || null, mail_sent_at: betaald ? iso(betaald + 4000) : null, payout_id: null, refund_payout_id: null,
      items: regels.map((i) => ({ ...i })), tickets: [],
    };
    if (betaald) for (const i of regels) for (let k = 0; k < i.qty; k++) o.tickets.push({ id: nieuwId('ticket'), code: tekens(r, 12, CODE), status: 'valid', holder_name: naam, used_at: null, type_id: i.type_id });
    if (opt.code && betaald && !opt.test) opt.code.used_count++;
    d.orders.push(o);
    return o;
  };
  const regel = (t, qty) => ({ type_id: t.id, name: t.name, qty, unit_price_cents: t.price_cents });

  // Verkoop van de afgelopen weken: een drukke start met early birds, daarna een rustige stroom.
  const PER_DAG = [5, 6, 4, 3, 3, 2, 2, 1, 2, 3, 1, 1, 2, 0, 2, 1, 3, 2, 1, 2, 1, 2, 3, 2, 2, 1, 2];
  let vroegOver = vroeg.capacity;
  PER_DAG.forEach((aantal, idx) => {
    const terug = PER_DAG.length - 1 - idx;
    for (let k = 0; k < aantal; k++) {
      let wanneer = vandaag - terug * DAG + (8 + r() * 14.5) * UUR;
      if (wanneer > nu - 30 * 60000) wanneer = nu - (30 + r() * 150) * 60000;
      const basis = () => (vroegOver > 0 ? vroeg : regulier);
      const neem = (t, qty) => { if (t === vroeg) { qty = Math.min(qty, vroegOver); vroegOver -= qty; } return regel(t, qty); };
      const x = r();
      let regels, code = null;
      if (x < 0.5) regels = [neem(basis(), [1, 2, 2, 2, 3, 4][Math.floor(r() * 6)])];
      else if (x < 0.68) regels = [regel(duo, r() < 0.85 ? 1 : 2)];
      else if (x < 0.84) regels = [neem(basis(), 2), regel(kind, 1 + Math.floor(r() * 2))];
      else if (terug >= 17) { regels = [neem(basis(), 1 + Math.floor(r() * 2))]; code = vroeg10; }
      else { regels = [regel(regulier, 1 + Math.floor(r() * 2))]; code = zomer5; }
      const v = r();
      const via = v < 0.3 ? 'instagram-bio' : v < 0.52 ? 'nieuwsbrief' : v < 0.6 ? (terug <= 24 ? 'poster-met-qr' : null) : v < 0.66 ? (terug <= 20 ? 'partnerpagina' : null) : null;
      const custom = {};
      if (r() < 0.2) custom[VRAAG_DIEET] = DIEET[Math.floor(r() * DIEET.length)];
      if (r() < 0.45) custom[VRAAG_NIEUWS] = true;
      bestelling(wanneer, regels, { code, via, custom, source: via === 'instagram-bio' || via === 'poster-met-qr' ? 'shop' : r() < 0.45 ? 'embed' : 'shop' });
    }
  });

  // Uitbetalingen van de twee vorige weken. Wat daarna betaald is, staat nog open als saldo.
  const grens = maandag(nu);
  const betaalUit = (tot) => {
    const set = d.orders.filter((o) => o.status === 'paid' && !o.is_test && !o.payout_id && Date.parse(o.paid_at) < tot);
    if (!set.length) return;
    const klaar = tot + DAG + 10.2 * UUR;
    const p = { id: nieuwId('payout'), amount_cents: set.reduce((s, o) => s + o.total_cents - o.fee_cents, 0), orders: set.length, created_at: iso(klaar),
      reference: `ENTREE-${ymd(klaar).replace(/-/g, '')}-${tekens(r, 6, HEX).toUpperCase()}`, iban: d.payments.iban };
    set.forEach((o) => { o.payout_id = p.id; });
    d.payouts.push(p);
  };
  betaalUit(grens - 14 * DAG);
  betaalUit(grens - 7 * DAG);

  // Eén terugbetaalde bestelling (nog niet uitbetaald, dus zonder gevolgen voor eerdere uitbetalingen).
  const open = d.orders.filter((o) => o.status === 'paid' && !o.payout_id && !o.discount_code);
  const terug = open.find((o) => Date.parse(o.paid_at) < nu - 2 * DAG) || open[0];
  if (terug) {
    terug.status = 'refunded';
    terug.refunded_at = iso(Math.min(nu - 20 * 60000, Date.parse(terug.paid_at) + 1.6 * DAG));
    terug.tickets.forEach((t) => { t.status = 'void'; });
  }
  // Eén bestelling die nog op de betaling wacht, en de testbestelling van de organisator zelf.
  bestelling(nu - 14 * 60000, [regel(regulier, 2)], { status: 'pending', source: 'embed' });
  const test = bestelling(vandaag - 28 * DAG + 16.4 * UUR, [regel(regulier, 1)], { test: true });
  test.buyer_name = 'Test Bestelling'; test.buyer_email = VOORBEELD_EMAIL; test.tickets.forEach((t) => { t.holder_name = test.buyer_name; });

  // Tweede event: een concept dat nog niet af is.
  const bios = zaterdag(7, 22, 20, 30);
  const ev2 = nieuwEvent(d, { id: 'vb-event-bioscoop', name: 'Openluchtbioscoop in het Park', starts_at: iso(bios), ends_at: null, location: 'Stadspark, Parkweg 1, Voorbeeldstad',
    description: '', created_at: iso(vandaag - 3 * DAG + 15 * UUR) });
  d.types.push({ id: 'vb-type-bios', event_id: ev2.id, name: 'Regulier', description: 'Toegang voor één persoon.', price_cents: 1250, capacity: 150, min_per_order: 1, max_per_order: 10, admits: 1, hidden: false, vat_rate: 9,
    valid_label: '', active: true, sort: 1, sale_starts_at: null, sale_ends_at: null });
  return d;
}

// Een zakelijke klant: een event waar gasten zich aanmelden, met een uitnodigingslijst van veertig mensen
// in alle statussen. Het event is vandaag, zodat de eerste gasten al zijn ingecheckt.
const BEDRIJVEN = ['Bouwgroep Noord', 'Van Dijk Installatietechniek', 'Gemeente Voorbeeldstad', 'Studio Kade', 'Hofman & Partners', 'Woonstichting De Linde', 'Ingenieursbureau Delta',
  'Groenrijk Advies', 'Meridiaan Architecten', 'Stadsregio Oost', 'Kozijn & Co', 'Betonwerk Midden', 'Lumen Energie', 'Hogeschool Voorbeeldstad'];
const FUNCTIES = ['Projectleider', 'Directeur', 'Adviseur duurzaamheid', 'Architect', 'Inkoper', 'Beleidsmedewerker', 'Werkvoorbereider', 'Accountmanager', 'Programmamanager', 'Constructeur', 'Docent bouwkunde', 'Bestuurder'];
function bouwZakelijk() {
  const r = reeks(20261129);
  const nu = Date.now(), vandaag = middernacht(nu);
  const d = leeg('Platform Circulair Bouwen');
  d.org.contact_email = 'info@example.com';
  const start = vandaag + 13 * UUR;
  const ev = nieuwEvent(d, {
    id: 'vb-event-kennisdag', name: 'Kennisdag Circulair Bouwen', starts_at: iso(start), ends_at: iso(start + 5 * UUR), location: 'De Fabriek, Havenkade 12, Voorbeeldstad',
    description: 'Een middag met drie praktijksessies over circulair bouwen, afgesloten met een borrel.', capacity: 180, shop_live: true, created_at: iso(vandaag - 24 * DAG + 10 * UUR),
    shop: {
      brand: { primary: '#1d5c4d', bg: '#f6f4ee', surface: '#ffffff', text: '#1f2a27', font_heading: 'Barlow Condensed', font_body: 'Barlow', radius: 4, logo_url: LOGO.replace('%23c8553d', '%231d5c4d'), layout: 'list' },
      intro: 'Meld je aan voor de Kennisdag. Deelname is gratis, het aantal plekken is beperkt.',
      ticket_note: 'Neem je QR-code mee. Bij de balie ligt je badge klaar.', website_url: 'https://example.com', contact_email: 'info@example.com', lang: 'nl', show_remaining: false,
      fields: [{ key: 'vdieet', label: VRAAG_DIEET, type: 'text', required: false, options: [] }],
    },
  });
  d.kinds[ev.id] = 'registratie';
  d.regs[ev.id] = { company: 'required', job_title: 'optional', network: true, cancel: true, deadline: iso(start - 2 * UUR), welcome: 'Parkeren kan gratis op het terrein van De Fabriek. De inloop begint om 12:30 uur.', approval: true, waitlist: true, colleagues: 2,
    badge: { format: 'a6', show_company: true, show_job: true, show_type: true, show_qr: true, accent: 'type' } };
  const soort = (id, name, capacity, description) => {
    const t = { id, event_id: ev.id, name, description, price_cents: 0, capacity, min_per_order: 1, max_per_order: 1, admits: 1, hidden: false, vat_rate: 21, valid_label: '', active: true, sort: d.types.length + 1, sale_starts_at: null, sale_ends_at: null };
    d.types.push(t); return t;
  };
  const deelnemer = soort('vb-type-deelnemer', 'Deelnemer', 150, 'Voor relaties, leden en andere belangstellenden.');
  const spreker = soort('vb-type-spreker', 'Spreker', 12, 'Voor sprekers en sessieleiders.');
  const pers = soort('vb-type-pers', 'Pers', 1, 'Voor journalisten en vakmedia.');
  d.scan_links.push({ id: 'vb-scan-balie', event_id: ev.id, label: 'Balie entree', token: tekens(r, 24, HEX), active: true, last_used_at: iso(nu - 4 * 60000) });

  // Eén aankoop: een bundel van 25, twee weken geleden online betaald.
  const koop = vandaag - 12 * DAG + 11.3 * UUR;
  d.credits.purchases.push({ id: nieuwId('aankoop'), bundle: 'b25', credits: 25, amount_cents: 2375, vat_cents: 499, total_cents: 2874, status: 'paid', created_at: iso(koop), invoice_no: `ACT-${new Date(koop).getFullYear()}-0412` });
  d.credits.ledger.push({ created_at: iso(koop + 60000), delta: 25, reason: 'purchase', label: 'Bundel van 25 aanmeldingen' });

  // Veertig mensen: 14 aangemeld, 6 ingecheckt, 8 uitgenodigd, 4 afgemeld, 5 nog niet uitgenodigd, 3 geannuleerd.
  const STATUS = [].concat(Array(14).fill('registered'), Array(6).fill('checked_in'), Array(8).fill('invited'), Array(4).fill('declined'), Array(5).fill('new'), Array(3).fill('cancelled'));
  const zonderUitnodiging = new Set([3, 9, 12, 17]);   // meldden zich aan via de algemene link
  const opRij = {};
  STATUS.forEach((status, i) => {
    const naam = `${VOORNAMEN[i % VOORNAMEN.length]} ${ACHTERNAMEN[(i * 7 + 3 + Math.floor(i / VOORNAMEN.length) * 5) % ACHTERNAMEN.length]}`;
    const mens = { name: naam, email: slugify(naam).replace(/-/g, '.') + '@example.com', company: BEDRIJVEN[(i * 5 + 2) % BEDRIJVEN.length], job_title: i % 9 === 4 ? '' : FUNCTIES[(i * 3 + 1) % FUNCTIES.length] };
    const type = i === 1 || i === 15 ? spreker : i === 6 ? pers : deelnemer;
    const uitgenodigd = vandaag - (20 - (i % 4)) * DAG + (9 + r() * 6) * UUR;
    let inv = null;
    if (!zonderUitnodiging.has(i)) {
      inv = { id: nieuwId('uitn'), event_id: ev.id, ...mens, status: 'new', invited_at: null, reminded_at: null, order_id: null, created_at: iso(vandaag - 22 * DAG + 14 * UUR) };
      if (status !== 'new') inv.invited_at = iso(uitgenodigd);
      if (status === 'invited') { inv.status = 'invited'; if (i % 2 === 0) inv.reminded_at = iso(vandaag - 5 * DAG + 9.5 * UUR); }
      if (status === 'declined') inv.status = 'declined';
      d.invites.push(inv);
    }
    if (!['registered', 'checked_in', 'cancelled'].includes(status)) return;
    const wanneer = Math.min(nu - 3 * UUR, (inv ? uitgenodigd : vandaag - 15 * DAG) + (0.2 + r() * 9) * DAG);
    const custom = {};
    if (i % 5 === 2) custom[VRAAG_DIEET] = DIEET[i % DIEET.length];
    const o = {
      id: nieuwId('order'), event_id: ev.id, order_token: tekens(r, 32, HEX), status: 'paid', is_test: false, buyer_name: mens.name, buyer_email: mens.email,
      discount_cents: 0, fee_cents: 0, total_cents: 0, discount_code: null, created_at: iso(wanneer), paid_at: iso(wanneer), refunded_at: null, custom,
      source: inv ? (i === 5 ? 'manual' : 'shop') : i === 9 ? 'embed' : i === 17 ? 'door' : 'shop', tracking_code: null, mail_sent_at: iso(wanneer + 4000), payout_id: null, refund_payout_id: null,
      items: [{ type_id: type.id, name: type.name, qty: 1, unit_price_cents: 0 }],
      tickets: [{ id: nieuwId('ticket'), code: tekens(r, 12, CODE), status: 'valid', holder_name: mens.name, used_at: null, type_id: type.id, badge_printed_at: null }],
      company: mens.company, job_title: mens.job_title, network: i % 4 !== 3, invite_id: inv ? inv.id : null, reg_cancelled: false,
    };
    d.orders.push(o); opRij[i] = o;
    d.credits.ledger.push({ created_at: o.paid_at, delta: -1, reason: 'registration', label: `${mens.name} · ${ev.name}` });
    if (inv) { inv.status = 'registered'; inv.order_id = o.id; }
    const t = o.tickets[0];
    if (status === 'checked_in') { t.status = 'used'; t.used_at = iso(nu - (6 + i * 4 + r() * 3) * 60000); t.badge_printed_at = t.used_at; if (o.source === 'door') { o.created_at = o.paid_at = t.used_at; } }
    else if (status === 'registered' && i % 3 === 0) t.badge_printed_at = iso(vandaag - DAG + 16 * UUR);
    if (status === 'cancelled') {
      const weg = Math.min(nu - UUR, wanneer + (1 + r() * 3) * DAG);
      o.status = 'refunded'; o.refunded_at = iso(weg); o.reg_cancelled = true; t.status = 'void';
      d.credits.ledger.push({ created_at: iso(weg), delta: 1, reason: 'cancel', label: `${mens.name} · ${ev.name}` });
    }
  });
  // Goedkeuren en wachtlijst staan aan: drie aanvragen wachten op akkoord, twee journalisten staan op de wachtlijst
  // voor het volle type Pers en één aanvraag is eerder afgewezen.
  [['Noor van Leeuwen', 'Atelier Rond', 'Ontwerper', deelnemer, 'pending', 26], ['Ruben Achterberg', 'Sloopwerken Zuid', 'Bedrijfsleider', deelnemer, 'pending', 9], ['Fenna Kooistra', 'Provincie Voorbeeld', '', deelnemer, 'pending', 4],
    ['Thijs Molenaar', 'Vakblad Bouwwereld', 'Redacteur', pers, 'waitlist', 50], ['Iris Verbeek', 'Cobouw Regio', 'Journalist', pers, 'waitlist', 31], ['Stef Brouwer', 'Onbekend BV', 'Verkoper', deelnemer, 'rejected', 70]].forEach(([name, company, job_title, type, status, uur], i) => {
    d.requests.push({ id: nieuwId('aanvraag'), event_id: ev.id, name, email: slugify(name).replace(/-/g, '.') + '@example.com', company, job_title, type_id: type.id, status, created_at: iso(nu - uur * UUR),
      custom: {} });
  });
  // Collega's mee aanmelden staat aan: drie gasten zijn door een collega aangemeld en nemen diens bedrijf over.
  [[4, 0], [7, 0], [16, 14]].forEach(([wie, door]) => { if (opRij[wie] && opRij[door]) { opRij[wie].registered_by = opRij[door].id; opRij[wie].company = opRij[door].company; opRij[wie].invite_id = null; } });
  d.invites = d.invites.filter((i) => !i.order_id || d.orders.some((o) => o.invite_id === i.id));
  // Het programma: een plenaire opening en twee rondes. Eén sessie zit vol en één staat nog uit.
  const sessie = (title, round, van, tot, location, speaker, capacity, description, active = true) => {
    const x = { id: nieuwId('sessie'), event_id: ev.id, title, description, speaker, location, round, starts_at: iso(start + van * 60000), ends_at: iso(start + tot * 60000), capacity, sort: d.sessions.length + 1, active };
    d.sessions.push(x); return x;
  };
  const plenair = sessie('Opening: de staat van circulair bouwen', '', 0, 30, 'Grote zaal', 'Marieke Hofman, voorzitter', null, 'Waar staat de sector en wat is er het afgelopen jaar veranderd.');
  const ronde1 = [sessie('Houtbouw in de praktijk', 'Ronde 1', 45, 90, 'Zaal 1', 'Joris van Dam, Bouwgroep Noord', 40, 'Drie opgeleverde projecten en wat er anders ging dan gepland.'),
    sessie('Hergebruik van beton', 'Ronde 1', 45, 90, 'Zaal 2', 'Yara Smits, Betonwerk Midden', 30, 'Van sloop naar nieuw casco: wat kan er nu al en wat nog niet.'),
    sessie('Materialenpaspoort invullen', 'Ronde 1', 45, 90, 'Werkplaats', 'Koen Dekker, Ingenieursbureau Delta', 5, 'Werksessie met je eigen project. Neem een laptop mee.')];
  const ronde2 = [sessie('Rondleiding door de werkplaats', 'Ronde 2', 105, 150, 'Verzamelen bij de balie', '', 12, 'In kleine groepen langs de proefopstellingen.'),
    sessie('Aanbesteden op hergebruik', 'Ronde 2', 105, 150, 'Zaal 1', 'Femke Brouwer, Gemeente Voorbeeldstad', 40, ''),
    sessie('Losmaakbaar detailleren', 'Ronde 2', 105, 150, 'Zaal 2', 'Nog niet bekend', 30, '', false)];
  const vol = (x) => x.capacity != null && d.choices.filter((c) => c.session_id === x.id).length >= x.capacity;
  const kies = (o, lijst, n) => { for (let k = 0; k < lijst.length; k++) { const x = lijst[(n + k) % lijst.length]; if (x.active && !vol(x)) { d.choices.push({ session_id: x.id, order_id: o.id }); return; } } };
  Object.keys(opRij).forEach((k) => {
    const i = Number(k), o = opRij[i];
    if (i % 7 !== 6) d.choices.push({ session_id: plenair.id, order_id: o.id });
    if (i % 9 !== 8) kies(o, ronde1, i % 5 === 0 ? 2 : i % 2);
    if (i % 4 !== 3) kies(o, ronde2, i % 3 === 0 ? 0 : 1);
  });
  // De enquête staat klaar met het voorstel van drie vragen, maar is nog niet verstuurd: het event is vandaag.
  d.surveys[ev.id] = { enabled: true, anonymous: false, intro: 'Bedankt dat je erbij was. Met je antwoorden maken we de volgende Kennisdag beter.', questions: kopie(ENQUETE_BASIS.questions) };
  bouwLedenmiddag(d, r, vandaag, ev.shop.brand);
  // De testaanmelding van de organisator zelf: kost geen tegoed.
  d.orders.push({ id: nieuwId('order'), event_id: ev.id, order_token: tekens(r, 32, HEX), status: 'paid', is_test: true, buyer_name: 'Test Aanmelding', buyer_email: VOORBEELD_EMAIL,
    discount_cents: 0, fee_cents: 0, total_cents: 0, discount_code: null, created_at: iso(vandaag - 23 * DAG + 15 * UUR), paid_at: iso(vandaag - 23 * DAG + 15 * UUR), refunded_at: null, custom: {},
    source: 'shop', tracking_code: null, mail_sent_at: iso(vandaag - 23 * DAG + 15 * UUR), payout_id: null, refund_payout_id: null, items: [{ type_id: deelnemer.id, name: deelnemer.name, qty: 1, unit_price_cents: 0 }],
    tickets: [{ id: nieuwId('ticket'), code: tekens(r, 12, CODE), status: 'valid', holder_name: 'Test Aanmelding', used_at: null, type_id: deelnemer.id, badge_printed_at: null }],
    company: 'Platform Circulair Bouwen', job_title: '', network: false, invite_id: null, reg_cancelled: false });

  // Tweede event: een gewone ticketshop als concept, zodat je beide soorten naast elkaar ziet.
  const borrel = zaterdag(0, 16, 16, 20);
  const ev2 = nieuwEvent(d, { id: 'vb-event-nieuwjaar', name: 'Nieuwjaarsdiner voor leden', starts_at: iso(borrel), ends_at: null, location: 'De Fabriek, Havenkade 12, Voorbeeldstad', description: '', created_at: iso(vandaag - 2 * DAG + 15 * UUR) });
  d.types.push({ id: 'vb-type-diner', event_id: ev2.id, name: 'Diner', description: 'Driegangendiner met wijn.', price_cents: 6500, capacity: 80, min_per_order: 1, max_per_order: 4, admits: 1, hidden: false, vat_rate: 9,
    valid_label: '', active: true, sort: 1, sale_starts_at: null, sale_ends_at: null });
  d.credits.ledger.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return d;
}

// Een event van drie weken geleden: iedereen is binnen geweest, de enquête is verstuurd en 31 gasten hebben hem ingevuld.
const ENQUETE_BASIS = { enabled: false, anonymous: false, intro: '', questions: [
  { key: 'waardering', label: 'Wat vond je van het event?', type: 'rating', options: [], required: true },
  { key: 'aanbevelen', label: 'Hoe waarschijnlijk is het dat je dit event aanbeveelt aan een collega?', type: 'nps', options: [], required: false },
  { key: 'beter', label: 'Wat kan er beter?', type: 'text', options: [], required: false }] };
const OPEN_ANTWOORDEN = ['De sessies waren goed, maar de pauze tussen de rondes was te kort om van zaal te wisselen.', 'Meer tijd voor vragen na de plenaire opening.', 'Graag de presentaties achteraf delen.',
  'De rondleiding was het hoogtepunt. Volgend jaar graag met meer plekken, hij zat snel vol.', 'Prima middag. De koffie was op voordat de tweede ronde begon.', 'Het was lastig parkeren. Een routebeschrijving in de bevestigingsmail had geholpen.',
  'Ik miste voorbeelden uit de utiliteitsbouw, het ging vooral over woningen.', 'Goed georganiseerd, niets aan veranderen.', 'De zaal voor biobased isoleren was te klein, een deel stond achterin.',
  'Fijn dat je vooraf een sessie kon kiezen. Een korte omschrijving per sessie zou helpen bij het kiezen.', 'De borrel mag wat mij betreft langer duren, daar leg je de contacten.', 'Het geluid in de Raadzaal was achterin slecht te volgen.',
  'Meer ruimte om zelf een casus in te brengen.', 'Liever op een dinsdag of donderdag.'];
function bouwLedenmiddag(d, r, vandaag, brand) {
  const start = vandaag - 21 * DAG + 14 * UUR;
  const ev = nieuwEvent(d, { id: 'vb-event-ledenmiddag', name: 'Ledenmiddag Circulair Bouwen', starts_at: iso(start), ends_at: iso(start + 4 * UUR), location: 'Stadskantoor, Marktplein 1, Voorbeeldstad',
    description: 'De jaarlijkse middag voor leden, met twee rondes sessies en een borrel.', capacity: 60, shop_live: true, created_at: iso(vandaag - 39 * DAG + 9 * UUR),
    shop: { brand: kopie(brand), intro: 'Meld je aan voor de Ledenmiddag.', contact_email: 'info@example.com', lang: 'nl', show_remaining: false, fields: [] } });
  d.kinds[ev.id] = 'registratie';
  d.regs[ev.id] = { ...kopie(REG_BASIS), deadline: iso(start - DAG) };
  const type = { id: 'vb-type-lid', event_id: ev.id, name: 'Lid', description: '', price_cents: 0, capacity: 60, min_per_order: 1, max_per_order: 1, admits: 1, hidden: false, vat_rate: 21, valid_label: '', active: true, sort: 1, sale_starts_at: null, sale_ends_at: null };
  d.types.push(type);
  const koop = vandaag - 38 * DAG + 10 * UUR;
  d.credits.purchases.push({ id: nieuwId('aankoop'), bundle: 'b100', credits: 100, amount_cents: 8900, vat_cents: 1869, total_cents: 10769, status: 'paid', created_at: iso(koop), invoice_no: `ACT-${new Date(koop).getFullYear()}-0371` });
  d.credits.ledger.push({ created_at: iso(koop + 60000), delta: 100, reason: 'purchase', label: 'Bundel van 100 aanmeldingen' });
  const sessie = (title, round, van, tot, location, speaker, capacity) => {
    const x = { id: nieuwId('sessie'), event_id: ev.id, title, description: '', speaker, location, round, starts_at: iso(start + van * 60000), ends_at: iso(start + tot * 60000), capacity, sort: d.sessions.length + 1, active: true };
    d.sessions.push(x); return x;
  };
  const plenair = sessie('Welkom en terugblik op het jaar', '', 0, 30, 'Raadzaal', 'Marieke Hofman, voorzitter', null);
  const ronde1 = [sessie('Circulair slopen: lessen uit drie projecten', 'Ronde 1', 45, 90, 'Raadzaal', 'Ruben Achterberg, Sloopwerken Zuid', 30), sessie('Biobased isoleren', 'Ronde 1', 45, 90, 'Kamer 2.14', 'Noor van Leeuwen, Atelier Rond', 20)];
  const ronde2 = [sessie('Subsidies en regelingen in 2027', 'Ronde 2', 105, 150, 'Raadzaal', 'Thijs Peters, Provincie Voorbeeld', 30), sessie('Rondleiding door het materialendepot', 'Ronde 2', 105, 150, 'Verzamelen in de hal', '', 15)];
  const vol = (x) => x.capacity != null && d.choices.filter((c) => c.session_id === x.id).length >= x.capacity;
  const kies = (o, lijst, n) => { for (let k = 0; k < lijst.length; k++) { const x = lijst[(n + k) % lijst.length]; if (!vol(x)) { d.choices.push({ session_id: x.id, order_id: o.id }); return; } } };
  const gezien = new Set(), binnen = [];
  for (let i = 0, n = 0; n < 44 && i < 400; i++) {
    const naam = `${VOORNAMEN[(i + 5) % VOORNAMEN.length]} ${ACHTERNAMEN[(i * 5 + 1 + Math.floor(i / VOORNAMEN.length) * 3) % ACHTERNAMEN.length]}`;
    if (gezien.has(naam)) continue;
    gezien.add(naam); n++;
    const wanneer = start - (2 + r() * 14) * DAG, erbij = n % 7 !== 0;
    const o = { id: nieuwId('order'), event_id: ev.id, order_token: tekens(r, 32, HEX), status: 'paid', is_test: false, buyer_name: naam, buyer_email: slugify(naam).replace(/-/g, '.') + '@example.com',
      discount_cents: 0, fee_cents: 0, total_cents: 0, discount_code: null, created_at: iso(wanneer), paid_at: iso(wanneer), refunded_at: null, custom: {}, source: 'shop', tracking_code: null, mail_sent_at: iso(wanneer + 4000),
      payout_id: null, refund_payout_id: null, items: [{ type_id: type.id, name: type.name, qty: 1, unit_price_cents: 0 }],
      tickets: [{ id: nieuwId('ticket'), code: tekens(r, 12, CODE), status: erbij ? 'used' : 'valid', holder_name: naam, used_at: erbij ? iso(start - (5 + r() * 40) * 60000) : null, type_id: type.id, badge_printed_at: iso(start - DAG) }],
      company: BEDRIJVEN[(i * 3 + 1) % BEDRIJVEN.length], job_title: n % 8 === 3 ? '' : FUNCTIES[(i * 5 + 2) % FUNCTIES.length], network: n % 5 !== 0, invite_id: null, reg_cancelled: false };
    d.orders.push(o);
    d.credits.ledger.push({ created_at: o.paid_at, delta: -1, reason: 'registration', label: `${naam} · ${ev.name}` });
    if (n % 6 !== 5) d.choices.push({ session_id: plenair.id, order_id: o.id });
    kies(o, ronde1, n % 3 === 0 ? 1 : 0); kies(o, ronde2, n % 2);
    if (erbij) binnen.push(o);
  }
  // De enquête: vijf vragen, de ochtend na het event verstuurd aan wie is ingecheckt.
  const keuzes = ronde1.concat(ronde2).map((x) => x.title);
  d.surveys[ev.id] = { enabled: true, anonymous: false, intro: 'Bedankt dat je erbij was. Met je antwoorden maken we de volgende Ledenmiddag beter. Invullen kost een paar minuten.', questions: [
    { key: 'waardering', label: 'Wat vond je van de Ledenmiddag?', type: 'rating', options: [], required: true },
    { key: 'aanbevelen', label: 'Hoe waarschijnlijk is het dat je deze middag aanbeveelt aan een collega?', type: 'nps', options: [], required: false },
    { key: 'sessie', label: 'Welke sessie vond je het meest waardevol?', type: 'choice', options: keuzes, required: false },
    { key: 'locatie', label: 'Wat vond je van de locatie?', type: 'rating', options: [], required: false },
    { key: 'beter', label: 'Wat kan er beter?', type: 'text', options: [], required: false }] };
  const verstuurd = start + 19 * UUR;
  d.surveySent[ev.id] = { at: iso(verstuurd), count: binnen.length };
  const gewogen = (paren) => { const tot = paren.reduce((a, p) => a + p[1], 0); let x = r() * tot; for (const [v, w] of paren) { x -= w; if (x < 0) return v; } return paren[0][0]; };
  let open = 0;
  binnen.slice(0, 31).forEach((o, i) => {
    const cijfer = gewogen([[5, 12], [4, 13], [3, 4], [2, 2]]);
    const answers = { waardering: String(cijfer) };
    if (i % 12 !== 11) answers.aanbevelen = String(cijfer >= 5 ? gewogen([[10, 5], [9, 6], [8, 2]]) : cijfer === 4 ? gewogen([[9, 3], [8, 7], [7, 4]]) : cijfer === 3 ? gewogen([[7, 2], [6, 3], [5, 1]]) : gewogen([[4, 1], [3, 1]]));
    if (i % 9 !== 8) answers.sessie = gewogen([[keuzes[0], 9], [keuzes[1], 5], [keuzes[2], 6], [keuzes[3], 10]]);
    if (i % 5 !== 4) answers.locatie = String(gewogen([[5, 6], [4, 10], [3, 7], [2, 2], [1, 1]]));
    if (i % 2 === 0 && open < OPEN_ANTWOORDEN.length) answers.beter = OPEN_ANTWOORDEN[open++];
    d.surveyAnswers.push({ event_id: ev.id, order_id: o.id, created_at: iso(verstuurd + (0.4 + r() * (i < 20 ? 30 : 150)) * UUR), answers });
    d.surveyDone.push(o.id);
  });
}

// ---------- zakelijke events: afgeleide gegevens ----------
const GRATIS = 25;
const BUNDELS = [{ id: 'b25', credits: 25, price_cents: 2375 }, { id: 'b100', credits: 100, price_cents: 8900 }, { id: 'b500', credits: 500, price_cents: 39500 }, { id: 'b2000', credits: 2000, price_cents: 119000 }];
const REG_BASIS = { company: 'required', job_title: 'optional', network: true, cancel: true, deadline: null, welcome: '', approval: false, waitlist: false, colleagues: 0, badge: { format: 'a6', show_company: true, show_job: true, show_type: true, show_qr: true, accent: 'brand' } };
const MAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const soortVan = (d, id) => (d.kinds[id] === 'registratie' ? 'registratie' : 'tickets');
const regVan = (d, id) => kopie(d.regs[id] || REG_BASIS);
const tegoed = (d) => d.credits.ledger.reduce((s, x) => s + x.delta, 0);
// Creditnota's bij een aankoop en hoeveel er nog terugbetaald kan worden.
const EU_LANDEN = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
// De btw-regel van een aankoop: Nederland 21%, ander EU-land met btw-nummer verlegd, buiten de EU geen Nederlandse btw.
const landVan = (x) => String((x.billing || {}).country || 'NL').toUpperCase();
const btwRegel = (land, nummer) => (land === 'NL' ? 'nl' : EU_LANDEN.includes(land) ? (nummer ? 'reverse' : 'nl') : 'outside_eu');
const regelVan = (x) => x.vat_mode || 'nl';
const notasVan = (x) => (Array.isArray(x.credit_notes) ? x.credit_notes : []);
const terugTeBetalen = (x) => (x.status === 'paid' || x.status === 'invoice' ? Math.max(0, x.credits - notasVan(x).reduce((a, n) => a + n.credits, 0)) : 0);
const isAanmelding = (o) => o.status === 'paid' || o.reg_cancelled;
// Het programma van een event op begintijd, en de bezetting van een sessie (alleen echte, geldige aanmeldingen).
const sessiesVan = (d, eventId) => d.sessions.filter((x) => x.event_id === eventId).sort((a, b) => String(a.starts_at || '9').localeCompare(String(b.starts_at || '9')) || a.sort - b.sort || String(a.title).localeCompare(String(b.title), 'nl'));
const kiezers = (d, x) => d.choices.filter((c) => c.session_id === x.id).map((c) => d.orders.find((o) => o.id === c.order_id)).filter((o) => o && o.status === 'paid' && !o.reg_cancelled && !o.is_test);
const sessieUit = (d, x) => ({ id: x.id, title: x.title, description: x.description || '', speaker: x.speaker || '', location: x.location || '', round: x.round || '', starts_at: x.starts_at || null, ends_at: x.ends_at || null,
  capacity: x.capacity == null ? null : x.capacity, sort: x.sort, active: x.active !== false, taken: kiezers(d, x).length });
const tijdOf = (v) => { if (v == null || v === '') return null; const t = new Date(v); if (isNaN(t)) throw new Fout('bad_date'); return t.toISOString(); };
// De enquête opschonen zoals de server dat doet: lege vragen weg, hoogstens twaalf, nette sleutels en opties.
function enqueteSchoon(p) {
  const x = p && typeof p === 'object' ? p : {};
  if (!Array.isArray(x.questions)) return { ...kopie(ENQUETE_BASIS), enabled: x.enabled === true, anonymous: x.anonymous === true, intro: String(x.intro || '').slice(0, 600) };
  const keys = [], questions = [];
  for (const q of x.questions) {
    if (questions.length >= 12) break;
    const label = String((q && q.label) || '').trim().slice(0, 200);
    if (!label) continue;
    const n = questions.length + 1;
    let key = String(q.key || '').toLowerCase().replace(/[^a-z0-9_]/g, '') || 'vraag_' + n;
    while (keys.includes(key)) key += '_' + n;
    keys.push(key);
    const type = ['rating', 'nps', 'choice', 'text'].includes(q.type) ? q.type : 'text';
    questions.push({ key, label, type, options: type === 'choice' && Array.isArray(q.options) ? q.options.map((o) => String(o).trim().slice(0, 80)).filter(Boolean).slice(0, 10) : [], required: q.required === true });
  }
  return { enabled: x.enabled === true, anonymous: x.anonymous === true, intro: String(x.intro || '').slice(0, 600), questions };
}
const enqueteVan = (d, id) => enqueteSchoon(d.surveys[id]);
// Wie de enquête krijgt: aangemeld (of ingecheckt), met een e-mailadres, en nog niet ingevuld.
const enqueteOntvangers = (d, e, wie) => d.orders.filter((o) => o.event_id === e.id && o.status === 'paid' && !o.reg_cancelled && !o.is_test && o.buyer_email && !d.surveyDone.includes(o.id)
  && o.tickets.some((t) => t.status !== 'void' && (wie === 'registered' || t.status === 'used')));

// De gastenlijst: elke aanmelding is een regel, plus iedereen op de uitnodigingslijst zonder aanmelding.
function gastenVan(d, e) {
  const typeNaam = (id) => (d.types.find((t) => t.id === id) || {}).name || '';
  const uit = [];
  for (const o of d.orders) {
    if (o.event_id !== e.id || !isAanmelding(o)) continue;
    const t = o.tickets[0] || {}, inv = o.invite_id ? d.invites.find((x) => x.id === o.invite_id) : null;
    uit.push({ key: 'o-' + o.id, invite_id: o.invite_id || null, order_id: o.id, ticket_id: t.id || null, name: o.buyer_name, email: o.buyer_email, company: o.company || '', job_title: o.job_title || '', type: typeNaam(t.type_id),
      status: o.reg_cancelled ? 'cancelled' : t.status === 'used' ? 'checked_in' : 'registered', invited_at: inv ? inv.invited_at : null, reminded_at: inv ? inv.reminded_at : null, registered_at: o.paid_at, checked_in_at: t.used_at || null,
      source: o.source, network: !!o.network, custom: o.custom || {}, code: t.code || null, order_token: o.order_token, badge_printed_at: t.badge_printed_at || null, is_test: !!o.is_test,
      sessions: o.reg_cancelled ? [] : sessiesVan(d, e.id).filter((x) => d.choices.some((c) => c.session_id === x.id && c.order_id === o.id)).map((x) => x.title),
      registered_by_name: o.registered_by ? (d.orders.find((b) => b.id === o.registered_by) || {}).buyer_name || null : null });
  }
  for (const i of d.invites) {
    if (i.event_id !== e.id || (i.order_id && d.orders.some((o) => o.id === i.order_id && !o.reg_cancelled))) continue;
    if (i.order_id) continue;   // de geannuleerde aanmelding staat al in de lijst
    uit.push({ key: 'i-' + i.id, invite_id: i.id, order_id: null, ticket_id: null, name: i.name, email: i.email, company: i.company || '', job_title: i.job_title || '', type: '', status: i.status, invited_at: i.invited_at, reminded_at: i.reminded_at,
      registered_at: null, checked_in_at: null, source: null, network: false, custom: {}, code: null, order_token: null, badge_printed_at: null, is_test: false });
  }
  return uit.sort((a, b) => String(a.name).localeCompare(String(b.name), 'nl', { sensitivity: 'base' }));
}
// Aanvragen (wacht op goedkeuring, wachtlijst, afgewezen): nog geen aanmelding, dus zonder bestelling en ticket. Oudste eerst.
function aanvragenVan(d, e) {
  const typeNaam = (id) => (d.types.find((t) => t.id === id) || {}).name || '';
  return (d.requests || []).filter((q) => q.event_id === e.id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
    .map((q) => ({ key: 'r:' + q.id, request_id: q.id, invite_id: null, order_id: null, ticket_id: null, name: q.name, email: q.email, company: q.company || '', job_title: q.job_title || '', type: typeNaam(q.type_id), status: q.status,
      invited_at: null, reminded_at: null, registered_at: q.created_at, checked_in_at: null, source: 'shop', network: false, custom: q.custom || {}, code: null, order_token: null, badge_printed_at: null, is_test: false }));
}
function regStats(d, e) {
  const g = gastenVan(d, e).filter((x) => !x.is_test), inv = d.invites.filter((i) => i.event_id === e.id);
  const n = (s) => g.filter((x) => x.status === s).length;
  return { listed: inv.length, invited: inv.filter((i) => i.invited_at).length, registered: n('registered') + n('checked_in'), declined: n('declined'), cancelled: n('cancelled'), checked_in: n('checked_in'), no_response: n('invited'),
    pending: (d.requests || []).filter((q) => q.event_id === e.id && q.status === 'pending').length, waitlist: (d.requests || []).filter((q) => q.event_id === e.id && q.status === 'waitlist').length };
}
function ticketVan(d, id) { for (const o of d.orders) { const t = o.tickets.find((x) => x.id === id); if (t) return t; } return null; }
function meldAan(d, e, p, bron, ookVol) {
  const naam = String(p.name || '').trim().slice(0, 120), mail = String(p.email || '').trim().toLowerCase();
  if (naam.length < 2) throw new Fout('bad_name');
  if (mail ? !MAIL_OK.test(mail) : p.mail) throw new Fout('bad_email');
  const actief = d.types.filter((t) => t.event_id === e.id && t.active);
  const type = (p.ticket_type_id && actief.find((t) => t.id === p.ticket_type_id)) || actief[0];
  if (!type) throw new Fout('sold_out');
  if (!ookVol && type.capacity != null && verkocht(d, type.id) >= type.capacity) throw new Fout('sold_out');
  if (mail && d.orders.some((o) => o.event_id === e.id && o.status === 'paid' && !o.is_test && o.buyer_email === mail)) throw new Fout('already_registered');
  if (type.price_cents === 0 && tegoed(d) <= 0) throw new Fout('no_credits');
  const inv = p.invite_id ? d.invites.find((i) => i.id === p.invite_id && i.event_id === e.id) : null;
  const nu = iso(Date.now());
  const o = { id: nieuwId('order'), event_id: e.id, order_token: tekens(Math.random, 32, HEX), status: 'paid', is_test: false, buyer_name: naam, buyer_email: mail, discount_cents: 0, fee_cents: 0, total_cents: 0, discount_code: null,
    created_at: nu, paid_at: nu, refunded_at: null, custom: {}, source: bron, tracking_code: null, mail_sent_at: p.mail ? nu : null, payout_id: null, refund_payout_id: null,
    items: [{ type_id: type.id, name: type.name, qty: 1, unit_price_cents: 0 }],
    tickets: [{ id: nieuwId('ticket'), code: tekens(Math.random, 12, CODE), status: 'valid', holder_name: naam, used_at: null, type_id: type.id, badge_printed_at: null }],
    company: String(p.company || '').trim().slice(0, 120), job_title: String(p.job_title || '').trim().slice(0, 120), network: false, invite_id: inv ? inv.id : null, reg_cancelled: false };
  d.orders.push(o);
  if (inv) { inv.status = 'registered'; inv.order_id = o.id; }
  if (type.price_cents === 0) d.credits.ledger.push({ created_at: nu, delta: -1, reason: 'registration', label: `${naam} · ${e.name}` });
  return o;
}

// ---------- afgeleide cijfers (zelfde regels als de server) ----------
const telt = (o) => o.status === 'paid' && !o.is_test;
const netto = (o) => o.total_cents - o.fee_cents;
const geldig = (o) => o.tickets.filter((t) => t.status !== 'void').length;
function betaalwijze(d) {
  const p = d.payments;
  if (p.payout_mode === 'platform') return p.iban && p.holder ? 'platform' : 'none';
  return p.has_key ? p.key_mode || 'live' : 'none';
}
function verkocht(d, typeId) {
  const kort = Date.now() - 30 * 60000;
  return d.orders.filter((o) => !o.is_test && (o.status === 'paid' || (o.status === 'pending' && Date.parse(o.created_at) > kort)))
    .reduce((s, o) => s + o.items.filter((i) => i.type_id === typeId).reduce((n, i) => n + i.qty, 0), 0);
}
const eigenEvent = (d, id) => { const e = d.events.find((x) => x.id === id); if (!e) throw new Fout('forbidden'); return e; };
const typeUit = (d, t) => ({ id: t.id, name: t.name, description: t.description, price_cents: t.price_cents, capacity: t.capacity, min_per_order: t.min_per_order, max_per_order: t.max_per_order,
  admits: t.admits, hidden: t.hidden, vat_rate: t.vat_rate, valid_label: t.valid_label, active: t.active, sort: t.sort, sale_starts_at: t.sale_starts_at, sale_ends_at: t.sale_ends_at,
  sold: verkocht(d, t.id), has_orders: d.orders.some((o) => o.items.some((i) => i.type_id === t.id)) });
const orderRij = (o) => ({ id: o.id, ref: o.order_token.slice(0, 8).toUpperCase(), status: o.status, is_test: o.is_test, buyer_name: o.buyer_name, buyer_email: o.buyer_email,
  total_cents: o.total_cents, fee_cents: o.fee_cents, discount_cents: o.discount_cents, discount_code: o.discount_code, created_at: o.created_at, paid_at: o.paid_at, custom: o.custom, source: o.source,
  items: o.items.map((i) => ({ name: i.name, qty: i.qty, unit_price_cents: i.unit_price_cents })), tickets: o.tickets.length, used: o.tickets.filter((t) => t.status === 'used').length });
function saldo(d, tot) {
  return d.orders.filter((o) => telt(o) && !o.payout_id && (tot == null || Date.parse(o.paid_at) < tot)).reduce((s, o) => s + netto(o), 0);
}

// ---------- de functies van het dashboard ----------
const RPC = {
  entree_state(d) {
    const p = d.payments;
    return {
      role: 'admin', org: { ...d.org, ticketing: true },
      payments: { mode: betaalwijze(d), payout_mode: p.payout_mode, has_key: p.has_key, key_mode: p.key_mode, iban: p.iban, holder: p.holder, platform_available: true },
      is_platform: VOORBEELD === 'platform', fee_cents: d.fee_cents,
      events: d.events.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map((e) => {
        const paid = d.orders.filter((o) => o.event_id === e.id && telt(o));
        const brand = (e.shop && e.shop.brand) || {};
        return { id: e.id, name: e.name, slug: e.slug, starts_at: e.starts_at, ends_at: e.ends_at, location: e.location, shop_live: e.shop_live, archived: e.archived, created_at: e.created_at,
          logo_url: brand.logo_url || null, primary: brand.primary || null, types: d.types.filter((t) => t.event_id === e.id && t.active).length,
          tickets: paid.reduce((s, o) => s + geldig(o), 0), revenue_cents: paid.reduce((s, o) => s + netto(o), 0) };
      }),
    };
  },
  entree_org_save(d, p) {
    const naam = String(p.name || '').trim();
    if (naam) d.org.name = naam.slice(0, 80);
    if ('contact_email' in p) {
      const m = String(p.contact_email || '').trim().toLowerCase();
      if (m && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) throw new Fout('bad_email');
      d.org.contact_email = m;
    }
    return { ok: true };
  },
  entree_event_save(d, p) {
    if (!p.id) {
      const naam = String(p.name || '').trim().slice(0, 80);
      if (!naam) throw new Fout('name_required');
      const e = nieuwEvent(d, { name: naam, starts_at: p.starts_at || null, ends_at: p.ends_at || null, location: String(p.location || ''), description: String(p.description || ''), capacity: p.capacity ?? null, shop: p.shop || {} });
      return { ok: true, id: e.id, slug: e.slug };
    }
    const e = eigenEvent(d, p.id);
    if ('name' in p) { const naam = String(p.name || '').trim().slice(0, 80); if (!naam) throw new Fout('name_required'); e.name = naam; }
    for (const k of ['starts_at', 'ends_at', 'capacity']) if (k in p) e[k] = p[k] ?? null;
    for (const k of ['location', 'description']) if (k in p) e[k] = String(p[k] || '');
    if ('shop' in p) e.shop = kopie(p.shop) || {};
    if ('archived' in p) { e.archived = !!p.archived; if (e.archived) e.shop_live = false; }
    if ('shop_live' in p) {
      if (p.shop_live) {
        const aan = d.types.filter((t) => t.event_id === e.id && t.active);
        if (!aan.length) throw new Fout('no_types');
        if (aan.some((t) => t.price_cents > 0) && betaalwijze(d) === 'none') throw new Fout('no_payments');
      }
      e.shop_live = !!p.shop_live;
    }
    return { ok: true, id: e.id, slug: e.slug };
  },
  entree_event_get(d, p) {
    const e = eigenEvent(d, p.event_id);
    const orders = d.orders.filter((o) => o.event_id === e.id), paid = orders.filter(telt);
    const dagen = new Map();
    const sinds = Date.now() - 60 * DAG;
    for (const o of paid) {
      if (Date.parse(o.paid_at) <= sinds) continue;
      const k = ymd(Date.parse(o.paid_at)), rij = dagen.get(k) || { day: k, tickets: 0, revenue_cents: 0 };
      rij.tickets += o.items.reduce((s, i) => s + i.qty, 0); rij.revenue_cents += netto(o);
      dagen.set(k, rij);
    }
    return {
      event: kopie({ id: e.id, name: e.name, slug: e.slug, starts_at: e.starts_at, ends_at: e.ends_at, location: e.location, description: e.description, capacity: e.capacity,
        shop_live: e.shop_live, archived: e.archived, shop: e.shop, preview_token: e.preview_token }),
      types: d.types.filter((t) => t.event_id === e.id).sort((a, b) => a.sort - b.sort).map((t) => typeUit(d, t)),
      codes: d.codes.filter((c) => c.event_id === e.id).map(({ event_id, ...c }) => c),
      scan_links: d.scan_links.filter((l) => l.event_id === e.id).map(({ event_id, ...l }) => l),
      stats: {
        orders: paid.length, revenue_cents: paid.reduce((s, o) => s + netto(o), 0), fee_cents: paid.reduce((s, o) => s + o.fee_cents, 0),
        refunded: orders.filter((o) => o.status === 'refunded' && !o.is_test).length, test_orders: orders.filter((o) => o.is_test && o.status === 'paid').length,
        tickets: paid.reduce((s, o) => s + geldig(o), 0), checked_in: paid.reduce((s, o) => s + o.tickets.filter((t) => t.status === 'used').length, 0),
        by_day: [...dagen.values()].sort((a, b) => a.day.localeCompare(b.day)),
      },
      pay_mode: betaalwijze(d), fee_cents: d.fee_cents,
    };
  },
  entree_type_save(d, p) {
    const VELDEN = ['name', 'description', 'price_cents', 'capacity', 'min_per_order', 'max_per_order', 'admits', 'hidden', 'vat_rate', 'valid_label', 'active', 'sort', 'sale_starts_at', 'sale_ends_at'];
    let t = p.id ? d.types.find((x) => x.id === p.id) : null;
    if (p.id && !t) throw new Fout('forbidden');
    const naam = String((p.name ?? (t && t.name)) || '').trim().slice(0, 80);
    if (!naam) throw new Fout('name_required');
    const prijs = Number(p.price_cents ?? (t ? t.price_cents : 0));
    if (!(prijs >= 0 && prijs <= 1000000)) throw new Fout('bad_price');
    if (Number(p.min_per_order ?? 1) > Number(p.max_per_order ?? 50)) throw new Fout('min_above_max');
    if (!t) {
      const e = eigenEvent(d, p.event_id);
      const eigen = d.types.filter((x) => x.event_id === e.id);
      t = { id: nieuwId('type'), event_id: e.id, name: naam, description: '', price_cents: 0, capacity: null, min_per_order: 1, max_per_order: 10, admits: 1, hidden: false, vat_rate: 9, valid_label: '',
        active: true, sort: eigen.reduce((m, x) => Math.max(m, x.sort), 0) + 1, sale_starts_at: null, sale_ends_at: null };
      d.types.push(t);
    }
    for (const k of VELDEN) if (k in p && p[k] !== undefined) t[k] = p[k];
    t.name = naam; t.price_cents = prijs;
    return { ok: true, id: t.id };
  },
  entree_type_delete(d, p) {
    const t = d.types.find((x) => x.id === p.id);
    if (!t) throw new Fout('forbidden');
    if (d.orders.some((o) => o.items.some((i) => i.type_id === t.id))) { t.active = false; return { ok: true, archived: true }; }
    d.types = d.types.filter((x) => x !== t);
    return { ok: true, archived: false };
  },
  entree_code_save(d, p) {
    let c = p.id ? d.codes.find((x) => x.id === p.id) : null;
    if (p.id && !c) throw new Fout('forbidden');
    const e = eigenEvent(d, c ? c.event_id : p.event_id);
    const code = String(p.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,30}$/.test(code)) throw new Fout('bad_code_format');
    if (d.codes.some((x) => x !== c && x.event_id === e.id && x.code === code)) throw new Fout('code_exists');
    const waarde = Number(p.value);
    if (!(waarde > 0) || (p.kind === 'percent' && waarde > 100)) throw new Fout('bad_value');
    if (!c) { c = { id: nieuwId('code'), event_id: e.id, used_count: 0 }; d.codes.push(c); }
    Object.assign(c, { code, kind: p.kind === 'amount' ? 'amount' : 'percent', value: waarde, max_uses: p.max_uses ?? null, active: p.active !== false, starts_at: p.starts_at || null, ends_at: p.ends_at || null,
      applies_to: Array.isArray(p.applies_to) && p.applies_to.length ? p.applies_to.slice() : null });
    return { ok: true, id: c.id };
  },
  entree_code_delete(d, p) { d.codes = d.codes.filter((c) => c.id !== p.id); return { ok: true }; },
  entree_scanlink_save(d, p) {
    if ((p.action || 'create') === 'create') {
      const e = eigenEvent(d, p.event_id);
      if (d.scan_links.filter((l) => l.event_id === e.id).length >= 25) throw new Fout('too_many');
      d.scan_links.push({ id: nieuwId('scan'), event_id: e.id, label: String(p.label || 'Ingang').trim().slice(0, 60) || 'Ingang', token: tekens(Math.random, 24, HEX), active: true, last_used_at: null });
      return { ok: true };
    }
    const l = d.scan_links.find((x) => x.id === p.id);
    if (!l) throw new Fout('forbidden');
    if (p.action === 'delete') d.scan_links = d.scan_links.filter((x) => x !== l);
    else { if (p.label != null) l.label = String(p.label).trim().slice(0, 60) || l.label; if (p.active != null) l.active = !!p.active; }
    return { ok: true };
  },
  entree_orders(d, p) {
    const e = eigenEvent(d, p.event_id);
    const q = String(p.q || '').trim().toLowerCase(), status = p.status || null;
    const limit = Math.min(Number(p.limit) || 50, 5000), offset = Math.max(Number(p.offset) || 0, 0);
    const lijst = d.orders.filter((o) => o.event_id === e.id
      && ((status == null && ['paid', 'refunded', 'pending'].includes(o.status)) || (status === 'test' && o.is_test) || o.status === status)
      && (status === 'test' || !o.is_test)
      && (!q || o.buyer_name.toLowerCase().includes(q) || o.buyer_email.toLowerCase().includes(q) || o.order_token.startsWith(q) || o.tickets.some((t) => t.code.toLowerCase().startsWith(q))))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return { total: lijst.length, orders: lijst.slice(offset, offset + limit).map(orderRij) };
  },
  entree_order_get(d, p) {
    const o = d.orders.find((x) => x.id === p.order_id);
    if (!o) throw new Fout('forbidden');
    const naam = (id) => (d.types.find((t) => t.id === id) || {}).name || '';
    return { ...orderRij(o), order_token: o.order_token, refunded_at: o.refunded_at, mail_sent_at: o.mail_sent_at, has_payment: o.total_cents > 0,
      tickets: o.tickets.map((t) => ({ id: t.id, code: t.code, status: t.status, holder_name: t.holder_name, used_at: t.used_at, type: naam(t.type_id) })) };
  },
  entree_ticket_set(d, p) {
    let t = null;
    for (const o of d.orders) { t = o.tickets.find((x) => x.id === p.ticket_id); if (t) break; }
    if (!t) throw new Fout('forbidden');
    const a = p.action;
    if (a === 'void') t.status = 'void';
    else if (a === 'restore' && t.status === 'void') { t.status = 'valid'; t.used_at = null; }
    else if (a === 'checkin' && t.status === 'valid') { t.status = 'used'; t.used_at = iso(Date.now()); }
    else if (a === 'undo_checkin' && t.status === 'used') { t.status = 'valid'; t.used_at = null; }
    else throw new Fout('bad_action');
    return { ok: true };
  },
  entree_payout_save(d, p) {
    if (p.mode === 'platform') {
      const iban = String(p.iban || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), houder = String(p.holder || '').trim();
      if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) throw new Fout('bad_iban');
      if (houder.length < 2) throw new Fout('bad_holder');
      Object.assign(d.payments, { payout_mode: 'platform', iban, holder: houder });
      return { ok: true, mode: 'platform' };
    }
    d.payments.payout_mode = 'own';
    // Zonder sleutel kunnen betaalde tickets niet meer verkocht worden: die events gaan offline, net als op de server.
    if (betaalwijze(d) === 'none') d.events.forEach((e) => { if (d.types.some((t) => t.event_id === e.id && t.active && t.price_cents > 0)) e.shop_live = false; });
    return { ok: true, mode: 'own' };
  },
  entree_payouts(d) {
    const grens = maandag(Date.now());
    return { balance_cents: saldo(d, null), next_cents: saldo(d, grens), next_date: ymd(grens + 7 * DAG + 12 * UUR),
      history: d.payouts.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map((x) => ({ ...x })) };
  },
  entree_tracking(d, p) {
    const e = eigenEvent(d, p.event_id);
    const paid = d.orders.filter((o) => o.event_id === e.id && telt(o));
    const links = d.links.filter((l) => l.event_id === e.id);
    const codes = new Set(links.map((l) => l.code));
    const los = paid.filter((o) => o.source !== 'transfer' && (!o.tracking_code || !codes.has(o.tracking_code)));
    return {
      links: links.map((l) => {
        const eigen = paid.filter((o) => o.tracking_code === l.code);
        return { id: l.id, code: l.code, label: l.label, clicks: l.clicks, created_at: l.created_at, orders: eigen.length, tickets: eigen.reduce((s, o) => s + geldig(o), 0), revenue_cents: eigen.reduce((s, o) => s + netto(o), 0) };
      }),
      untracked: { orders: los.length, revenue_cents: los.reduce((s, o) => s + netto(o), 0) },
    };
  },
  entree_tracking_save(d, p) {
    const label = String(p.label || '').trim().slice(0, 60);
    if ((p.action || 'create') === 'create') {
      const e = eigenEvent(d, p.event_id);
      if (!label) throw new Fout('name_required');
      const eigen = d.links.filter((l) => l.event_id === e.id);
      if (eigen.length >= 100) throw new Fout('too_many');
      let basis = slugify(p.code || label).slice(0, 36);
      if (basis.length < 2) basis = 'link';
      let code = basis, n = 1;
      while (eigen.some((l) => l.code === code)) code = `${basis}-${++n}`;
      const l = { id: nieuwId('link'), event_id: e.id, code, label, clicks: 0, created_at: iso(Date.now()) };
      d.links.push(l);
      return { ok: true, id: l.id, code };
    }
    const l = d.links.find((x) => x.id === p.id);
    if (!l) throw new Fout('forbidden');
    if (p.action === 'delete') d.links = d.links.filter((x) => x !== l);
    else { if (!label) throw new Fout('name_required'); l.label = label; }
    return { ok: true, id: l.id, code: l.code };
  },
  // ----- zakelijke events -----
  entree_reg_state(d) {
    const kinds = {};
    d.events.forEach((e) => { kinds[e.id] = soortVan(d, e.id); });
    return { credits: { balance: tegoed(d), free: GRATIS }, kinds, bundles: kopie(BUNDELS), vat_rate: 21 };
  },
  entree_reg_save(d, p) {
    const e = eigenEvent(d, p.event_id);
    if (p.kind && p.kind !== soortVan(d, e.id)) {
      if (!['tickets', 'registratie'].includes(p.kind)) throw new Fout('bad_value');
      if (d.orders.some((o) => o.event_id === e.id && !o.is_test && o.status === 'paid')) throw new Fout('has_orders');
      d.kinds[e.id] = p.kind;
      if (p.kind === 'registratie' && !d.types.some((t) => t.event_id === e.id)) {
        d.types.push({ id: nieuwId('type'), event_id: e.id, name: 'Deelnemer', description: '', price_cents: 0, capacity: null, min_per_order: 1, max_per_order: 1, admits: 1, hidden: false, vat_rate: 21, valid_label: '',
          active: true, sort: 1, sale_starts_at: null, sale_ends_at: null });
      }
    }
    if (p.reg && typeof p.reg === 'object') d.regs[e.id] = kopie(p.reg);
    return { ok: true, kind: soortVan(d, e.id), reg: regVan(d, e.id) };
  },
  entree_reg_get(d, p) {
    const e = eigenEvent(d, p.event_id);
    return { kind: soortVan(d, e.id), reg: regVan(d, e.id), stats: regStats(d, e), credits: { balance: tegoed(d) } };
  },
  entree_guests(d, p) {
    const e = eigenEvent(d, p.event_id);
    const q = String(p.q || '').trim().toLowerCase(), f = p.filter || 'all';
    const limit = Math.min(Number(p.limit) || 50, 5000), offset = Math.max(Number(p.offset) || 0, 0);
    const past = { all: () => true, registered: (g) => g.status === 'registered' || g.status === 'checked_in', checked_in: (g) => g.status === 'checked_in', not_checked_in: (g) => g.status === 'registered',
      invited: (g) => g.status === 'invited', new: (g) => g.status === 'new', declined: (g) => g.status === 'declined', cancelled: (g) => g.status === 'cancelled' }[f] || (() => true);
    const open = aanvragenVan(d, e);
    const bron = ['pending', 'waitlist', 'rejected'].includes(f) ? open.filter((g) => g.status === f) : open.filter((g) => f === 'all' && g.status !== 'rejected').concat(gastenVan(d, e).filter(past));
    const lijst = bron.filter((g) => ( !q || [g.name, g.email, g.company, g.job_title, g.code].some((v) => String(v || '').toLowerCase().includes(q))));
    return { total: lijst.length, guests: lijst.slice(offset, offset + limit) };
  },
  entree_invite_save(d, p) {
    const a = p.action || 'add';
    if (a === 'add') {
      const e = eigenEvent(d, p.event_id);
      const nieuw = Array.isArray(p.guests) ? p.guests : [];
      if (nieuw.length > 2000) throw new Fout('too_many');
      let added = 0, skipped = 0;
      for (const g of nieuw) {
        const mail = String((g && g.email) || '').trim().toLowerCase();
        const dubbel = d.invites.some((i) => i.event_id === e.id && i.email === mail) || d.orders.some((o) => o.event_id === e.id && o.status === 'paid' && !o.is_test && o.buyer_email === mail);
        if (!MAIL_OK.test(mail) || dubbel) { skipped++; continue; }
        d.invites.push({ id: nieuwId('uitn'), event_id: e.id, name: String(g.name || '').trim().slice(0, 120), email: mail, company: String(g.company || '').trim().slice(0, 120), job_title: String(g.job_title || '').trim().slice(0, 120),
          status: 'new', invited_at: null, reminded_at: null, order_id: null, created_at: iso(Date.now()) });
        added++;
      }
      return { ok: true, added, skipped };
    }
    const i = d.invites.find((x) => x.id === p.id);
    if (!i) throw new Fout('forbidden');
    if (a === 'delete') {
      if (i.order_id && d.orders.some((o) => o.id === i.order_id && !o.reg_cancelled)) throw new Fout('already_registered');
      d.invites = d.invites.filter((x) => x !== i);
      return { ok: true };
    }
    if ('email' in p) { const mail = String(p.email || '').trim().toLowerCase(); if (!MAIL_OK.test(mail)) throw new Fout('bad_email'); i.email = mail; }
    for (const k of ['name', 'company', 'job_title']) if (k in p) i[k] = String(p[k] || '').trim().slice(0, 120);
    return { ok: true };
  },
  entree_guest_update(d, p) {
    const o = d.orders.find((x) => x.id === p.order_id);
    if (!o) throw new Fout('forbidden');
    if ('email' in p) { const mail = String(p.email || '').trim().toLowerCase(); if (mail && !MAIL_OK.test(mail)) throw new Fout('bad_email'); o.buyer_email = mail; }
    if ('name' in p) { const naam = String(p.name || '').trim().slice(0, 120); if (naam.length < 2) throw new Fout('bad_name'); o.buyer_name = naam; o.tickets.forEach((t) => { t.holder_name = naam; }); }
    for (const k of ['company', 'job_title']) if (k in p) o[k] = String(p[k] || '').trim().slice(0, 120);
    return { ok: true };
  },
  entree_guest_cancel(d, p) {
    const o = d.orders.find((x) => x.id === p.order_id);
    if (!o || o.reg_cancelled || o.status !== 'paid') throw new Fout('forbidden');
    const e = eigenEvent(d, o.event_id), nu = iso(Date.now());
    o.status = 'refunded'; o.refunded_at = nu; o.reg_cancelled = true;
    o.tickets.forEach((t) => { t.status = 'void'; });
    if (!o.is_test && o.total_cents === 0) d.credits.ledger.push({ created_at: nu, delta: 1, reason: 'cancel', label: `${o.buyer_name} · ${e.name}` });
    return { ok: true };
  },
  entree_badge_printed(d, p) {
    const nu = iso(Date.now());
    (Array.isArray(p.ticket_ids) ? p.ticket_ids : []).forEach((id) => { const t = ticketVan(d, id); if (t) t.badge_printed_at = nu; });
    return { ok: true };
  },
  entree_credits(d) {
    const l = d.credits.ledger;
    return { balance: tegoed(d), free: GRATIS, used: l.filter((x) => x.reason === 'registration').length - l.filter((x) => x.reason === 'cancel').length,
      history: l.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 100),
      purchases: d.credits.purchases.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map((x) => ({ ...x, credit_notes: notasVan(x) })) };
  },
  // ----- programma -----
  entree_sessions(d, p) {
    const e = eigenEvent(d, p.event_id);
    return { sessions: sessiesVan(d, e.id).map((x) => sessieUit(d, x)) };
  },
  entree_session_save(d, p) {
    const a = p.action || 'create', tekst = (v, n) => String(v || '').trim().slice(0, n);
    const aantal = (v) => { if (v == null || v === '') return null; const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Fout('invalid input'); return n; };
    if (a === 'create') {
      const e = eigenEvent(d, p.event_id);
      if (soortVan(d, e.id) !== 'registratie') throw new Fout('not_registration');
      if (!tekst(p.title, 120)) throw new Fout('name_required');
      if (d.sessions.filter((x) => x.event_id === e.id).length >= 100) throw new Fout('too_many');
      const x = { id: nieuwId('sessie'), event_id: e.id, title: tekst(p.title, 120), description: String(p.description || '').slice(0, 1000), speaker: tekst(p.speaker, 160), location: tekst(p.location, 120), round: tekst(p.round, 60),
        starts_at: tijdOf(p.starts_at), ends_at: tijdOf(p.ends_at), capacity: aantal(p.capacity), sort: Math.max(0, ...d.sessions.filter((y) => y.event_id === e.id).map((y) => y.sort)) + 1, active: p.active !== false };
      d.sessions.push(x);
      return { ok: true, id: x.id };
    }
    const x = d.sessions.find((y) => y.id === p.id);
    if (!x) throw new Fout('forbidden');
    if (a === 'delete') { d.sessions = d.sessions.filter((y) => y !== x); d.choices = d.choices.filter((c) => c.session_id !== x.id); return { ok: true, id: x.id }; }
    if ('title' in p && !tekst(p.title, 120)) throw new Fout('name_required');
    if ('title' in p) x.title = tekst(p.title, 120);
    if ('description' in p) x.description = String(p.description || '').slice(0, 1000);
    if ('speaker' in p) x.speaker = tekst(p.speaker, 160);
    if ('location' in p) x.location = tekst(p.location, 120);
    if ('round' in p) x.round = tekst(p.round, 60);
    if ('starts_at' in p) x.starts_at = tijdOf(p.starts_at);
    if ('ends_at' in p) x.ends_at = tijdOf(p.ends_at);
    if ('capacity' in p) x.capacity = aantal(p.capacity);
    if (typeof p.active === 'boolean') x.active = p.active;
    return { ok: true, id: x.id };
  },
  entree_session_guests(d, p) {
    const x = d.sessions.find((y) => y.id === p.session_id);
    if (!x) throw new Fout('forbidden');
    return { session: sessieUit(d, x), guests: kiezers(d, x).map((o) => ({ order_id: o.id, name: o.buyer_name, email: o.buyer_email, company: o.company || '', job_title: o.job_title || '', checked_in: o.tickets.some((t) => t.status === 'used') }))
      .sort((a, b) => String(a.name).localeCompare(String(b.name), 'nl', { sensitivity: 'base' })) };
  },
  // ----- enquête -----
  entree_survey_get(d, p) {
    const e = eigenEvent(d, p.event_id), survey = enqueteVan(d, e.id), rijen = d.surveyAnswers.filter((a) => a.event_id === e.id), sent = d.surveySent[e.id] || {};
    const results = survey.questions.map((q) => {
      const vals = rijen.map((a) => a.answers[q.key]).filter((v) => v != null && v !== '');
      const telbaar = q.type === 'rating' || q.type === 'nps', nums = telbaar ? vals.map(Number) : [];
      const distribution = q.type === 'text' ? null : vals.reduce((m, v) => { m[v] = (m[v] || 0) + 1; return m; }, {});
      return { key: q.key, label: q.label, type: q.type, count: vals.length,
        average: telbaar && nums.length ? Math.round((nums.reduce((s, n) => s + n, 0) / nums.length) * 10) / 10 : null,
        nps_score: q.type === 'nps' && nums.length ? Math.round((100 * (nums.filter((n) => n >= 9).length - nums.filter((n) => n <= 6).length)) / nums.length) : null,
        distribution, texts: q.type === 'text' ? rijen.filter((a) => a.answers[q.key]).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 500).map((a) => a.answers[q.key]) : null };
    });
    return { survey, sent_at: sent.at || null, sent_count: sent.count || 0, responses: rijen.length, results };
  },
  entree_survey_save(d, p) {
    const e = eigenEvent(d, p.event_id);
    if (soortVan(d, e.id) !== 'registratie') throw new Fout('not_registration');
    const oud = enqueteVan(d, e.id), nieuw = enqueteSchoon(p.survey || {});
    if (d.surveyAnswers.some((a) => a.event_id === e.id) && oud.questions.some((o) => !nieuw.questions.some((n) => n.key === o.key && n.type === o.type))) throw new Fout('has_responses');
    d.surveys[e.id] = nieuw;
    return { ok: true, survey: kopie(nieuw) };
  },
  entree_survey_responses(d, p) {
    const e = eigenEvent(d, p.event_id);
    return { questions: enqueteVan(d, e.id).questions.map((q) => ({ key: q.key, label: q.label })),
      responses: d.surveyAnswers.filter((a) => a.event_id === e.id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).map((a) => {
        const o = a.order_id ? d.orders.find((x) => x.id === a.order_id) : null;
        return { created_at: a.created_at, name: o ? o.buyer_name : '', email: o ? o.buyer_email : '', company: o ? o.company || '' : '', answers: a.answers };
      }) };
  },
  // Een bestelling op factuur afboeken (platformbeheer).
  entree_credits_invoice_paid(d, p) {
    const x = d.credits.purchases.find((y) => y.id === p.id && y.status === 'invoice');
    if (!x) throw new Fout('forbidden');
    x.status = 'paid'; x.via_invoice = true; x.paid_at = iso(Date.now());
    return { ok: true };
  },
  entree_platform_reminders_save(d, p) { d.platformReminders = p.enabled !== false; return { ok: true, enabled: d.platformReminders }; },
  entree_platform_invoice_save(d, p) {
    const iban = String(p.iban || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), holder = String(p.holder || '').trim().slice(0, 120);
    if (!iban) { d.platformInvoice = null; return { ok: true, iban: '', holder: '' }; }
    if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) throw new Fout('bad_iban');
    if (!holder) throw new Fout('bad_holder');
    d.platformInvoice = { iban: iban.replace(/(.{4})(?=.)/g, '$1 '), holder };
    return { ok: true, ...d.platformInvoice };
  },
  // Alle facturen in een periode (platformbeheer), nieuwste eerst.
  entree_platform_invoices(d, p) {
    const dag = (v) => (v == null || v === '' ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : NaN);
    const van = dag(p.from), tot = dag(p.to);
    if (Number.isNaN(van) || Number.isNaN(tot)) throw new Fout('bad_date');
    const lijst = d.credits.purchases.filter((x) => x.invoice_no && (x.status === 'paid' || x.status === 'invoice')).map((x) => {
      const n = notasVan(x), perFactuur = x.status === 'invoice' || !!x.via_invoice, weg = n.reduce((a, y) => a + y.credits, 0);
      return { id: x.id, invoice_no: x.invoice_no, invoice_date: x.created_at, organization: d.klantNaam || d.org.name, company: (x.billing || {}).company || d.org.name, vat_no: (x.billing || {}).vat_no || '', email: (x.billing || {}).email || d.org.contact_email || '',
        credits: x.credits, amount_cents: x.amount_cents, vat_cents: x.vat_cents, total_cents: x.total_cents, paid_via: perFactuur ? 'invoice' : 'mollie', paid_at: x.paid_at || (perFactuur ? null : x.created_at),
        state: x.status === 'invoice' ? 'open' : perFactuur && weg >= x.credits ? 'void' : 'paid', credited_cents: n.reduce((a, y) => a + y.total_cents, 0), credited_credits: weg, reminders: x.reminders || 0, vat_mode: regelVan(x), vat_check: regelVan(x) === 'reverse' ? 'valid' : 'none', country: landVan(x) };
    }).filter((x) => { const k = new Date(x.invoice_date).toLocaleDateString('sv-SE'); return (!van || k >= van) && (!tot || k <= tot); })
      .sort((a, b) => String(b.invoice_date).localeCompare(String(a.invoice_date)));
    const som = (k, l = lijst) => l.reduce((a, x) => a + x[k], 0);
    return { invoices: lijst, totals: { count: lijst.length, amount_cents: som('amount_cents'), vat_cents: som('vat_cents'), total_cents: som('total_cents'), open_cents: som('total_cents', lijst.filter((x) => x.state === 'open')), credited_cents: som('credited_cents') } };
  },
  // Btw per kwartaal (platformbeheer): facturen op factuurdatum min creditnota's op hun eigen datum.
  entree_platform_vat(d, p) {
    const kw = {}, vak = (iso) => { const t = new Date(iso), k = `${t.getFullYear()}-${Math.floor(t.getMonth() / 3) + 1}`;
      return kw[k] || (kw[k] = { year: t.getFullYear(), quarter: Math.floor(t.getMonth() / 3) + 1, invoices: { count: 0, amount_cents: 0, vat_cents: 0 }, credit_notes: { count: 0, amount_cents: 0, vat_cents: 0 }, nl_amount_cents: 0, reverse_amount_cents: 0, outside_amount_cents: 0 }); };
    const SOORT = { nl: 'nl_amount_cents', reverse: 'reverse_amount_cents', outside_eu: 'outside_amount_cents' }, icp = {};
    const tel = (q, deel, x, bron, teken) => { q[deel].count += 1; q[deel].amount_cents += x.amount_cents; q[deel].vat_cents += x.vat_cents; q[SOORT[regelVan(bron)]] += teken * x.amount_cents;
      if (regelVan(bron) !== 'reverse') return;
      const k = `${q.year}-${q.quarter}-${(bron.billing || {}).vat_no}`;
      (icp[k] || (icp[k] = { year: q.year, quarter: q.quarter, country: landVan(bron), vat_no: (bron.billing || {}).vat_no || '', company: (bron.billing || {}).company || d.org.name, amount_cents: 0 })).amount_cents += teken * x.amount_cents; };
    d.credits.purchases.forEach((x) => {
      if (x.invoice_no && (x.status === 'paid' || x.status === 'invoice')) tel(vak(x.created_at), 'invoices', x, x, 1);
      notasVan(x).forEach((n) => tel(vak(n.created_at), 'credit_notes', n, x, -1));
    });
    return { vat_rate: 21, icp: Object.values(icp).filter((x) => !p.year || x.year === Number(p.year)).sort((a, b) => b.year - a.year || b.quarter - a.quarter), quarters: Object.values(kw).filter((q) => !p.year || q.year === Number(p.year)).sort((a, b) => b.year - a.year || b.quarter - a.quarter)
      .map((q) => ({ ...q, net_amount_cents: q.invoices.amount_cents - q.credit_notes.amount_cents, net_vat_cents: q.invoices.vat_cents - q.credit_notes.vat_cents })) };
  },
  // Alle creditnota's in een periode (platformbeheer), nieuwste eerst.
  entree_platform_credit_notes(d, p) {
    const dag = (v) => (v == null || v === '' ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? String(v) : NaN);
    const van = dag(p.from), tot = dag(p.to);
    if (Number.isNaN(van) || Number.isNaN(tot)) throw new Fout('bad_date');
    const lijst = d.credits.purchases.flatMap((x) => notasVan(x).map((n) => ({ ...n, organization: d.klantNaam || d.org.name, invoice_no: x.invoice_no || null, company: (x.billing || {}).company || d.org.name, vat_no: (x.billing || {}).vat_no || '',
      email: (x.billing || {}).email || d.org.contact_email || '', paid_via: x.via_invoice || x.status === 'invoice' ? 'invoice' : 'mollie', vat_mode: regelVan(x), country: landVan(x) })))
      .filter((n) => { const k = new Date(n.created_at).toLocaleDateString('sv-SE'); return (!van || k >= van) && (!tot || k <= tot); })
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const som = (k) => lijst.reduce((a, n) => a + n[k], 0);
    return { credit_notes: lijst, totals: { count: lijst.length, amount_cents: som('amount_cents'), vat_cents: som('vat_cents'), total_cents: som('total_cents') } };
  },
  entree_assistant_check() { return { enabled: true, daily_limit: 40, remaining_today: 40, platform_budget_left: true }; },
  // Platformbeheer bestaat in het voorbeeld niet: een klant ziet dat ook niet.
  entree_platform_payouts() { throw new Fout('forbidden'); },
  entree_platform_payout_pay() { throw new Fout('forbidden'); },
};

// Acties die buiten dit tabblad iets zouden doen. In het voorbeeld gebeurt er niets.
const FN = {
  connect: 'Bij een echte klant controleren we hier de Mollie-sleutel en koppelen we het account.',
  disconnect: 'Bij een echte klant wordt de Mollie-sleutel hier verwijderd.',
  refund: 'Bij een echte klant boeken we het bedrag terug en worden de tickets ongeldig.',
  resend: 'Bij een echte klant krijgt de koper of gast de mail opnieuw.',
  transfer: 'Bij een echte klant krijgt de nieuwe houder een nieuw ticket per mail.',
  assistant: 'De assistent antwoordt in het voorbeeld niet. Bij een echte klant voert hij uit wat je hier typt.',
  'reset-request': 'Bij een echte klant sturen we een mail met een link om een nieuw wachtwoord te kiezen.',
  'reset-confirm': 'Bij een echte klant wordt hier het nieuwe wachtwoord opgeslagen.',
};

// Acties voor zakelijke events die in het voorbeeld wel iets doen, in het geheugen. Er gaat geen mail de deur uit.
const FN_WERKT = {
  'guest-add'(d, p) {
    const o = meldAan(d, eigenEvent(d, p.event_id), p, 'manual');
    return { ok: true, order_id: o.id, mail: p.mail ? 'sent' : 'skipped' };
  },
  'invite-send'(d, p) {
    const e = eigenEvent(d, p.event_id), eigen = d.invites.filter((i) => i.event_id === e.id), nu = iso(Date.now());
    const wie = p.audience === 'ids' ? eigen.filter((i) => (p.ids || []).includes(i.id) && ['new', 'invited'].includes(i.status))
      : p.audience === 'no_response' ? eigen.filter((i) => i.status === 'invited') : eigen.filter((i) => i.status === 'new');
    if (!wie.length) throw new Fout('no_recipients');
    if (!d.credits.purchases.length && eigen.filter((i) => i.invited_at).length + wie.filter((i) => !i.invited_at).length > 100) throw new Fout('invite_limit');
    wie.forEach((i) => { if (i.status === 'new') { i.status = 'invited'; i.invited_at = nu; } else i.reminded_at = nu; });
    return { ok: true, sent: wie.length, failed: 0, skipped: 0 };
  },
  mailing(d, p) {
    const e = eigenEvent(d, p.event_id), dag = ymd(Date.now());
    if (!String(p.subject || '').trim() || !String(p.message || '').trim()) throw new Fout('bad_message');
    if (d.mailings.filter((m) => m.event_id === e.id && m.dag === dag).length >= 5) throw new Fout('rate_limited');
    const g = gastenVan(d, e).filter((x) => !x.is_test && x.email);
    const wie = g.filter((x) => (p.audience === 'checked_in' ? x.status === 'checked_in' : p.audience === 'not_checked_in' ? x.status === 'registered' : x.status === 'registered' || x.status === 'checked_in'));
    if (!wie.length) throw new Fout('no_recipients');
    d.mailings.push({ event_id: e.id, dag });
    return { ok: true, sent: wie.length, failed: 0 };
  },
  // Een aanvraag goedkeuren (ook van de wachtlijst, ook als het type vol is) of afwijzen.
  'request-decide'(d, p) {
    const q = (d.requests || []).find((x) => x.id === p.request_id);
    if (!q) throw new Fout('forbidden');
    if (!['pending', 'waitlist'].includes(q.status)) throw new Fout('not_allowed');
    if (p.action === 'reject') { q.status = 'rejected'; return { ok: true, action: 'reject', mail: p.mail ? 'sent' : 'skipped' }; }
    const o = meldAan(d, eigenEvent(d, q.event_id), { name: q.name, email: q.email, company: q.company, job_title: q.job_title, ticket_type_id: q.type_id, mail: true }, 'shop', true);
    o.custom = q.custom || {};
    d.requests = d.requests.filter((x) => x !== q);
    return { ok: true, action: 'approve', order_id: o.id, mail: 'sent' };
  },
  // De wachtlijst doorschuiven: de oudste eerst, zolang het type plek heeft en er tegoed is.
  'waitlist-run'(d, p) {
    const e = eigenEvent(d, p.event_id);
    let promoted = 0;
    for (const q of (d.requests || []).filter((x) => x.event_id === e.id && x.status === 'waitlist').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
      try { const o = meldAan(d, e, { name: q.name, email: q.email, company: q.company, job_title: q.job_title, ticket_type_id: q.type_id, mail: true }, 'shop'); o.custom = q.custom || {}; }
      catch { continue; }
      d.requests = d.requests.filter((x) => x !== q);
      promoted++;
    }
    return { ok: true, promoted };
  },
  // In het voorbeeld staat online betalen uit: het tegoed staat er direct bij, zoals bij een aankoop op factuur.
  'credits-buy'(d, p) {
    const b = BUNDELS.find((x) => x.id === p.bundle), f = p.billing || {};
    if (!b) throw new Fout('bad_bundle');
    if (!String(f.company || '').trim() || !String(f.address || '').trim() || !String(f.zip_city || '').trim() || !MAIL_OK.test(String(f.email || ''))) throw new Fout('bad_billing');
    if (d.credits.purchases.some((x) => x.status === 'invoice')) throw new Fout('invoice_open');
    const land = String(f.country || 'NL').toUpperCase(), nummer = String(f.vat_no || '').toUpperCase().replace(/[\s.]/g, ''), regel = btwRegel(land, nummer);
    if (regel === 'reverse' && nummer.includes('000')) throw new Fout('bad_vat_no');
    const nu = iso(Date.now()), btw = regel === 'nl' ? Math.round(b.price_cents * 0.21) : 0;
    d.credits.purchases.push({ vat_mode: regel, id: nieuwId('aankoop'), bundle: b.id, credits: b.credits, amount_cents: b.price_cents, vat_cents: btw, total_cents: b.price_cents + btw, status: 'invoice', created_at: nu, invoice_no: null,
      billing: { company: String(f.company || ''), address: String(f.address || ''), zip_city: String(f.zip_city || ''), vat_no: regel === 'reverse' && !nummer.startsWith(land) ? land + nummer : nummer, email: String(f.email || ''), country: land } });
    d.credits.ledger.push({ created_at: nu, delta: b.credits, reason: 'purchase', label: `Bundel van ${b.credits} aanmeldingen` });
    return { ok: true, mode: 'invoice', credits: b.credits, balance: tegoed(d), vat_mode: regel, total_cents: b.price_cents + btw };
  },
  'credits-sync'(d) { return { ok: true, balance: tegoed(d) }; },
  // De enquête versturen: er gaat geen mail de deur uit, maar het moment en het aantal worden wel bijgehouden.
  'survey-send'(d, p) {
    const e = eigenEvent(d, p.event_id);
    if (soortVan(d, e.id) !== 'registratie' || !enqueteVan(d, e.id).enabled) throw new Fout('survey_off');
    const wie = enqueteOntvangers(d, e, p.audience === 'registered' ? 'registered' : 'checked_in');
    if (!wie.length) throw new Fout('no_recipients');
    d.surveySent[e.id] = { at: iso(Date.now()), count: ((d.surveySent[e.id] || {}).count || 0) + wie.length };
    return { ok: true, sent: wie.length, failed: 0 };
  },
  // Platformbeheer: de Mollie-sleutel voor tegoed en de bestellingen op factuur. De sleutel zelf bewaren we hier niet.
  'platform-billing'(d) {
    const m = d.platformMollie, rij = (x) => ({ id: x.id, organization: d.klantNaam || d.org.name, invoice_no: x.invoice_no || null, credits: x.credits, amount_cents: x.amount_cents, vat_cents: x.vat_cents, total_cents: x.total_cents, created_at: x.created_at, refundable: terugTeBetalen(x), credit_notes: notasVan(x) });
    return { mollie: { connected: !!m, mode: m ? m.mode : null, source: m ? 'setting' : null, updated_at: m ? m.updated_at : null }, invoice: kopie(d.platformInvoice || { iban: '', holder: '' }), reminders: { enabled: d.platformReminders !== false },
      invoices: d.credits.purchases.filter((x) => x.status === 'invoice' || x.via_invoice).sort((a, b) => (a.status === 'invoice' ? 0 : 1) - (b.status === 'invoice' ? 0 : 1) || String(b.created_at).localeCompare(String(a.created_at)))
        .map((x) => ({ ...rij(x), paid_at: x.paid_at || null, reminders: x.reminders || 0, last_reminder_at: x.last_reminder_at || null, billing: x.billing || { company: d.org.name, address: '', zip_city: '', vat_no: '', email: d.org.contact_email || '' } })),
      purchases: d.credits.purchases.filter((x) => x.status === 'paid' && !x.via_invoice).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 50).map((x) => ({ ...rij(x), status: x.status })) };
  },
  // Terugbetalen met een creditnota: het tegoed gaat van het saldo af; een onbetaalde factuur vervalt in zijn geheel.
  'platform-refund'(d, p) {
    const x = d.credits.purchases.find((y) => y.id === p.id);
    const max = x ? terugTeBetalen(x) : 0;
    if (!x || !max) throw new Fout('not_allowed');
    const n = p.credits == null || p.credits === '' ? max : Number(p.credits);
    if (!Number.isInteger(n) || n < 1 || n > max) throw new Fout('bad_amount');
    if (x.status === 'invoice' && n !== max) throw new Fout('full_only');
    if (n > tegoed(d)) throw new Fout('credits_used');
    const nu = iso(Date.now()), bedrag = Math.round(x.amount_cents * n / x.credits), btw = regelVan(x) === 'nl' ? Math.round(bedrag * 0.21) : 0;
    const viaMollie = x.status === 'paid' && !x.via_invoice;
    const nota = { id: nieuwId('creditnota'), credit_no: `ACT-${new Date().getFullYear()}-${String(9000 + d.credits.purchases.reduce((a, y) => a + notasVan(y).length, 0) + 1)}`, credits: n, amount_cents: bedrag, vat_cents: btw, total_cents: bedrag + btw,
      reason: String(p.reason || '').trim().slice(0, 200), mollie_refund: viaMollie ? 'ok' : null, created_at: nu };
    x.credit_notes = [...notasVan(x), nota];
    if (x.status === 'invoice') { x.status = 'paid'; x.via_invoice = true; x.paid_at = nu; }
    d.credits.ledger.push({ created_at: nu, delta: -n, reason: 'refund', label: `Creditnota ${nota.credit_no}` });
    return { ok: true, credit_no: nota.credit_no, credits: n, total_cents: nota.total_cents, mollie: viaMollie ? 'ok' : 'none', mail: 'sent' };
  },
  'platform-remind'(d, p) {
    const x = d.credits.purchases.find((y) => y.id === p.id && y.status === 'invoice');
    if (!x) throw new Fout('not_allowed');
    x.reminders = (x.reminders || 0) + 1; x.last_reminder_at = iso(Date.now());
    return { ok: true, sent: 1 };
  },
  'platform-mollie'(d, p) {
    const key = String(p.key || '').trim();
    if (!key) { d.platformMollie = null; return { ok: true, mode: null }; }
    if (!/^(test|live)_[A-Za-z0-9]{20,60}$/.test(key)) throw new Fout('bad_key');
    d.platformMollie = { mode: key.startsWith('test_') ? 'test' : 'live', updated_at: iso(Date.now()) };
    return { ok: true, mode: d.platformMollie.mode, methods: ['iDEAL', 'Creditcard', 'Bancontact'] };
  },
};

// ---------- wat api.js aanroept ----------
export async function voorbeeldRpc(naam, p) {
  await pauze();
  if (VOORBEELD === 'platform' && PLATFORM_RPC[naam]) return kopie(PLATFORM_RPC[naam](kopie(p) || {}));
  const job = RPC[naam];
  if (!job) throw alleenVoorbeeld();
  return kopie(job(data(), kopie(p) || {}));
}
export async function voorbeeldFn(actie, p) {
  await pauze();
  if (VOORBEELD === 'platform' && PLATFORM_FN[actie]) return kopie(PLATFORM_FN[actie](kopie(p) || {}));
  const job = FN_WERKT[actie];
  if (job) return kopie(job(data(), kopie(p) || {}));
  throw alleenVoorbeeld(FN[actie]);
}
// Een klein, geldig pdf-bestand met één regel tekst: zo werkt "Download pdf" in het voorbeeld zonder serververzoek.
function kleinePdf(regels) {
  const veilig = (t) => String(t).normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/([\\()])/g, '\\$1');
  const tekst = 'BT /F1 18 Tf 60 770 Td 24 TL ' + regels.map((t, i) => `${i === 1 ? '/F1 11 Tf 16 TL ' : ''}(${veilig(t)}) Tj T*`).join(' ') + ' ET';
  const obj = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${tekst.length} >>\nstream\n${tekst}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  let uit = '%PDF-1.4\n';
  const plek = obj.map((o, i) => { const p = uit.length; uit += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = uit.length;
  uit += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n` + plek.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([uit], { type: 'application/pdf' });
}
export async function voorbeeldFile(actie, p) {
  await pauze();
  if (actie !== 'invoice-pdf') throw alleenVoorbeeld();
  const d = data(), euro = (c) => 'EUR ' + (c / 100).toFixed(2).replace('.', ',');
  if ((p || {}).note_id) {
    const n = d.credits.purchases.flatMap(notasVan).find((y) => y.id === p.note_id);
    if (!n) throw new Fout('forbidden');
    return { blob: kleinePdf([`Voorbeeld creditnota ${n.credit_no}`, `${d.org.name}`, `${n.credits} aanmeldingen terugbetaald: - ${euro(n.amount_cents)} - ${euro(n.vat_cents)} btw = - ${euro(n.total_cents)}`, 'Dit is een voorbeeld. Bij een echte klant staat hier de creditnota.']),
      filename: `Creditnota-${n.credit_no}.pdf` };
  }
  const x = d.credits.purchases.find((y) => y.id === (p || {}).id);
  if (!x || !x.invoice_no) throw new Fout('forbidden');
  return { blob: kleinePdf([`Voorbeeldfactuur ${x.invoice_no}`, `${d.org.name}`, `${x.credits} aanmeldingen: ${euro(x.amount_cents)} + ${euro(x.vat_cents)} btw = ${euro(x.total_cents)}`, 'Dit is een voorbeeld. Bij een echte klant staat hier de factuur.']),
    filename: `Factuur-${x.invoice_no}.pdf` };
}
export async function voorbeeldUpload() {
  await pauze();
  throw alleenVoorbeeld('Bij een echte klant wordt het bestand hier geüpload.');
}
// Inloggen en aanmelden vanaf het voorbeeldscherm: je komt in het dashboard van een nieuwe klant.
export async function voorbeeldLogin(email) {
  await pauze();
  sessieMail = email || VOORBEELD_EMAIL;
  data();
  return sessieMail;
}
export async function voorbeeldSignup(orgNaam, email) {
  await pauze();
  sessieMail = email || VOORBEELD_EMAIL;
  db = bouwNieuw(String(orgNaam || '').trim().slice(0, 80) || 'Stichting Zomerfeest');
}
