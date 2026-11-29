// Deelnemerslijst voor gasten van een zakelijk event: t/gasten.html?order=<token>[&lang=en]
(function () {
  'use strict';
  var T = window.EntreeT, el = T.el;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var token = params.get('order') || '';
  var lang = params.get('lang') === 'en' ? 'en' : 'nl';
  var CHUNK = 60;           // zoveel gasten tekenen we per keer
  var MSG_MIN = 10, MSG_MAX = 1000, BIO_MAX = 280;

  var data = null, me = {}, guests = [];
  var shown = [], drawn = 0;  // wat er na zoeken en sorteren overblijft, en hoeveel daarvan al getekend is
  var view = 'name';          // 'name' | 'company' | 'group'
  var meOpen = false, searchTimer = null, io = null;
  try { var sv = localStorage.getItem('entree-gasten-view'); if (/^(name|company|group)$/.test(sv || '')) view = sv; } catch (e) {}

  var DICT = {
    nl: {
      title: 'Deelnemerslijst', back: 'Terug naar je aanmelding', listTitle: 'Gasten',
      search: 'Zoek op naam, bedrijf of functie', viewLabel: 'Volgorde', byName: 'Naam', byCompany: 'Bedrijf', grouped: 'Per bedrijf',
      count: '{n} gasten', countOne: '1 gast', countOf: '{n} van {total} gasten',
      you: 'Dit ben jij', message: 'Stuur bericht', noCompany: 'Zonder bedrijf',
      meOn: 'Je staat op de lijst', meOff: 'Je staat nog niet op de lijst',
      meOffText: 'Zet jezelf erop, dan kunnen andere gasten je vinden en je een bericht sturen.',
      edit: 'Aanpassen', editLabel: 'Profiel aanpassen', optIn: 'Ik sta op de lijst',
      optHint: 'Andere gasten zien je naam, bedrijf en functie. Je e-mailadres is nooit zichtbaar.',
      linkedin: 'LinkedIn-adres', optional: '(optioneel)', linkedinPh: 'linkedin.com/in/jouwnaam',
      bio: 'Korte regel over jezelf', bioHint: 'Bijvoorbeeld waar je mee bezig bent of wie je graag spreekt.',
      save: 'Opslaan', saved: 'Opgeslagen', saveFail: 'Opslaan lukte niet. Probeer het opnieuw.',
      errLinkedin: 'Vul het adres van je LinkedIn-profiel in, bijvoorbeeld linkedin.com/in/jouwnaam.',
      emptyAlone: 'Je bent de eerste op de lijst. Zodra andere gasten zich zichtbaar maken, zie je ze hier.',
      emptyNobody: 'Er staat nog niemand op de lijst.',
      noMatch: 'Niemand gevonden voor "{q}".', clear: 'Wis zoekopdracht',
      msgTitle: 'Bericht aan {name}', msgLabel: 'Je bericht',
      msgExplain: '{name} krijgt je bericht per e-mail, met je naam, je bedrijf en je e-mailadres om te antwoorden. Het e-mailadres van {name} krijg je niet te zien.',
      msgMin: 'Minimaal {n} tekens.', send: 'Verstuur', cancel: 'Annuleren', close: 'Sluiten', busy: 'Bezig',
      msgSent: 'Je bericht is verstuurd. {name} kan je rechtstreeks per e-mail antwoorden.',
      msgFail: 'Versturen lukte niet. Probeer het opnieuw.',
      e_rate_limited: 'Je hebt vandaag het maximum van 10 berichten bereikt. Morgen kun je weer berichten sturen.',
      e_not_found: 'Deze gast staat niet meer op de lijst.', e_bad_message: 'Je bericht moet tussen de 10 en 1000 tekens lang zijn.',
      offTitle: 'De deelnemerslijst staat uit', offText: 'De organisator heeft de deelnemerslijst voor dit event niet aangezet.',
      notRegTitle: 'Deze lijst is alleen voor aangemelde gasten', notRegText: 'Gebruik de link uit je bevestigingsmail. Ben je afgemeld, dan kun je de lijst niet meer bekijken.',
      notFoundTitle: 'Deze lijst is niet gevonden', notFoundText: 'Controleer de link uit je bevestigingsmail.',
      errorTitle: 'De lijst laden lukte niet', errorText: 'Controleer je internetverbinding en probeer het opnieuw.', retry: 'Opnieuw proberen',
      errNetwork: 'Er is geen verbinding. Controleer je internet en probeer het opnieuw.',
      foot: 'Alleen aangemelde gasten van {event} zien deze lijst.'
    },
    en: {
      title: 'Attendee list', back: 'Back to your registration', listTitle: 'Guests',
      search: 'Search by name, company or job title', viewLabel: 'Order', byName: 'Name', byCompany: 'Company', grouped: 'By company',
      count: '{n} guests', countOne: '1 guest', countOf: '{n} of {total} guests',
      you: 'This is you', message: 'Send message', noCompany: 'No company',
      meOn: 'You are on the list', meOff: 'You are not on the list yet',
      meOffText: 'Add yourself, so other guests can find you and send you a message.',
      edit: 'Edit', editLabel: 'Edit profile', optIn: 'I am on the list',
      optHint: 'Other guests see your name, company and job title. Your email address is never visible.',
      linkedin: 'LinkedIn address', optional: '(optional)', linkedinPh: 'linkedin.com/in/yourname',
      bio: 'A short line about yourself', bioHint: 'For example what you are working on or who you would like to meet.',
      save: 'Save', saved: 'Saved', saveFail: 'Saving failed. Please try again.',
      errLinkedin: 'Enter the address of your LinkedIn profile, for example linkedin.com/in/yourname.',
      emptyAlone: 'You are the first on the list. Other guests appear here as soon as they make themselves visible.',
      emptyNobody: 'Nobody is on the list yet.',
      noMatch: 'Nobody found for "{q}".', clear: 'Clear search',
      msgTitle: 'Message to {name}', msgLabel: 'Your message',
      msgExplain: '{name} receives your message by email, with your name, your company and your email address to reply to. You will not see the email address of {name}.',
      msgMin: 'At least {n} characters.', send: 'Send', cancel: 'Cancel', close: 'Close', busy: 'One moment',
      msgSent: 'Your message has been sent. {name} can reply to you directly by email.',
      msgFail: 'Sending failed. Please try again.',
      e_rate_limited: 'You have reached the maximum of 10 messages for today. You can send messages again tomorrow.',
      e_not_found: 'This guest is no longer on the list.', e_bad_message: 'Your message must be between 10 and 1000 characters long.',
      offTitle: 'The attendee list is switched off', offText: 'The organiser has not enabled the attendee list for this event.',
      notRegTitle: 'This list is for registered guests only', notRegText: 'Use the link in your confirmation email. If your registration is cancelled, you can no longer view the list.',
      notFoundTitle: 'This list was not found', notFoundText: 'Check the link in your confirmation email.',
      errorTitle: 'The list could not be loaded', errorText: 'Check your internet connection and try again.', retry: 'Try again',
      errNetwork: 'There is no connection. Check your internet and try again.',
      foot: 'Only registered guests of {event} see this list.'
    }
  };
  function t(key, vars) {
    var s = (DICT[lang] && DICT[lang][key]) || DICT.nl[key] || key;
    Object.keys(vars || {}).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }

  function str(v, max) { return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max || 200) : ''; }
  function fold(s) {
    s = String(s || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) {}
    return s;
  }
  function initials(name) {
    var p = name.split(' ').filter(Boolean);
    var a = p[0] ? p[0].charAt(0) : '', b = p.length > 1 ? p[p.length - 1].charAt(0) : '';
    return (a + b).toUpperCase();
  }
  function firstName(name) { return name.split(' ')[0] || name; }
  var collator = null;
  function cmp(a, b) {
    try { collator = collator || new Intl.Collator(lang === 'en' ? 'en' : 'nl', { sensitivity: 'base', numeric: true }); return collator.compare(a, b); }
    catch (e) { return a < b ? -1 : a > b ? 1 : 0; }
  }
  function ticketUrl() { return 'ticket.html?order=' + encodeURIComponent(token); }

  // ---------- toestanden ----------
  function showOnly(id) { ['loading', 'state', 'content'].forEach(function (k) { $(k).hidden = k !== id; }); }
  function state(title, text, retry, back) {
    if (!document.documentElement.style.getPropertyValue('--e-primary')) window.EntreeBrand.apply({});
    document.documentElement.lang = lang;
    $('state-title').textContent = title; $('state-text').textContent = text;
    var a = $('state-actions'); a.textContent = '';
    if (retry) {
      var b = el('button', 'btn ghost', t('retry')); b.type = 'button';
      b.addEventListener('click', function () { showOnly('loading'); load(); });
      a.appendChild(b);
    }
    if (back) { var l = el('a', 'btn ghost', t('back')); l.href = ticketUrl(); a.appendChild(l); }
    a.hidden = !a.children.length;
    showOnly('state');
  }

  // ---------- eigen profiel ----------
  function renderMe() {
    var box = $('me'); box.textContent = '';
    var on = me.opt_in === true;
    var open = meOpen || !on;
    box.className = 'card g-me' + (on ? ' on' : ' off');

    var head = el('div', 'g-me-head');
    var av = el('div', 'g-av', initials(me.name || '')); av.setAttribute('aria-hidden', 'true');
    head.appendChild(av);
    var who = el('div', 'g-me-who');
    var h = el('h2', null, on ? t('meOn') : t('meOff')); h.id = 'me-title';
    who.appendChild(h);
    who.appendChild(el('p', 'g-role', [me.name, [me.job_title, me.company].filter(Boolean).join(' · ')].filter(Boolean).join(', ')));
    head.appendChild(who);
    if (on) {
      var tg = el('button', 'btn ghost small', t('edit')); tg.type = 'button'; tg.id = 'me-edit';
      tg.setAttribute('aria-label', t('editLabel')); tg.setAttribute('aria-expanded', open ? 'true' : 'false'); tg.setAttribute('aria-controls', 'me-form');
      tg.addEventListener('click', function () { meOpen = !meOpen; renderMe(); if (meOpen) { try { $('opt-in').focus(); } catch (e) {} } else { try { $('me-edit').focus(); } catch (e2) {} } });
      head.appendChild(tg);
    }
    box.appendChild(head);
    if (!on) box.appendChild(el('p', 'g-me-text', t('meOffText')));
    if (!open) return;

    var form = el('form', 'g-me-form'); form.id = 'me-form'; form.noValidate = true;
    var sw = el('label', 'switch');
    var cb = el('input'); cb.type = 'checkbox'; cb.id = 'opt-in'; cb.setAttribute('role', 'switch'); cb.checked = on;
    cb.setAttribute('aria-describedby', 'opt-hint');
    sw.appendChild(cb); sw.appendChild(el('span', 'switch-track')); sw.appendChild(el('span', 'switch-text', t('optIn')));
    form.appendChild(sw);
    var hint = el('p', 'small muted', t('optHint')); hint.id = 'opt-hint'; form.appendChild(hint);

    var extra = el('div', 'g-me-extra');
    var f1 = el('div', 'field');
    var l1 = el('label'); l1.htmlFor = 'me-linkedin'; l1.appendChild(el('span', null, t('linkedin'))); l1.appendChild(el('span', 'opt', t('optional')));
    var li = el('input', 'input'); li.id = 'me-linkedin'; li.type = 'url'; li.inputMode = 'url'; li.maxLength = 200; li.autocomplete = 'off';
    li.setAttribute('autocapitalize', 'none'); li.spellcheck = false; li.placeholder = t('linkedinPh'); li.value = str(me.linkedin);
    var e1 = el('div', 'fielderr'); e1.id = 'me-linkedin-err'; li.setAttribute('aria-describedby', e1.id);
    f1.appendChild(l1); f1.appendChild(li); f1.appendChild(e1);
    var f2 = el('div', 'field');
    var l2 = el('label'); l2.htmlFor = 'me-bio'; l2.appendChild(el('span', null, t('bio'))); l2.appendChild(el('span', 'opt', t('optional')));
    var bio = el('textarea', 'input'); bio.id = 'me-bio'; bio.rows = 3; bio.maxLength = BIO_MAX; bio.value = typeof me.bio === 'string' ? me.bio.slice(0, BIO_MAX) : '';
    var meta = el('div', 'g-fieldmeta');
    var bh = el('span', 'small muted', t('bioHint')); bh.id = 'me-bio-hint';
    var cnt = el('span', 'small muted g-counter'); cnt.id = 'me-bio-count';
    bio.setAttribute('aria-describedby', 'me-bio-hint');
    var count = function () { cnt.textContent = bio.value.length + ' / ' + BIO_MAX; };
    bio.addEventListener('input', count); count();
    meta.appendChild(bh); meta.appendChild(cnt);
    f2.appendChild(l2); f2.appendChild(bio); f2.appendChild(meta);
    extra.appendChild(f1); extra.appendChild(f2);
    form.appendChild(extra);
    var sync = function () { extra.hidden = !cb.checked; };
    cb.addEventListener('change', sync); sync();

    var row = el('div', 'actions');
    var save = el('button', 'btn', t('save')); save.type = 'submit'; save.id = 'me-save';
    row.appendChild(save);
    var st = el('span', 'g-saved'); st.id = 'me-status'; st.setAttribute('role', 'status'); row.appendChild(st);
    form.appendChild(row);
    var msg = el('div', 'msg err'); msg.setAttribute('role', 'alert'); form.appendChild(msg);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (save.disabled) return;
      msg.textContent = ''; st.textContent = ''; e1.textContent = ''; li.removeAttribute('aria-invalid');
      var raw = li.value.trim(), url = T.linkedinUrl(raw);
      if (cb.checked && raw && !url) { e1.textContent = t('errLinkedin'); li.setAttribute('aria-invalid', 'true'); li.focus(); return; }
      var body = { order: token, opt_in: cb.checked, linkedin: cb.checked ? url : str(me.linkedin), bio: cb.checked ? bio.value.trim().slice(0, BIO_MAX) : (typeof me.bio === 'string' ? me.bio : '') };
      save.disabled = true;
      T.api('network-save', {}, body).then(function (r) {
        var d = r.data || {};
        if (!r.ok || !d.ok) { save.disabled = false; msg.textContent = d.error || t('saveFail'); return; }
        me.opt_in = body.opt_in; me.linkedin = body.linkedin; me.bio = body.bio;
        meOpen = false;
        // De lijst opnieuw ophalen: je staat er nu zelf wel of niet meer tussen.
        return load(true).then(function () {
          if ($('content').hidden) return;
          renderMe();
          try { ($('me-edit') || $('opt-in')).focus(); } catch (e2) {}
          announce(t('saved'));
        });
      }).catch(function () { save.disabled = false; msg.textContent = t('errNetwork'); });
    });
    box.appendChild(form);
  }
  function announce(text) {
    var c = $('count'), old = c.textContent;
    c.textContent = text;
    setTimeout(function () { if (c.textContent === text) c.textContent = old; }, 2500);
  }

  // ---------- lijst ----------
  function prepare(list) {
    var mine = { id: me.id == null ? null : String(me.id), name: fold(str(me.name)), company: fold(str(me.company)) };
    return (Array.isArray(list) ? list : []).slice(0, 3000).map(function (g) {
      g = g || {};
      var o = { id: g.id == null ? '' : String(g.id), name: str(g.name, 120), company: str(g.company, 120), job: str(g.job_title, 120),
        bio: typeof g.bio === 'string' ? g.bio.trim().slice(0, BIO_MAX) : '', linkedin: T.linkedinUrl(g.linkedin), type: str(g.type, 60) };
      o.hay = fold(o.name + ' ' + o.company + ' ' + o.job);
      // me.id zegt wie je zelf bent; zonder id vergelijken we naam en bedrijf.
      o.mine = mine.id !== null ? o.id === mine.id : (me.opt_in === true && !!mine.name && fold(o.name) === mine.name && fold(o.company) === mine.company);
      return o;
    }).filter(function (o) { return o.name; });
  }

  function arrange() {
    var words = fold($('q').value).split(/\s+/).filter(Boolean);
    var list = !words.length ? guests.slice() : guests.filter(function (g) {
      for (var i = 0; i < words.length; i++) if (g.hay.indexOf(words[i]) < 0) return false;
      return true;
    });
    var byName = function (a, b) { return cmp(a.name, b.name); };
    if (view === 'name') list.sort(byName);
    else list.sort(function (a, b) {
      if (!a.company !== !b.company) return a.company ? -1 : 1;   // zonder bedrijf achteraan
      return cmp(a.company, b.company) || byName(a, b);
    });
    var out = [];
    if (view === 'group') {
      var last = null, head = null;
      list.forEach(function (g) {
        var key = fold(g.company);
        if (key !== last) { last = key; head = { group: g.company || t('noCompany'), n: 0 }; out.push(head); }
        head.n++; out.push(g);
      });
    } else out = list;
    return { items: out, n: list.length };
  }

  function guestNode(g) {
    var a = el('article', 'g-item' + (g.mine ? ' mine' : ''));
    var av = el('div', 'g-av', initials(g.name)); av.setAttribute('aria-hidden', 'true');
    a.appendChild(av);
    var body = el('div', 'g-body');
    var nm = el('h3', 'g-name', g.name);
    if (g.mine) { nm.appendChild(document.createTextNode(' ')); nm.appendChild(el('span', 'badge', t('you'))); }
    body.appendChild(nm);
    var role = view === 'group' ? g.job : [g.job, g.company].filter(Boolean).join(' · ');
    if (role) body.appendChild(el('p', 'g-role', role));
    if (g.bio) body.appendChild(el('p', 'g-bio', g.bio));
    var acts = el('div', 'g-acts');
    if (g.linkedin) {
      var l = el('a', 'g-act'); l.href = g.linkedin; l.target = '_blank'; l.rel = 'noopener noreferrer';
      l.appendChild(T.icon('link')); l.appendChild(el('span', null, 'LinkedIn'));
      l.setAttribute('aria-label', 'LinkedIn, ' + g.name);
      acts.appendChild(l);
    }
    if (!g.mine && g.id) {
      var b = el('button', 'g-act'); b.type = 'button'; b.setAttribute('data-msg', g.id);
      b.appendChild(T.icon('mail')); b.appendChild(el('span', null, t('message')));
      b.setAttribute('aria-label', t('message') + ', ' + g.name);
      acts.appendChild(b);
    }
    if (acts.children.length) body.appendChild(acts);
    a.appendChild(body);
    return a;
  }

  function drawMore() {
    if (drawn >= shown.length) return;
    var frag = document.createDocumentFragment(), end = Math.min(shown.length, drawn + CHUNK);
    for (var i = drawn; i < end; i++) {
      var it = shown[i];
      if (it.group !== undefined) {
        var h = el('h3', 'g-group'); h.appendChild(el('span', null, it.group)); h.appendChild(el('span', 'g-group-n', String(it.n)));
        frag.appendChild(h);
      } else frag.appendChild(guestNode(it));
    }
    drawn = end;
    $('list').appendChild(frag);
    // De waarnemer opnieuw aanzetten: staat het einde nog in beeld, dan komt het volgende deel er meteen bij.
    if (io) { io.unobserve($('sentinel')); if (drawn < shown.length) io.observe($('sentinel')); }
  }

  function renderList() {
    var r = arrange(), total = guests.length, q = $('q').value.trim();
    shown = r.items; drawn = 0;
    $('list').textContent = '';
    var others = guests.filter(function (g) { return !g.mine; }).length;
    var empty = $('empty'); empty.textContent = ''; empty.hidden = true;
    $('tools').hidden = total === 0 || (others === 0 && !q);
    if (!r.n) {
      empty.hidden = false;
      if (!total) empty.appendChild(el('p', null, t('emptyNobody')));
      else {
        empty.appendChild(el('p', null, t('noMatch', { q: q.slice(0, 60) })));
        var b = el('button', 'btn ghost small', t('clear')); b.type = 'button';
        b.addEventListener('click', function () { $('q').value = ''; renderList(); $('q').focus(); });
        empty.appendChild(b);
      }
    } else if (others === 0 && !q) {
      empty.hidden = false; empty.appendChild(el('p', null, t('emptyAlone')));
    }
    $('count').textContent = !total ? '' : r.n === total ? (total === 1 ? t('countOne') : t('count', { n: total })) : t('countOf', { n: r.n, total: total });
    drawMore();
  }

  function renderView() {
    var box = $('view'); box.textContent = '';
    box.setAttribute('aria-label', t('viewLabel'));
    [['name', 'byName'], ['company', 'byCompany'], ['group', 'grouped']].forEach(function (o) {
      var lab = el('label', 'seg-opt');
      var r = el('input'); r.type = 'radio'; r.name = 'view'; r.value = o[0]; r.checked = view === o[0];
      r.addEventListener('change', function () {
        view = o[0];
        try { localStorage.setItem('entree-gasten-view', view); } catch (e) {}
        renderList();
      });
      lab.appendChild(r); lab.appendChild(el('span', null, t(o[1])));
      box.appendChild(lab);
    });
  }

  // ---------- bericht sturen ----------
  function openMessage(g) {
    var first = firstName(g.name);
    var m = T.modal(t('msgTitle', { name: g.name }));
    var form = el('form'); form.noValidate = true;
    var ex = el('p', 'small muted', t('msgExplain', { name: first })); ex.id = 'msg-explain';
    var f = el('div', 'field');
    var lab = el('label', null, t('msgLabel')); lab.htmlFor = 'msg-text';
    var ta = el('textarea', 'input'); ta.id = 'msg-text'; ta.rows = 6; ta.maxLength = MSG_MAX; ta.required = true;
    ta.setAttribute('aria-describedby', 'msg-hint msg-explain');
    var meta = el('div', 'g-fieldmeta');
    var hint = el('span', 'small muted', t('msgMin', { n: MSG_MIN })); hint.id = 'msg-hint';
    var cnt = el('span', 'small muted g-counter');
    meta.appendChild(hint); meta.appendChild(cnt);
    f.appendChild(lab); f.appendChild(ta); f.appendChild(meta);
    var acts = el('div', 'actions');
    var send = el('button', 'btn', t('send')); send.type = 'submit'; send.id = 'msg-send';
    var cancel = el('button', 'btn ghost', t('cancel')); cancel.type = 'button';
    cancel.addEventListener('click', m.close);
    acts.appendChild(send); acts.appendChild(cancel);
    var msg = el('div', 'msg err'); msg.setAttribute('role', 'alert');
    var sync = function () { var n = ta.value.trim().length; cnt.textContent = ta.value.length + ' / ' + MSG_MAX; send.disabled = n < MSG_MIN; };
    ta.addEventListener('input', sync); sync();
    form.appendChild(f); form.appendChild(ex); form.appendChild(acts); form.appendChild(msg);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = ta.value.trim();
      if (text.length < MSG_MIN || send.disabled) return;
      send.disabled = true; msg.textContent = '';
      T.api('network-message', {}, { order: token, to: g.id, message: text.slice(0, MSG_MAX) }).then(function (r) {
        var d = r.data || {};
        if (r.ok && d.ok) {
          m.body.textContent = '';
          var ok = el('p', 'msg ok', t('msgSent', { name: first })); ok.setAttribute('role', 'status');
          var row = el('div', 'actions'); var c = el('button', 'btn', t('close')); c.type = 'button'; c.id = 'msg-close';
          c.addEventListener('click', m.close);
          row.appendChild(c); m.body.appendChild(ok); m.body.appendChild(row);
          try { c.focus(); } catch (e2) {}
          return;
        }
        var code = String(d.code || '');
        msg.textContent = (DICT.nl['e_' + code] ? t('e_' + code) : '') || d.error || t('msgFail');
        send.disabled = code === 'rate_limited' || code === 'not_found';
      }).catch(function () { send.disabled = false; msg.textContent = t('errNetwork'); });
    });
    m.body.appendChild(form);
    try { ta.focus(); } catch (e) {}
  }

  // ---------- laden ----------
  function renderPage() {
    var ev = data.event || {}, brand = data.brand || {};
    window.EntreeBrand.apply(brand);
    document.documentElement.lang = lang;
    document.title = t('title') + (ev.name ? ' | ' + ev.name : '');
    var logoUrl = T.imageUrl(brand.logo_url), logo = $('logo');
    $('brandbar').hidden = !logoUrl;
    if (logoUrl) { if (logo.getAttribute('src') !== logoUrl) logo.src = logoUrl; logo.alt = ev.organizer || ''; }
    logo.onerror = function () { $('brandbar').hidden = true; };
    $('kicker').textContent = ev.name || '';
    $('title').textContent = t('title');
    var back = $('back'); back.textContent = ''; back.href = ticketUrl();
    back.appendChild(T.icon('back')); back.appendChild(el('span', null, t('back')));
    $('list-title').textContent = t('listTitle');
    $('q-label').textContent = t('search'); $('q').placeholder = t('search');
    var qi = $('q-icon'); qi.textContent = ''; qi.appendChild(T.icon('search'));
    $('foot').textContent = ev.name ? t('foot', { event: ev.name }) : '';
    renderView(); renderMe(); renderList();
    showOnly('content');
  }

  function load(quiet) {
    return T.api('network', { order: token }).then(function (r) {
      var d = r.data || {};
      if (d.lang === 'en' || d.lang === 'nl') lang = d.lang;
      if (r.status === 403 || d.code === 'network_off' || d.code === 'not_registered') {
        if (d.code === 'not_registered') state(t('notRegTitle'), t('notRegText'));
        else state(t('offTitle'), t('offText'), false, true);
        return;
      }
      if (r.status === 404) { state(t('notFoundTitle'), t('notFoundText')); return; }
      if (!r.ok || !d.me || !Array.isArray(d.guests)) {
        if (quiet && data) return;
        state(t('errorTitle'), t('errorText'), true); return;
      }
      data = d; me = d.me || {};
      guests = prepare(d.guests);
      renderPage();
    }).catch(function () { if (!(quiet && data)) state(t('errorTitle'), t('errorText'), true); });
  }

  $('q').addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderList, 70);
  });
  $('list').addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-msg]') : null;
    if (!b) return;
    var id = b.getAttribute('data-msg');
    var g = guests.filter(function (x) { return x.id === id; })[0];
    if (g) openMessage(g);
  });
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(function (entries) { if (entries[0].isIntersecting) drawMore(); }, { rootMargin: '900px 0px' });
  } else {
    window.addEventListener('scroll', function () {
      if (window.innerHeight + window.scrollY > document.documentElement.scrollHeight - 1200) drawMore();
    }, { passive: true });
  }

  if (!/^[0-9a-f]{32,80}$/.test(token)) state(t('notFoundTitle'), t('notFoundText'));
  else load();
})();
