// Platformbeheer: het overzicht van het platform, de klanten, de klantpagina, de berichten en de servicekosten.
// Uitbetalingen en Tegoed zijn de bestaande schermen (payouts.js en platformbilling.js), met dezelfde tabs erboven.
// Alles hier is alleen voor een platformbeheerder; de server controleert dat bij elke aanroep opnieuw.
import { rpc, fn } from './api.js';
import { h, icon, toast, toastErr, guard, field, toggle, setError, badge, notice, empty, spinner, openModal, confirmDialog, euro, num, fmtDate, copyText, csvDownload, debounce } from './ui.js';
import { local } from './store.js';
import { viewPlatform, customerViewCard } from './payouts.js';
import { platformBilling } from './platformbilling.js';

// ---------- vaste lijsten ----------
// De stappen van account tot eerste verkoop, in volgorde. Een organisatie staat in de verste stap die ze bereikt heeft.
const STAGES = [
  ['account', 'Account gemaakt', 'Alleen account'],
  ['event', 'Event aangemaakt', 'Event aangemaakt'],
  ['tickets', 'Tickets ingesteld', 'Tickets ingesteld'],
  ['betaling', 'Betaalwijze gekozen', 'Betaling geregeld'],
  ['live', 'Shop live gezet', 'Live'],
  ['verkoop', 'Eerste verkoop of aanmelding', 'Verkoopt'],
];
const STAGE_KIND = { account: '', event: 'amber', tickets: 'amber', betaling: 'amber', live: 'blue', verkoop: 'green' };
const stageLabel = (k) => (STAGES.find((x) => x[0] === k) || [k, k, k])[2];
const stageBadge = (k) => badge(stageLabel(k), STAGE_KIND[k] || '');
const STATUSES = [['nieuw', 'Nieuw'], ['in_gesprek', 'In gesprek'], ['actief', 'Actief'], ['stil', 'Stil'], ['afgehaakt', 'Afgehaakt']];
const STATUS_KIND = { nieuw: 'blue', in_gesprek: 'amber', actief: 'green', stil: '', afgehaakt: '' };
const statusLabel = (k) => (STATUSES.find((x) => x[0] === k) || [k, k])[1];
const statusBadge = (k) => badge(statusLabel(k), STATUS_KIND[k] || '');
const PAY = { none: 'Nog niet gekozen', test: 'Eigen Mollie (testmodus)', live: 'Eigen Mollie', platform: 'Uitbetaling via het platform' };
const KIND = { handmatig: 'Handmatig', segment: 'Segment', welkom: 'Welkomstmail' };

const TABS = [
  ['overzicht', '#/platform', 'Overzicht', 'chart'],
  ['klanten', '#/platform/klanten', 'Klanten', 'users'],
  ['berichten', '#/platform/berichten', 'Berichten', 'mail'],
  ['servicekosten', '#/platform/servicekosten', 'Servicekosten', 'tag'],
  ['uitbetalingen', '#/platform/uitbetalingen', 'Uitbetalingen', 'wallet'],
  ['tegoed', '#/platform/tegoed', 'Tegoed', 'coins'],
];
const tabOf = (parts) => {
  const sub = String((parts && parts[0]) || '').split('?')[0];
  if (sub === 'klant') return 'klanten';
  return TABS.some((t) => t[0] === sub) ? sub : 'overzicht';
};
export const cockpitTitle = (parts) => 'Platformbeheer · ' + TABS.find((t) => t[0] === tabOf(parts))[2];

// ---------- kleine hulpjes ----------
// replaceChildren zet null als tekst neer; lege onderdelen slaan we daarom over.
const put = (root, ...kids) => root.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
const day = (iso) => { const d = new Date(iso); return !iso || isNaN(d) ? '' : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }); };
const dayTime = (iso) => { const d = new Date(iso); return !iso || isNaN(d) ? '' : d.toLocaleString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
// Een kale datum (JJJJ-MM-DD) zonder tijdzone-verschuiving.
const plainDay = (ymd, opts) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('nl-NL', opts || { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};
const monthLabel = (ym) => {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym || ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, 1).toLocaleDateString('nl-NL', { month: 'long', year: 'numeric' }) : String(ym || '');
};
const todayYmd = () => new Date().toLocaleDateString('sv-SE');
function ago(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const days = Math.round((new Date(todayYmd() + 'T12:00:00').getTime() - new Date(d.toLocaleDateString('sv-SE') + 'T12:00:00').getTime()) / 864e5);
  if (days <= 0) return 'Vandaag';
  if (days === 1) return 'Gisteren';
  if (days < 31) return `${days} dagen geleden`;
  return day(iso);
}
const money = (c) => ((Number(c) || 0) / 100).toFixed(2).replace('.', ',');
const plural = (n, one, many) => `${num(n)} ${Number(n) === 1 ? one : many}`;
const kpi = (label, value, sub, cls, href) => h(href ? 'a' : 'div', { class: 'kpi' + (cls ? ' ' + cls : '') + (href ? ' kpi-link' : ''), href: href || null },
  h('p', { class: 'kpi-label' }, label), h('p', { class: 'kpi-value' }, value), sub ? h('p', { class: 'kpi-sub' }, sub) : null);
const th = (label, cls) => h('th', { scope: 'col', class: cls || null }, label);
const select = (options, value, attrs) => {
  const el = h('select', attrs || null, options.map(([v, label]) => h('option', { value: v }, label)));
  el.value = value == null ? '' : value;
  return el;
};

// Foutcodes van de cockpitfuncties in gewone taal. Wat hier niet staat, krijgt de melding van api.js.
const LOCAL = {
  not_found: 'Deze organisatie bestaat niet (meer).',
  empty_note: 'Schrijf eerst een notitie.',
  bad_status: 'Deze status bestaat niet. Laad de pagina opnieuw.',
  bad_segment: 'Dit segment bestaat niet. Kies de fase en de status opnieuw.',
};
function plain(e) {
  const c = String((e && e.code) || '');
  const k = Object.keys(LOCAL).find((x) => c.includes(x));
  if (k && e && !e.fromServer) e.message = LOCAL[k];
  return e;
}
const call = (btn, job) => guard(btn, async () => { try { return await job(); } catch (e) { throw plain(e); } });

function subnav(active) {
  return h('nav', { class: 'pc-nav', 'aria-label': 'Onderdelen van platformbeheer' }, TABS.map(([key, href, label, ic]) =>
    h('a', { href, class: 'pc-tab' + (key === active ? ' is-on' : ''), 'aria-current': key === active ? 'page' : null }, icon(ic, 16), h('span', null, label))));
}
const pageHead = (title, text, extra) => h('div', { class: 'page-head' },
  h('div', null, h('p', { class: 'eyebrow' }, 'Platformbeheer'), h('h1', null, title), text ? h('p', { class: 'muted' }, text) : null), extra || null);
const failCard = (e, retry) => h('div', { class: 'card pad center-card' }, h('h2', null, 'Dit laden lukte niet'), h('p', { class: 'muted' }, plain(e).message || 'Er ging iets mis.'),
  h('div', { class: 'row center' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: retry }, 'Opnieuw proberen')));
const mailActions = (email, who) => (email ? h('span', { class: 'pc-mail' },
  h('button', { class: 'icon-btn', type: 'button', title: 'E-mailadres kopiëren', 'aria-label': `E-mailadres van ${who} kopiëren`, onclick: () => copyText(email, 'E-mailadres gekopieerd') }, icon('copy', 16)),
  h('a', { class: 'icon-btn', href: 'mailto:' + email, title: 'Mail openen in je eigen mailprogramma', 'aria-label': `Mail aan ${who} openen in je eigen mailprogramma` }, icon('mail', 16))) : null);

// ---------- ingang ----------
export function viewCockpit(parts) {
  const raw = String((parts && parts[0]) || '');
  const [sub, query] = raw.split('?');
  const active = tabOf(parts);
  const nav = subnav(active);
  if (active === 'uitbetalingen') return viewPlatform({ nav, billing: false });
  if (active === 'tegoed') {
    return h('div', { class: 'page page-wide' }, nav,
      pageHead('Tegoed', 'Hoe organisatoren hun tegoed voor zakelijke events afrekenen: de Mollie-sleutel, de facturen, de creditnota\'s en de btw.'), platformBilling());
  }
  const root = h('div', { class: 'page page-wide pc' }, nav);
  if (sub === 'klant' && parts[1]) viewOrg(root, nav, parts[1]);
  else if (active === 'klanten') viewOrgs(root, nav, new URLSearchParams(query || ''));
  else if (active === 'berichten') viewMessages(root, nav);
  else if (active === 'servicekosten') viewFees(root, nav);
  else viewOverview(root, nav);
  return root;
}

// ---------- grafieken ----------
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
const weekShort = (ymd) => plainDay(ymd, { day: 'numeric', month: 'short' });

// Eén reeks per grafiek: een staaf per week, de lopende week lichter. De waarde lees je af door erover te bewegen
// of in de tabel ("Toon als tabel").
function weekChart(title, weeks, key, fmt, unit) {
  const vals = weeks.map((w) => Number(w[key]) || 0);
  const max = Math.max(0, ...vals), total = vals.reduce((a, b) => a + b, 0), n = vals.length;
  const W = 320, H = 104, top = 6, base = H - 1, slot = W / Math.max(1, n), bw = Math.max(3, Math.min(22, slot - 6));
  const tip = h('div', { class: 'pc-tip', hidden: true });
  const svg = svgEl('svg', { class: 'pc-chart-svg', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': `${title} per week, laatste ${n} weken. Totaal ${fmt(total)}.` });
  if (max > 0) svg.append(svgEl('line', { class: 'pc-grid', x1: 0, x2: W, y1: top, y2: top }));
  vals.forEach((v, i) => {
    const x = i * slot + (slot - bw) / 2, bh = max > 0 ? Math.max(v > 0 ? 2 : 0, (v / max) * (base - top)) : 0;
    if (bh > 0) svg.append(svgEl('rect', { class: 'pc-bar' + (i === n - 1 ? ' is-now' : ''), x: x.toFixed(2), y: (base - bh).toFixed(2), width: bw.toFixed(2), height: bh.toFixed(2) }));
    const hit = svgEl('rect', { class: 'pc-hit', x: (i * slot).toFixed(2), y: 0, width: slot.toFixed(2), height: H });
    const show = () => {
      tip.textContent = `Week van ${weekShort(weeks[i].week_start)}${i === n - 1 ? ' (loopt nog)' : ''}: ${fmt(v)}`;
      tip.style.left = `${((i + 0.5) / n) * 100}%`;
      tip.classList.toggle('is-left', i < n * 0.25); tip.classList.toggle('is-right', i >= n * 0.75);
      tip.hidden = false;
    };
    hit.addEventListener('pointerenter', show); hit.addEventListener('pointerdown', show);
    hit.addEventListener('pointerleave', () => { tip.hidden = true; });
    svg.append(hit);
  });
  svg.append(svgEl('line', { class: 'pc-base', x1: 0, x2: W, y1: base + 0.5, y2: base + 0.5 }));
  return h('div', { class: 'card pc-chart' },
    h('p', { class: 'kpi-label' }, title),
    h('p', { class: 'pc-chart-total' }, fmt(total), unit ? h('span', null, ' ' + unit) : null),
    h('div', { class: 'pc-chart-plot' }, max > 0 ? h('span', { class: 'pc-chart-max' }, 'hoogste week ' + fmt(max)) : null, svg, tip),
    h('div', { class: 'pc-chart-axis' }, h('span', null, n ? weekShort(weeks[0].week_start) : ''), h('span', null, max > 0 ? 'deze week' : 'nog niets in deze periode')));
}

function funnelCard(list, scope) {
  const first = list.length ? Number(list[0].count) || 0 : 0;
  const rows = list.map((step, i) => {
    const count = Number(step.count) || 0, next = i < list.length - 1 ? Number(list[i + 1].count) || 0 : null;
    const here = next == null ? count : count - next;
    const meta = STAGES.find((x) => x[0] === step.key) || [step.key, step.key];
    const pct = first > 0 ? Math.round((count / first) * 100) : 0;
    return h('li', { class: 'pc-funnel-row' },
      h('span', { class: 'pc-funnel-label' }, meta[1]),
      h('span', { class: 'pc-funnel-track', 'aria-hidden': 'true' }, h('span', { class: 'pc-funnel-bar', style: { width: (first > 0 ? Math.max(count > 0 ? 1.5 : 0, (count / first) * 100) : 0) + '%' } })),
      h('span', { class: 'pc-funnel-count' }, num(count), h('small', null, first > 0 ? ` ${pct}%` : '')),
      h('a', { class: 'pc-funnel-here', href: `#/platform/klanten?fase=${step.key}` }, next == null ? `Bekijk ${here === 1 ? 'deze klant' : 'deze klanten'}` : `${num(here)} ${here === 1 ? 'staat' : 'staan'} nu hier`));
  });
  return h('section', { class: 'card pad', 'aria-labelledby': 'pc-funnel-title' },
    h('h2', { id: 'pc-funnel-title' }, 'Van account naar eerste verkoop'),
    h('p', { class: 'muted' }, `Hoeveel van de ${plural(first, 'organisatie', 'organisaties')} elke stap hebben bereikt. Het percentage is het deel van alle accounts.${scope.internal && !scope.include ? ' Interne en testorganisaties tellen niet mee.' : ''}`),
    h('ol', { class: 'pc-funnel', id: 'pc-funnel' }, rows));
}

// ---------- overzicht ----------
function viewOverview(root, nav) {
  let incl = local.get('pc_intern') === '1';
  let asTable = false;
  const sw = toggle('Interne en testorganisaties meetellen', incl, (v) => { incl = v; local.set('pc_intern', v ? '1' : '0'); load(); });
  const head = pageHead('Overzicht', 'Wie zich aanmeldt, hoe ver ze komen en wat er via Actigate wordt verkocht.', h('div', { class: 'pc-head-side' }, sw));
  const body = h('div', { class: 'pc-body' }, spinner('Overzicht laden'));
  put(root, nav, head, body);

  function weeksBlock(weeks) {
    const box = h('div', { class: 'stack pc-tight' });
    const draw = () => {
      const btn = h('button', { class: 'btn btn-sm', type: 'button', 'aria-pressed': String(asTable), onclick: () => { asTable = !asTable; draw(); } }, icon(asTable ? 'chart' : 'list', 15), asTable ? 'Toon als grafieken' : 'Toon als tabel');
      const headRow = h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Per week'), h('p', { class: 'muted' }, `De laatste ${weeks.length} weken, van maandag tot en met zondag. De lopende week is nog niet af.`)), btn);
      const content = asTable
        ? h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'pc-weeks' },
          h('thead', null, h('tr', null, th('Week van'), th('Nieuwe accounts', 'num'), th('Bestellingen', 'num'), th('Tickets', 'num'), th('Omzet organisatoren', 'num'), th('Servicekosten', 'num'), th('Aanmeldingen', 'num'), th('Tegoed verkocht', 'num'), th('Assistent', 'num'))),
          h('tbody', null, weeks.slice().reverse().map((w) => h('tr', null,
            h('td', { 'data-label': 'Week van', class: 'strong' }, plainDay(w.week_start)),
            h('td', { 'data-label': 'Nieuwe accounts', class: 'num' }, num(w.signups)),
            h('td', { 'data-label': 'Bestellingen', class: 'num' }, num(w.orders)),
            h('td', { 'data-label': 'Tickets', class: 'num' }, num(w.tickets)),
            h('td', { 'data-label': 'Omzet organisatoren', class: 'num' }, euro(w.revenue_cents)),
            h('td', { 'data-label': 'Servicekosten', class: 'num' }, euro(w.fee_cents)),
            h('td', { 'data-label': 'Aanmeldingen', class: 'num' }, num(w.registrations)),
            h('td', { 'data-label': 'Tegoed verkocht', class: 'num' }, euro(w.credits_cents)),
            h('td', { 'data-label': 'Assistent', class: 'num' }, num(w.assistant)))))))
        : h('div', { class: 'pc-charts', id: 'pc-charts' },
          weekChart('Nieuwe accounts', weeks, 'signups', num),
          weekChart('Tickets verkocht', weeks, 'tickets', num),
          weekChart('Omzet organisatoren', weeks, 'revenue_cents', euro),
          weekChart('Servicekosten', weeks, 'fee_cents', euro),
          weekChart('Aanmeldingen zakelijk', weeks, 'registrations', num),
          weekChart('Tegoed verkocht', weeks, 'credits_cents', euro, 'ex btw'));
      put(box, headRow, content);
    };
    draw();
    return box;
  }

  function followup(list) {
    if (!list.length) return h('div', { class: 'card' }, empty('check', 'Niemand om op te volgen', 'Hier staan klanten met een geplande actie voor vandaag of eerder, en accounts die na twee dagen nog geen event hebben aangemaakt.'));
    return h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'pc-followup' },
      h('thead', null, h('tr', null, th('Organisatie'), th('Waarom'), th('Volgende actie'), th('Fase'), th('Eigenaar'), h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Mail')))),
      h('tbody', null, list.map((x) => h('tr', null,
        h('td', { 'data-label': 'Organisatie', class: 'strong' }, h('a', { href: `#/platform/klant/${x.id}` }, x.name || ''), x.email ? h('small', null, x.email) : null),
        h('td', { 'data-label': 'Waarom' }, x.reason === 'actie' ? badge('Actie gepland', 'amber') : badge('Nog geen event', '')),
        h('td', { 'data-label': 'Volgende actie' }, x.reason === 'actie' ? [x.next_action || 'Geen omschrijving', x.next_action_at ? h('small', null, plainDay(x.next_action_at)) : null]
          : h('span', { class: 'muted' }, `Account van ${ago(x.created_at).toLowerCase()}`)),
        h('td', { 'data-label': 'Fase' }, stageBadge(x.stage)),
        h('td', { 'data-label': 'Eigenaar' }, x.owner || h('span', { class: 'muted' }, 'Niemand')),
        h('td', { class: 'act' }, mailActions(x.email, x.name)))))));
  }

  async function load() {
    let d;
    try { d = await rpc('entree_platform_overview', { include_internal: incl, weeks: 12 }); } catch (e) {
      if (e.code === 'session') return;
      return put(body, failCard(e, () => { put(body, spinner('Overzicht laden')); load(); }));
    }
    const o = d.orgs || {}, sales = d.sales || {}, fm = d.fees_month || {}, reg = d.registrations || {}, cr = d.credits || {}, ev = d.events || {}, as = d.assistant || {};
    const shown = incl ? Number(o.total) || 0 : Number(o.real) || 0;
    put(body,
      !incl && Number(o.internal) > 0 ? h('p', { class: 'muted small pc-scope' }, `${plural(o.internal, 'interne of testorganisatie telt', 'interne of testorganisaties tellen')} niet mee in deze cijfers. Testbestellingen tellen nooit mee.`) : null,
      h('div', { class: 'kpis pc-kpis' },
        kpi('Klanten', num(shown), `${num(o.new_7d)} nieuw in 7 dagen, ${num(o.new_30d)} in 30 dagen.`, 'is-key', '#/platform/klanten'),
        kpi('Actief in 30 dagen', num(o.active_30d), 'Ingelogd, iets verkocht of de assistent gebruikt.'),
        kpi('Events live', num(ev.live), `Van ${plural(ev.total, 'event', 'events')}; ${num(ev.live_registration)} met gastenregistratie.`),
        kpi('Tickets verkocht', num(sales.tickets), `${num(sales.tickets_30d)} in de laatste 30 dagen.`),
        kpi('Omzet organisatoren', euro(sales.revenue_cents), `${euro(sales.revenue_30d_cents)} in 30 dagen, zonder servicekosten.`),
        kpi('Servicekosten deze maand', euro(fm.fee_cents), Number(fm.own_cents) > 0 ? `${euro(fm.own_cents)} nog te factureren (eigen Mollie).` : `${plural(fm.orders, 'bestelling', 'bestellingen')} in ${monthLabel(fm.month)}.`, '', '#/platform/servicekosten'),
        kpi('Aanmeldingen zakelijk', num(reg.total), `${num(reg.last_30d)} in de laatste 30 dagen.`),
        kpi('Tegoed verkocht', euro(cr.revenue_cents), Number(cr.open_invoices) > 0 ? `Ex btw. ${plural(cr.open_invoices, 'factuur', 'facturen')} open: ${euro(cr.open_invoice_cents)}.` : `Ex btw, in ${plural(cr.purchases, 'aankoop', 'aankopen')}.`, '', '#/platform/tegoed')),
      funnelCard(Array.isArray(d.funnel) ? d.funnel : [], { internal: Number(o.internal) || 0, include: incl }),
      weeksBlock(Array.isArray(d.weeks) ? d.weeks : []),
      h('div', { class: 'stack pc-tight' },
        h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Opvolgen'), h('p', { class: 'muted' }, 'Klanten met een actie die vandaag of eerder gepland staat, en accounts die na twee dagen nog geen event hebben.'))),
        followup(Array.isArray(d.followup) ? d.followup : [])),
      h('p', { class: 'muted small' }, `De assistent kreeg ${plural(as.messages_30d, 'bericht', 'berichten')} in 30 dagen, van ${plural(as.orgs_30d, 'organisatie', 'organisaties')}.`),
      customerViewCard());
  }
  load();
}

// ---------- berichten opstellen ----------
// target: { organization_id } | { organization_ids: [...] } | { segment: { stage, status } }.
// Eerst vraagt het venster de ontvangers op (droog verzoek), dan toont het een voorbeeld, en pas daarna verstuurt het.
function openCompose(target, opts = {}) {
  const subject = h('input', { type: 'text', maxlength: 150, autocomplete: 'off' });
  const text = h('textarea', { rows: 9, maxlength: 5000 });
  const info = h('div', { class: 'pc-compose-info' }, spinner('Ontvangers ophalen'));
  const form = h('div', { class: 'pc-compose' }, info,
    field('Onderwerp', subject),
    field('Bericht', text, { hint: 'Gewone tekst; een lege regel begint een nieuwe alinea. {organisatie} wordt de naam van de organisatie, {voornaam} de voornaam van de contactpersoon (leeg als die niet is ingevuld).' }));
  const preview = h('div', { class: 'pc-compose', hidden: true });
  const cancel = h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuleren');
  const back = h('button', { class: 'btn', type: 'button', onclick: () => step('edit') }, 'Terug naar bewerken');
  const next = h('button', { class: 'btn btn-primary', type: 'button', disabled: true, onclick: () => toPreview() }, 'Voorbeeld bekijken');
  const send = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => doSend() }, 'Versturen');
  const m = openModal({ title: opts.title || 'Bericht sturen', body: h('div', null, form, preview), footer: [cancel, next], wide: true });
  let count = 0;

  function step(which) {
    form.hidden = which !== 'edit'; preview.hidden = which !== 'preview';
    m.setFooter(which === 'edit' ? [cancel, next] : [back, send]);
    if (which === 'edit') text.focus();
  }
  function recipientsBlock(d) {
    const list = Array.isArray(d.recipients) ? d.recipients : [], sk = d.skipped || {};
    const names = list.slice(0, 6).map((r) => r.name).join(', ') + (list.length > 6 ? ` en ${num(list.length - 6)} andere` : '');
    const skipped = [Number(sk.internal) > 0 ? `${plural(sk.internal, 'interne organisatie', 'interne organisaties')} overgeslagen` : '', Number(sk.no_email) > 0 ? `${num(sk.no_email)} zonder e-mailadres overgeslagen` : ''].filter(Boolean).join(', ');
    if (d.too_many) return notice('warn', h('strong', null, `Dat zijn ${num(d.count)} ontvangers. `), `Per bericht kunnen er hoogstens ${num(d.max)}. Maak het segment kleiner.`);
    if (!list.length) return notice('warn', h('strong', null, 'Er is niemand om dit naar te sturen. '), skipped ? skipped.charAt(0).toUpperCase() + skipped.slice(1) + '.' : 'Geen van deze organisaties heeft een e-mailadres.');
    return h('div', { class: 'confirm-sum' },
      h('div', { class: 'sum-row' }, h('span', null, 'Gaat naar'), h('strong', null, list.length === 1 ? `${list[0].name} (${list[0].email})` : plural(list.length, 'organisatie', 'organisaties'))),
      list.length > 1 ? h('p', { class: 'small muted' }, names + '.') : null,
      h('div', { class: 'sum-row' }, h('span', null, 'Afzender'), h('strong', null, d.from || '')),
      h('div', { class: 'sum-row' }, h('span', null, 'Antwoorden komen binnen op'), h('strong', null, d.reply_to || 'Niet ingesteld')),
      skipped ? h('p', { class: 'small muted' }, skipped.charAt(0).toUpperCase() + skipped.slice(1) + '.') : null);
  }
  async function dry(withText) {
    const p = { ...target, dry_run: true };
    if (withText) { p.subject = subject.value.trim(); p.message = text.value.trim(); }
    return fn('platform-message', p);
  }
  async function first() {
    let d;
    try { d = await dry(false); } catch (e) {
      if (e.code === 'session') return m.close();
      return put(info, notice('warn', plain(e).message));
    }
    count = Number(d.count) || 0;
    put(info, recipientsBlock(d), !d.reply_to && count ? notice('info', 'Er is geen antwoordadres ingesteld. Een antwoord van de klant komt dan nergens aan. Stel het in bij Berichten.') : null);
    next.disabled = !count || !!d.too_many;
  }
  async function toPreview() {
    setError(subject, ''); setError(text, '');
    const sj = subject.value.trim(), msg = text.value.trim();
    if (sj.length < 3) { setError(subject, 'Geef het bericht een onderwerp van minstens 3 tekens.'); return subject.focus(); }
    if (msg.length < 10) { setError(text, 'Schrijf een bericht van minstens 10 tekens.'); return text.focus(); }
    const d = await call(next, () => dry(true));
    if (!d) return;
    count = Number(d.count) || 0;
    if (!count || d.too_many) { put(info, recipientsBlock(d)); next.disabled = true; return; }
    const pv = d.preview || {};
    put(preview,
      recipientsBlock(d),
      h('div', { class: 'pc-preview' },
        h('p', { class: 'kpi-label' }, `Zo leest ${pv.to || 'de eerste ontvanger'} het`),
        h('p', { class: 'pc-preview-subject' }, pv.subject || sj),
        h('div', { class: 'pc-preview-body' }, String(pv.message || msg))),
      notice('warn', h('strong', null, `Je stuurt dit naar ${plural(count, 'ontvanger', 'ontvangers')}. `), 'Een verstuurde mail kun je niet terughalen.'));
    send.replaceChildren(icon('mail', 16), `Verstuur naar ${plural(count, 'ontvanger', 'ontvangers')}`);
    step('preview');
    send.focus();
  }
  async function doSend() {
    if (send.disabled) return;
    send.disabled = true; send.classList.add('is-busy');
    let r = null, err = null;
    try { r = await fn('platform-message', { ...target, subject: subject.value.trim(), message: text.value.trim(), expect: count }); } catch (e) { err = e; }
    send.disabled = false; send.classList.remove('is-busy');
    if (err) {
      if (err.code === 'session') return m.close();
      toastErr(plain(err));
      // Het aantal ontvangers is veranderd: terug naar het begin, met de nieuwe telling.
      if (String(err.code).includes('count_changed')) { step('edit'); put(info, spinner('Ontvangers ophalen')); first(); }
      return;
    }
    m.close();
    if (r.sent > 0) toast(`Verstuurd naar ${plural(r.sent, 'ontvanger', 'ontvangers')}.`);
    if (r.failed > 0) toast(`${plural(r.failed, 'mail is', 'mails zijn')} niet verstuurd. In het logboek zie je welke.`, 'err');
    if (opts.onSent) opts.onSent(r);
  }
  first();
  return m;
}

// Het logboek van verstuurde berichten: één regel per ontvanger. Klik op het onderwerp om de tekst te lezen.
function messageTable(list, opts = {}) {
  const open = (x) => openModal({ title: x.subject || 'Bericht', wide: true, body: h('div', { class: 'pc-compose' },
    h('div', { class: 'confirm-sum' },
      h('div', { class: 'sum-row' }, h('span', null, 'Aan'), h('strong', null, [x.organization, x.recipient].filter(Boolean).join(' · '))),
      h('div', { class: 'sum-row' }, h('span', null, 'Verstuurd'), h('strong', null, dayTime(x.created_at))),
      h('div', { class: 'sum-row' }, h('span', null, 'Door'), h('strong', null, x.sender || '')),
      h('div', { class: 'sum-row' }, h('span', null, 'Soort'), h('strong', null, KIND[x.kind] || x.kind || ''))),
    x.result === 'failed' ? notice('warn', 'Deze mail is niet verstuurd: de mailserver weigerde hem.') : null,
    h('div', { class: 'pc-preview' }, h('p', { class: 'pc-preview-subject' }, x.subject || ''), h('div', { class: 'pc-preview-body' }, x.body || ''))) });
  return h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable pc-log', id: opts.id || null },
    h('thead', null, h('tr', null, th('Verstuurd'), opts.noOrg ? null : th('Organisatie'), th('Onderwerp'), th('Soort'), th('Door'), th('Resultaat'))),
    h('tbody', null, list.map((x) => h('tr', null,
      h('td', { 'data-label': 'Verstuurd' }, dayTime(x.created_at)),
      opts.noOrg ? null : h('td', { 'data-label': 'Organisatie', class: 'strong' }, x.organization_id ? h('a', { href: `#/platform/klant/${x.organization_id}` }, x.organization || '') : (x.organization || ''), h('small', null, x.recipient || '')),
      h('td', { 'data-label': 'Onderwerp' }, h('button', { class: 'pc-linkbtn', type: 'button', onclick: () => open(x) }, x.subject || '(geen onderwerp)'), opts.noOrg ? h('small', null, x.recipient || '') : null),
      h('td', { 'data-label': 'Soort' }, KIND[x.kind] || x.kind || ''),
      h('td', { 'data-label': 'Door' }, x.sender || ''),
      h('td', { 'data-label': 'Resultaat' }, x.result === 'failed' ? badge('Mislukt', 'amber') : badge('Verstuurd', 'green')))))));
}

// ---------- klanten ----------
// De filters blijven staan als je naar een klantpagina gaat en terugkomt.
const listState = { q: '', stage: '', status: '', internal: 'none' };
function viewOrgs(root, nav, query) {
  if (query.has('fase')) { listState.stage = STAGES.some((x) => x[0] === query.get('fase')) ? query.get('fase') : ''; listState.q = ''; listState.status = ''; }
  const PAGE = 200;
  let rows = [], total = 0, counts = {}, seq = 0;
  const search = h('input', { type: 'search', placeholder: 'Zoek op naam, e-mailadres of contactpersoon', value: listState.q, 'aria-label': 'Zoek een klant' });
  const stage = select([['', 'Alle fases'], ...STAGES.map((x) => [x[0], x[2]])], listState.stage, { 'aria-label': 'Fase' });
  const status = select([['', 'Elke status'], ...STATUSES], listState.status, { 'aria-label': 'Status' });
  const internal = select([['none', 'Zonder interne organisaties'], ['all', 'Met interne organisaties'], ['only', 'Alleen interne organisaties']], listState.internal, { 'aria-label': 'Interne organisaties' });
  const csvBtn = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => exportCsv() }, icon('download', 16), 'Download als CSV');
  const mailBtn = h('button', { class: 'btn btn-primary', type: 'button', disabled: true, onclick: () => mailSelection() }, icon('mail', 16), 'Bericht naar deze selectie');
  const head = pageHead('Klanten', 'Elke organisatie met een account, met de fase waarin ze zit en wat ze verkocht heeft.', h('div', { class: 'row wrap' }, csvBtn, mailBtn));
  const filters = h('div', { class: 'pc-filters' }, h('div', { class: 'search' }, icon('search', 16), search), stage, status, internal);
  const body = h('div', { class: 'stack pc-tight' }, spinner('Klanten laden'));
  put(root, nav, head, filters, body);

  const params = (extra) => ({ q: listState.q, stage: listState.stage || null, status: listState.status || null, internal: listState.internal, ...extra });
  const changed = () => { listState.q = search.value.trim(); listState.stage = stage.value; listState.status = status.value; listState.internal = internal.value; load(); };
  search.addEventListener('input', debounce(changed, 250));
  [stage, status, internal].forEach((el) => el.addEventListener('change', changed));

  function exportCsv() {
    csvDownload(`klanten-${todayYmd()}.csv`, [
      ['Organisatie', 'E-mail', 'Alle beheerders', 'Contactpersoon', 'Aangemeld', 'Fase', 'Status', 'Eigenaar', 'Events', 'Events live', 'Bestellingen', 'Tickets', 'Aanmeldingen', 'Omzet', 'Servicekosten', 'Tegoed', 'Betaalwijze', 'Laatste login', 'Laatste activiteit', 'Volgende actie', 'Datum volgende actie', 'Intern'],
      ...rows.map((x) => [x.name, x.email || '', (x.admin_emails || []).join(', '), x.contact_name || '', day(x.created_at), stageLabel(x.stage), statusLabel(x.status), x.owner || '', x.events, x.live_events, x.orders, x.tickets, x.registrations,
        money(x.revenue_cents), money(x.fee_cents), x.credits_balance, PAY[x.pay_mode] || x.pay_mode || '', day(x.last_login_at), day(x.last_activity_at), x.next_action || '', x.next_action_at || '', x.is_internal ? 'ja' : 'nee'])]);
  }
  function mailSelection() {
    if (rows.length < total) return toast('Laad eerst de hele lijst met de knop onderaan; de selectie is nu niet compleet.', 'info');
    const ids = rows.map((x) => x.id);
    openCompose({ organization_ids: ids }, { title: `Bericht naar ${plural(ids.length, 'organisatie', 'organisaties')}` });
  }
  function draw() {
    csvBtn.disabled = !rows.length; mailBtn.disabled = !rows.length;
    const summary = h('p', { class: 'muted small', id: 'pc-orgs-count' }, `${plural(total, 'organisatie', 'organisaties')} in deze lijst. In totaal ${plural(counts.real, 'klant', 'klanten')} en ${plural(counts.internal, 'interne of testorganisatie', 'interne of testorganisaties')}.`);
    if (!rows.length) {
      return put(body, summary, h('div', { class: 'card' }, empty('users', 'Geen organisaties gevonden', listState.q || listState.stage || listState.status ? 'Geen enkele organisatie past bij deze filters. Maak de filters ruimer.' : 'Zodra iemand een account maakt, staat de organisatie hier.')));
    }
    let more = null;
    if (rows.length < total) {
      const b = h('button', { class: 'btn', type: 'button', onclick: () => load(true, b) }, `Toon meer (${num(rows.length)} van ${num(total)})`);
      more = h('div', { class: 'row center' }, b);
    }
    put(body, summary, h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'pc-orgs' },
      h('thead', null, h('tr', null, th('Organisatie'), th('Aangemeld'), th('Fase'), th('Status'), th('Events', 'num'), th('Tickets', 'num'), th('Omzet', 'num'), th('Laatste activiteit'), th('Volgende actie'))),
      h('tbody', null, rows.map((x) => h('tr', null,
        h('td', { 'data-label': 'Organisatie', class: 'strong' }, h('a', { href: `#/platform/klant/${x.id}` }, x.name || ''), x.is_internal ? [' ', badge('Intern', 'purple')] : null, x.email ? h('small', null, x.email) : null),
        h('td', { 'data-label': 'Aangemeld' }, day(x.created_at)),
        h('td', { 'data-label': 'Fase' }, stageBadge(x.stage)),
        h('td', { 'data-label': 'Status' }, statusBadge(x.status)),
        h('td', { 'data-label': 'Events', class: 'num' }, num(x.events), Number(x.live_events) > 0 ? h('small', null, `${num(x.live_events)} live`) : null),
        h('td', { 'data-label': 'Tickets', class: 'num' }, num(x.tickets), Number(x.registrations) > 0 ? h('small', null, `${num(x.registrations)} aanm.`) : null),
        h('td', { 'data-label': 'Omzet', class: 'num' }, euro(x.revenue_cents)),
        h('td', { 'data-label': 'Laatste activiteit' }, ago(x.last_activity_at) || h('span', { class: 'muted' }, 'Nog niets')),
        h('td', { 'data-label': 'Volgende actie' }, x.next_action ? [x.next_action, x.next_action_at ? h('small', null, plainDay(x.next_action_at)) : null] : h('span', { class: 'muted' }, x.owner ? `Bij ${x.owner}` : 'Geen'))))))), more);
  }
  async function load(append, btn) {
    const my = ++seq;
    if (!append) rows = [];
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
    let d;
    try { d = await rpc('entree_platform_orgs', params({ limit: PAGE, offset: rows.length })); } catch (e) {
      if (my !== seq || e.code === 'session') return;
      return put(body, failCard(e, () => { put(body, spinner('Klanten laden')); load(); }));
    }
    if (my !== seq) return;
    rows = rows.concat(Array.isArray(d.orgs) ? d.orgs : []); total = Number(d.total) || 0; counts = d.counts || {};
    draw();
  }
  load();
}

// ---------- klantpagina ----------
const TIMELINE = {
  account: ['users', () => 'Account gemaakt'],
  event: ['calendar', (t) => `Event aangemaakt: ${t.text}`],
  live: ['check', (t) => `Shop live gezet${t.text ? ': ' + t.text : ''}`],
  offline: ['x', (t) => `Shop offline gehaald${t.text ? ': ' + t.text : ''}`],
  eerste_bestelling: ['ticket', (t) => `Eerste bestelling of aanmelding${t.text ? ' voor ' + t.text : ''}`],
  assistent: ['sparkle', (t) => `${plural(t.text, 'bericht', 'berichten')} aan de assistent`],
  tegoed: ['coins', (t) => { const [n, no] = String(t.text || '').split(' · '); return `Tegoed gekocht: ${plural(n, 'aanmelding', 'aanmeldingen')}${no ? `, factuur ${no}` : ''}`; }],
  uitbetaling: ['wallet', (t) => `Uitbetaling vastgelegd, kenmerk ${t.text}`],
  bericht: ['mail', (t) => `Bericht verstuurd: ${t.text}`],
  notitie: ['edit', (t) => `Notitie: ${t.text}`],
};

function viewOrg(root, nav, id) {
  const backLink = h('a', { class: 'pc-back', href: '#/platform/klanten' }, icon('left', 16), 'Alle klanten');
  const body = h('div', { class: 'pc-body' }, spinner('Klant laden'));
  put(root, nav, backLink, body);

  function followCard(o, reload) {
    const status = select(STATUSES, o.status || 'nieuw');
    const owner = h('input', { type: 'text', maxlength: 80, value: o.owner || '', placeholder: 'Bijvoorbeeld Milan' });
    const contact = h('input', { type: 'text', maxlength: 120, value: o.contact_name || '', placeholder: 'Voornaam en achternaam' });
    const action = h('input', { type: 'text', maxlength: 300, value: o.next_action || '', placeholder: 'Bijvoorbeeld: bellen over de eerste shop' });
    const when = h('input', { type: 'date', value: o.next_action_at || '' });
    const intern = toggle('Interne of testorganisatie', !!o.is_internal, null, 'Telt niet mee in de cijfers en krijgt geen berichten aan een selectie of segment.');
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Opslaan');
    return h('section', { class: 'card pad', 'aria-labelledby': 'pc-follow-title' },
      h('h2', { id: 'pc-follow-title' }, 'Opvolging'),
      h('form', { id: 'pc-follow', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        const r = await call(save, () => rpc('entree_platform_org_save', { id: o.id, status: status.value, owner: owner.value.trim(), contact_name: contact.value.trim(), next_action: action.value.trim(), next_action_at: when.value || null, is_internal: intern.input.checked }));
        if (!r) return;
        toast('Opgeslagen.');
        reload();
      } },
        h('div', { class: 'grid2' }, field('Status', status), field('Eigenaar', owner)),
        field('Contactpersoon', contact, { hint: 'De voornaam vult {voornaam} in berichten. Het aanmeldformulier vraagt geen naam.' }),
        field('Volgende actie', action),
        h('div', { class: 'grid2' }, field('Datum van de actie', when)),
        h('div', { class: 'pc-switch' }, intern),
        save));
  }
  function notesCard(d, reload) {
    const text = h('textarea', { rows: 3, maxlength: 4000, placeholder: 'Wat is er besproken of afgesproken?', 'aria-label': 'Nieuwe notitie' });
    const add = h('button', { class: 'btn btn-primary btn-sm', type: 'submit' }, 'Notitie toevoegen');
    const notes = Array.isArray(d.notes) ? d.notes : [];
    return h('section', { class: 'card pad', 'aria-labelledby': 'pc-notes-title' },
      h('h2', { id: 'pc-notes-title' }, 'Notities'),
      h('form', { id: 'pc-note-form', class: 'pc-note-form', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        const r = await call(add, () => rpc('entree_platform_note_save', { organization_id: d.org.id, body: text.value }));
        if (!r) return;
        toast('Notitie toegevoegd.');
        reload();
      } }, text, add),
      notes.length ? h('ul', { class: 'pc-notes', id: 'pc-notes' }, notes.map((n) => {
        const del = n.mine ? h('button', { class: 'icon-btn', type: 'button', title: 'Notitie verwijderen', 'aria-label': 'Notitie verwijderen', onclick: async () => {
          if (!(await confirmDialog({ title: 'Notitie verwijderen', text: 'De notitie verdwijnt voorgoed, ook uit de tijdlijn.', confirmLabel: 'Verwijderen', danger: true }))) return;
          const r = await call(del, () => rpc('entree_platform_note_delete', { id: n.id }));
          if (r) { toast('Notitie verwijderd.'); reload(); }
        } }, icon('trash', 16)) : null;
        return h('li', null, h('div', { class: 'pc-note-meta' }, h('span', null, h('strong', null, n.author || 'Onbekend'), ' · ', dayTime(n.created_at)), del), h('p', { class: 'pc-note-body' }, n.body || ''));
      })) : h('p', { class: 'muted small' }, 'Nog geen notities. Alleen platformbeheerders zien ze.'));
  }
  function eventsBlock(d) {
    const list = Array.isArray(d.events) ? d.events : [];
    if (!list.length) return null;
    const state = (e) => (e.archived ? badge('Gearchiveerd', '') : e.shop_live ? badge('Live', 'green') : e.placeholder ? badge('Leeg concept', '') : badge('Concept', 'amber'));
    return h('section', { class: 'stack pc-tight' },
      h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Events'))),
      h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'pc-events' },
        h('thead', null, h('tr', null, th('Event'), th('Status'), th('Datum'), th('Bestellingen', 'num'), th('Tickets', 'num'), th('Omzet', 'num'), th('Servicekosten', 'num'))),
        h('tbody', null, list.map((e) => h('tr', null,
          h('td', { 'data-label': 'Event', class: 'strong' }, e.name || '', h('small', null, e.kind === 'registratie' ? 'Gastenregistratie' : 'Ticketverkoop', ` · ${plural(e.types, 'tickettype', 'tickettypes')}`)),
          h('td', { 'data-label': 'Status' }, state(e)),
          h('td', { 'data-label': 'Datum' }, e.starts_at ? fmtDate(e.starts_at, false) : h('span', { class: 'muted' }, 'Geen datum')),
          h('td', { 'data-label': 'Bestellingen', class: 'num' }, num(e.orders), Number(e.test_orders) > 0 ? h('small', null, `${num(e.test_orders)} test`) : null),
          h('td', { 'data-label': 'Tickets', class: 'num' }, num(e.tickets), Number(e.checked_in) > 0 ? h('small', null, `${num(e.checked_in)} gescand`) : null),
          h('td', { 'data-label': 'Omzet', class: 'num' }, euro(e.revenue_cents)),
          h('td', { 'data-label': 'Servicekosten', class: 'num' }, euro(e.fee_cents))))))));
  }
  function feesBlock(d) {
    const list = Array.isArray(d.fees) ? d.fees : [];
    if (!list.length) return null;
    return h('section', { class: 'stack pc-tight' },
      h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Servicekosten per maand'), h('p', { class: 'muted' }, 'Bij een eigen Mollie-sleutel komt het hele bedrag bij de organisator binnen. Die servicekosten factureer je zelf.'))),
      feeTable(list, { noOrg: true, id: 'pc-org-fees' }));
  }
  function timelineCard(d) {
    const list = Array.isArray(d.timeline) ? d.timeline : [];
    return h('section', { class: 'card pad', 'aria-labelledby': 'pc-time-title' },
      h('h2', { id: 'pc-time-title' }, 'Tijdlijn'),
      h('ol', { class: 'pc-timeline', id: 'pc-timeline' }, list.map((t) => {
        const meta = TIMELINE[t.kind] || ['info', (x) => x.text || x.kind];
        return h('li', null, h('span', { class: 'pc-time-ic', 'aria-hidden': 'true' }, icon(meta[0], 15)),
          h('div', null, h('p', null, meta[1](t)), h('p', { class: 'small muted' }, dayTime(t.at), t.by ? ` · ${t.by}` : '')));
      })));
  }

  async function load() {
    let d;
    try { d = await rpc('entree_platform_org_get', { id }); } catch (e) {
      if (e.code === 'session') return;
      return put(body, failCard(e, () => { put(body, spinner('Klant laden')); load(); }));
    }
    const o = d.org || {}, admins = Array.isArray(d.admins) ? d.admins : [], messages = Array.isArray(d.messages) ? d.messages : [];
    const reload = () => load();
    const mailBtn = h('button', { class: 'btn btn-primary', type: 'button', disabled: !o.email, onclick: () => openCompose({ organization_id: o.id }, { title: `Bericht aan ${o.name}`, onSent: reload }) }, icon('mail', 16), 'Stuur een bericht');
    put(body,
      h('div', { class: 'page-head' },
        h('div', null, h('p', { class: 'eyebrow' }, 'Klant'), h('h1', null, o.name || ''),
          h('p', { class: 'pc-org-badges' }, stageBadge(o.stage), statusBadge(o.status), o.is_internal ? badge('Intern', 'purple') : null, o.active === false ? badge('Uitgeschakeld', 'amber') : null),
          h('p', { class: 'muted pc-org-sub' }, h('span', null, `Account sinds ${day(o.created_at)}`, o.email ? ` · ${o.email}` : ''), mailActions(o.email, o.name))),
        mailBtn),
      !o.email ? notice('warn', 'Deze organisatie heeft geen e-mailadres: er is geen beheerder met een adres en geen contactadres.') : null,
      h('div', { class: 'kpis pc-kpis' },
        kpi('Tickets', num(o.tickets), `${plural(o.orders, 'bestelling', 'bestellingen')}${Number(o.registrations) > 0 ? `, ${plural(o.registrations, 'aanmelding', 'aanmeldingen')}` : ''}.`),
        kpi('Omzet', euro(o.revenue_cents), o.last_order_at ? `Laatste bestelling ${ago(o.last_order_at).toLowerCase()}.` : 'Nog geen bestelling.'),
        kpi('Servicekosten', euro(o.fee_cents), `${euro(o.fee_per_ticket_cents)} per ticket.`),
        kpi('Tegoed', num(o.credits_balance), Number(o.open_invoices) > 0 ? `${plural(o.open_invoices, 'factuur', 'facturen')} open.` : `Aanmeldingen over. ${num(o.credits_bought)} gekocht.`)),
      h('div', { class: 'pc-cols' },
        h('div', { class: 'stack pc-main' },
          eventsBlock(d), feesBlock(d),
          h('section', { class: 'stack pc-tight' },
            h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Berichten'), h('p', { class: 'muted' }, 'Wat wij deze klant vanuit platformbeheer hebben gemaild.'))),
            messages.length ? messageTable(messages, { noOrg: true, id: 'pc-org-messages' }) : h('div', { class: 'card' }, empty('mail', 'Nog niets gestuurd', 'Berichten die je hier verstuurt, staan daarna in deze lijst.'))),
          timelineCard(d)),
        h('div', { class: 'stack pc-side' },
          followCard(o, reload),
          h('section', { class: 'card pad', 'aria-labelledby': 'pc-admins-title' },
            h('h2', { id: 'pc-admins-title' }, 'Beheerders'),
            admins.length ? h('ul', { class: 'pc-admins', id: 'pc-admins' }, admins.map((a) => h('li', null,
              h('div', null, h('p', { class: 'pc-admin-mail' }, a.email || ''), h('p', { class: 'small muted' }, a.last_login_at ? `Laatste login ${ago(a.last_login_at).toLowerCase()}` : 'Geen login bekend')),
              mailActions(a.email, a.email)))) : h('p', { class: 'muted small' }, 'Geen beheerders.'),
            h('dl', { class: 'pc-facts' },
              h('dt', null, 'Adres in de shop'), h('dd', { class: 'mono' }, o.slug || ''),
              h('dt', null, 'Contactadres'), h('dd', null, o.contact_email || 'Niet ingevuld'),
              h('dt', null, 'Betaalwijze'), h('dd', null, PAY[o.pay_mode] || o.pay_mode || ''),
              h('dt', null, 'Assistent'), h('dd', null, plural(o.assistant_messages, 'bericht', 'berichten')))),
          notesCard(d, reload))));
  }
  load();
}

// ---------- servicekosten ----------
// Per maand, per organisatie en per route. Via het platform houden we de servicekosten in bij de uitbetaling;
// bij een eigen Mollie-sleutel staat het geld bij de organisator en maken we er zelf een factuur van.
function feeTable(list, opts = {}) {
  return h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: opts.id || 'pc-fees' },
    h('thead', null, h('tr', null, th('Maand'), opts.noOrg ? null : th('Organisatie'), th('Betalingen liepen via'), th('Bestellingen', 'num'), th('Tickets', 'num'), th('Servicekosten', 'num'), th('Terugbetaald', 'num'))),
    h('tbody', null, list.map((x) => h('tr', null,
      h('td', { 'data-label': 'Maand', class: 'strong' }, monthLabel(x.month)),
      opts.noOrg ? null : h('td', { 'data-label': 'Organisatie' }, h('a', { href: `#/platform/klant/${x.organization_id}` }, x.organization || ''), x.is_internal ? [' ', badge('Intern', 'purple')] : null),
      h('td', { 'data-label': 'Betalingen liepen via' }, h('span', { class: 'pc-route' }, x.paid_via === 'own' ? ['Eigen Mollie', badge('Nog te factureren', 'amber')] : ['Het platform', badge('Ingehouden', 'green')])),
      h('td', { 'data-label': 'Bestellingen', class: 'num' }, num(x.orders)),
      h('td', { 'data-label': 'Tickets', class: 'num' }, num(x.tickets)),
      h('td', { 'data-label': 'Servicekosten', class: 'num strong' }, euro(x.fee_cents)),
      h('td', { 'data-label': 'Terugbetaald', class: 'num' }, Number(x.refunded_orders) > 0 ? [euro(x.refunded_fee_cents), h('small', null, plural(x.refunded_orders, 'bestelling', 'bestellingen'))] : h('span', { class: 'muted' }, 'Geen')))))));
}
function viewFees(root, nav) {
  const now = new Date(), ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  let incl = local.get('pc_intern') === '1', rows = [];
  const from = h('input', { type: 'month', value: ym(new Date(now.getFullYear(), now.getMonth() - 5, 1)), 'aria-label': 'Vanaf maand' });
  const to = h('input', { type: 'month', value: ym(now), 'aria-label': 'Tot en met maand' });
  const sw = toggle('Interne en testorganisaties meetellen', incl, (v) => { incl = v; local.set('pc_intern', v ? '1' : '0'); load(); });
  const csvBtn = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => csvDownload(`servicekosten-${from.value || 'begin'}-tot-${to.value || 'nu'}.csv`, [
    ['Maand', 'Organisatie', 'Betalingen via', 'Status', 'Bestellingen', 'Tickets', 'Omzet organisator', 'Servicekosten', 'Terugbetaalde bestellingen', 'Servicekosten terugbetaald', 'Intern'],
    ...rows.map((x) => [x.month, x.organization, x.paid_via === 'own' ? 'Eigen Mollie' : 'Platform', x.paid_via === 'own' ? 'Nog te factureren' : 'Ingehouden bij uitbetaling', x.orders, x.tickets, money(x.revenue_cents), money(x.fee_cents), x.refunded_orders, money(x.refunded_fee_cents), x.is_internal ? 'ja' : 'nee'])]) }, icon('download', 16), 'Download als CSV');
  const head = pageHead('Servicekosten', 'Per maand en per organisatie, zodat je er facturen van kunt maken. Dit scherm factureert niet, mailt niet en verplaatst geen geld.', csvBtn);
  const filters = h('div', { class: 'pc-filters' }, h('label', { class: 'pc-inline' }, h('span', null, 'Van'), from), h('label', { class: 'pc-inline' }, h('span', null, 'Tot en met'), to), sw);
  const body = h('div', { class: 'pc-body' }, spinner('Servicekosten laden'));
  put(root, nav, head, filters, body);
  [from, to].forEach((el) => el.addEventListener('change', () => load()));

  async function load() {
    let d;
    try { d = await rpc('entree_platform_fees', { from: from.value || null, to: to.value || null, include_internal: incl }); } catch (e) {
      if (e.code === 'session') return;
      return put(body, failCard(e, () => { put(body, spinner('Servicekosten laden')); load(); }));
    }
    rows = Array.isArray(d.rows) ? d.rows : [];
    const t = d.totals || {};
    csvBtn.disabled = !rows.length;
    put(body,
      h('div', { class: 'kpis kpis-3' },
        kpi('Servicekosten in deze periode', euro(t.fee_cents), `${plural(t.orders, 'bestelling', 'bestellingen')}, ${plural(t.tickets, 'ticket', 'tickets')}.`),
        kpi('Nog te factureren', euro(t.own_cents), 'Betaald via een eigen Mollie-sleutel: dit geld staat bij de organisator.', 'is-key'),
        kpi('Ingehouden via het platform', euro(t.platform_cents), 'Al verrekend bij de wekelijkse uitbetaling.')),
      notice('info', h('strong', null, 'Zo lees je dit. '), 'De servicekosten zijn het bedrag dat de koper per ticket bovenop de ticketprijs betaalde. Alleen betaalde bestellingen tellen. Terugbetaalde bestellingen staan apart en testbestellingen tellen niet mee. Dit scherm houdt niet bij welke maanden je al gefactureerd hebt.'),
      rows.length ? feeTable(rows) : h('div', { class: 'card' }, empty('tag', 'Geen servicekosten in deze periode', 'Zodra er tickets met servicekosten worden verkocht, staan ze hier per maand en per organisatie.')));
  }
  load();
}

// ---------- berichten ----------
function viewMessages(root, nav) {
  const PAGE = 50;
  let log = [], total = 0, kind = '';
  const head = pageHead('Berichten', 'Mail een groep klanten, stel de mails bij een nieuwe aanmelding in en lees terug wat er verstuurd is.');
  const settingsBox = h('div', null, spinner('Instellingen laden'));
  const logBox = h('div', { class: 'stack pc-tight' }, spinner('Logboek laden'));

  // bericht naar een segment
  const stage = select([['', 'Alle fases'], ...STAGES.map((x) => [x[0], x[2]])], '');
  const status = select([['', 'Elke status'], ...STATUSES], '');
  const compose = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openCompose({ segment: { stage: stage.value || null, status: status.value || null } }, { title: 'Bericht naar een segment', onSent: () => loadLog() }) }, icon('edit', 16), 'Bericht opstellen');
  const segmentCard = h('section', { class: 'card pad', 'aria-labelledby': 'pc-seg-title' },
    h('h2', { id: 'pc-seg-title' }, 'Bericht naar een segment'),
    h('p', { class: 'muted' }, 'Kies wie het bericht krijgt. Je ziet eerst hoeveel ontvangers het zijn en hoe de mail eruitziet; er gaat niets weg voordat je het bevestigt. Interne en testorganisaties slaan we over. Per bericht kunnen er hoogstens 200 ontvangers zijn.'),
    h('div', { class: 'pc-seg-row' }, field('Fase', stage), field('Status', status), compose));

  function settingsCard(st) {
    const notify = toggle('Mail ons bij een nieuwe aanmelding', !!st.notify, null, 'Eén mail per nieuw account, met een link naar de klantpagina.');
    const welcome = toggle('Stuur de klant een welkomstmail', !!st.welcome, null, 'Eén keer, kort na het aanmelden. De mail noemt de eerste stap en vraagt om te antwoorden bij vragen.');
    const notifyMail = h('input', { type: 'email', value: st.notify_email || '', placeholder: 'Bijvoorbeeld hallo@jouwdomein.nl', autocomplete: 'off' });
    const contactMail = h('input', { type: 'email', value: st.contact_email || '', placeholder: 'Bijvoorbeeld hallo@jouwdomein.nl', autocomplete: 'off' });
    const sender = h('input', { type: 'text', maxlength: 60, value: st.sender_name || '', placeholder: 'Bijvoorbeeld Milan' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Opslaan');
    const since = (on, at) => (on && at ? h('p', { class: 'small muted pc-since' }, `Staat aan sinds ${dayTime(at)}. Geldt voor accounts die daarna zijn gemaakt.`) : null);
    return h('section', { class: 'card pad', 'aria-labelledby': 'pc-set-title' },
      h('h2', { id: 'pc-set-title' }, 'Mails bij een nieuwe aanmelding'),
      h('p', { class: 'muted' }, 'Beide staan uit tot je ze aanzet. Wie al een account had voordat je een schakelaar aanzette, krijgt niets. Interne en testorganisaties ook niet.'),
      h('form', { id: 'pc-settings', novalidate: true, onsubmit: async (ev) => {
        ev.preventDefault();
        setError(notifyMail, ''); setError(contactMail, '');
        if (welcome.input.checked && !contactMail.value.trim()) { setError(contactMail, 'Vul een antwoordadres in: de welkomstmail vraagt de klant om te antwoorden.'); return contactMail.focus(); }
        const r = await call(save, () => rpc('entree_platform_signup_settings_save', { notify: notify.input.checked, welcome: welcome.input.checked, notify_email: notifyMail.value.trim(), contact_email: contactMail.value.trim(), sender_name: sender.value.trim() }));
        if (!r) return;
        toast('Opgeslagen.');
        put(settingsBox, settingsCard(r));
      } },
        h('div', { class: 'pc-switch' }, notify, since(st.notify, st.notify_since)),
        h('div', { class: 'pc-switch' }, welcome, since(st.welcome, st.welcome_since)),
        h('div', { class: 'grid2' },
          field('Antwoordadres', contactMail, { hint: 'Antwoorden van klanten op onze mails komen hier binnen. Zonder dit adres gaat de welkomstmail niet uit.' }),
          field('Meldingen naar', notifyMail, { optional: true, hint: 'Leeg: de melding gaat naar het antwoordadres.' })),
        field('Naam van de afzender', sender, { optional: true, hint: 'Met Milan staat er "Milan van Actigate" boven de mail en Milan onder de welkomstmail. Leeg: Actigate.' }),
        save));
  }
  async function loadSettings() {
    try { put(settingsBox, settingsCard(await rpc('entree_platform_signup_settings'))); } catch (e) {
      if (e.code === 'session') return;
      put(settingsBox, failCard(e, () => { put(settingsBox, spinner('Instellingen laden')); loadSettings(); }));
    }
  }
  function drawLog() {
    const filter = select([['', 'Alle soorten'], ['handmatig', 'Handmatig'], ['segment', 'Segment'], ['welkom', 'Welkomstmail']], kind, { 'aria-label': 'Soort bericht' });
    filter.addEventListener('change', () => { kind = filter.value; loadLog(); });
    let more = null;
    if (log.length < total) {
      const b = h('button', { class: 'btn', type: 'button', onclick: () => loadLog(true, b) }, `Toon meer (${num(log.length)} van ${num(total)})`);
      more = h('div', { class: 'row center' }, b);
    }
    put(logBox,
      h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Logboek'), h('p', { class: 'muted' }, 'Elke mail die vanuit platformbeheer is verstuurd, één regel per ontvanger. Klik op het onderwerp om de tekst te lezen.')), h('div', { class: 'pc-log-filter' }, filter)),
      log.length ? messageTable(log, { id: 'pc-log' }) : h('div', { class: 'card' }, empty('mail', 'Nog niets verstuurd', kind ? 'Er zijn geen berichten van deze soort.' : 'Zodra je een bericht verstuurt, staat het hier.')), more);
  }
  async function loadLog(append, btn) {
    if (!append) log = [];
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
    let d;
    try { d = await rpc('entree_platform_messages', { kind: kind || null, limit: PAGE, offset: log.length }); } catch (e) {
      if (e.code === 'session') return;
      return put(logBox, failCard(e, () => { put(logBox, spinner('Logboek laden')); loadLog(); }));
    }
    log = log.concat(Array.isArray(d.messages) ? d.messages : []); total = Number(d.total) || 0;
    drawLog();
  }
  put(root, nav, head, segmentCard, settingsBox, logBox);
  loadSettings(); loadLog();
}
