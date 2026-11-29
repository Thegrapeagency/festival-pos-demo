// Platformbeheer: de Mollie-sleutel waarmee organisatoren hun tegoed afrekenen, de bestellingen op factuur
// (afboeken), terugbetalen met een creditnota, de recente betalingen via Mollie en de boekhouding (alle facturen,
// alle creditnota's en de btw per kwartaal, elk met een export). Alleen zichtbaar voor een platformbeheerder; de server
// controleert dat opnieuw. De sleutel zelf komt nooit terug van de server en tonen we dus ook nergens.
import { rpc, fn, ApiError } from './api.js';
import { invoiceCell, invoicePdfButton } from './credits.js';
import { h, icon, toast, toastErr, guard, field, toggle, setError, badge, notice, empty, spinner, openModal, confirmDialog, euro, num, intOrNull, fmtDate, csvDownload } from './ui.js';

const dayShort = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }); };
const STATUS = { paid: ['Betaald', 'green'], pending: ['Wacht op betaling', 'amber'], canceled: ['Geannuleerd', 'grey'], invoice: ['Op factuur', 'amber'] };

export function platformBilling() {
  const root = h('div', { class: 'stack pb' }, spinner('Tegoed afrekenen laden'));
  let lastMethods = null;   // betaalmethoden van de sleutel die je net koppelde
  let lastRefund = null;    // uitkomst van de terugbetaling die je net deed

  function mollieCard(m) {
    const connected = m.connected === true, secret = m.source === 'secret', test = m.mode === 'test';
    const status = !connected ? badge('Niet gekoppeld', 'grey') : test ? badge('Gekoppeld, testmodus', 'amber') : badge('Gekoppeld, live', 'green');
    const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'live_... of test_...', class: 'mono', name: 'platform-mollie-key' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, connected ? 'Sleutel vervangen' : 'Koppelen');
    const form = h('form', { class: 'pb-form', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const v = key.value.trim();
      const msg = /^(test|live)_[A-Za-z0-9]{20,60}$/.test(v) ? '' : 'Dit lijkt geen Mollie API-sleutel. Hij begint met live_ of test_.';
      setError(key, msg);
      if (msg) return key.focus();
      const r = await guard(save, () => fn('platform-mollie', { key: v }));
      key.value = '';
      if (!r) return;
      lastMethods = Array.isArray(r.methods) ? r.methods.map(String) : [];
      toast(r.mode === 'test' ? 'Mollie gekoppeld in testmodus.' : 'Mollie gekoppeld. Organisatoren rekenen hun tegoed nu direct af.');
      await load();
    } },
      field(connected ? 'Nieuwe Mollie API-sleutel' : 'Mollie API-sleutel', key, { hint: 'We controleren de sleutel eerst bij Mollie. Na het koppelen kun je hem hier niet meer teruglezen.', wrap: (c) => h('div', { class: 'copy-row' }, c, save) }));
    const off = h('button', { class: 'btn btn-danger-ghost', type: 'button', onclick: async () => {
      const yes = await confirmDialog({ title: 'Mollie ontkoppelen', danger: true, confirmLabel: 'Ontkoppelen',
        text: ['Organisatoren kunnen hun tegoed dan niet meer direct afrekenen. Ze bestellen weer op factuur en krijgen het tegoed meteen.', 'Betalingen die al zijn gestart, worden niet meer nagekeken. De sleutel wordt bij ons verwijderd.'] });
      if (!yes) return;
      const r = await guard(off, () => fn('platform-mollie', { key: '' }));
      if (!r) return;
      lastMethods = null;
      toast('Mollie ontkoppeld. Tegoed gaat weer op factuur.');
      await load();
    } }, 'Ontkoppelen');
    return h('section', { class: 'card pad pb-mollie' },
      h('div', { class: 'card-head' }, h('h2', null, 'Mollie voor tegoed'), status),
      h('p', { class: 'muted' }, 'Met een sleutel rekenen organisatoren hun tegoed direct af via Mollie en krijgen ze de factuur per mail. Zonder sleutel bestellen ze op factuur: het tegoed staat er dan meteen en jij boekt de factuur hieronder af als hij betaald is.'),
      connected && test ? notice('danger', h('strong', null, 'De sleutel staat in testmodus. '), 'Organisatoren krijgen nu tegoed zonder dat ze echt betalen. Koppel een live sleutel voordat klanten tegoed kopen.') : null,
      connected ? h('dl', { class: 'answers pb-facts' },
        h('dt', null, 'Modus'), h('dd', null, test ? 'Test' : 'Live'),
        m.updated_at ? [h('dt', null, 'Gekoppeld sinds'), h('dd', null, fmtDate(m.updated_at))] : null,
        h('dt', null, 'Waar staat de sleutel'), h('dd', null, secret ? 'Als geheim bij de serverfunctie' : 'In de instellingen van het platform')) : null,
      lastMethods ? notice('ok', h('strong', null, 'De sleutel werkt. '), lastMethods.length ? `Gevonden betaalmethoden: ${lastMethods.join(', ')}.` : 'Mollie gaf geen actieve betaalmethoden terug. Zet er in je Mollie-dashboard minstens één aan.') : null,
      secret ? notice('info', h('strong', null, 'Deze sleutel wijzig je niet hier. '), 'Hij staat als geheim (ENTREE_MOLLIE_API_KEY) bij de serverfunctie en gaat voor op een sleutel die je hier koppelt. Wijzigen of verwijderen doe je bij de instellingen van de serverfunctie.')
        : [form, connected ? h('div', { class: 'form-actions start' }, off) : null]);
  }

  // Het rekeningnummer dat op elke factuur staat die nog betaald moet worden.
  function ibanCard(inv) {
    const had = !!String(inv.iban || '').trim();
    const iban = h('input', { type: 'text', maxlength: '42', class: 'mono', autocomplete: 'off', spellcheck: false, autocapitalize: 'characters', value: inv.iban || '', placeholder: 'NL00 BANK 0000 0000 00' });
    const holder = h('input', { type: 'text', maxlength: '120', autocomplete: 'off', value: inv.holder || '', placeholder: 'Bijvoorbeeld: MvdW BV' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Opslaan');
    return h('form', { class: 'card pad pb-mollie pb-iban', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const i = iban.value.trim(), n = holder.value.trim();
      setError(iban, ''); setError(holder, '');
      if (!i && !had) { setError(iban, 'Vul een rekeningnummer in.'); return iban.focus(); }
      if (i && !n) { setError(holder, 'Vul in op wiens naam de rekening staat.'); return holder.focus(); }
      if (!i) {
        const yes = await confirmDialog({ title: 'Rekeningnummer wissen', danger: true, confirmLabel: 'Wissen',
          text: 'Op facturen die nog betaald moeten worden staat dan geen rekeningnummer meer. Er staat dat de betaalgegevens per mail volgen.' });
        if (!yes) return;
      }
      const r = await guard(save, async () => {
        try { return await rpc('entree_platform_invoice_save', { iban: i, holder: i ? n : '' }); }
        catch (ex) {
          const c = String((ex && ex.code) || '');
          if (c.includes('bad_iban')) { setError(iban, 'Dit rekeningnummer klopt niet. Controleer de cijfers en letters.'); iban.focus(); throw new ApiError('bad_iban', 'Dit rekeningnummer klopt niet. Controleer de cijfers en letters.'); }
          if (c.includes('bad_holder')) { setError(holder, 'Vul in op wiens naam de rekening staat.'); holder.focus(); throw new ApiError('bad_holder', 'Vul in op wiens naam de rekening staat.'); }
          throw ex;
        }
      });
      if (!r) return;
      // Het IBAN komt opgemaakt terug, in groepjes van vier.
      iban.value = r.iban || ''; holder.value = r.holder || '';
      toast(r.iban ? 'Rekeningnummer opgeslagen. Het staat vanaf nu op onbetaalde facturen.' : 'Rekeningnummer gewist.');
      await load();
    } },
      h('div', { class: 'card-head' }, h('h2', null, 'Rekeningnummer op de factuur'), had ? badge('Ingesteld', 'green') : badge('Niet ingesteld', 'grey')),
      h('p', { class: 'muted' }, 'Dit rekeningnummer komt op elke factuur die nog betaald moet worden, in de pdf en in de mail. Zonder rekeningnummer staat op de factuur dat de betaalgegevens per mail volgen.'),
      h('div', { class: 'grid2' }, field('IBAN', iban, { hint: had ? 'Maak het veld leeg en sla op om het rekeningnummer te wissen.' : null }), field('Ten name van', holder)),
      h('div', { class: 'form-actions start' }, save));
  }

  // Automatisch herinneren aan of uit. De schakelaar slaat direct op.
  function remindersCard(rem) {
    const sw = toggle('Automatisch herinneren', rem.enabled !== false, async (on) => {
      sw.input.disabled = true;
      try { const r = await rpc('entree_platform_reminders_save', { enabled: on }); sw.input.checked = r && typeof r.enabled === 'boolean' ? r.enabled : on; toast(sw.input.checked ? 'Automatisch herinneren staat aan.' : 'Automatisch herinneren staat uit.'); }
      catch (ex) { sw.input.checked = !on; if (ex.code !== 'session') toastErr(ex); }
      sw.input.disabled = false;
    }, 'Een open factuur krijgt na 14, 21 en 28 dagen een herinnering op het factuuradres, met de pdf als bijlage. Dat zijn er hoogstens drie. Jullie eigen factuuradres krijgt van elke herinnering een kopie.');
    return h('section', { class: 'card pad pb-mollie' }, h('h2', null, 'Herinneringen'), h('div', { class: 'switches pb-switch' }, sw));
  }

  // Terugbetalen met een creditnota. x is een regel uit een van de twee lijsten; viaMollie: de aankoop is online betaald.
  const REFUND_ERR = {
    bad_amount: 'Dit aantal kan niet. Kies een aantal tussen 1 en wat er nog terug kan.',
    full_only: 'Een onbetaalde factuur kan alleen in zijn geheel gecrediteerd worden.',
    credits_used: 'De organisatie heeft dit tegoed al gebruikt. Je kunt niet meer terugbetalen dan er nog op het saldo staat.',
    not_allowed: 'Deze aankoop kan niet meer terugbetaald worden. De lijst is ververst.',
  };
  const aanm = (n) => `${num(n)} ${Number(n) === 1 ? 'aanmelding' : 'aanmeldingen'}`;
  function refundModal(x, viaMollie) {
    const max = Number(x.refundable) || 0, unpaid = !viaMollie && !x.paid_at;
    const count = h('input', { type: 'text', inputmode: 'numeric', value: String(max), disabled: unpaid });
    const reason = h('input', { type: 'text', maxlength: '200', placeholder: 'Bijvoorbeeld: event kleiner dan gepland' });
    const sumEl = h('div', { class: 'confirm-sum' });
    const save = h('button', { class: 'btn btn-primary', type: 'submit', form: 'pb-refund' }, 'Terugbetalen');
    const valid = () => { const n = unpaid ? max : intOrNull(count.value); return Number.isInteger(n) && n >= 1 && n <= max ? n : null; };
    const row = (k, v) => h('div', { class: 'sum-row' }, h('span', null, k), h('strong', null, v));
    const paint = () => {
      const n = valid();
      // Het bedrag is naar rato van de aankoop; de server rekent het definitieve bedrag uit.
      const cents = n ? Math.round((Number(x.total_cents) || 0) * n / (Number(x.credits) || n)) : null;
      sumEl.replaceChildren(row('Van het saldo af', n ? aanm(n) : 'Vul een aantal in'), row('Creditnota, met btw', cents == null ? '' : `ongeveer ${euro(cents)}`));
    };
    count.addEventListener('input', () => { setError(count, ''); paint(); });
    const form = h('form', { id: 'pb-refund', novalidate: true, onsubmit: async (ev) => {
      ev.preventDefault();
      const n = valid();
      setError(count, n ? '' : `Vul een heel getal in van 1 tot en met ${num(max)}.`);
      if (!n) return count.focus();
      const r = await guard(save, async () => {
        try { return await fn('platform-refund', { id: x.id, credits: n, reason: reason.value.trim() }); }
        catch (ex) {
          const c = String((ex && ex.code) || '');
          if (c === 'not_allowed') { m.close(); load(); }
          if (REFUND_ERR[c]) throw new ApiError(c, REFUND_ERR[c]);
          throw ex;
        }
      });
      if (!r) return;
      m.close();
      lastRefund = { credit_no: r.credit_no || '', credits: Number(r.credits) || n, total_cents: r.total_cents, organization: x.organization || '', mollie: r.mollie, mail: r.mail, warning: r.warning ? String(r.warning) : '' };
      toast(`Creditnota ${lastRefund.credit_no} gemaakt.`, lastRefund.warning ? 'info' : 'ok');
      await load();
      window.scrollTo(0, 0);
    } },
      h('div', { class: 'confirm-sum' }, row('Organisatie', x.organization || ''), row('Factuur', x.invoice_no || 'Zonder nummer'), row('Nog terug te betalen', aanm(max))),
      field('Aantal aanmeldingen', count, { hint: unpaid ? 'Deze factuur is nog niet betaald. Een onbetaalde factuur kan alleen in zijn geheel gecrediteerd worden en vervalt daarmee.' : `Minimaal 1 en maximaal ${num(max)}. Meer dan er nog op het saldo van de organisatie staat kan niet.` }),
      field('Reden', reason, { optional: true, hint: 'Staat op de creditnota.' }),
      sumEl,
      h('ul', { class: 'plain pb-refund-list' },
        h('li', null, icon('check', 17), h('span', null, 'Het tegoed gaat direct van het saldo van de organisatie af.')),
        h('li', null, icon('check', 17), h('span', null, 'De organisatie krijgt een creditnota per mail, met de pdf als bijlage.')),
        h('li', null, icon('check', 17), h('span', null, viaMollie ? 'Het bedrag wordt via Mollie teruggestort op de rekening waarmee is betaald.' : unpaid ? 'Er is nog niets betaald: er wordt geen geld teruggestort en de factuur vervalt.' : 'Deze factuur is per bank betaald: het bedrag maak je zelf over naar de organisatie.'))),
      h('p', { class: 'hint' }, 'Terugbetalen kun je hier niet terugdraaien.'));
    const m = openModal({ title: 'Tegoed terugbetalen', body: form, footer: [h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, 'Annuleren'), save] });
    paint();
    if (!unpaid) { count.focus(); count.select(); }
  }
  const refundBtn = (x, viaMollie) => (Number(x.refundable) > 0 ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => refundModal(x, viaMollie) }, icon('undo', 15), 'Terugbetalen') : null);
  const credited = (x) => (Array.isArray(x.credit_notes) ? x.credit_notes : []).reduce((a, n) => a + (Number(n.credits) || 0), 0);

  function invoiceTable(list) {
    const remind = async (btn, x) => {
      const to = String((x.billing && x.billing.email) || '').trim();
      const yes = await confirmDialog({ title: 'Herinnering sturen', confirmLabel: 'Herinnering sturen',
        text: [`Je stuurt nu een herinnering voor factuur ${x.invoice_no || 'zonder nummer'} van ${x.organization || 'deze organisatie'}${to ? ` naar ${to}` : ' naar het factuuradres van de organisatie'}, met de pdf als bijlage.`,
          Number(x.reminders) > 0 ? `Er ${Number(x.reminders) === 1 ? 'is al 1 herinnering' : `zijn al ${num(x.reminders)} herinneringen`} verstuurd${x.last_reminder_at ? `, de laatste op ${dayShort(x.last_reminder_at)}` : ''}.` : 'Voor deze factuur is nog geen herinnering verstuurd.'] });
      if (!yes) return;
      const r = await guard(btn, async () => {
        try { return await fn('platform-remind', { id: x.id }); }
        catch (ex) { if (!ex.fromServer && String(ex.code || '').includes('not_allowed')) throw new ApiError('not_allowed', 'Deze factuur is al afgeboekt. De lijst is ververst.'); throw ex; }
      });
      if (r) toast(Number(r.sent) > 0 ? `Herinnering verstuurd${to ? ` naar ${to}` : ''}.` : 'De herinnering versturen lukte niet. Probeer het later opnieuw.', Number(r.sent) > 0 ? 'ok' : 'err');
      await load();
    };
    const pay = async (btn, x) => {
      const yes = await confirmDialog({ title: 'Factuur afboeken', confirmLabel: 'Betaald, afboeken',
        text: [h('div', { class: 'confirm-sum' },
          h('div', { class: 'sum-row' }, h('span', null, 'Organisatie'), h('strong', null, x.organization || '')),
          h('div', { class: 'sum-row' }, h('span', null, 'Factuur'), h('strong', null, x.invoice_no || 'Zonder nummer')),
          h('div', { class: 'sum-row' }, h('span', null, 'Bedrag met btw'), h('strong', null, euro(x.total_cents)))),
          'Boek alleen af als het bedrag op de rekening staat. Daarna kan deze organisatie opnieuw op factuur bestellen. Afboeken kun je hier niet terugdraaien.'] });
      if (!yes) return;
      const ok = await guard(btn, async () => { await rpc('entree_credits_invoice_paid', { id: x.id }); return true; });
      if (ok) toast(`Factuur ${x.invoice_no || ''} van ${x.organization || 'de organisatie'} is afgeboekt.`.replace('  ', ' '));
      await load();
    };
    return h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'platform-invoices' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Datum'), h('th', { scope: 'col' }, 'Organisatie'), h('th', { scope: 'col' }, 'Factuur'), h('th', { scope: 'col', class: 'num' }, 'Aanmeldingen'), h('th', { scope: 'col', class: 'num' }, 'Bedrag'), h('th', { scope: 'col' }, 'Status'), h('th', { scope: 'col' }, 'Herinneringen'), h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Actie')))),
      h('tbody', null, list.map((x) => {
        const b = x.billing && typeof x.billing === 'object' ? x.billing : {};
        const lines = [b.company, b.address, b.zip_city, b.vat_no ? `Btw-nummer ${b.vat_no}` : '', b.email].map((v) => String(v || '').trim()).filter(Boolean);
        const open = !x.paid_at;
        const days = Math.max(0, Math.floor((Date.now() - new Date(x.created_at).getTime()) / 864e5)), nRem = Number(x.reminders) || 0;
        const rem = open ? h('button', { class: 'btn btn-sm', type: 'button', onclick: () => remind(rem, x) }, icon('mail', 15), 'Stuur herinnering') : null;
        const gone = !open && credited(x) >= (Number(x.credits) || 0) && credited(x) > 0;   // in zijn geheel gecrediteerd
        const btn = open ? h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => pay(btn, x) }, 'Afboeken') : h('span', { class: 'muted small' }, gone ? 'Gecrediteerd' : `Afgeboekt op ${dayShort(x.paid_at)}`);
        return h('tr', null,
          h('td', { 'data-label': 'Datum' }, dayShort(x.created_at)),
          h('td', { 'data-label': 'Organisatie', class: 'strong' }, h('div', { class: 'pb-org' }, h('span', null, x.organization || ''),
            lines.length ? h('details', { class: 'pb-billing' }, h('summary', null, 'Factuurgegevens'), h('p', null, lines.map((l, i) => [i ? h('br') : null, l]))) : null)),
          h('td', { 'data-label': 'Factuur' }, invoiceCell({ id: x.id, invoice_no: x.invoice_no, credit_notes: x.credit_notes })),
          h('td', { 'data-label': 'Aanmeldingen', class: 'num' }, num(x.credits)),
          h('td', { 'data-label': 'Bedrag', class: 'num strong' }, euro(x.total_cents), h('small', null, `${euro(x.amount_cents)} + ${euro(x.vat_cents)} btw`)),
          h('td', { 'data-label': 'Status' }, open ? badge('Open', 'amber') : gone ? badge('Gecrediteerd', 'grey') : badge('Afgeboekt', 'green')),
          h('td', { 'data-label': 'Herinneringen' }, open ? h('span', null, isNaN(days) ? '' : days === 1 ? '1 dag oud' : `${num(days)} dagen oud`) : null,
            h('small', null, nRem ? `${nRem === 1 ? '1 herinnering' : `${num(nRem)} herinneringen`}${x.last_reminder_at ? `, laatste op ${dayShort(x.last_reminder_at)}` : ''}` : open ? 'Nog geen herinnering' : 'Geen herinneringen')),
          h('td', { class: 'act' }, h('div', { class: 'pb-acts' }, rem, refundBtn(x, false), btn)));
      }))));
  }
  const purchaseTable = (list) => h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'platform-purchases' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Datum'), h('th', { scope: 'col' }, 'Organisatie'), h('th', { scope: 'col' }, 'Factuur'), h('th', { scope: 'col', class: 'num' }, 'Aanmeldingen'), h('th', { scope: 'col', class: 'num' }, 'Bedrag met btw'), h('th', { scope: 'col' }, 'Status'), h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Actie')))),
    h('tbody', null, list.map((x) => { const st = STATUS[x.status] || [String(x.status || ''), 'grey']; return h('tr', null,
      h('td', { 'data-label': 'Datum' }, dayShort(x.created_at)),
      h('td', { 'data-label': 'Organisatie', class: 'strong' }, x.organization || ''),
      h('td', { 'data-label': 'Factuur' }, invoiceCell(x)),
      h('td', { 'data-label': 'Aanmeldingen', class: 'num' }, num(x.credits)),
      h('td', { 'data-label': 'Bedrag met btw', class: 'num strong' }, euro(x.total_cents)),
      h('td', { 'data-label': 'Status' }, badge(st[0], st[1])),
      h('td', { class: 'act' }, h('div', { class: 'pb-acts' }, x.status === 'paid' ? refundBtn(x, true) : null))); }))));

  // ---------- boekhouding: alle facturen en alle creditnota's in één periode, elk met een export ----------
  const HANDLED = (n) => (n.paid_via === 'mollie' ? (n.mollie_refund === 'failed' ? ['Terugstorten mislukt', 'amber'] : ['Teruggestort via Mollie', 'green']) : ['Factuur', 'grey']);
  const INV_STATE = { paid: ['Betaald', 'green'], open: ['Open', 'amber'], void: ['Vervallen', 'grey'] };
  const VIA = { mollie: 'Mollie', invoice: 'Op factuur' };
  const VAT_RULE = { nl: '21%', reverse: 'Verlegd', outside_eu: 'Buiten EU' };
  const VAT_CHECK = { valid: 'Gecontroleerd bij VIES', unverified: 'Nog niet gecontroleerd bij VIES', none: '' };
  const vatRule = (x) => VAT_RULE[x.vat_mode] || VAT_RULE.nl;
  const csvDay = (iso) => { if (!iso) return ''; const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return isNaN(d) ? '' : `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`; };
  const comma = (c, sign = 1) => { const v = sign * (Number(c) || 0) / 100; return (v === 0 ? 0 : v).toFixed(2).replace('.', ','); };
  const neg = (c) => (Number(c) ? `− ${euro(c)}` : euro(0));
  const year = new Date().getFullYear();
  const perFrom = h('input', { type: 'date', value: `${year}-01-01` });
  const perTo = h('input', { type: 'date', value: `${year}-12-31` });
  const th = (t, cls) => h('th', { scope: 'col', class: cls || null }, t);
  // Eén overzicht: laadt bij een andere periode opnieuw en onthoudt wat er staat voor de export.
  function ledger({ what, fnName, key, emptyTitle, emptyText, table, csvName, csvRows }) {
    const body = h('div', { 'aria-live': 'polite' }, spinner(`${what} laden`));
    let shown = { from: '', to: '', list: [] }, seq = 0;
    const exp = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => {
      csvDownload(`${csvName}-${shown.from || 'begin'}-tot-${shown.to || 'nu'}.csv`, csvRows(shown.list));
      toast(`${num(shown.list.length)} ${shown.list.length === 1 ? 'regel' : 'regels'} geëxporteerd.`);
    } }, icon('download', 16), 'Exporteer CSV');
    async function reload() {
      const my = ++seq, from = perFrom.value, to = perTo.value;
      let r;
      try { r = await rpc(fnName, { ...(from ? { from } : {}), ...(to ? { to } : {}) }); }
      catch (ex) {
        if (ex.code === 'session' || my !== seq) return;
        exp.disabled = true;
        body.replaceChildren(h('div', { class: 'card pad' }, notice('warn', String(ex.code || '').includes('bad_date') ? 'Een van de datums klopt niet. Kies ze opnieuw.' : ex.message)));
        return;
      }
      if (my !== seq) return;
      const list = Array.isArray(r[key]) ? r[key] : [];
      shown = { from, to, list };
      exp.disabled = !list.length;
      body.replaceChildren(list.length ? h('div', { class: 'card table-wrap' }, table(list, r.totals && typeof r.totals === 'object' ? r.totals : {})) : h('div', { class: 'card' }, empty('check', emptyTitle, emptyText)));
    }
    return { body, exp, reload };
  }
  const invoiceLedger = ledger({ what: 'Facturen', fnName: 'entree_platform_invoices', key: 'invoices', csvName: 'facturen',
    emptyTitle: 'Geen facturen in deze periode', emptyText: 'Kies een andere periode. Een factuur telt mee op de dag van betalen bij Mollie, of op de dag van bestellen bij een bestelling op factuur.',
    csvRows: (list) => [['Factuurnummer', 'Factuurdatum', 'Organisatie', 'Bedrijf', 'Btw-nummer', 'E-mail', 'Aantal', 'Bedrag excl. btw', 'Btw', 'Totaal', 'Betaalwijze', 'Status', 'Betaald op', 'Gecrediteerd', 'Herinneringen', 'Land', 'Btw-regel', 'Btw-controle'],
      ...list.map((x) => [x.invoice_no, csvDay(x.invoice_date), x.organization, x.company, x.vat_no, x.email, x.credits, comma(x.amount_cents), comma(x.vat_cents), comma(x.total_cents), VIA[x.paid_via] || '', (INV_STATE[x.state] || [''])[0],
        x.state === 'paid' ? csvDay(x.paid_at) : '', comma(x.credited_cents), Number(x.reminders) || 0, x.country || 'NL', vatRule(x), VAT_CHECK[x.vat_check] || ''])],
    table: (list, t) => h('table', { class: 'dtable', id: 'platform-all-invoices' },
      h('thead', null, h('tr', null, th('Factuur'), th('Datum'), th('Organisatie'), th('Aantal', 'num'), th('Excl. btw', 'num'), th('Btw', 'num'), th('Btw-regel'), th('Totaal', 'num'), th('Betaalwijze'), th('Status'), th('Gecrediteerd', 'num'), th(h('span', { class: 'sr' }, 'Pdf')))),
      h('tbody', null, list.map((x) => { const st = INV_STATE[x.state] || [String(x.state || ''), 'grey']; return h('tr', null,
        h('td', { 'data-label': 'Factuur' }, h('span', { class: 'mono' }, x.invoice_no || '')),
        h('td', { 'data-label': 'Datum' }, dayShort(x.invoice_date)),
        h('td', { 'data-label': 'Organisatie', class: 'strong' }, h('div', { class: 'pb-org' }, h('span', null, x.organization || ''), x.company && x.company !== x.organization ? h('small', null, x.company) : null)),
        h('td', { 'data-label': 'Aantal', class: 'num' }, num(x.credits)),
        h('td', { 'data-label': 'Excl. btw', class: 'num' }, euro(x.amount_cents)),
        h('td', { 'data-label': 'Btw', class: 'num' }, euro(x.vat_cents)),
        h('td', { 'data-label': 'Btw-regel' }, h('div', { class: 'pb-org' }, h('span', { class: 'pb-rule' }, vatRule(x), ' ', h('span', { class: 'mono' }, x.country || 'NL')),
          x.vat_check === 'unverified' ? h('small', { class: 'cn-warn' }, 'Btw-nummer nog niet gecontroleerd bij VIES') : null)),
        h('td', { 'data-label': 'Totaal', class: 'num strong' }, euro(x.total_cents)),
        h('td', { 'data-label': 'Betaalwijze' }, VIA[x.paid_via] || ''),
        h('td', { 'data-label': 'Status' }, badge(st[0], st[1])),
        h('td', { 'data-label': 'Gecrediteerd', class: 'num' }, Number(x.credited_cents) ? h('div', { class: 'pb-split' }, h('span', null, neg(x.credited_cents)), h('small', null, `${num(x.credited_credits)} van ${num(x.credits)}`)) : ''),
        h('td', { class: 'act' }, x.invoice_no ? invoicePdfButton(x, false, true) : null)); })),
      h('tfoot', null, h('tr', { class: 'pb-total' },
        h('td', { 'data-label': 'Periode', class: 'strong', colspan: '3' }, `Totaal van ${Number(t.count) === 1 ? '1 factuur' : `${num(t.count)} facturen`}`),
        h('td', { 'data-label': 'Aantal', class: 'num' }, num(list.reduce((a, x) => a + (Number(x.credits) || 0), 0))),
        h('td', { 'data-label': 'Excl. btw', class: 'num strong' }, euro(t.amount_cents)),
        h('td', { 'data-label': 'Btw', class: 'num strong' }, euro(t.vat_cents)),
        h('td', null),
        h('td', { 'data-label': 'Totaal', class: 'num strong' }, euro(t.total_cents)),
        h('td', { 'data-label': 'Staat nog open', colspan: '2' }, h('span', { class: 'pb-open' }, `Nog open: ${euro(t.open_cents)}`)),
        h('td', { 'data-label': 'Gecrediteerd', class: 'num strong' }, neg(t.credited_cents)),
        h('td', null)))) });
  const noteLedger = ledger({ what: "Creditnota's", fnName: 'entree_platform_credit_notes', key: 'credit_notes', csvName: 'creditnotas',
    emptyTitle: "Geen creditnota's in deze periode", emptyText: 'Kies een andere periode, of betaal hierboven tegoed terug met de knop Terugbetalen.',
    csvRows: (list) => [['Creditnotanummer', 'Datum', 'Organisatie', 'Bedrijf', 'Btw-nummer', 'E-mail', 'Factuurnummer', 'Aantal', 'Bedrag excl. btw', 'Btw', 'Totaal', 'Afhandeling', 'Reden', 'Land', 'Btw-regel'],
      ...list.map((n) => [n.credit_no, csvDay(n.created_at), n.organization, n.company, n.vat_no, n.email, n.invoice_no, n.credits, comma(n.amount_cents, -1), comma(n.vat_cents, -1), comma(n.total_cents, -1), HANDLED(n)[0], n.reason, n.country || 'NL', vatRule(n)])],
    table: (list, t) => h('table', { class: 'dtable', id: 'platform-credit-notes' },
      h('thead', null, h('tr', null, th('Creditnota'), th('Datum'), th('Organisatie'), th('Bij factuur'), th('Aantal', 'num'), th('Excl. btw', 'num'), th('Btw', 'num'), th('Totaal', 'num'), th('Afhandeling'), th(h('span', { class: 'sr' }, 'Pdf')))),
      h('tbody', null, list.map((n) => { const st = HANDLED(n); return h('tr', null,
        h('td', { 'data-label': 'Creditnota' }, h('span', { class: 'mono' }, n.credit_no || '')),
        h('td', { 'data-label': 'Datum' }, dayShort(n.created_at)),
        h('td', { 'data-label': 'Organisatie', class: 'strong' }, h('div', { class: 'pb-org' }, h('span', null, n.organization || ''), n.reason ? h('small', null, n.reason) : null, n.vat_mode && n.vat_mode !== 'nl' ? h('small', null, `${vatRule(n)} ${n.country || ''}`.trim()) : null)),
        h('td', { 'data-label': 'Bij factuur' }, h('span', { class: 'mono' }, n.invoice_no || '')),
        h('td', { 'data-label': 'Aantal', class: 'num' }, num(n.credits)),
        h('td', { 'data-label': 'Excl. btw', class: 'num' }, neg(n.amount_cents)),
        h('td', { 'data-label': 'Btw', class: 'num' }, neg(n.vat_cents)),
        h('td', { 'data-label': 'Totaal', class: 'num strong' }, neg(n.total_cents)),
        h('td', { 'data-label': 'Afhandeling' }, badge(st[0], st[1])),
        h('td', { class: 'act' }, invoicePdfButton(n, true, true))); })),
      h('tfoot', null, h('tr', { class: 'pb-total' },
        h('td', { 'data-label': 'Periode', class: 'strong', colspan: '4' }, `Totaal van ${Number(t.count) === 1 ? '1 creditnota' : `${num(t.count)} creditnota's`}`),
        h('td', { 'data-label': 'Aantal', class: 'num' }, num(list.reduce((a, n) => a + (Number(n.credits) || 0), 0))),
        h('td', { 'data-label': 'Excl. btw', class: 'num strong' }, neg(t.amount_cents)),
        h('td', { 'data-label': 'Btw', class: 'num strong' }, neg(t.vat_cents)),
        h('td', { 'data-label': 'Totaal', class: 'num strong' }, neg(t.total_cents)),
        h('td', { colspan: '2' })))) });
  // Btw per kwartaal: facturen min creditnota's. We halen alle kwartalen op en filteren hier op jaar.
  const vatBody = h('div', { 'aria-live': 'polite' }, spinner('Btw-overzicht laden'));
  const vatYear = h('select', { 'aria-label': 'Jaar' }, h('option', { value: '' }, 'Alle jaren'));
  let vatAll = [], icpAll = [], vatSeq = 0;
  const icpBody = h('div', { 'aria-live': 'polite' });
  const icpShown = () => icpAll.filter((x) => !vatYear.value || String(x.year) === vatYear.value);
  const icpExport = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => {
    const list = icpShown();
    csvDownload(`opgaaf-icp-${vatYear.value || 'alle-jaren'}.csv`, [['Jaar', 'Kwartaal', 'Land', 'Btw-nummer', 'Bedrijf', 'Bedrag'], ...list.map((x) => [x.year, `Q${x.quarter}`, x.country, x.vat_no, x.company, comma(x.amount_cents)])]);
    toast(`${num(list.length)} ${list.length === 1 ? 'regel' : 'regels'} geëxporteerd.`);
  } }, icon('download', 16), 'Exporteer CSV');
  function drawIcp() {
    const list = icpShown();
    icpExport.disabled = !list.length;
    icpBody.replaceChildren(list.length ? h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'platform-icp' },
      h('thead', null, h('tr', null, th('Kwartaal'), th('Land'), th('Btw-nummer'), th('Bedrijf'), th('Bedrag', 'num'))),
      h('tbody', null, list.map((x) => h('tr', null,
        h('td', { 'data-label': 'Kwartaal', class: 'strong' }, `${x.year} Q${x.quarter}`),
        h('td', { 'data-label': 'Land' }, h('span', { class: 'mono' }, x.country || '')),
        h('td', { 'data-label': 'Btw-nummer' }, h('span', { class: 'mono' }, x.vat_no || '')),
        h('td', { 'data-label': 'Bedrijf' }, x.company || ''),
        h('td', { 'data-label': 'Bedrag', class: 'num strong' }, signed(x.amount_cents)))))))
      : h('div', { class: 'card' }, empty('check', 'Niets voor de opgaaf ICP', 'Er is in deze periode geen omzet met verlegde btw aan ondernemers in andere EU-landen.')));
  }
  const vatShown = () => vatAll.filter((q) => !vatYear.value || String(q.year) === vatYear.value);
  const part = (o, k) => Number(o && o[k]) || 0;
  const vatExport = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => {
    const list = vatShown();
    csvDownload(`btw-per-kwartaal-${vatYear.value || 'alle-jaren'}.csv`,
      [['Jaar', 'Kwartaal', 'Facturen', 'Omzet excl. btw', 'Btw facturen', "Creditnota's", 'Gecrediteerd excl. btw', "Btw creditnota's", 'Netto omzet', 'Netto btw', 'Netto omzet Nederland 21%', 'Netto omzet verlegd EU', 'Netto omzet buiten EU'],
        ...list.map((q) => [q.year, `Q${q.quarter}`, part(q.invoices, 'count'), comma(part(q.invoices, 'amount_cents')), comma(part(q.invoices, 'vat_cents')), part(q.credit_notes, 'count'), comma(part(q.credit_notes, 'amount_cents')), comma(part(q.credit_notes, 'vat_cents')), comma(q.net_amount_cents), comma(q.net_vat_cents), comma(q.nl_amount_cents), comma(q.reverse_amount_cents), comma(q.outside_amount_cents)])]);
    toast(`${num(list.length)} ${list.length === 1 ? 'kwartaal' : 'kwartalen'} geëxporteerd.`);
  } }, icon('download', 16), 'Exporteer CSV');
  const signed = (c) => (Number(c) < 0 ? `− ${euro(-Number(c))}` : euro(c));
  function drawVat() {
    const list = vatShown();
    vatExport.disabled = !list.length;
    if (!list.length) { vatBody.replaceChildren(h('div', { class: 'card' }, empty('check', 'Nog geen btw om te tonen', vatAll.length ? 'In dit jaar zijn geen facturen of creditnota\'s gemaakt.' : 'Zodra er een factuur voor tegoed is, staat hier per kwartaal wat je afdraagt.'))); return; }
    vatBody.replaceChildren(h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'platform-vat' },
      h('thead', null, h('tr', null, th('Kwartaal'), th('Facturen', 'num'), th('Omzet excl. btw', 'num'), th('Btw facturen', 'num'), th("Creditnota's", 'num'), th('Gecrediteerd excl. btw', 'num'), th("Btw creditnota's", 'num'), th('Netto omzet', 'num'), th('Netto btw', 'num'))),
      h('tbody', null, list.map((q) => h('tr', null,
        h('td', { 'data-label': 'Kwartaal', class: 'strong' }, `${q.year} Q${q.quarter}`),
        h('td', { 'data-label': 'Facturen', class: 'num' }, num(part(q.invoices, 'count'))),
        h('td', { 'data-label': 'Omzet excl. btw', class: 'num' }, euro(part(q.invoices, 'amount_cents'))),
        h('td', { 'data-label': 'Btw facturen', class: 'num' }, euro(part(q.invoices, 'vat_cents'))),
        h('td', { 'data-label': "Creditnota's", class: 'num' }, num(part(q.credit_notes, 'count'))),
        h('td', { 'data-label': 'Gecrediteerd excl. btw', class: 'num' }, neg(part(q.credit_notes, 'amount_cents'))),
        h('td', { 'data-label': "Btw creditnota's", class: 'num' }, neg(part(q.credit_notes, 'vat_cents'))),
        h('td', { 'data-label': 'Netto omzet', class: 'num' }, h('div', { class: 'pb-split' }, h('strong', null, signed(q.net_amount_cents)),
          h('small', null, `Nederland 21%: ${signed(q.nl_amount_cents)}`), h('small', null, `Verlegd EU: ${signed(q.reverse_amount_cents)}`), h('small', null, `Buiten EU: ${signed(q.outside_amount_cents)}`))),
        h('td', { 'data-label': 'Netto btw', class: 'num pb-vat-net' }, h('div', { class: 'pb-split' }, h('strong', null, signed(q.net_vat_cents)), h('small', null, 'af te dragen')))))))));
  }
  async function loadVat() {
    const my = ++vatSeq;
    let r;
    try { r = await rpc('entree_platform_vat', {}); }
    catch (ex) {
      if (ex.code === 'session' || my !== vatSeq) return;
      vatExport.disabled = true;
      vatBody.replaceChildren(h('div', { class: 'card pad' }, notice('warn', ex.message))); icpBody.replaceChildren(); icpExport.disabled = true;
      return;
    }
    if (my !== vatSeq) return;
    vatAll = Array.isArray(r.quarters) ? r.quarters : []; icpAll = Array.isArray(r.icp) ? r.icp : [];
    const keep = vatYear.value, years = [...new Set(vatAll.map((q) => String(q.year)))].sort().reverse();
    vatYear.replaceChildren(h('option', { value: '' }, 'Alle jaren'), ...years.map((y) => h('option', { value: y }, y)));
    vatYear.value = years.includes(keep) ? keep : '';
    drawVat(); drawIcp();
  }
  vatYear.addEventListener('change', () => { drawVat(); drawIcp(); });

  function loadBooks() {
    loadVat();
    const late = perFrom.value && perTo.value && perFrom.value > perTo.value;
    setError(perTo, late ? 'Deze datum ligt voor de begindatum.' : '');
    if (late) return;
    invoiceLedger.reload(); noteLedger.reload();
  }
  perFrom.addEventListener('change', loadBooks); perTo.addEventListener('change', loadBooks);
  const head = (id, title, text, extra) => h('div', { class: 'section-head', id }, h('div', null, h('h2', { tabindex: '-1' }, title), text ? h('p', { class: 'muted' }, text) : null), extra || null);
  const booksBlock = [
    head('pb-boekhouding', 'Boekhouding', 'Het volledige overzicht van facturen en creditnota\'s in een periode. De periode geldt voor beide lijsten en voor de exports.'),
    h('div', { class: 'card pad pb-period' }, field('Van', perFrom), field('Tot en met', perTo)),
    h('div', { class: 'section-head pb-sub', id: 'pb-facturen' }, h('div', null, h('h3', { tabindex: '-1' }, 'Facturen'), h('p', { class: 'muted' }, 'Alle facturen: online betaald via Mollie en besteld op factuur.')), invoiceLedger.exp),
    invoiceLedger.body,
    h('div', { class: 'section-head pb-sub', id: 'pb-creditnotas' }, h('div', null, h('h3', { tabindex: '-1' }, "Creditnota's"), h('p', { class: 'muted' }, 'In de export staan de bedragen als negatieve getallen.')), noteLedger.exp),
    noteLedger.body,
    h('div', { class: 'section-head pb-sub', id: 'pb-btw' }, h('div', null, h('h3', { tabindex: '-1' }, 'Btw per kwartaal'),
      h('p', { class: 'muted' }, 'De facturen voor tegoed op factuurdatum, min de creditnota\'s op hun eigen datum. Servicekosten op verkochte tickets zitten hier niet in.')),
      h('div', { class: 'row wrap pb-vat-tools' }, vatYear, vatExport)),
    vatBody,
    h('div', { class: 'section-head pb-sub', id: 'pb-icp' }, h('div', null, h('h3', { tabindex: '-1' }, 'Opgaaf ICP'),
      h('p', { class: 'muted' }, 'De omzet met verlegde btw aan ondernemers in andere EU-landen, per kwartaal en per btw-nummer. Deze bedragen geef je op in de opgaaf ICP. Het jaar hierboven geldt ook voor deze lijst.')), icpExport),
    icpBody];
  // Korte inhoud bovenaan: springt naar het blok en zet de focus op de kop.
  const jump = (id, label) => h('button', { class: 'pb-jump', type: 'button', onclick: () => { const el = document.getElementById(id); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); const t = el.querySelector('h2, h3'); if (t) t.focus({ preventScroll: true }); } }, label);
  const toc = () => h('nav', { class: 'pb-toc', 'aria-label': 'Onderdelen van tegoed afrekenen' }, h('span', { class: 'muted' }, 'Ga naar'),
    jump('pb-instellingen', 'Instellingen'), jump('pb-op-factuur', 'Bestellingen op factuur'), jump('pb-mollie', 'Betalingen via Mollie'), jump('pb-facturen', 'Alle facturen'), jump('pb-creditnotas', "Creditnota's"), jump('pb-btw', 'Btw per kwartaal'), jump('pb-icp', 'Opgaaf ICP'));

  async function load() {
    loadBooks();
    let d;
    try { d = await fn('platform-billing', {}); }
    catch (ex) {
      if (ex.code === 'session') return;
      root.replaceChildren(h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Tegoed afrekenen'))),
        h('div', { class: 'card pad' }, notice('warn', ex.message), h('div', { class: 'form-actions start' }, h('button', { class: 'btn', type: 'button', onclick: () => { root.replaceChildren(spinner('Tegoed afrekenen laden')); load(); } }, 'Opnieuw proberen'))));
      return;
    }
    const invoices = Array.isArray(d.invoices) ? d.invoices : [], purchases = Array.isArray(d.purchases) ? d.purchases : [];
    const open = invoices.filter((x) => !x.paid_at);
    const sum = open.reduce((s, x) => s + (Number(x.total_cents) || 0), 0);
    const lr = lastRefund; lastRefund = null;
    root.replaceChildren(...[
      h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Tegoed afrekenen'), h('p', { class: 'muted' }, 'Hoe organisatoren van zakelijke events hun aanmeldingen betalen. Dit staat los van de uitbetalingen hierboven.'))),
      lr ? notice(lr.warning ? 'warn' : 'ok', h('p', null, h('strong', null, `Creditnota ${lr.credit_no} is gemaakt. `),
        `${aanm(lr.credits)} van het saldo van ${lr.organization || 'de organisatie'} af${lr.total_cents != null ? `, ${euro(lr.total_cents)} met btw` : ''}. `,
        lr.mail === 'failed' ? 'De mail met de creditnota versturen lukte niet: download de pdf hieronder en stuur hem zelf.' : 'De organisatie heeft de creditnota per mail gekregen.',
        lr.mollie === 'ok' ? ' Het bedrag is via Mollie teruggestort.' : ''),
        lr.warning ? h('p', null, h('strong', null, 'Let op: '), lr.warning) : lr.mollie === 'failed' ? h('p', null, h('strong', null, 'Let op: '), 'terugstorten via Mollie lukte niet. Maak het bedrag met de hand over.') : null) : null,
      toc(),
      h('div', { class: 'stack', id: 'pb-instellingen' }, mollieCard(d.mollie && typeof d.mollie === 'object' ? d.mollie : {}),
      ibanCard(d.invoice && typeof d.invoice === 'object' ? d.invoice : {}),
      remindersCard(d.reminders && typeof d.reminders === 'object' ? d.reminders : {})),
      h('div', { class: 'section-head', id: 'pb-op-factuur' }, h('div', null, h('h2', { tabindex: '-1' }, 'Bestellingen op factuur'),
        h('p', { class: 'muted' }, `${open.length ? `${open.length === 1 ? 'Er staat 1 factuur' : `Er staan ${num(open.length)} facturen`} open, samen ${euro(sum)} met btw. ` : ''}Een organisatie kan pas opnieuw op factuur bestellen als de vorige factuur is afgeboekt. Met Terugbetalen maak je een creditnota.`))),
      invoices.length ? invoiceTable(invoices) : h('div', { class: 'card' }, empty('check', 'Geen bestellingen op factuur', 'Zodra een organisatie tegoed op factuur bestelt, staat de factuur hier om af te boeken.')),
      h('div', { class: 'section-head', id: 'pb-mollie' }, h('div', null, h('h2', { tabindex: '-1' }, 'Recente betalingen via Mollie'), h('p', { class: 'muted' }, 'De laatste 50 aankopen van tegoed die via Mollie zijn afgerekend.'))),
      purchases.length ? purchaseTable(purchases) : h('div', { class: 'card' }, empty('card', 'Nog geen betalingen via Mollie', 'Zodra een organisatie tegoed afrekent via Mollie, staat de betaling hier.')),
      ...booksBlock].filter(Boolean));
  }
  load();
  return root;
}
