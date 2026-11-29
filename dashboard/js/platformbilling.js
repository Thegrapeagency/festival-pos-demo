// Platformbeheer: de Mollie-sleutel waarmee organisatoren hun tegoed afrekenen, de bestellingen op factuur
// (afboeken) en de recente betalingen via Mollie. Alleen zichtbaar voor een platformbeheerder; de server
// controleert dat opnieuw. De sleutel zelf komt nooit terug van de server en tonen we dus ook nergens.
import { rpc, fn, ApiError } from './api.js';
import { invoiceCell } from './credits.js';
import { h, icon, toast, toastErr, guard, field, toggle, setError, badge, notice, empty, spinner, confirmDialog, euro, num, fmtDate } from './ui.js';

const dayShort = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' }); };
const STATUS = { paid: ['Betaald', 'green'], pending: ['Wacht op betaling', 'amber'], canceled: ['Geannuleerd', 'grey'], invoice: ['Op factuur', 'amber'] };

export function platformBilling() {
  const root = h('div', { class: 'stack pb' }, spinner('Tegoed afrekenen laden'));
  let lastMethods = null;   // betaalmethoden van de sleutel die je net koppelde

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
        const btn = open ? h('button', { class: 'btn btn-sm btn-primary', type: 'button', onclick: () => pay(btn, x) }, 'Afboeken') : h('span', { class: 'muted small' }, `Afgeboekt op ${dayShort(x.paid_at)}`);
        return h('tr', null,
          h('td', { 'data-label': 'Datum' }, dayShort(x.created_at)),
          h('td', { 'data-label': 'Organisatie', class: 'strong' }, h('div', { class: 'pb-org' }, h('span', null, x.organization || ''),
            lines.length ? h('details', { class: 'pb-billing' }, h('summary', null, 'Factuurgegevens'), h('p', null, lines.map((l, i) => [i ? h('br') : null, l]))) : null)),
          h('td', { 'data-label': 'Factuur' }, invoiceCell({ id: x.id, invoice_no: x.invoice_no })),
          h('td', { 'data-label': 'Aanmeldingen', class: 'num' }, num(x.credits)),
          h('td', { 'data-label': 'Bedrag', class: 'num strong' }, euro(x.total_cents), h('small', null, `${euro(x.amount_cents)} + ${euro(x.vat_cents)} btw`)),
          h('td', { 'data-label': 'Status' }, open ? badge('Open', 'amber') : badge('Afgeboekt', 'green')),
          h('td', { 'data-label': 'Herinneringen' }, open ? h('span', null, isNaN(days) ? '' : days === 1 ? '1 dag oud' : `${num(days)} dagen oud`) : null,
            h('small', null, nRem ? `${nRem === 1 ? '1 herinnering' : `${num(nRem)} herinneringen`}${x.last_reminder_at ? `, laatste op ${dayShort(x.last_reminder_at)}` : ''}` : open ? 'Nog geen herinnering' : 'Geen herinneringen')),
          h('td', { class: 'act' }, h('div', { class: 'pb-acts' }, rem, btn)));
      }))));
  }
  const purchaseTable = (list) => h('div', { class: 'card table-wrap' }, h('table', { class: 'dtable', id: 'platform-purchases' },
    h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Datum'), h('th', { scope: 'col' }, 'Organisatie'), h('th', { scope: 'col' }, 'Factuur'), h('th', { scope: 'col', class: 'num' }, 'Aanmeldingen'), h('th', { scope: 'col', class: 'num' }, 'Bedrag met btw'), h('th', { scope: 'col' }, 'Status'))),
    h('tbody', null, list.map((x) => { const st = STATUS[x.status] || [String(x.status || ''), 'grey']; return h('tr', null,
      h('td', { 'data-label': 'Datum' }, dayShort(x.created_at)),
      h('td', { 'data-label': 'Organisatie', class: 'strong' }, x.organization || ''),
      h('td', { 'data-label': 'Factuur' }, invoiceCell(x)),
      h('td', { 'data-label': 'Aanmeldingen', class: 'num' }, num(x.credits)),
      h('td', { 'data-label': 'Bedrag met btw', class: 'num strong' }, euro(x.total_cents)),
      h('td', { 'data-label': 'Status' }, badge(st[0], st[1]))); }))));

  async function load() {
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
    root.replaceChildren(
      h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Tegoed afrekenen'), h('p', { class: 'muted' }, 'Hoe organisatoren van zakelijke events hun aanmeldingen betalen. Dit staat los van de uitbetalingen hierboven.'))),
      mollieCard(d.mollie && typeof d.mollie === 'object' ? d.mollie : {}),
      ibanCard(d.invoice && typeof d.invoice === 'object' ? d.invoice : {}),
      remindersCard(d.reminders && typeof d.reminders === 'object' ? d.reminders : {}),
      h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Bestellingen op factuur'),
        h('p', { class: 'muted' }, `${open.length ? `${open.length === 1 ? 'Er staat 1 factuur' : `Er staan ${num(open.length)} facturen`} open, samen ${euro(sum)} met btw. ` : ''}Een organisatie kan pas opnieuw op factuur bestellen als de vorige factuur is afgeboekt.`))),
      invoices.length ? invoiceTable(invoices) : h('div', { class: 'card' }, empty('check', 'Geen bestellingen op factuur', 'Zodra een organisatie tegoed op factuur bestelt, staat de factuur hier om af te boeken.')),
      h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Recente betalingen via Mollie'), h('p', { class: 'muted' }, 'De laatste 50 aankopen van tegoed die via Mollie zijn afgerekend.'))),
      purchases.length ? purchaseTable(purchases) : h('div', { class: 'card' }, empty('card', 'Nog geen betalingen via Mollie', 'Zodra een organisatie tegoed afrekent via Mollie, staat de betaling hier.')));
  }
  load();
  return root;
}
