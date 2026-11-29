// Tegoed voor zakelijke events: saldo, bundels kopen, verloop en aankopen.
// Bereikbaar via het menu en via #tegoed (daar komt de koper terug na het betalen bij Mollie).
import { rpc, fn, fnFile, sessionEmail } from './api.js';
import { h, icon, toast, guard, field, setError, badge, notice, spinner, euro, num, download, BRAND } from './ui.js';
import { S, loadReg, local } from './store.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
const BILL_KEY = 'entree_billing';
const REASON = { registration: 'Aanmelding', cancel: 'Tegoed terug na afmelden of annuleren', purchase: 'Bundel gekocht', refund: 'Terugbetaald', admin: 'Aangepast door ' + BRAND };
const PSTATUS = { paid: ['Betaald', 'green'], invoice: ['Op factuur', 'blue'], pending: ['Wacht op betaling', 'amber'], canceled: ['Geannuleerd', 'grey'] };
const dayShort = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }); };
// Knop "Download pdf" bij een aankoop met een factuurnummer, of bij een creditnota (note = true: p is dan de creditnota).
// De server geeft het bestand zelf terug; de naam komt uit het antwoord, met het nummer als terugval. Ook gebruikt in platformbeheer
// (short: alleen "Pdf" op de knop, voor de brede overzichten).
export function invoicePdfButton(p, note = false, short = false) {
  const no = String((note ? p.credit_no : p.invoice_no) || '');
  const fallback = `${note ? 'Creditnota' : 'Factuur'}-${no.replace(/[^A-Za-z0-9._-]/g, '') || 'tegoed'}.pdf`;
  const b = h('button', { class: 'btn btn-sm inv-pdf', type: 'button', 'aria-label': `${note ? 'Creditnota' : 'Factuur'} ${no} downloaden als pdf`, onclick: () => guard(b, async () => {
    const f = await fnFile('invoice-pdf', note ? { note_id: p.id } : { id: p.id });
    download(/\.pdf$/i.test(f.filename || '') ? f.filename : fallback, f.blob);
    return true;
  }) }, icon('download', 15), short ? 'Pdf' : 'Download pdf');
  return b;
}
// De creditnota's bij een aankoop: nummer, aantal, bedrag en datum, elk met een pdf-knop. Geeft null als er geen zijn.
export function creditNotes(p) {
  const list = Array.isArray(p.credit_notes) ? p.credit_notes.filter((n) => n && n.credit_no) : [];
  if (!list.length) return null;
  return h('ul', { class: 'cn-list' }, list.map((n) => h('li', { class: 'cn-item' },
    h('span', { class: 'cn-text' }, h('span', null, 'Creditnota ', h('span', { class: 'mono' }, n.credit_no)),
      h('small', null, `${num(n.credits)} ${Number(n.credits) === 1 ? 'aanmelding' : 'aanmeldingen'} terugbetaald, ${euro(n.total_cents)} met btw${n.created_at ? `, ${dayShort(n.created_at)}` : ''}`),
      n.mollie_refund === 'failed' ? h('small', { class: 'cn-warn' }, 'Terugstorten via Mollie lukte niet. Het bedrag wordt met de hand overgemaakt.') : null),
    invoicePdfButton(n, true))));
}
// Het factuurnummer met de knop ernaast; zonder nummer (of bij een geannuleerde aankoop) alleen tekst. Creditnota's staan eronder.
export function invoiceCell(p, none = '') {
  const notes = creditNotes(p);
  if (!p.invoice_no) return notes || (none ? h('span', { class: 'muted' }, none) : null);
  const can = p.status == null || p.status === 'paid' || p.status === 'invoice';
  const cell = h('span', { class: 'inv-cell' }, h('span', { class: 'mono' }, p.invoice_no), can ? invoicePdfButton(p) : null);
  return notes ? h('div', { class: 'inv-stack' }, cell, notes) : cell;
}
// Landen voor de factuur. Binnen de EU kan de btw verlegd worden; buiten de EU rekenen we geen Nederlandse btw.
const EU_TOP = [['NL', 'Nederland'], ['BE', 'België'], ['DE', 'Duitsland']];
const EU_REST = [['BG', 'Bulgarije'], ['CY', 'Cyprus'], ['DK', 'Denemarken'], ['EE', 'Estland'], ['FI', 'Finland'], ['FR', 'Frankrijk'], ['GR', 'Griekenland'], ['HU', 'Hongarije'], ['IE', 'Ierland'], ['IT', 'Italië'], ['HR', 'Kroatië'],
  ['LV', 'Letland'], ['LT', 'Litouwen'], ['LU', 'Luxemburg'], ['MT', 'Malta'], ['AT', 'Oostenrijk'], ['PL', 'Polen'], ['PT', 'Portugal'], ['RO', 'Roemenië'], ['SI', 'Slovenië'], ['SK', 'Slowakije'], ['ES', 'Spanje'], ['CZ', 'Tsjechië'], ['SE', 'Zweden']];
const NON_EU = [['GB', 'Verenigd Koninkrijk'], ['CH', 'Zwitserland'], ['NO', 'Noorwegen'], ['US', 'Verenigde Staten'], ['XX', 'Ander land buiten de EU']];
const IS_EU = new Set([...EU_TOP, ...EU_REST].map((c) => c[0]));
const cleanVat = (v) => String(v || '').trim().toUpperCase().replace(/[\s.]/g, '');
// Welke btw-regel geldt: 'nl' (21%), 'reverse' (verlegd binnen de EU) of 'outside_eu'. De server beslist uiteindelijk.
export const vatModeOf = (country, vatNo) => (country === 'NL' ? 'nl' : IS_EU.has(country) ? (cleanVat(vatNo) ? 'reverse' : 'nl') : 'outside_eu');
const put = (root, ...kids) => root.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
const each = (b) => euro(Math.round(Number(b.price_cents) / Number(b.credits)));
let chosen = null;      // de gekozen bundel blijft staan als de pagina opnieuw tekent
let lastResult = null;  // melding na een aankoop op factuur

function savedBilling() {
  try { const v = JSON.parse(local.get(BILL_KEY) || 'null'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

export function viewCredits() {
  const root = h('div', { class: 'page page-narrow' }, spinner('Tegoed laden'));
  const fail = (e) => put(root, h('div', { class: 'card pad center-card' }, h('h2', null, 'Dit laden lukte niet'), h('p', { class: 'muted' }, (e && e.message) || 'Er ging iets mis.'),
    h('div', { class: 'row center' }, h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { put(root, spinner('Tegoed laden')); load(true); } }, 'Opnieuw proberen'), h('a', { class: 'btn', href: '#/' }, 'Naar je events'))));

  async function load(sync) {
    // Eerst openstaande betalingen laten nakijken; lukt dat niet, dan tonen we gewoon wat er nu staat.
    if (sync) { try { await fn('credits-sync', {}); } catch (e) { if (e && e.code === 'session') return; } }
    let c;
    try { [c] = await Promise.all([rpc('entree_credits'), loadReg()]); }
    catch (e) { if (e.code === 'session') return; return fail(S.reg ? e : { message: 'Tegoed voor zakelijke events is nog niet beschikbaar.' }); }
    draw(c);
  }

  function draw(c) {
    const balance = Number(c.balance) || 0, free = Number(c.free) || 25, used = Number(c.used) || 0;
    const bundles = (S.reg && Array.isArray(S.reg.bundles) ? S.reg.bundles : []).slice().sort((a, b) => a.credits - b.credits);
    const vat = S.reg && S.reg.vat_rate != null ? Number(S.reg.vat_rate) : 21;
    const history = Array.isArray(c.history) ? c.history : [], purchases = Array.isArray(c.purchases) ? c.purchases : [];
    const pending = purchases.some((p) => p.status === 'pending');
    const openInvoice = purchases.some((p) => p.status === 'invoice' && !p.paid_at);   // een afgeboekte factuur houdt status 'invoice' en krijgt paid_at
    if (!bundles.some((b) => b.id === chosen)) chosen = (bundles.find((b) => b.id === 'b100') || bundles[0] || {}).id || null;

    const kpi = (label, value, sub, cls) => h('div', { class: 'kpi' + (cls ? ' ' + cls : '') }, h('p', { class: 'kpi-label' }, label), h('p', { class: 'kpi-value' }, value), sub ? h('p', { class: 'kpi-sub' }, sub) : null);
    const kpis = h('div', { class: 'kpis kpis-3' },
      kpi('Tegoed', num(balance), balance === 1 ? 'aanmelding over' : 'aanmeldingen over', 'is-key'),
      kpi('Gebruikt', num(used), 'aanmeldingen tot nu toe'),
      kpi('Gratis gekregen', num(free), 'bij je account'));

    // ----- bundel kiezen -----
    const sumEl = h('div', { class: 'confirm-sum' });
    const pay = h('button', { class: 'btn btn-primary btn-lg', type: 'submit' }, 'Afrekenen');
    const cards = h('div', { class: 'bundles', role: 'radiogroup', 'aria-label': 'Kies een bundel' }, bundles.map((b) => {
      const input = h('input', { type: 'radio', name: 'bundle', value: b.id, checked: b.id === chosen, onchange: () => { chosen = b.id; sum(); } });
      return h('label', { class: 'bundle' }, input, h('span', { class: 'bundle-box' },
        h('span', { class: 'bundle-n' }, num(b.credits)), h('span', { class: 'bundle-unit' }, 'aanmeldingen'),
        h('span', { class: 'bundle-price' }, euro(b.price_cents)),
        h('span', { class: 'bundle-each' }, `${each(b)} per aanmelding`)));
    }));
    function sum() {
      const b = bundles.find((x) => x.id === chosen);
      if (!b) { sumEl.replaceChildren(); pay.disabled = true; return; }
      const mode = vatModeOf(country.value, vatNo.value);
      const vatCents = mode === 'nl' ? Math.round(b.price_cents * vat / 100) : 0, total = b.price_cents + vatCents;
      const row = (k, v, strong) => h('div', { class: 'sum-row' }, h('span', null, k), strong ? h('strong', null, v) : h('span', null, v));
      const note = mode === 'reverse' ? 'We controleren je btw-nummer bij VIES, het register van de Europese Unie. Klopt het, dan staat op de factuur dat de btw is verlegd.'
        : mode === 'outside_eu' ? 'Je bedrijf zit buiten de EU: op de factuur staat geen Nederlandse btw.'
        : country.value !== 'NL' ? 'Met een geldig btw-nummer bestel je zonder Nederlandse btw: de btw wordt dan verlegd.' : '';
      sumEl.replaceChildren(...[row(`Bundel van ${num(b.credits)} aanmeldingen`, euro(b.price_cents)),
        row(mode === 'reverse' ? 'Btw verlegd' : mode === 'outside_eu' ? 'Geen Nederlandse btw' : `Btw ${vat}%`, euro(vatCents)), row('Totaal', euro(total), true),
        note ? h('p', { class: 'hint sum-note' }, note) : null].filter(Boolean));
      pay.replaceChildren(document.createTextNode(`Afrekenen: ${euro(total)}`));
    }

    // ----- factuurgegevens -----
    const saved = savedBilling(), org = (S.state && S.state.org) || {};
    const company = h('input', { type: 'text', maxlength: '120', autocomplete: 'organization', value: saved.company || org.name || '' });
    const address = h('input', { type: 'text', maxlength: '160', autocomplete: 'street-address', value: saved.address || '', placeholder: 'Straat en huisnummer' });
    const zipCity = h('input', { type: 'text', maxlength: '120', value: saved.zip_city || '', placeholder: '1234 AB Plaats' });
    const vatNo = h('input', { type: 'text', maxlength: '20', value: saved.vat_no || '', placeholder: 'NL123456789B01', autocapitalize: 'characters', spellcheck: false, oninput: () => { setError(vatNo, ''); sum(); } });
    const opt = ([code, name]) => h('option', { value: code }, name);
    const country = h('select', { autocomplete: 'country', onchange: () => { setError(vatNo, ''); sum(); } }, EU_TOP.map(opt), h('optgroup', { label: 'Overige EU-landen' }, EU_REST.map(opt)), h('optgroup', { label: 'Buiten de EU' }, NON_EU.map(opt)));
    country.value = [...EU_TOP, ...EU_REST, ...NON_EU].some((c) => c[0] === saved.country) ? saved.country : 'NL';
    const email = h('input', { type: 'email', maxlength: '200', inputmode: 'email', autocomplete: 'email', value: saved.email || org.contact_email || sessionEmail() || '' });
    const form = h('form', { class: 'card pad', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const b = bundles.find((x) => x.id === chosen);
      if (!b) return;
      const bill = { company: company.value.trim(), address: address.value.trim(), zip_city: zipCity.value.trim(), vat_no: cleanVat(vatNo.value), email: email.value.trim().toLowerCase(), country: country.value };
      const errs = [
        [company, bill.company.length >= 2 ? '' : 'Vul de bedrijfsnaam in zoals die op de factuur moet staan.'],
        [address, bill.address.length >= 3 ? '' : 'Vul straat en huisnummer in.'],
        [zipCity, bill.zip_city.length >= 4 ? '' : 'Vul postcode en plaats in.'],
        // Een buitenlands nummer controleert de server (bij VIES); hier alleen de grove vorm.
        [vatNo, !bill.vat_no ? '' : bill.country === 'NL' ? (/^[A-Z]{2}[A-Z0-9]{6,14}$/.test(bill.vat_no) ? '' : 'Dit btw-nummer klopt niet. Een Nederlands nummer ziet eruit als NL123456789B01. Je mag het veld ook leeg laten.')
          : /^[A-Z0-9+*]{4,16}$/.test(bill.vat_no) ? '' : 'Dit btw-nummer klopt niet. Vul het in zoals het op je eigen facturen staat, of laat het veld leeg.'],
        [email, EMAIL.test(bill.email) ? '' : 'Vul het e-mailadres in waar de factuur naartoe moet.'],
      ];
      let bad = null;
      for (const [el, msg] of errs) { setError(el, msg); if (msg && !bad) bad = el; }
      if (bad) return bad.focus();
      if (!bill.vat_no) delete bill.vat_no;
      local.set(BILL_KEY, JSON.stringify(bill));
      const r = await guard(pay, async () => {
        try { return await fn('credits-buy', { bundle: b.id, billing: bill, return_base: new URL('..', location.href).href.replace(/\/$/, '') }); }
        catch (ex) {
          // Het btw-nummer is onbekend bij VIES: de melding van de server staat bij het veld.
          if (ex && ex.code === 'bad_vat_no') { setError(vatNo, ex.message); vatNo.focus(); }
          throw ex;
        }
      });
      if (!r) return;
      // Alleen naar een https-adres (of localhost bij lokaal testen).
      if (r.mode === 'mollie' && /^(https:\/\/|http:\/\/localhost(:\d+)?\/)[^\s"'<>]+$/.test(String(r.checkout_url || ''))) {
        toast('Je gaat nu naar de betaalpagina.', 'info');
        window.location.assign(r.checkout_url);
        return;
      }
      if (r.mode === 'invoice') {
        lastResult = { credits: Number(r.credits) || b.credits, balance: r.balance, email: bill.email };
        toast('Het tegoed staat erbij.');
        window.scrollTo(0, 0);
        await load(false);
        return;
      }
      toast('Het afrekenen starten lukte niet. Probeer het opnieuw.', 'err');
    } },
      h('h2', null, 'Tegoed kopen'),
      h('p', { class: 'muted' }, 'Kies een bundel. De bedragen zijn exclusief btw. Tegoed verloopt niet en geldt voor al je zakelijke events.'),
      bundles.length ? cards : notice('warn', 'De bundels laden lukte niet. Laad de pagina opnieuw.'),
      h('h3', { class: 'cr-sub' }, 'Factuurgegevens'),
      field('Bedrijfsnaam', company),
      h('div', { class: 'grid2' }, field('Adres', address), field('Postcode en plaats', zipCity)),
      h('div', { class: 'grid2' }, field('Land', country), field('Btw-nummer', vatNo, { optional: true })),
      field('E-mailadres voor de factuur', email),
      sumEl,
      openInvoice ? notice('warn', h('strong', null, 'Er staat nog een factuur open. '), 'Zodra die betaald is, kun je opnieuw tegoed kopen.') : null,
      h('div', { class: 'form-actions' }, pay),
      h('p', { class: 'hint cr-pay-hint' }, 'Je betaalt online via Mollie. Staat online betalen nog niet aan, dan zetten we het tegoed er direct bij en krijg je de factuur per mail.'));
    sum();
    if (!bundles.length) pay.disabled = true;

    // ----- verloop en aankopen -----
    const histRows = history.map((x) => {
      const delta = Number(x.delta) || 0;
      return h('tr', null,
        h('td', { 'data-label': 'Datum' }, dayShort(x.created_at)),
        h('td', { 'data-label': 'Wat' }, h('span', null, REASON[x.reason] || 'Mutatie'), x.label ? h('small', null, x.label) : null),
        h('td', { 'data-label': 'Tegoed', class: 'num strong' + (delta < 0 ? ' cr-min' : ' cr-plus') }, (delta > 0 ? '+' : delta < 0 ? '−' : '') + num(Math.abs(delta))));
    });
    const buyRows = purchases.map((p) => {
      const [label, kind] = (p.status === 'invoice' && p.paid_at ? PSTATUS.paid : PSTATUS[p.status]) || ['Onbekend', 'grey'];
      const b = bundles.find((x) => x.id === p.bundle);
      return h('tr', null,
        h('td', { 'data-label': 'Datum' }, dayShort(p.created_at)),
        h('td', { 'data-label': 'Bundel' }, `${num(p.credits || (b && b.credits))} aanmeldingen`),
        h('td', { 'data-label': 'Excl. btw', class: 'num' }, euro(p.amount_cents)),
        h('td', { 'data-label': 'Btw', class: 'num' }, euro(p.vat_cents)),
        h('td', { 'data-label': 'Totaal', class: 'num strong' }, euro(p.total_cents)),
        h('td', { 'data-label': 'Status' }, badge(label, kind)),
        h('td', { 'data-label': 'Factuur' }, invoiceCell(p, 'Volgt')));
    });
    const li = (...kids) => h('li', null, icon('check', 17), h('span', null, kids));
    const lr = lastResult; lastResult = null;

    put(root,
      h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Tegoed'), h('p', { class: 'muted' }, 'Voor zakelijke events waar gasten zich aanmelden.'))),
      lr ? notice('ok', h('p', null, h('strong', null, `Er zijn ${num(lr.credits)} aanmeldingen bijgeschreven. `), `Je tegoed is nu ${num(lr.balance != null ? lr.balance : balance)}.`), h('p', null, `De factuur sturen we per mail naar ${lr.email}.`)) : null,
      pending ? notice('info', h('p', null, h('strong', null, 'Een betaling wordt nog verwerkt. '), 'Zodra Mollie de betaling bevestigt, staat het tegoed erbij. Dat duurt meestal een paar seconden.'),
        h('p', { class: 'notice-actions' }, (() => { const x = h('button', { class: 'btn btn-sm', type: 'button', onclick: () => guard(x, () => load(true)) }, 'Opnieuw nakijken'); return x; })())) : null,
      balance === 0 ? notice('danger', h('strong', null, 'Je tegoed is op. '), 'Het aanmeldformulier van je zakelijke events is gesloten tot je bijkoopt.')
        : balance <= 10 ? notice('warn', h('strong', null, `Je hebt nog ${num(balance)} ${balance === 1 ? 'aanmelding' : 'aanmeldingen'} tegoed. `), 'Is het op, dan sluit het aanmeldformulier. Koop op tijd bij.') : null,
      kpis,
      h('section', { class: 'card pad' }, h('h2', null, 'Zo werkt het'),
        h('ul', { class: 'plain' },
          li('Geen abonnement en geen opstartkosten.'),
          li(`De eerste ${num(free)} aanmeldingen zijn gratis. Daarna kost een aanmelding op een gratis type één tegoed.`),
          li('Uitnodigen, badges, inchecken en de deelnemerslijst zitten erbij.'),
          li('Meldt een gast zich af of annuleer je een aanmelding, dan krijg je het tegoed terug.'),
          li('Een betaald type kost geen tegoed. Daar betaalt de gast de gewone servicekosten.'),
          li('Testaanmeldingen via de voorbeeldlink kosten niets.'))),
      form,
      h('section', { class: 'card' }, h('div', { class: 'cr-head' }, h('h2', null, 'Verloop'), h('p', { class: 'muted' }, 'De laatste 100 wijzigingen van je tegoed.')),
        histRows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'dtable' }, h('thead', null, h('tr', null, h('th', null, 'Datum'), h('th', null, 'Wat'), h('th', { class: 'num' }, 'Tegoed'))), h('tbody', null, histRows)))
          : h('p', { class: 'muted cr-empty' }, 'Nog geen wijzigingen. Zodra een gast zich aanmeldt, zie je dat hier.')),
      h('section', { class: 'card' }, h('div', { class: 'cr-head' }, h('h2', null, 'Aankopen en facturen'), h('p', { class: 'muted' }, 'Elke aankoop met een factuurnummer download je hier als pdf. Dezelfde pdf zit als bijlage bij de factuurmail. Is er iets terugbetaald, dan staat de creditnota erbij.')),
        buyRows.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'dtable cr-buys' }, h('thead', null, h('tr', null, h('th', null, 'Datum'), h('th', null, 'Bundel'), h('th', { class: 'num' }, 'Excl. btw'), h('th', { class: 'num' }, 'Btw'), h('th', { class: 'num' }, 'Totaal'), h('th', null, 'Status'), h('th', null, 'Factuur'))), h('tbody', null, buyRows)))
          : h('p', { class: 'muted cr-empty' }, 'Je hebt nog geen tegoed gekocht.')));
  }
  load(true);
  return root;
}
