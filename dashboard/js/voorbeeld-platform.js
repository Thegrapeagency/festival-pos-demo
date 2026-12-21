// Voorbeeld van platformbeheer (?voorbeeld=platform): verzonnen klanten, zodat je het overzicht, de klanten, de berichten
// en de servicekosten kunt bekijken zonder server. voorbeeld.js stuurt de aanroepen van platformbeheer hierheen.
// Alle cijfers worden uit dezelfde lijst verzonnen bestellingen berekend, met dezelfde regels als de server, zodat ze
// onderling kloppen. Wat je opslaat (status, notitie, bericht) leeft alleen in het geheugen; er gaat geen mail de deur uit.

const DAG = 864e5, UUR = 36e5;
const iso = (ms) => new Date(ms).toISOString();
const ymd = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const middernacht = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
const maandag = (ms) => { const d = new Date(middernacht(ms)); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
const fout = (code, message) => ({ code, message: message || '' });
const MELDING = 'Dit is een voorbeeld; hier gebeurt niets.';
const MAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
function reeks(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

const FASES = ['account', 'event', 'tickets', 'betaling', 'live', 'verkoop'];
const STATUSSEN = ['nieuw', 'in_gesprek', 'actief', 'stil', 'afgehaakt'];
const IK = 'milan@actigate.example';

// sinds: dagen geleden aangemeld. Per event: live (dagen geleden live gezet), start (dagen geleden eerste verkoop),
// perWeek (bestellingen per week), prijs per ticket in centen, datum (dagen vooruit).
const KLANTEN = [
  { naam: 'Stichting Zomerfeest Vechtdal', mail: 'sanne@zomerfeestvechtdal.example', sinds: 84, status: 'actief', eigenaar: 'Milan', contact: 'Sanne de Boer', pay: 'live',
    events: [{ naam: 'Zomerfeest Vechtdal 2027', live: 70, start: 68, perWeek: 15, prijs: 2750, datum: 190, types: 3 }] },
  { naam: 'Wijnfestival Deventer', mail: 'daan@wijnfestivaldeventer.example', sinds: 61, status: 'actief', eigenaar: 'Milan', contact: 'Daan Visser', pay: 'platform', iban: 'NL91ABNA0417164300',
    events: [{ naam: 'Wijnfestival Deventer', live: 50, start: 48, perWeek: 22, prijs: 1950, datum: 95, types: 4 }, { naam: 'Proeverij in de Bergkerk', live: 12, start: 11, perWeek: 5, prijs: 3500, datum: 40, types: 1 }] },
  { naam: 'Platform Circulair Bouwen', mail: 'noor@circulairbouwen.example', sinds: 47, status: 'actief', eigenaar: 'Milan', contact: 'Noor Bakker', pay: 'none',
    events: [{ naam: 'Kennisdag Circulair Bouwen', soort: 'registratie', live: 30, start: 28, perWeek: 34, prijs: 0, datum: 25, types: 2 }],
    tegoed: [{ dagen: 26, credits: 25, bedrag: 2375, nr: '0371' }, { dagen: 14, credits: 100, bedrag: 8900, nr: '0412' }] },
  { naam: 'Theater De Kade', mail: 'thijs@theaterdekade.example', sinds: 39, status: 'actief', eigenaar: 'Milan', contact: 'Thijs van Dam', pay: 'live',
    events: [{ naam: 'Winteravond met De Kade', live: 22, start: 20, perWeek: 9, prijs: 1650, datum: 33, types: 2 }] },
  { naam: 'Brouwerij Het Anker', mail: 'lotte@brouwerijhetanker.example', sinds: 33, status: 'in_gesprek', eigenaar: 'Milan', contact: 'Lotte Smit', pay: 'platform', iban: 'NL20INGB0001234567',
    actie: ['Bellen over de tweede editie', 2], events: [{ naam: 'Bokbierdag', live: 9, start: 8, perWeek: 8, prijs: 1250, datum: 60, types: 2 }] },
  { naam: 'Rolling Kitchens Oost', mail: 'ruben@rollingkitchensoost.example', sinds: 26, status: 'nieuw', eigenaar: 'Milan', contact: 'Ruben Mulder', pay: 'live',
    actie: ['Vragen of de shop al op hun site staat', 0], events: [{ naam: 'Rolling Kitchens Oost', live: 5, datum: 120, types: 2 }] },
  { naam: 'Ondernemersvereniging Salland', mail: 'fleur@ovsalland.example', sinds: 19, status: 'nieuw', eigenaar: '', contact: '', pay: 'none',
    events: [{ naam: 'Nieuwjaarsbijeenkomst', soort: 'registratie', live: 4, datum: 18, types: 1 }] },
  { naam: 'Koor Cantare', mail: 'jesse@koorcantare.example', sinds: 17, status: 'in_gesprek', eigenaar: 'Milan', contact: 'Jesse de Groot', pay: 'platform', iban: 'NL02RABO0123456789',
    actie: ['Helpen met de huisstijl van de shop', -1], events: [{ naam: 'Voorjaarsconcert', datum: 110, types: 2 }] },
  { naam: 'Dansschool Tempo', mail: 'iris@dansschooltempo.example', sinds: 44, status: 'stil', eigenaar: '', contact: 'Iris Bos', pay: 'none', events: [{ naam: 'Eindshow', datum: 150, types: 1 }] },
  { naam: 'Popronde Zwolle', mail: 'bram@poprondezwolle.example', sinds: 12, status: 'nieuw', eigenaar: '', contact: '', pay: 'none', events: [{ naam: 'Popronde Zwolle', datum: 75, types: 3 }] },
  { naam: 'Jazz in de Tuin', mail: 'maud@jazzindetuin.example', sinds: 9, status: 'nieuw', eigenaar: '', contact: '', pay: 'none', events: [{ naam: 'Jazz in de Tuin', types: 0 }] },
  { naam: 'Sportclub Thor', mail: 'koen@sportclubthor.example', sinds: 6, status: 'nieuw', eigenaar: '', contact: '', pay: 'none', events: [{ naam: 'Jubileumfeest 75 jaar', datum: 200, types: 0 }] },
  { naam: 'Kerstmarkt Hattem', mail: 'esmee@kerstmarkthattem.example', sinds: 5, status: 'nieuw', eigenaar: '', contact: '', pay: 'none', events: [] },
  { naam: 'Buurtvereniging De Hoven', mail: 'stijn@dehoven.example', sinds: 3, status: 'nieuw', eigenaar: '', contact: '', pay: 'none', events: [] },
  { naam: 'Studio Lente', mail: 'yara@studiolente.example', sinds: 1, status: 'nieuw', eigenaar: '', contact: '', pay: 'none', events: [] },
  { naam: 'Bierproeverij Noord', mail: 'luuk@bierproeverijnoord.example', sinds: 70, status: 'afgehaakt', eigenaar: 'Milan', contact: 'Luuk Vos', pay: 'none', events: [] },
  { naam: 'Actigate demo', mail: 'demo@actigate.example', sinds: 120, status: 'actief', eigenaar: 'Milan', contact: '', pay: 'live', intern: true,
    events: [{ naam: 'Demo-event', live: 100, start: 60, perWeek: 2, prijs: 500, datum: 300, types: 2 }] },
  { naam: 'Actigate rooktest 7f3a', mail: 'rooktest-7f3a@example.com', sinds: 32, status: 'nieuw', eigenaar: '', contact: '', pay: 'none', intern: true, events: [] },
];

let db = null;
function bouw() {
  const r = reeks(20261221), nu = Date.now();
  const d = { orgs: [], orders: [], notes: [], messages: [], gebruik: [], aankopen: [], activiteit: [], teller: 0,
    settings: { notify: false, notify_since: null, welcome: false, welcome_since: null, notify_email: '', contact_email: 'hallo@actigate.example', sender_name: 'Milan' } };
  KLANTEN.forEach((k, i) => {
    const id = `vb-klant-${i + 1}`, gemaakt = Math.min(nu - UUR, middernacht(nu) - k.sinds * DAG + Math.floor((9 + r() * 9) * UUR));
    const o = { id, name: k.naam, slug: k.naam.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''), active: true, created_at: iso(gemaakt), is_internal: !!k.intern,
      status: k.status, owner: k.eigenaar, contact_name: k.contact, next_action: k.actie ? k.actie[0] : '', next_action_at: k.actie ? ymd(nu + k.actie[1] * DAG) : null,
      contact_email: '', admin_emails: [k.mail], email: k.mail, pay_mode: k.pay, iban: k.iban || '', events: [], last_login: Math.min(nu - UUR, middernacht(nu) - Math.min(k.sinds, k.status === 'stil' ? 34 : k.status === 'afgehaakt' ? 58 : Math.floor(r() * 6)) * DAG + Math.floor((9 + r() * 9) * UUR)) };
    k.events.forEach((e, j) => {
      const ev = { id: `${id}-e${j + 1}`, name: e.naam, slug: `${o.slug}-${j + 1}`, kind: e.soort || 'tickets', created_at: iso(gemaakt + (j === 0 ? 1 : 3 * j) * DAG + Math.floor(r() * 3 * UUR) - 2 * UUR), starts_at: e.datum ? iso(middernacht(nu) + e.datum * DAG + 19 * UUR) : null,
        location: '', shop_live: e.live != null, archived: false, placeholder: false, types: e.types || 0 };
      if (new Date(ev.created_at).getTime() > nu) ev.created_at = iso(nu - 2 * UUR);
      o.events.push(ev);
      if (e.live != null) d.activiteit.push({ org: id, at: Math.min(nu - UUR, middernacht(nu) - e.live * DAG + Math.floor((10 + r() * 7) * UUR)), kind: 'live', text: e.naam });
      if (e.start == null) return;
      // bestellingen: een paar per dag, meer in het weekend
      for (let dag = e.start; dag >= 0; dag--) {
        const t0 = middernacht(nu) - dag * DAG, weekend = [0, 6].includes(new Date(t0).getDay()) ? 1.6 : 0.85;
        let n = Math.floor((e.perWeek / 7) * weekend + r());
        while (n-- > 0) {
          const at = t0 + Math.floor((9 + r() * 13) * UUR);
          if (at > nu) continue;
          const tickets = e.soort === 'registratie' ? 1 : 1 + Math.floor(r() * r() * 4), fee = e.soort === 'registratie' ? 0 : 100 * tickets;
          d.orders.push({ org: id, event: ev.id, at, tickets, total: tickets * e.prijs + fee, fee, via: k.pay === 'platform' ? 'platform' : 'own', status: r() < 0.025 && e.prijs ? 'refunded' : 'paid', kind: ev.kind, checked: 0 });
        }
      }
    });
    (k.tegoed || []).forEach((t) => d.aankopen.push({ org: id, at: nu - t.dagen * DAG, credits: t.credits, amount_cents: t.bedrag, invoice_no: `ACT-${new Date(nu - t.dagen * DAG).getFullYear()}-${t.nr}`, status: 'paid' }));
    // de assistent: vooral in de eerste dagen na het aanmelden
    const praat = k.events.length ? 3 + Math.floor(r() * 9) : Math.floor(r() * 3);
    for (let n = 0; n < praat; n++) d.gebruik.push({ org: id, at: Math.min(nu - UUR, Math.max(gemaakt + UUR / 4, middernacht(gemaakt) + Math.floor(r() * r() * Math.min(k.sinds, 20)) * DAG + Math.floor((9 + r() * 12) * UUR))) });
    d.orgs.push(o);
  });
  const org = (naam) => d.orgs.find((x) => x.name === naam);
  const notitie = (naam, dagen, body) => d.notes.push({ id: `vb-notitie-${++d.teller}`, organization_id: org(naam).id, body, author_id: 'vb', author: IK, created_at: iso(middernacht(nu) - dagen * DAG + 15 * UUR + 42 * 6e4), mine: true });
  notitie('Brouwerij Het Anker', 6, 'Lotte gebeld. De Bokbierdag loopt goed; ze willen in het voorjaar een tweede editie en vragen of de shop dan in het Engels kan.');
  notitie('Koor Cantare', 4, 'Jesse wil het logo en de kleuren van het koor in de shop. Hij stuurt het logo; ik zet het erin en laat het hem zien.');
  notitie('Stichting Zomerfeest Vechtdal', 30, 'Eerste editie via Actigate. Vorig jaar verkochten ze via een ander platform met hogere kosten per ticket.');
  const bericht = (naam, dagen, subject, body, kind) => { const o = org(naam); d.messages.push({ id: `vb-bericht-${++d.teller}`, organization_id: o.id, organization: o.name, recipient: o.email, subject, body, kind: kind || 'handmatig', batch_id: null, sender: kind === 'welkom' ? 'automatisch' : IK, result: 'sent', created_at: iso(middernacht(nu) - dagen * DAG + (10 + (d.teller % 6)) * UUR + 17 * 6e4) }); };
  bericht('Koor Cantare', 4, 'Je logo in de shop', 'Hoi Jesse,\n\nStuur je het logo van het koor als png of svg? Dan zet ik het met jullie kleuren in de shop en stuur ik je een voorbeeldlink.\n\nGroet,\nMilan');
  bericht('Rolling Kitchens Oost', 3, 'Staat de shop al op jullie site?', 'Hoi Ruben,\n\nIk zag dat de shop van Rolling Kitchens Oost live staat, maar er zijn nog geen bestellingen. Lukt het om de code op jullie site te plakken? Ik kijk graag even mee.\n\nGroet,\nMilan');
  ['Popronde Zwolle', 'Jazz in de Tuin', 'Sportclub Thor'].forEach((n, i) => bericht(n, 8 - i * 2, 'Hulp bij je eerste event', `Hoi,\n\nJe hebt een account voor ${n}, maar je event is nog niet af. Vertel de assistent in je dashboard wat je organiseert, dan zet die het event en de tickets voor je klaar.\n\nGroet,\nMilan`, 'segment'));
  return d;
}
const data = () => db || (db = bouw());

// ---------- rekenen, met de regels van de server ----------
const echt = (o) => o.status === 'paid' || o.status === 'refunded';
function rij(d, o) {
  const mine = d.orders.filter((x) => x.org === o.id), paid = mine.filter((x) => x.status === 'paid'), ooit = mine.filter(echt);
  const first = ooit.length ? Math.min(...ooit.map((x) => x.at)) : null, last = ooit.length ? Math.max(...ooit.map((x) => x.at)) : null;
  const praat = d.gebruik.filter((x) => x.org === o.id), kocht = d.aankopen.filter((x) => x.org === o.id).reduce((a, x) => a + x.credits, 0);
  const regs = paid.filter((x) => x.kind === 'registratie').length;
  const stage = first ? 'verkoop' : o.events.some((e) => e.shop_live) ? 'live' : o.pay_mode !== 'none' ? 'betaling' : o.events.some((e) => e.types > 0) ? 'tickets' : o.events.length ? 'event' : 'account';
  const lastAct = Math.max(o.last_login, last || 0, ...praat.map((x) => x.at));
  return { id: o.id, name: o.name, slug: o.slug, active: true, created_at: o.created_at, is_internal: o.is_internal, status: o.status, owner: o.owner, contact_name: o.contact_name, next_action: o.next_action, next_action_at: o.next_action_at,
    contact_email: o.contact_email, admin_emails: o.admin_emails, email: o.email, events: o.events.length, live_events: o.events.filter((e) => e.shop_live).length, reg_events: o.events.filter((e) => e.kind === 'registratie').length,
    types: o.events.reduce((a, e) => a + e.types, 0), pay_mode: o.pay_mode, orders: paid.length, tickets: paid.reduce((a, x) => a + x.tickets, 0), registrations: regs,
    revenue_cents: paid.reduce((a, x) => a + x.total - x.fee, 0), fee_cents: paid.reduce((a, x) => a + x.fee, 0), first_order_at: first ? iso(first) : null, last_order_at: last ? iso(last) : null,
    credits_balance: 25 + kocht - regs, assistant_messages: praat.length, last_login_at: iso(o.last_login), last_activity_at: iso(lastAct), stage };
}
const rijen = (d) => d.orgs.map((o) => rij(d, o)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
function kostenRijen(d, orgId) {
  const vak = {};
  d.orders.filter((x) => x.fee > 0 && echt(x) && (!orgId || x.org === orgId)).forEach((x) => {
    const maand = ymd(x.at).slice(0, 7), k = `${maand}|${x.org}|${x.via}`, o = d.orgs.find((y) => y.id === x.org);
    const v = vak[k] || (vak[k] = { month: maand, organization_id: o.id, organization: o.name, is_internal: o.is_internal, paid_via: x.via, orders: 0, tickets: 0, revenue_cents: 0, fee_cents: 0, refunded_orders: 0, refunded_fee_cents: 0 });
    if (x.status === 'paid') { v.orders += 1; v.tickets += x.tickets; v.revenue_cents += x.total - x.fee; v.fee_cents += x.fee; } else { v.refunded_orders += 1; v.refunded_fee_cents += x.fee; }
  });
  return Object.values(vak).map((v) => ({ ...v, to_invoice: v.paid_via === 'own' })).sort((a, b) => b.month.localeCompare(a.month) || a.organization.localeCompare(b.organization, 'nl') || a.paid_via.localeCompare(b.paid_via));
}
function ontvangers(d, p) {
  const alle = rijen(d);
  let lijst, mode;
  if (p.organization_id) { lijst = alle.filter((x) => x.id === p.organization_id); mode = 'single'; }
  else if (Array.isArray(p.organization_ids)) { lijst = alle.filter((x) => p.organization_ids.includes(x.id)); mode = 'selection'; }
  else {
    const s = p.segment || {};
    if ((s.stage && !FASES.includes(s.stage)) || (s.status && !STATUSSEN.includes(s.status))) throw fout('bad_segment', 'Dit segment bestaat niet.');
    lijst = alle.filter((x) => (!s.stage || x.stage === s.stage) && (!s.status || x.status === s.status)); mode = 'segment';
  }
  const intern = mode === 'single' ? 0 : lijst.filter((x) => x.is_internal).length;
  const over = (mode === 'single' ? lijst : lijst.filter((x) => !x.is_internal));
  return { mode, recipients: over.filter((x) => x.email).map((x) => ({ organization_id: x.id, name: x.name, email: x.email, contact_name: x.contact_name, is_internal: x.is_internal })), skipped: { internal: intern, no_email: over.filter((x) => !x.email).length } };
}
const vulIn = (tekst, o) => String(tekst).replace(/\{organisatie\}/g, o.name).replace(/ ?\{voornaam\}/g, (m) => { const v = String(o.contact_name || '').trim().split(/\s+/)[0]; return v ? (m.startsWith(' ') ? ' ' : '') + v : ''; });

export const PLATFORM_RPC = {
  entree_platform_overview(p) {
    const d = data(), nu = Date.now(), incl = p.include_internal === true, weken = Math.min(52, Math.max(4, Number(p.weeks) || 12));
    const alle = rijen(d), sel = alle.filter((x) => incl || !x.is_internal), ids = new Set(sel.map((x) => x.id));
    const ord = d.orders.filter((x) => ids.has(x.org)), paid = ord.filter((x) => x.status === 'paid'), binnen = (x, dagen) => x.at > nu - dagen * DAG;
    const som = (l, f) => l.reduce((a, x) => a + f(x), 0);
    const maand = ymd(nu).slice(0, 7), dezeMaand = paid.filter((x) => x.fee > 0 && ymd(x.at).slice(0, 7) === maand);
    const koop = d.aankopen.filter((x) => ids.has(x.org)), praat = d.gebruik.filter((x) => ids.has(x.org));
    const start = maandag(nu) - (weken - 1) * 7 * DAG;
    const weeks = Array.from({ length: weken }, (_, i) => {
      const a = new Date(start); a.setDate(a.getDate() + i * 7); const b = new Date(a); b.setDate(b.getDate() + 7);
      const in_ = (t) => t >= a.getTime() && t < b.getTime(), w = paid.filter((x) => in_(x.at));
      return { week_start: ymd(a.getTime()), signups: sel.filter((x) => in_(new Date(x.created_at).getTime())).length, orders: w.filter((x) => x.kind === 'tickets').length, tickets: som(w.filter((x) => x.kind === 'tickets'), (x) => x.tickets),
        registrations: w.filter((x) => x.kind === 'registratie').length, revenue_cents: som(w, (x) => x.total - x.fee), fee_cents: som(w, (x) => x.fee), credits_cents: som(koop.filter((x) => in_(x.at)), (x) => x.amount_cents), assistant: praat.filter((x) => in_(x.at)).length };
    });
    const rang = (s) => FASES.indexOf(s), vandaag = ymd(nu);
    const tick = paid.filter((x) => x.kind === 'tickets'), reg = paid.filter((x) => x.kind === 'registratie'), terug = ord.filter((x) => x.status === 'refunded');
    return { include_internal: incl, generated_at: iso(nu),
      orgs: { total: alle.length, real: alle.filter((x) => !x.is_internal).length, internal: alle.filter((x) => x.is_internal).length, new_7d: sel.filter((x) => new Date(x.created_at).getTime() > nu - 7 * DAG).length,
        new_30d: sel.filter((x) => new Date(x.created_at).getTime() > nu - 30 * DAG).length, active_30d: sel.filter((x) => new Date(x.last_activity_at).getTime() > nu - 30 * DAG).length },
      funnel: FASES.map((key, i) => ({ key, count: sel.filter((x) => rang(x.stage) >= i).length })), weeks,
      sales: { orders: paid.length, tickets: som(tick, (x) => x.tickets), revenue_cents: som(paid, (x) => x.total - x.fee), fee_cents: som(paid, (x) => x.fee), fee_own_cents: som(paid.filter((x) => x.via === 'own'), (x) => x.fee), fee_platform_cents: som(paid.filter((x) => x.via === 'platform'), (x) => x.fee),
        orders_30d: paid.filter((x) => binnen(x, 30)).length, tickets_30d: som(tick.filter((x) => binnen(x, 30)), (x) => x.tickets), revenue_30d_cents: som(paid.filter((x) => binnen(x, 30)), (x) => x.total - x.fee), fee_30d_cents: som(paid.filter((x) => binnen(x, 30)), (x) => x.fee),
        refunded_orders: terug.length, refunded_fee_cents: som(terug, (x) => x.fee) },
      fees_month: { month: maand, fee_cents: som(dezeMaand, (x) => x.fee), own_cents: som(dezeMaand.filter((x) => x.via === 'own'), (x) => x.fee), platform_cents: som(dezeMaand.filter((x) => x.via === 'platform'), (x) => x.fee), orders: dezeMaand.length },
      registrations: { total: reg.length, last_30d: reg.filter((x) => binnen(x, 30)).length },
      credits: { revenue_cents: som(koop, (x) => x.amount_cents), revenue_30d_cents: som(koop.filter((x) => binnen(x, 30)), (x) => x.amount_cents), purchases: koop.length, open_invoices: 0, open_invoice_cents: 0 },
      assistant: { messages: praat.length, messages_30d: praat.filter((x) => binnen(x, 30)).length, orgs_30d: new Set(praat.filter((x) => binnen(x, 30)).map((x) => x.org)).size, tokens_30d: praat.filter((x) => binnen(x, 30)).length * 2400 },
      events: { live: som(sel, (x) => x.live_events), live_registration: d.orgs.filter((o) => ids.has(o.id)).reduce((a, o) => a + o.events.filter((e) => e.shop_live && e.kind === 'registratie').length, 0), total: som(sel, (x) => x.events) },
      followup: [
        ...sel.filter((x) => x.next_action_at && x.next_action_at <= vandaag).sort((a, b) => a.next_action_at.localeCompare(b.next_action_at)).map((x) => ({ id: x.id, name: x.name, email: x.email, reason: 'actie', stage: x.stage, status: x.status, owner: x.owner, next_action: x.next_action, next_action_at: x.next_action_at, created_at: x.created_at })),
        ...sel.filter((x) => x.stage === 'account' && !(x.next_action_at && x.next_action_at <= vandaag) && ['nieuw', 'in_gesprek'].includes(x.status) && new Date(x.created_at).getTime() < nu - 2 * DAG && new Date(x.created_at).getTime() > nu - 30 * DAG).sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((x) => ({ id: x.id, name: x.name, email: x.email, reason: 'geen_event', stage: x.stage, status: x.status, owner: x.owner, next_action: x.next_action, next_action_at: x.next_action_at, created_at: x.created_at }))] };
  },
  entree_platform_orgs(p) {
    const d = data(), alle = rijen(d), q = String(p.q || '').trim().toLowerCase(), intern = ['all', 'only'].includes(p.internal) ? p.internal : 'none';
    const lijst = alle.filter((x) => (intern === 'all' || (intern === 'only') === x.is_internal) && (!p.stage || x.stage === p.stage) && (!p.status || x.status === p.status)
      && (!q || [x.name, x.slug, x.email, x.contact_name, x.owner].some((v) => String(v || '').toLowerCase().includes(q))));
    const limit = Math.min(2000, Math.max(1, Number(p.limit) || 500)), offset = Math.max(0, Number(p.offset) || 0);
    return { total: lijst.length, counts: { real: alle.filter((x) => !x.is_internal).length, internal: alle.filter((x) => x.is_internal).length }, orgs: lijst.slice(offset, offset + limit) };
  },
  entree_platform_org_get(p) {
    const d = data(), o = d.orgs.find((x) => x.id === p.id);
    if (!o) throw fout('not_found');
    const r = rij(d, o), mine = d.orders.filter((x) => x.org === o.id), koop = d.aankopen.filter((x) => x.org === o.id);
    const events = o.events.map((e) => {
      const paid = mine.filter((x) => x.event === e.id && x.status === 'paid'), ooit = mine.filter((x) => x.event === e.id && echt(x));
      return { ...e, orders: paid.length, test_orders: e.shop_live ? 1 : 0, revenue_cents: paid.reduce((a, x) => a + x.total - x.fee, 0), fee_cents: paid.reduce((a, x) => a + x.fee, 0),
        first_order_at: ooit.length ? iso(Math.min(...ooit.map((x) => x.at))) : null, last_order_at: ooit.length ? iso(Math.max(...ooit.map((x) => x.at))) : null, tickets: paid.reduce((a, x) => a + x.tickets, 0), checked_in: 0 };
    }).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const perDag = {};
    d.gebruik.filter((x) => x.org === o.id).forEach((x) => { const k = ymd(x.at); perDag[k] = perDag[k] || { at: 0, n: 0 }; perDag[k].n += 1; perDag[k].at = Math.max(perDag[k].at, x.at); });
    const eerste = mine.filter(echt).sort((a, b) => a.at - b.at)[0];
    const timeline = [
      { at: o.created_at, kind: 'account', text: o.name, by: '' },
      ...o.events.map((e) => ({ at: e.created_at, kind: 'event', text: e.name, by: '' })),
      ...d.activiteit.filter((x) => x.org === o.id).map((x) => ({ at: iso(x.at), kind: x.kind, text: x.text, by: '' })),
      ...(eerste ? [{ at: iso(eerste.at), kind: 'eerste_bestelling', text: (o.events.find((e) => e.id === eerste.event) || {}).name || '', by: '' }] : []),
      ...Object.values(perDag).map((x) => ({ at: iso(x.at), kind: 'assistent', text: String(x.n), by: '' })),
      ...koop.map((x) => ({ at: iso(x.at), kind: 'tegoed', text: `${x.credits} · ${x.invoice_no}`, by: '' })),
      ...d.messages.filter((x) => x.organization_id === o.id).map((x) => ({ at: x.created_at, kind: 'bericht', text: x.subject, by: x.sender })),
      ...d.notes.filter((x) => x.organization_id === o.id).map((x) => ({ at: x.created_at, kind: 'notitie', text: x.body.slice(0, 200), by: x.author })),
    ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 200);
    return { org: { ...r, modules: ['ticketing'], fee_per_ticket_cents: 100, payout_mode: o.pay_mode === 'platform' ? 'platform' : 'own', credits_bought: koop.reduce((a, x) => a + x.credits, 0), open_invoices: 0 },
      admins: [{ email: o.email, created_at: o.created_at, last_login_at: iso(o.last_login) }], events, fees: kostenRijen(d, o.id), timeline,
      notes: d.notes.filter((x) => x.organization_id === o.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))),
      messages: d.messages.filter((x) => x.organization_id === o.id).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) };
  },
  entree_platform_org_save(p) {
    const d = data(), o = d.orgs.find((x) => x.id === p.id);
    if (!o) throw fout('not_found');
    if (p.status != null && !STATUSSEN.includes(p.status)) throw fout('bad_status');
    if (p.next_action_at != null && p.next_action_at !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(p.next_action_at))) throw fout('bad_date');
    if (p.status != null) o.status = p.status;
    if (p.is_internal != null) o.is_internal = p.is_internal === true;
    if (p.owner != null) o.owner = String(p.owner).trim().slice(0, 80);
    if (p.contact_name != null) o.contact_name = String(p.contact_name).trim().slice(0, 120);
    if (p.next_action != null) o.next_action = String(p.next_action).trim().slice(0, 300);
    if ('next_action_at' in p) o.next_action_at = p.next_action_at || null;
    return { ok: true, meta: { is_internal: o.is_internal, status: o.status, owner: o.owner, contact_name: o.contact_name, next_action: o.next_action, next_action_at: o.next_action_at } };
  },
  entree_platform_note_save(p) {
    const d = data(), body = String(p.body || '').trim();
    if (!d.orgs.some((x) => x.id === p.organization_id)) throw fout('not_found');
    if (!body) throw fout('empty_note');
    const n = { id: `vb-notitie-${++d.teller}`, organization_id: p.organization_id, body: body.slice(0, 4000), author_id: 'vb', author: IK, created_at: iso(Date.now()), mine: true };
    d.notes.push(n);
    return { ok: true, id: n.id };
  },
  entree_platform_note_delete(p) {
    const d = data(), i = d.notes.findIndex((x) => x.id === p.id);
    if (i < 0) throw fout('forbidden');
    d.notes.splice(i, 1);
    return { ok: true };
  },
  entree_platform_fees(p) {
    const d = data(), maand = (v) => (v == null || v === '' ? null : /^\d{4}-\d{2}$/.test(String(v)) ? String(v) : NaN), van = maand(p.from), tot = maand(p.to);
    if (Number.isNaN(van) || Number.isNaN(tot)) throw fout('bad_date');
    const rows = kostenRijen(d).filter((x) => (p.include_internal === true || !x.is_internal) && (!van || x.month >= van) && (!tot || x.month <= tot)), som = (f) => rows.reduce((a, x) => a + f(x), 0);
    return { rows, totals: { orders: som((x) => x.orders), tickets: som((x) => x.tickets), fee_cents: som((x) => x.fee_cents), own_cents: som((x) => (x.paid_via === 'own' ? x.fee_cents : 0)), platform_cents: som((x) => (x.paid_via === 'platform' ? x.fee_cents : 0)), refunded_fee_cents: som((x) => x.refunded_fee_cents) } };
  },
  entree_platform_messages(p) {
    const d = data(), lijst = d.messages.filter((x) => (!p.organization_id || x.organization_id === p.organization_id) && (!p.kind || x.kind === p.kind)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const limit = Math.min(500, Math.max(1, Number(p.limit) || 100)), offset = Math.max(0, Number(p.offset) || 0);
    return { total: lijst.length, messages: lijst.slice(offset, offset + limit) };
  },
  entree_platform_signup_settings() { return { ...data().settings }; },
  entree_platform_signup_settings_save(p) {
    const s = data().settings, nu = iso(Date.now());
    for (const k of ['notify_email', 'contact_email']) if (k in p) { const v = String(p[k] || '').trim().toLowerCase(); if (v && !MAIL_OK.test(v)) throw fout('bad_email'); s[k] = v; }
    if ('sender_name' in p) s.sender_name = String(p.sender_name || '').trim().slice(0, 60);
    for (const k of ['notify', 'welcome']) if (k in p) { const aan = p[k] === true; if (aan && !s[k]) s[k + '_since'] = nu; if (!aan) s[k + '_since'] = null; s[k] = aan; }
    return { ...s, ok: true };
  },
  // De bestaande schermen Uitbetalingen: wat er deze week naar organisatoren met uitbetaling via het platform moet.
  entree_platform_payouts() {
    const d = data(), nu = Date.now(), grens = maandag(nu), vorige = grens - 7 * DAG;
    const via = d.orgs.filter((o) => o.pay_mode === 'platform'), netto = (l) => l.reduce((a, x) => a + x.total - x.fee, 0);
    const van = (o, a, b) => d.orders.filter((x) => x.org === o.id && x.status === 'paid' && x.at >= a && x.at < b);
    const kenmerk = (o, t) => `ACT-${ymd(t).replace(/-/g, '').slice(2)}-${o.id.replace(/\D/g, '').padStart(3, '0')}`;
    return { cutoff: iso(grens),
      due: via.map((o) => { const l = van(o, vorige, grens); return { organization_id: o.id, name: o.name, holder: o.name, iban: o.iban, orders: l.length, amount_cents: netto(l), upcoming_cents: netto(van(o, grens, nu + DAG)) }; }).filter((x) => x.orders || x.upcoming_cents),
      recent: [1, 2, 3].flatMap((w) => via.map((o) => { const l = van(o, vorige - w * 7 * DAG, vorige - (w - 1) * 7 * DAG), t = vorige - (w - 1) * 7 * DAG + 10 * UUR;
        return l.length ? { created_at: iso(t), name: o.name, amount_cents: netto(l), orders: l.length, reference: kenmerk(o, t), iban: o.iban, holder: o.name } : null; })).filter(Boolean) };
  },
  entree_platform_payout_pay() { throw fout('voorbeeld', `${MELDING} In het echt leg je hier vast dat het bedrag is overgemaakt.`); },
};

export const PLATFORM_FN = {
  'platform-message'(p) {
    const d = data(), s = d.settings, dry = p.dry_run === true, subject = String(p.subject || '').trim(), message = String(p.message || '').trim();
    if (!dry || subject || message) {
      if (subject.length < 3 || subject.length > 150) throw fout('bad_subject', 'Geef het bericht een onderwerp van 3 tot 150 tekens.');
      if (message.length < 10 || message.length > 5000) throw fout('bad_message', 'Schrijf een bericht van 10 tot 5000 tekens.');
    }
    const r = ontvangers(d, p), n = r.recipients.length;
    const from = `${s.sender_name ? s.sender_name + ' van Actigate' : 'Actigate'} <tickets@actigate.example>`;
    if (dry) {
      const eerste = r.recipients[0];
      return { ok: true, dry_run: true, mode: r.mode, count: n, too_many: n > 200, max: 200, recipients: r.recipients.map(({ contact_name, ...x }) => x), skipped: r.skipped, from, reply_to: s.contact_email || null,
        preview: eerste && subject ? { to: eerste.email, subject: vulIn(subject, eerste), message: vulIn(message, eerste) } : null };
    }
    if (!n) throw fout('no_recipients');
    if (Number(p.expect) !== n) throw fout('count_changed', `Het aantal ontvangers is veranderd (nu ${n}). Bekijk het voorbeeld opnieuw.`);
    const batch = `vb-batch-${++d.teller}`, nu = iso(Date.now());
    r.recipients.forEach((o) => d.messages.push({ id: `vb-bericht-${++d.teller}`, organization_id: o.organization_id, organization: o.name, recipient: o.email, subject: vulIn(subject, o), body: vulIn(message, o), kind: r.mode === 'single' ? 'handmatig' : 'segment', batch_id: batch, sender: IK, result: 'sent', created_at: nu }));
    return { ok: true, sent: n, failed: 0, batch_id: batch };
  },
};
