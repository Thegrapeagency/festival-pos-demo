// Ticketpagina: t/ticket.html?order=<token>
// Bij een zakelijk event (kind = 'registratie') is dit de aanmelding van de gast.
(function () {
  'use strict';
  var T = window.EntreeT, el = T.el;
  var $ = function (id) { return document.getElementById(id); };
  var token = new URLSearchParams(location.search).get('order') || '';
  var POLL_MS = 2500, POLL_MAX = 48; // ongeveer twee minuten
  var lang = 'nl', polls = 0, timer = null, order = null, lastKey = '';
  var REG = false; // zakelijk event: aanmelding in plaats van tickets

  var DICT = {
    nl: {
      kickerPaid: 'Je tickets', kickerOrder: 'Je bestelling', title: 'Je tickets',
      testBanner: 'Testbestelling: deze tickets zijn niet geldig voor toegang.',
      ticketOf: 'Ticket {i} van {n}', valid: 'Geldig', used: 'Gescand', usedAt: 'Gescand om {when}', void: 'Ongeldig',
      print: 'Tickets printen of opslaan als pdf', calendar: 'Zet in agenda', back: 'Terug naar {site}',
      summary: 'Je bestelling', free: 'Gratis', discount: 'Korting', fee: 'Servicekosten', total: 'Totaal',
      ref: 'Bestelnummer {ref}', refTest: 'Bestelnummer {ref} (testbestelling)',
      paidIntro: 'Laat bij de ingang de QR-code zien, op je scherm of geprint. Elke code is één keer geldig.',
      pendingTitle: 'We wachten op je betaling', pendingText: 'Dit duurt meestal een paar seconden. Je hoeft niets te doen, deze pagina ververst vanzelf.',
      slowTitle: 'De betaling is nog niet binnen', slowText: 'Heb je al betaald? Dan kan de bevestiging iets langer duren. Heb je nog niet betaald, dan kun je dat alsnog doen.',
      retry: 'Opnieuw proberen', payNow: 'Alsnog betalen', notPaidYet: 'Nog niet betaald? Ga naar de betaalpagina',
      demoTitle: 'Testbetaling', demoText: 'Dit is een testbestelling uit het voorbeeld van de shop. Er wordt niets afgeschreven. Simuleer de betaling om te zien hoe de tickets eruitzien.',
      demoPay: 'Betaling simuleren', demoFail: 'De testbetaling lukte niet. Probeer het opnieuw.', busy: 'Bezig',
      canceledTitle: 'De betaling is geannuleerd', canceledText: 'Er is niets afgeschreven en er zijn geen tickets gemaakt. Je kunt gewoon opnieuw bestellen.',
      expiredTitle: 'De betaling is verlopen', expiredText: 'Het duurde te lang voordat de betaling rond was. Er is niets afgeschreven. Je kunt opnieuw bestellen.',
      refundedTitle: 'Deze bestelling is terugbetaald', refundedText: 'De tickets van deze bestelling zijn niet meer geldig. Het bedrag is teruggestort.',
      again: 'Opnieuw bestellen', notFoundTitle: 'Deze bestelling is niet gevonden', notFoundText: 'Controleer de link uit je bevestigingsmail. Kom je er niet uit, neem dan contact op met de organisator.',
      errorTitle: 'Je tickets ophalen lukte niet', errorText: 'Controleer je internetverbinding en probeer het opnieuw.',
      noTickets: 'Je tickets worden klaargezet. Ververs de pagina over een paar tellen.',
      foot: 'Bewaar deze pagina of de bevestigingsmail: de link is je ticket.', by: 'Tickets van {org}', at: ' om ',
      // registratie: eigen woorden (reg_<sleutel> vervangt <sleutel> bij een zakelijk event)
      reg_kickerOrder: 'Je aanmelding', reg_title: 'Je aanmelding', reg_testBanner: 'Testaanmelding: niet geldig voor toegang.',
      reg_valid: 'Aangemeld', reg_used: 'Ingecheckt', reg_usedAt: 'Ingecheckt om {when}',
      reg_print: 'Printen of opslaan als pdf', reg_calendar: 'Zet in je agenda', reg_summary: 'Je aanmelding',
      reg_ref: 'Aanmeldnummer {ref}', reg_refTest: 'Aanmeldnummer {ref} (testaanmelding)',
      reg_paidIntro: 'Laat bij de ingang deze QR-code zien, op je scherm of geprint.',
      reg_demoText: 'Dit is een testaanmelding uit het voorbeeld. Er wordt niets afgeschreven. Simuleer de betaling om te zien hoe de aanmelding eruitziet.',
      reg_canceledText: 'Er is niets afgeschreven en je bent niet aangemeld. Je kunt je gewoon opnieuw aanmelden.',
      reg_expiredText: 'Het duurde te lang voordat de betaling rond was. Er is niets afgeschreven. Je kunt je opnieuw aanmelden.',
      reg_refundedTitle: 'Deze aanmelding is terugbetaald', reg_refundedText: 'Je aanmelding is niet meer geldig. Het bedrag is teruggestort.',
      reg_again: 'Opnieuw aanmelden', reg_noTickets: 'Je aanmelding wordt klaargezet. Ververs de pagina over een paar tellen.',
      reg_foot: 'Bewaar deze pagina of de bevestigingsmail: de link is je toegangsbewijs.', reg_by: 'Een event van {org}',
      regDone: 'Je bent aangemeld', regCancelled: 'Je bent afgemeld',
      cancelledText: 'Je aanmelding is vervallen en je QR-code is niet meer geldig. Kun je toch komen, meld je dan opnieuw aan.',
      network: 'Deelnemerslijst bekijken', cancel: 'Afmelden', cancelTitle: 'Afmelden voor {event}',
      cancelText: 'Je aanmelding vervalt en je QR-code is daarna niet meer geldig.',
      cancelYes: 'Ja, meld mij af', cancelNo: 'Toch niet', cancelFail: 'Afmelden lukte niet. Probeer het opnieuw.',
      cancelNotAllowed: 'Afmelden kan niet meer. Neem contact op met de organisator.', guest: 'Gast', testReg: 'Testaanmelding',
      program: 'Je programma', programChange: 'Programma wijzigen', programChoose: 'Programma kiezen',
      programEmpty: 'Je hebt nog geen sessies gekozen. Bekijk het programma en kies waar je bij wilt zijn.',
      programModal: 'Kies je programma', programSave: 'Opslaan', programCancel: 'Annuleren', programSaved: 'Je programma is opgeslagen.',
      programFail: 'Opslaan lukte niet. Probeer het opnieuw.', programNetwork: 'Er is geen verbinding. Controleer je internet en probeer het opnieuw.',
      p_session_full: 'Een sessie die je koos is net vol geraakt. Kies een andere.',
      p_session_round: 'Je hebt twee sessies in dezelfde ronde gekozen. Kies er per ronde één.',
      p_session_unknown: 'Het programma is gewijzigd. Kijk je keuze na en sla opnieuw op.',
      p_not_allowed: 'Je programma wijzigen kan niet meer.',
      alsoRegistered: 'Je hebt ook aangemeld: {names}.', and: ' en '
    },
    en: {
      kickerPaid: 'Your tickets', kickerOrder: 'Your order', title: 'Your tickets',
      testBanner: 'Test order: these tickets are not valid for entry.',
      ticketOf: 'Ticket {i} of {n}', valid: 'Valid', used: 'Scanned', usedAt: 'Scanned at {when}', void: 'Not valid',
      print: 'Print tickets or save as PDF', calendar: 'Add to calendar', back: 'Back to {site}',
      summary: 'Your order', free: 'Free', discount: 'Discount', fee: 'Service fee', total: 'Total',
      ref: 'Order reference {ref}', refTest: 'Order reference {ref} (test order)',
      paidIntro: 'Show the QR code at the entrance, on your screen or printed. Each code is valid once.',
      pendingTitle: 'Waiting for your payment', pendingText: 'This usually takes a few seconds. You do not have to do anything, this page refreshes by itself.',
      slowTitle: 'The payment has not come in yet', slowText: 'Already paid? The confirmation can take a little longer. If you have not paid yet, you can still do so.',
      retry: 'Try again', payNow: 'Pay now', notPaidYet: 'Not paid yet? Go to the payment page',
      demoTitle: 'Test payment', demoText: 'This is a test order from the shop preview. Nothing will be charged. Simulate the payment to see what the tickets look like.',
      demoPay: 'Simulate payment', demoFail: 'The test payment failed. Please try again.', busy: 'One moment',
      canceledTitle: 'The payment was cancelled', canceledText: 'Nothing was charged and no tickets were created. You can simply order again.',
      expiredTitle: 'The payment has expired', expiredText: 'It took too long to complete the payment. Nothing was charged. You can order again.',
      refundedTitle: 'This order has been refunded', refundedText: 'The tickets of this order are no longer valid. The amount has been refunded.',
      again: 'Order again', notFoundTitle: 'This order was not found', notFoundText: 'Check the link in your confirmation email. If that does not help, contact the organiser.',
      errorTitle: 'Your tickets could not be loaded', errorText: 'Check your internet connection and try again.',
      noTickets: 'Your tickets are being prepared. Refresh the page in a few moments.',
      foot: 'Keep this page or the confirmation email: the link is your ticket.', by: 'Tickets by {org}', at: ' at ',
      reg_kickerOrder: 'Your registration', reg_title: 'Your registration', reg_testBanner: 'Test registration: not valid for entry.',
      reg_valid: 'Registered', reg_used: 'Checked in', reg_usedAt: 'Checked in at {when}',
      reg_print: 'Print or save as PDF', reg_calendar: 'Add to your calendar', reg_summary: 'Your registration',
      reg_ref: 'Registration reference {ref}', reg_refTest: 'Registration reference {ref} (test registration)',
      reg_paidIntro: 'Show this QR code at the entrance, on your screen or printed.',
      reg_demoText: 'This is a test registration from the preview. Nothing will be charged. Simulate the payment to see what the registration looks like.',
      reg_canceledText: 'Nothing was charged and you are not registered. You can simply register again.',
      reg_expiredText: 'It took too long to complete the payment. Nothing was charged. You can register again.',
      reg_refundedTitle: 'This registration has been refunded', reg_refundedText: 'Your registration is no longer valid. The amount has been refunded.',
      reg_again: 'Register again', reg_noTickets: 'Your registration is being prepared. Refresh the page in a few moments.',
      reg_foot: 'Keep this page or the confirmation email: the link is your proof of entry.', reg_by: 'An event by {org}',
      regDone: 'You are registered', regCancelled: 'Your registration is cancelled',
      cancelledText: 'Your registration has been cancelled and your QR code is no longer valid. If you can make it after all, please register again.',
      network: 'View attendee list', cancel: 'Cancel registration', cancelTitle: 'Cancel your registration for {event}',
      cancelText: 'Your registration will be cancelled and your QR code will no longer be valid.',
      cancelYes: 'Yes, cancel my registration', cancelNo: 'Keep it', cancelFail: 'Cancelling failed. Please try again.',
      cancelNotAllowed: 'Cancelling is no longer possible. Please contact the organiser.', guest: 'Guest', testReg: 'Test registration',
      program: 'Your programme', programChange: 'Change programme', programChoose: 'Choose programme',
      programEmpty: 'You have not chosen any sessions yet. Have a look at the programme and choose what you want to attend.',
      programModal: 'Choose your programme', programSave: 'Save', programCancel: 'Cancel', programSaved: 'Your programme has been saved.',
      programFail: 'Saving failed. Please try again.', programNetwork: 'There is no connection. Check your internet and try again.',
      p_session_full: 'A session you chose has just filled up. Please choose another.',
      p_session_round: 'You chose two sessions in the same round. Choose one per round.',
      p_session_unknown: 'The programme has changed. Check your choice and save again.',
      p_not_allowed: 'Changing your programme is no longer possible.',
      alsoRegistered: 'You also registered: {names}.', and: ' and '
    }
  };
  function t(key, vars) {
    var d = DICT[lang] || DICT.nl;
    var s = (REG && (d['reg_' + key] || DICT.nl['reg_' + key])) || d[key] || DICT.nl[key] || key;
    Object.keys(vars || {}).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  }

  function show(content) { $('loading').hidden = content; $('content').hidden = !content; }
  function btn(text, cls, iconName) {
    var b = el('button', 'btn ' + (cls || '')); b.type = 'button';
    if (iconName) b.appendChild(T.icon(iconName));
    b.appendChild(el('span', null, text));
    return b;
  }
  function linkBtn(text, href, cls, iconName) {
    var a = el('a', 'btn ' + (cls || '')); a.href = href;
    if (iconName) a.appendChild(T.icon(iconName));
    a.appendChild(el('span', null, text));
    return a;
  }
  function stateCard(title, text) {
    var c = el('section', 'card statecard');
    c.appendChild(el('h2', null, title));
    if (text) c.appendChild(el('p', null, text));
    return c;
  }
  function setStatus(node) { var s = $('status'); s.textContent = ''; if (node) s.appendChild(node); }
  function shopUrl(o) { return o.event && /^[a-z0-9-]{1,80}$/.test(o.event.slug || '') ? './?e=' + o.event.slug : ''; }
  function backUrl(o) { return T.linkUrl(o.return_url) || T.linkUrl(o.shop && o.shop.website_url); }

  function bare(title, text, retry) {
    // Nog geen huisstijl bekend (bijvoorbeeld bij een link die niet klopt): de standaardstijl van het platform.
    if (!document.documentElement.style.getPropertyValue('--e-primary')) window.EntreeBrand.apply({});
    show(true);
    $('brandbar').hidden = true; $('kicker').textContent = ''; $('event-name').textContent = ''; $('meta').hidden = true;
    $('actions').hidden = true; $('tickets').hidden = true; $('summary').hidden = true; $('foot').textContent = '';
    $('program').hidden = true;
    var c = stateCard(title, text);
    if (retry) {
      var a = el('div', 'actions'); var b = btn(t('retry'), 'ghost');
      b.addEventListener('click', function () { show(false); polls = 0; fetchStatus(); });
      a.appendChild(b); c.appendChild(a);
    }
    setStatus(c);
  }

  // ---------- kop ----------
  function renderHead(o) {
    var shop = o.shop || {}, ev = o.event || {}, brand = shop.brand || {};
    window.EntreeBrand.apply(brand);
    lang = o.locale === 'en' || (!o.locale && shop.lang === 'en') ? 'en' : 'nl';
    document.documentElement.lang = lang;
    document.title = t('title') + (ev.name ? ' | ' + ev.name : '');
    var logoUrl = T.imageUrl(brand.logo_url), logo = $('logo');
    $('brandbar').hidden = !logoUrl;
    if (logoUrl) { if (logo.getAttribute('src') !== logoUrl) logo.src = logoUrl; logo.alt = ev.organizer || ''; }
    logo.onerror = function () { $('brandbar').hidden = true; };
    // Aanmelding: de kop zegt wat er aan de hand is, de eventnaam staat erboven.
    var gone = REG && o.reg && o.reg.cancelled, regHead = REG && (gone || o.status === 'paid');
    $('kicker').textContent = regHead ? (ev.name || '') : o.status === 'paid' ? t('kickerPaid') : t('kickerOrder');
    $('event-name').textContent = regHead ? t(gone ? 'regCancelled' : 'regDone') : (ev.name || '');
    var meta = $('meta'); meta.textContent = '';
    var when = T.when(ev.starts_at, ev.ends_at, lang);
    if (when) { var li = el('li'); li.appendChild(T.icon('calendar')); li.appendChild(el('span', null, when)); meta.appendChild(li); }
    if (ev.location) { var li2 = el('li'); li2.appendChild(T.icon('pin')); li2.appendChild(el('span', null, ev.location)); meta.appendChild(li2); }
    meta.hidden = !meta.children.length;

    var b = $('banners'); b.textContent = '';
    if (o.is_test) {
      var bn = el('div', 'banner'); bn.id = 'test-banner';
      bn.appendChild(el('span', 'dot')); bn.appendChild(el('strong', null, t('testBanner')));
      b.appendChild(bn);
    }
  }

  function line(label, value, cls) {
    var d = el('div', 'line' + (cls ? ' ' + cls : ''));
    d.appendChild(el('span', null, label)); d.appendChild(el('span', null, value));
    return d;
  }
  function renderSummary(o) {
    var box = $('summary-lines'); box.textContent = '';
    $('summary-title').textContent = t('summary');
    (o.items || []).forEach(function (i) {
      box.appendChild(line(i.qty + '× ' + i.name, i.unit_price_cents === 0 ? t('free') : T.euro(i.qty * i.unit_price_cents)));
    });
    if (o.discount_cents > 0) box.appendChild(line(t('discount'), '− ' + T.euro(o.discount_cents), 'sub'));
    if (o.fee_cents > 0) box.appendChild(line(t('fee'), T.euro(o.fee_cents), 'sub'));
    box.appendChild(line(t('total'), o.total_cents === 0 ? t('free') : T.euro(o.total_cents), 'total'));
    $('summary-ref').textContent = t(o.is_test ? 'refTest' : 'ref', { ref: o.ref || '' }) + (o.buyer_name ? ' · ' + o.buyer_name : '');
    $('summary').hidden = false;
  }

  // ---------- tickets ----------
  function qrNode(code) {
    var box = el('div', 'qrbox');
    if (!/^[A-Za-z0-9]{6,40}$/.test(code) || typeof window.qrcode !== 'function') return box;
    try {
      var q = window.qrcode(0, 'M');
      q.addData(code); q.make();
      // De SVG komt uit de bibliotheek en bevat alleen blokjes, geen tekst van de server.
      box.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      var svg = box.querySelector('svg');
      if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'QR-code ' + code); }
    } catch (e) {}
    return box;
  }
  function usedMoment(iso) {
    var d = T.day(iso, lang), today = T.day(new Date().toISOString(), lang), tm = T.time(iso, lang);
    if (!tm) return '';
    return d === today ? tm : T.shortMoment(iso, lang);
  }
  function renderTickets(o) {
    var wrap = $('tickets'), list = o.tickets || [], ev = o.event || {};
    wrap.textContent = '';
    var when = T.when(ev.starts_at, ev.ends_at, lang);
    if (!list.length) { wrap.appendChild(stateCard(t('noTickets'))); wrap.hidden = false; return; }
    list.forEach(function (k, i) {
      var st = k.status === 'used' ? 'used' : k.status === 'void' ? 'void' : 'valid';
      var card = el('article', 'card ticket ' + st);
      var qr = el('div', 'ticket-qr');
      qr.appendChild(qrNode(String(k.code || '')));
      qr.appendChild(el('div', 'ticket-code', String(k.code || '')));
      card.appendChild(qr);

      var info = el('div', 'ticket-info');
      info.appendChild(el('div', 'ticket-count', t('ticketOf', { i: i + 1, n: list.length })));
      info.appendChild(el('div', 'ticket-type', k.type || 'Ticket'));
      if (k.valid_label) info.appendChild(el('div', 'ticket-valid', k.valid_label));
      var rows = el('div', 'ticket-rows');
      var add = function (iconName, text) { if (!text) return; var r = el('div'); r.appendChild(T.icon(iconName)); r.appendChild(el('span', null, text)); rows.appendChild(r); };
      add('ticket', ev.name);
      add('calendar', when);
      add('pin', ev.location);
      add('people', k.holder_name);
      info.appendChild(rows);
      var status = el('div', 'ticket-status');
      var label = st === 'valid' ? t('valid') : st === 'void' ? t('void') : (k.used_at && usedMoment(k.used_at) ? t('usedAt', { when: usedMoment(k.used_at) }) : t('used'));
      status.appendChild(el('span', 'badge ' + (st === 'valid' ? 'ok' : st === 'void' ? 'bad' : 'warn'), label));
      if (o.is_test) { status.appendChild(document.createTextNode(' ')); status.appendChild(el('span', 'badge warn', lang === 'en' ? 'Test order' : 'Testbestelling')); }
      info.appendChild(status);
      if (o.shop && o.shop.ticket_note) info.appendChild(el('div', 'ticket-note', o.shop.ticket_note));
      card.appendChild(info);
      wrap.appendChild(card);
    });
    wrap.hidden = false;
  }

  // ---------- agenda (.ics) ----------
  function icsDate(d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); }
  function icsText(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\r?\n/g, '\\n'); }
  function downloadIcs(o) {
    var ev = o.event || {}, start = new Date(ev.starts_at);
    if (isNaN(start)) return;
    var end = new Date(ev.ends_at);
    if (isNaN(end) || end <= start) end = new Date(start.getTime() + 3 * 3600 * 1000);
    var body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Entree//Tickets//NL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      'UID:' + icsText((o.ref || 'order') + '-' + (ev.slug || 'event')) + '@entree', 'DTSTAMP:' + icsDate(new Date()),
      'DTSTART:' + icsDate(start), 'DTEND:' + icsDate(end), 'SUMMARY:' + icsText(ev.name),
      ev.location ? 'LOCATION:' + icsText(ev.location) : '',
      'DESCRIPTION:' + icsText((lang === 'en' ? 'Your tickets: ' : 'Je tickets: ') + location.href),
      'URL:' + location.href, 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
    var blob = new Blob([body], { type: 'text/calendar;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ((ev.slug || 'event').replace(/[^a-z0-9-]/gi, '') || 'event') + '.ics';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
  }

  function renderActions(o, paid) {
    var box = $('actions'); box.textContent = '';
    if (paid && (o.tickets || []).length) {
      var p = btn(t('print'), '', 'print'); p.id = 'print-btn';
      p.addEventListener('click', function () { window.print(); });
      box.appendChild(p);
      if (o.event && o.event.starts_at && !isNaN(new Date(o.event.starts_at))) {
        var c = btn(t('calendar'), 'ghost', 'calendar'); c.id = 'ics-btn';
        c.addEventListener('click', function () { downloadIcs(o); });
        box.appendChild(c);
      }
    }
    var back = backUrl(o);
    if (back && paid) { var b = linkBtn(t('back', { site: T.host(back) }), back, 'ghost', 'back'); b.id = 'back-link'; box.appendChild(b); }
    box.hidden = !box.children.length;
  }

  function purchasePixel(o) {
    if (o.status !== 'paid' || o.is_test || !o.shop) return;
    var key = 'entree-purchase-' + (o.ref || '') + '-' + token.slice(0, 12);
    try { if (localStorage.getItem(key)) return; } catch (e) { return; }
    if (!T.pixel(o.shop.pixel_id)) return;
    try { localStorage.setItem(key, '1'); } catch (e) {}
    T.track('PageView');
    T.track('Purchase', { value: (o.total_cents || 0) / 100, currency: 'EUR', num_items: (o.tickets || []).length });
  }

  // ---------- aanmelding (zakelijk event) ----------
  function renderReg(o) {
    var reg = o.reg || {}, ev = o.event || {}, k = (o.tickets || [])[0];
    var top = document.createDocumentFragment();
    if (reg.welcome) top.appendChild(el('p', 'lead welcome', String(reg.welcome)));
    if (k && k.status !== 'void') top.appendChild(el('p', (reg.welcome ? 'desc' : 'lead') + ' noprint', t('paidIntro')));
    var also = (Array.isArray(reg.colleagues_registered) ? reg.colleagues_registered : [])
      .filter(function (n) { return typeof n === 'string' && n.trim(); }).map(function (n) { return n.trim(); });
    if (also.length) {
      var names = also.length > 1 ? also.slice(0, -1).join(', ') + t('and') + also[also.length - 1] : also[0];
      var ap = el('p', 'desc also noprint', t('alsoRegistered', { names: names })); ap.id = 'also-registered';
      top.appendChild(ap);
    }
    setStatus(top);

    var wrap = $('tickets'); wrap.textContent = '';
    // De QR-code staat boven de knoppen: die heb je bij de ingang als eerste nodig.
    if (wrap.nextElementSibling !== $('actions')) wrap.parentNode.insertBefore($('actions'), wrap.nextSibling);
    if (!k) { wrap.appendChild(stateCard(t('noTickets'))); wrap.hidden = false; $('actions').hidden = true; $('summary').hidden = true; return; }
    renderProgram(o);
    var st = k.status === 'used' ? 'used' : k.status === 'void' ? 'void' : 'valid';
    var card = el('article', 'card ticket regcard ' + st);
    var qr = el('div', 'ticket-qr');
    qr.appendChild(qrNode(String(k.code || '')));
    qr.appendChild(el('div', 'ticket-code', String(k.code || '')));
    card.appendChild(qr);
    var info = el('div', 'ticket-info');
    if (k.type) info.appendChild(el('div', 'ticket-count', k.type));
    info.appendChild(el('div', 'ticket-type', k.holder_name || o.buyer_name || t('guest')));
    if (reg.company) info.appendChild(el('div', 'reg-company', String(reg.company)));
    if (reg.job_title) info.appendChild(el('div', 'reg-job', String(reg.job_title)));
    var rows = el('div', 'ticket-rows');
    var add = function (iconName, text) { if (!text) return; var r = el('div'); r.appendChild(T.icon(iconName)); r.appendChild(el('span', null, text)); rows.appendChild(r); };
    add('calendar', T.when(ev.starts_at, ev.ends_at, lang));
    add('pin', ev.location);
    info.appendChild(rows);
    var status = el('div', 'ticket-status');
    var label = st === 'valid' ? t('valid') : st === 'void' ? t('void') : (k.used_at && usedMoment(k.used_at) ? t('usedAt', { when: usedMoment(k.used_at) }) : t('used'));
    status.appendChild(el('span', 'badge ' + (st === 'void' ? 'bad' : 'ok'), label));
    if (o.is_test) { status.appendChild(document.createTextNode(' ')); status.appendChild(el('span', 'badge warn', t('testReg'))); }
    info.appendChild(status);
    if (o.shop && o.shop.ticket_note) info.appendChild(el('div', 'ticket-note', o.shop.ticket_note));
    card.appendChild(info);
    wrap.appendChild(card);
    wrap.hidden = false;

    var box = $('actions'); box.textContent = '';
    if (st !== 'void') {
      var ics = T.linkUrl(reg.ics_url);
      if (ics) { var ca = linkBtn(t('calendar'), ics, '', 'calendar'); ca.id = 'ics-btn'; box.appendChild(ca); }
      else if (ev.starts_at && !isNaN(new Date(ev.starts_at))) {
        var c = btn(t('calendar'), '', 'calendar'); c.id = 'ics-btn';
        c.addEventListener('click', function () { downloadIcs(o); });
        box.appendChild(c);
      }
      if (reg.network_enabled) {
        var n = linkBtn(t('network'), 'gasten.html?order=' + token + (lang === 'en' ? '&lang=en' : ''), 'ghost', 'people'); n.id = 'network-link';
        box.appendChild(n);
      }
      var p = btn(t('print'), 'ghost', 'print'); p.id = 'print-btn';
      p.addEventListener('click', function () { window.print(); });
      box.appendChild(p);
    }
    var back = backUrl(o);
    if (back) { var b = linkBtn(t('back', { site: T.host(back) }), back, 'ghost', 'back'); b.id = 'back-link'; box.appendChild(b); }
    if (st !== 'void' && reg.can_cancel) {
      var x = btn(t('cancel'), 'ghost danger'); x.id = 'cancel-btn';
      x.addEventListener('click', function () { askCancel(o); });
      box.appendChild(x);
    }
    box.hidden = !box.children.length;

    if (o.total_cents > 0) renderSummary(o); else $('summary').hidden = true;
    $('foot').textContent = t('foot') + (ev.organizer ? ' ' + t('by', { org: ev.organizer }) + '.' : '');
    purchasePixel(o);
  }

  // ---------- programma (sessies) ----------
  function programOf(o) {
    var p = o && o.reg && o.reg.program;
    return window.EntreeSessies && Array.isArray(p) ? window.EntreeSessies.sorted(p) : [];
  }
  function renderProgram(o, note) {
    var box = $('program'), all = programOf(o), can = !!(o.reg && o.reg.can_change_sessions === true);
    var mine = all.filter(function (s) { return s.chosen === true; });
    box.textContent = '';
    // Geen programma, of niets gekozen terwijl kiezen niet meer kan: dan is er niets te melden.
    box.hidden = !all.length || (!mine.length && !can);
    if (box.hidden) return;
    var h = el('h2', null, t('program')); h.id = 'program-title'; h.tabIndex = -1;
    box.setAttribute('aria-labelledby', h.id);
    box.appendChild(h);
    if (mine.length) {
      var ul = el('ul', 'prog-list');
      mine.forEach(function (s) {
        var li = el('li');
        li.appendChild(el('span', 'prog-time', window.EntreeSessies.timeRange(s, lang)));
        var main = el('span', 'prog-main');
        main.appendChild(el('span', 'prog-title', String(s.title)));
        var sub = [s.location, s.speaker].filter(function (v) { return typeof v === 'string' && v.trim(); }).join(' · ');
        if (sub) main.appendChild(el('span', 'prog-sub', sub));
        li.appendChild(main);
        ul.appendChild(li);
      });
      box.appendChild(ul);
    } else {
      box.appendChild(el('p', 'prog-empty', t('programEmpty')));
    }
    if (note) { var ok = el('p', 'msg ok noprint', note); ok.setAttribute('role', 'status'); box.appendChild(ok); }
    if (can) {
      var a = el('div', 'actions');
      var b = btn(t(mine.length ? 'programChange' : 'programChoose'), mine.length ? 'ghost' : ''); b.id = 'program-btn';
      b.addEventListener('click', function () { editProgram(o); });
      a.appendChild(b); box.appendChild(a);
    }
  }
  // Dezelfde keuzelijst als op de aanmeldpagina, in een venster. Opslaan vervangt de hele keuze.
  function editProgram(o) {
    var all = programOf(o), mine = all.filter(function (s) { return s.chosen === true; }).map(function (s) { return s.id; });
    var m = T.modal(t('programModal'));
    m.dialog.classList.add('e-modal-wide');
    var picker = window.EntreeSessies.picker({ sessions: all, selected: mine, keep: mine, lang: lang, prefix: 'edit' });
    var msg = el('div', 'msg err'); msg.setAttribute('role', 'alert');
    var acts = el('div', 'actions modal-actions');
    var save = btn(t('programSave')); save.id = 'program-save';
    var no = btn(t('programCancel'), 'ghost'); no.id = 'program-cancel';
    no.addEventListener('click', m.close);
    save.addEventListener('click', function () {
      if (save.disabled) return;
      save.disabled = true; msg.textContent = ''; picker.error('');
      T.api('sessions-save', {}, { order: token, sessions: picker.value() }).then(function (r) {
        var d = r.data || {};
        if (r.ok && d.ok) {
          var saved = picker.value().map(String);
          if (Array.isArray(d.program)) o.reg.program = d.program;
          else all.forEach(function (x) { x.chosen = saved.indexOf(String(x.id)) > -1; });
          m.close();
          renderProgram(o, t('programSaved'));
          lastKey = stateKey(o);
          try { $('program-title').focus(); } catch (e) {}
          return;
        }
        save.disabled = false;
        var code = String(d.code || '');
        // Bij een volle sessie noemt de server de titel: die melding gaat voor.
        msg.textContent = (code === 'session_full' && typeof d.error === 'string' && d.error) || (DICT.nl['p_' + code] ? t('p_' + code) : '') || d.error || t('programFail');
        // Het programma kan veranderd zijn: opnieuw ophalen, zodat een volle sessie zichtbaar wordt.
        if (/^session_(full|round|unknown)$/.test(code)) {
          T.api('status', { order: token }).then(function (r2) {
            var p = r2.ok && r2.data && r2.data.reg && r2.data.reg.program;
            if (!Array.isArray(p)) return;
            o.reg.program = p;
            picker.set(p);
          }).catch(function () {});
        }
        if (code === 'not_allowed') { o.reg.can_change_sessions = false; save.hidden = true; renderProgram(o); lastKey = stateKey(o); }
      }).catch(function () { save.disabled = false; msg.textContent = t('programNetwork'); });
    });
    acts.appendChild(save); acts.appendChild(no);
    m.body.appendChild(picker.node); m.body.appendChild(msg); m.body.appendChild(acts);
  }

  function renderRegCancelled(o) {
    $('tickets').hidden = true; $('actions').hidden = true; $('summary').hidden = true;
    var c = el('section', 'card statecard'); c.id = 'state-cancelled';
    c.appendChild(el('p', null, t('cancelledText')));
    var ac = el('div', 'actions'), again = shopUrl(o), back = backUrl(o);
    if (again) { var ag = linkBtn(t('again'), again); ag.id = 'again-link'; ac.appendChild(ag); }
    if (back) ac.appendChild(linkBtn(t('back', { site: T.host(back) }), back, 'ghost', 'back'));
    if (ac.children.length) c.appendChild(ac);
    setStatus(c);
  }

  // Afmelden vraagt altijd eerst om bevestiging.
  function askCancel(o) {
    var m = T.modal(t('cancelTitle', { event: (o.event && o.event.name) || '' }));
    m.body.appendChild(el('p', null, t('cancelText')));
    var msg = el('div', 'msg err'); msg.setAttribute('role', 'alert');
    var acts = el('div', 'actions');
    var yes = btn(t('cancelYes'), 'danger'); yes.id = 'cancel-yes';
    var no = btn(t('cancelNo'), 'ghost'); no.id = 'cancel-no';
    no.addEventListener('click', m.close);
    yes.addEventListener('click', function () {
      yes.disabled = true; msg.textContent = '';
      T.api('reg-cancel', {}, { order: token }).then(function (r) {
        var d = r.data || {};
        if (r.ok && d.ok) { m.close(); lastKey = ''; return fetchStatus(); }
        yes.disabled = false;
        msg.textContent = d.code === 'not_allowed' ? t('cancelNotAllowed') : (d.error || t('cancelFail'));
      }).catch(function () { yes.disabled = false; msg.textContent = t('cancelFail'); });
    });
    acts.appendChild(yes); acts.appendChild(no);
    m.body.appendChild(acts); m.body.appendChild(msg);
    try { no.focus(); } catch (e) {}
  }

  // ---------- toestanden ----------
  function render(o) {
    order = o;
    REG = o.kind === 'registratie';
    document.documentElement.classList.toggle('reg', REG);
    renderHead(o);
    show(true);
    $('foot').textContent = '';
    $('program').hidden = true;
    var st = o.status;

    if (REG && o.reg && o.reg.cancelled) { renderRegCancelled(o); return; }
    if (REG && st === 'paid') { renderReg(o); return; }

    if (st === 'paid') {
      setStatus(el('p', 'lead noprint', t('paidIntro')));
      renderActions(o, true); renderTickets(o); renderSummary(o);
      $('foot').textContent = t('foot') + (o.event && o.event.organizer ? ' ' + t('by', { org: o.event.organizer }) + '.' : '');
      purchasePixel(o);
      return;
    }
    $('tickets').hidden = true; $('actions').hidden = true;

    if (st === 'pending' && o.demo) {
      var c = stateCard(t('demoTitle'), t('demoText'));
      c.id = 'demo-card';
      c.insertBefore(el('div', 'amount', T.euro(o.total_cents)), c.children[1]);
      var a = el('div', 'actions'); var b = btn(t('demoPay')); b.id = 'demo-pay';
      var msg = el('div', 'msg err'); msg.setAttribute('role', 'alert');
      b.addEventListener('click', function () {
        b.disabled = true; msg.textContent = '';
        T.api('demo-pay', {}, { order: token }).then(function (r) {
          if (!r.ok) throw new Error('fail');
          return fetchStatus();
        }).catch(function () { b.disabled = false; msg.textContent = t('demoFail'); });
      });
      a.appendChild(b); c.appendChild(a); c.appendChild(msg);
      setStatus(c); renderSummary(o);
      return;
    }
    if (st === 'pending') {
      var pay = T.linkUrl(o.checkout_url), slow = polls >= POLL_MAX;
      var card = stateCard(slow ? t('slowTitle') : t('pendingTitle'), slow ? t('slowText') : t('pendingText'));
      card.id = 'pending-card';
      if (!slow) { var sp = el('div', 'spinner'); sp.setAttribute('aria-hidden', 'true'); card.insertBefore(sp, card.firstChild); }
      var acts = el('div', 'actions');
      if (slow) {
        var r = btn(t('retry')); r.id = 'retry-btn';
        r.addEventListener('click', function () { polls = 0; lastKey = ''; fetchStatus(); });
        acts.appendChild(r);
        if (pay) acts.appendChild(linkBtn(t('payNow'), pay, 'ghost'));
        card.appendChild(acts);
      } else if (pay) {
        var pl = el('a', 'small', t('notPaidYet')); pl.href = pay; pl.id = 'pay-link';
        card.appendChild(pl);
      }
      setStatus(card); renderSummary(o);
      return;
    }

    var title = st === 'refunded' ? t('refundedTitle') : st === 'expired' ? t('expiredTitle') : t('canceledTitle');
    var text = st === 'refunded' ? t('refundedText') : st === 'expired' ? t('expiredText') : t('canceledText');
    var sc = stateCard(title, text); sc.id = 'state-' + st;
    var ac = el('div', 'actions'), back = backUrl(o), again = shopUrl(o);
    if (st !== 'refunded') {
      // Bestelde iemand via de site van de organisator, dan gaat hij daar ook naar terug.
      if (T.linkUrl(o.return_url)) { var ba = linkBtn(t('again'), o.return_url); ba.id = 'again-link'; ac.appendChild(ba); }
      else if (again) { var ag = linkBtn(t('again'), again); ag.id = 'again-link'; ac.appendChild(ag); }
    }
    if (back && !(st !== 'refunded' && T.linkUrl(o.return_url))) ac.appendChild(linkBtn(t('back', { site: T.host(back) }), back, 'ghost', 'back'));
    if (ac.children.length) sc.appendChild(ac);
    setStatus(sc); renderSummary(o);
  }

  // Alles waar het scherm van afhangt, als één tekst: verandert die niet, dan tekenen we niet opnieuw.
  function stateKey(o, waiting) {
    var reg = o.reg || null;
    return [o.status, o.demo, (o.tickets || []).map(function (k) { return k.code + k.status; }).join(','), !!waiting && polls >= POLL_MAX,
      reg ? [reg.cancelled, reg.can_cancel, reg.network_enabled].join(',') : '',
      reg && Array.isArray(reg.program) ? reg.can_change_sessions + ':' + reg.program.map(function (s) { return s.id + (s.chosen ? '+' : '-') + (s.full ? 'f' : ''); }).join(',') : '',
      reg && Array.isArray(reg.colleagues_registered) ? reg.colleagues_registered.join(',') : ''].join('|');
  }

  function fetchStatus() {
    clearTimeout(timer);
    return T.api('status', { order: token }).then(function (r) {
      if (r.status === 404) { bare(t('notFoundTitle'), t('notFoundText')); return; }
      if (!r.ok || !r.data || !r.data.status) { bare(t('errorTitle'), t('errorText'), true); return; }
      var o = r.data;
      var waiting = o.status === 'pending' && !o.demo;
      if (waiting) polls++;
      // Alleen opnieuw tekenen als er iets veranderde (voorkomt geflikker en focusverlies).
      var key = stateKey(o, waiting);
      if (key !== lastKey) { lastKey = key; render(o); }
      if (waiting && polls < POLL_MAX) timer = setTimeout(fetchStatus, POLL_MS);
    }).catch(function () {
      if (order && order.status === 'pending' && !order.demo && polls < POLL_MAX) { polls++; timer = setTimeout(fetchStatus, POLL_MS); }
      else if (!order) bare(t('errorTitle'), t('errorText'), true);
    });
  }

  // Terug op het tabblad: meteen opnieuw kijken.
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && order && order.status === 'pending' && !order.demo && polls < POLL_MAX) fetchStatus();
  });

  if (!/^[0-9a-f]{32,80}$/.test(token)) bare(t('notFoundTitle'), t('notFoundText'));
  else fetchStatus();
})();
