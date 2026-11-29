// Enquête na afloop van een zakelijk event: t/enquete.html?order=<token>[&lang=en]
// De taal komt uit het antwoord van de server; &lang=en geldt alleen zolang dat er nog niet is.
(function () {
  'use strict';
  var T = window.EntreeT, el = T.el;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var token = params.get('order') || '';
  var lang = params.get('lang') === 'en' ? 'en' : 'nl';
  var TEXT_MAX = 1000;
  var questions = [];   // { q, box, err, get(), focus() }
  var busy = false, eventName = '', organizer = '';

  var DICT = {
    nl: {
      kicker: 'Enquête', pageTitle: 'Enquête',
      anon: 'Deze enquête is anoniem: je antwoorden worden zonder je naam opgeslagen.',
      requiredNote: 'Vragen met een * zijn verplicht.', optional: '(optioneel)',
      stars1: '1 ster', stars: '{n} sterren', ratingNone: 'Nog geen sterren gekozen', ratingPicked: '{n} van 5',
      npsLow: 'zeer onwaarschijnlijk', npsHigh: 'zeer waarschijnlijk',
      counter: '{n} van {max} tekens',
      submit: 'Antwoorden versturen', busy: 'Bezig',
      errRequired: 'Deze vraag is verplicht.', errForm: 'Nog niet alle verplichte vragen zijn beantwoord. Kijk de vragen hierboven na.',
      errNetwork: 'Er is geen verbinding. Controleer je internet en probeer het opnieuw.', errGeneric: 'Versturen lukte niet. Probeer het opnieuw.',
      e_missing_field: 'Een verplichte vraag is nog niet beantwoord. Kijk je antwoorden na.',
      e_bad_field: 'Een antwoord is niet goed aangekomen. Kijk je antwoorden na en verstuur opnieuw.',
      thanksTitle: 'Bedankt voor je antwoorden', thanksText: '{org} heeft je antwoorden ontvangen.', thanksPlain: 'Je antwoorden zijn ontvangen.',
      doneTitle: 'Je hebt deze enquête al ingevuld', doneText: 'Je antwoorden zijn al binnen. Invullen kan één keer.',
      offTitle: 'Deze enquête staat niet open', offText: 'De organisator heeft de enquête gesloten of nog niet opengezet.',
      notRegTitle: 'Deze enquête is alleen voor gasten', notRegText: 'Bij deze link hoort geen geldige aanmelding. Gebruik de link uit de mail die je na het event kreeg.',
      notFoundTitle: 'Deze enquête is niet gevonden', notFoundText: 'Controleer de link uit je mail. Kom je er niet uit, neem dan contact op met de organisator.',
      errorTitle: 'De enquête laden lukte niet', errorText: 'Controleer je internetverbinding en probeer het opnieuw.', retry: 'Opnieuw proberen',
      emptyTitle: 'Deze enquête heeft nog geen vragen', emptyText: 'Er valt op dit moment niets in te vullen.',
      by: 'Een event van {org}'
    },
    en: {
      kicker: 'Survey', pageTitle: 'Survey',
      anon: 'This survey is anonymous: your answers are stored without your name.',
      requiredNote: 'Questions marked with * are required.', optional: '(optional)',
      stars1: '1 star', stars: '{n} stars', ratingNone: 'No stars chosen yet', ratingPicked: '{n} out of 5',
      npsLow: 'very unlikely', npsHigh: 'very likely',
      counter: '{n} of {max} characters',
      submit: 'Send answers', busy: 'One moment',
      errRequired: 'This question is required.', errForm: 'Some required questions have not been answered yet. Check the questions above.',
      errNetwork: 'There is no connection. Check your internet and try again.', errGeneric: 'Sending failed. Please try again.',
      e_missing_field: 'A required question has not been answered yet. Check your answers.',
      e_bad_field: 'An answer did not come through correctly. Check your answers and send again.',
      thanksTitle: 'Thank you for your answers', thanksText: '{org} has received your answers.', thanksPlain: 'Your answers have been received.',
      doneTitle: 'You have already completed this survey', doneText: 'Your answers are in. You can complete the survey once.',
      offTitle: 'This survey is not open', offText: 'The organiser has closed the survey or has not opened it yet.',
      notRegTitle: 'This survey is for guests only', notRegText: 'This link does not belong to a valid registration. Use the link from the email you received after the event.',
      notFoundTitle: 'This survey was not found', notFoundText: 'Check the link in your email. If that does not help, contact the organiser.',
      errorTitle: 'The survey could not be loaded', errorText: 'Check your internet connection and try again.', retry: 'Try again',
      emptyTitle: 'This survey has no questions yet', emptyText: 'There is nothing to fill in right now.',
      by: 'An event by {org}'
    }
  };
  function t(key, vars) {
    var s = (DICT[lang] || DICT.nl)[key] || DICT.nl[key] || key;
    Object.keys(vars || {}).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  }

  // ---------- kop en staten ----------
  function head(d) {
    var ev = (d && d.event) || {}, brand = (d && d.brand) || {};
    window.EntreeBrand.apply(brand);
    document.documentElement.lang = lang;
    eventName = typeof ev.name === 'string' ? ev.name : '';
    organizer = typeof ev.organizer === 'string' ? ev.organizer : '';
    document.title = t('pageTitle') + (eventName ? ' | ' + eventName : '');
    var logoUrl = T.imageUrl(brand.logo_url), logo = $('logo');
    $('brandbar').hidden = !logoUrl;
    if (logoUrl) { logo.src = logoUrl; logo.alt = organizer; }
    logo.onerror = function () { $('brandbar').hidden = true; };
    $('kicker').textContent = eventName ? t('kicker') : '';
    $('title').textContent = eventName || t('pageTitle');
    $('foot').textContent = organizer ? t('by', { org: organizer }) : '';
  }
  function show() { $('loading').hidden = true; $('content').hidden = false; }
  function state(title, text, retry) {
    if (!document.documentElement.style.getPropertyValue('--e-primary')) { head(null); }
    show();
    $('survey').hidden = true;
    var box = $('state'); box.hidden = false;
    $('state-title').textContent = title;
    $('state-text').textContent = text;
    var acts = $('state-actions'); acts.textContent = ''; acts.hidden = !retry;
    if (retry) {
      var b = el('button', 'btn ghost', t('retry')); b.type = 'button';
      b.addEventListener('click', function () { box.hidden = true; $('content').hidden = true; $('loading').hidden = false; load(); });
      acts.appendChild(b);
    }
    try { window.scrollTo(0, 0); $('state-title').focus({ preventScroll: true }); } catch (e) {}
  }

  // ---------- vragen ----------
  function legendFor(q, tag) {
    var l = el(tag, 'q-label');
    l.appendChild(el('span', null, String(q.label)));
    if (q.required) { var s = el('span', 'req', '*'); s.setAttribute('aria-hidden', 'true'); l.appendChild(s); }
    else l.appendChild(el('span', 'opt', t('optional')));
    return l;
  }
  // Keuzerondjes als groep: de browser regelt pijltjestoetsen en Tab.
  function radioGroup(q, id, cls, values, labelNode) {
    var fs = el('fieldset', 'q ' + cls);
    fs.appendChild(legendFor(q, 'legend'));
    var row = el('div', cls + '-row'), inputs = [];
    values.forEach(function (v, i) {
      var input = el('input'); input.type = 'radio'; input.name = id; input.id = id + '-' + i; input.value = String(v);
      if (q.required) input.setAttribute('aria-required', 'true');
      var lab = el('label'); lab.htmlFor = input.id;
      labelNode(lab, v, i);
      row.appendChild(input); row.appendChild(lab);
      inputs.push(input);
    });
    fs.appendChild(row);
    return { fs: fs, row: row, inputs: inputs, value: function () { var c = inputs.filter(function (n) { return n.checked; })[0]; return c ? c.value : ''; } };
  }
  var STAR = '<svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.95-4.7 4.58 1.1 6.47L12 17.45 6.2 20.5l1.1-6.47L2.6 9.45l6.5-.95z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';

  function build(q, i) {
    var id = 'q' + i, node, get, first;
    var err = el('div', 'fielderr'); err.id = id + '-err'; err.setAttribute('role', 'alert');
    if (q.type === 'rating') {
      var hint = el('p', 'small muted q-hint', t('ratingNone')); hint.setAttribute('aria-hidden', 'true');
      var g = radioGroup(q, id, 'q-stars', [1, 2, 3, 4, 5], function (lab, v) {
        lab.innerHTML = STAR; // vaste tekening, geen serverdata
        lab.appendChild(el('span', 'sr-only', v === 1 ? t('stars1') : t('stars', { n: v })));
      });
      var paint = function (upTo) {
        g.inputs.forEach(function (n, k) { n.nextSibling.classList.toggle('on', k < upTo); });
      };
      g.row.addEventListener('change', function () { var v = Number(g.value()) || 0; paint(v); hint.textContent = v ? t('ratingPicked', { n: v }) : t('ratingNone'); });
      g.fs.appendChild(hint);
      node = g.fs; first = g.inputs[0];
      get = function () { var v = g.value(); return v === '' ? null : Number(v); };
    } else if (q.type === 'nps') {
      var n = radioGroup(q, id, 'q-nps', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], function (lab, v) { lab.textContent = String(v); });
      var ends = el('div', 'q-nps-ends small muted');
      ends.appendChild(el('span', null, '0 = ' + t('npsLow'))); ends.appendChild(el('span', null, '10 = ' + t('npsHigh')));
      n.fs.appendChild(ends);
      node = n.fs; first = n.inputs[0];
      get = function () { var v = n.value(); return v === '' ? null : Number(v); };
    } else if (q.type === 'choice') {
      var opts = (Array.isArray(q.options) ? q.options : []).filter(function (o) { return typeof o === 'string' && o.trim(); });
      var c = radioGroup(q, id, 'q-choice', opts, function (lab, v) { lab.textContent = v; });
      node = c.fs; first = c.inputs[0];
      get = function () { var v = c.value(); return v === '' ? null : v; };
    } else {
      node = el('div', 'q q-text');
      var l = legendFor(q, 'label'); l.htmlFor = id;
      var ta = el('textarea', 'input'); ta.id = id; ta.maxLength = TEXT_MAX; ta.rows = 4;
      if (q.required) { ta.required = true; ta.setAttribute('aria-required', 'true'); }
      var count = el('div', 'small muted q-count'); count.id = id + '-count';
      var paintCount = function () { count.textContent = t('counter', { n: ta.value.length, max: TEXT_MAX }); };
      ta.addEventListener('input', paintCount); paintCount();
      ta.setAttribute('aria-describedby', count.id + ' ' + err.id);
      node.appendChild(l); node.appendChild(ta); node.appendChild(count);
      first = ta;
      get = function () { var v = ta.value.trim(); return v === '' ? null : v.slice(0, TEXT_MAX); };
    }
    if (node.tagName === 'FIELDSET') node.setAttribute('aria-describedby', err.id);
    node.appendChild(err);
    var item = { q: q, box: node, err: err, get: get, focus: function () { try { (first || node).focus(); } catch (e) {} } };
    var clear = function () { setErr(item, ''); if (!$('questions').querySelector('.q.invalid')) $('form-msg').textContent = ''; };
    node.addEventListener('change', clear); node.addEventListener('input', clear);
    return item;
  }
  function setErr(item, text) {
    item.err.textContent = text || '';
    item.box.classList.toggle('invalid', !!text);
  }

  function render(d) {
    var s = d.survey || {};
    var list = (Array.isArray(s.questions) ? s.questions : []).filter(function (q) {
      return q && typeof q.key === 'string' && q.key && q.label && /^(rating|nps|choice|text)$/.test(q.type || '') &&
        (q.type !== 'choice' || (Array.isArray(q.options) && q.options.length));
    });
    if (!list.length) { state(t('emptyTitle'), t('emptyText')); return; }
    show();
    $('state').hidden = true;
    $('intro').textContent = s.intro || ''; $('intro').hidden = !s.intro;
    var anon = $('anon'); anon.textContent = ''; anon.hidden = s.anonymous !== true;
    if (s.anonymous === true) { anon.appendChild(T.icon('lock')); anon.appendChild(el('span', null, t('anon'))); }
    var note = $('required-note');
    note.hidden = !list.some(function (q) { return q.required; });
    note.textContent = t('requiredNote');
    var wrap = $('questions'); wrap.textContent = '';
    questions = list.map(build);
    questions.forEach(function (item) { wrap.appendChild(item.box); });
    $('submit').textContent = t('submit');
    $('survey').hidden = false;
  }

  function answers() {
    var out = {};
    questions.forEach(function (item) { var v = item.get(); if (v !== null) out[item.q.key] = v; });
    return out;
  }

  $('survey').addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;
    var msg = $('form-msg'); msg.textContent = '';
    var first = null;
    questions.forEach(function (item) {
      var missing = item.q.required && item.get() === null;
      setErr(item, missing ? t('errRequired') : '');
      if (missing && !first) first = item;
    });
    if (first) { msg.textContent = t('errForm'); first.focus(); return; }

    var btn = $('submit');
    busy = true; btn.disabled = true; btn.textContent = '';
    var sp = el('span', 'spinner'); sp.setAttribute('aria-hidden', 'true');
    btn.appendChild(sp); btn.appendChild(el('span', null, t('busy')));
    var done = function () { busy = false; btn.disabled = false; btn.textContent = t('submit'); };
    T.api('survey-answer', {}, { order: token, answers: answers() }).then(function (r) {
      var d = r.data || {}, code = String(d.code || '');
      if (r.ok && d.ok) { busy = false; state(t('thanksTitle'), organizer ? t('thanksText', { org: organizer }) : t('thanksPlain')); return; }
      done();
      if (code === 'already_answered') { state(t('doneTitle'), t('doneText')); return; }
      if (code === 'survey_off') { state(t('offTitle'), t('offText')); return; }
      if (code === 'not_registered') { state(t('notRegTitle'), t('notRegText')); return; }
      msg.textContent = (DICT.nl['e_' + code] ? t('e_' + code) : '') || d.error || t('errGeneric');
      // Noemt de server de vraag (field of key), dan staat de fout ook daar.
      var which = typeof d.field === 'string' ? d.field : typeof d.key === 'string' ? d.key : '';
      var hit = questions.filter(function (item) { return item.q.key === which; })[0];
      if (!hit && code === 'missing_field') hit = questions.filter(function (item) { return item.q.required && item.get() === null; })[0];
      if (hit) { setErr(hit, code === 'missing_field' ? t('errRequired') : (d.error || t('e_bad_field'))); hit.focus(); }
    }).catch(function () { done(); msg.textContent = t('errNetwork'); });
  });

  function load() {
    return T.api('survey', { order: token }).then(function (r) {
      var d = r.data || {}, code = String(d.code || '');
      if (d.lang === 'en' || d.lang === 'nl') lang = d.lang;
      if (d.event || d.brand) head(d);
      if (code === 'survey_off') { state(t('offTitle'), t('offText')); return; }
      if (code === 'not_registered') { state(t('notRegTitle'), t('notRegText')); return; }
      if (r.status === 404) { state(t('notFoundTitle'), t('notFoundText')); return; }
      if (!r.ok || !d.survey) { state(t('errorTitle'), t('errorText'), true); return; }
      if (d.done === true) { state(t('doneTitle'), t('doneText')); return; }
      render(d);
    }).catch(function () { state(t('errorTitle'), t('errorText'), true); });
  }

  if (!/^[0-9a-f]{32,80}$/.test(token)) state(t('notFoundTitle'), t('notFoundText'));
  else load();
})();
