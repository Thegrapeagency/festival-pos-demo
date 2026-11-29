// Scanner voor deurpersoneel: t/scan.html?k=<scanlink-token>
(function () {
  'use strict';
  var T = window.EntreeT;
  var $ = function (id) { return document.getElementById(id); };
  var k = new URLSearchParams(location.search).get('k') || '';
  var reader = null, camOn = false, inFlight = false;
  var lastCode = '', lastAt = 0, resetTimer = null, audio = null;
  // Zakelijk event (kind = 'registratie'): naam groot in beeld, badge printen, zoeken op naam en aanmelden aan de deur.
  var REG = false, badgeCtx = { eventName: '', brand: {}, settings: null, types: [] };
  var badgeMod = null, lastBadge = null, tab = 'scan', paused = false;
  var AUTO_KEY = 'entree-scan-autoprint';

  function showOnly(id) {
    $('loading').style.display = id === 'loading' ? 'grid' : 'none';
    $('badlink').hidden = id !== 'badlink';
    $('scanner').hidden = id !== 'scanner';
  }
  function badLink(title, text, retry) {
    // Nog geen huisstijl bekend (bijvoorbeeld bij een link die niet klopt): de standaardstijl van het platform.
    if (!document.documentElement.style.getPropertyValue('--e-primary')) window.EntreeBrand.apply({});
    if (title) $('bad-title').textContent = title;
    if (text) $('bad-text').textContent = text;
    $('bad-retry').hidden = !retry;
    stopCamera();
    showOnly('badlink');
  }

  function setInfo(d) {
    window.EntreeBrand.apply(d.brand || {});
    if (d.event) { $('event-name').textContent = d.event; document.title = 'Scanner | ' + d.event; }
    $('link-label').textContent = d.label || '';
    if (d.counts) $('count').textContent = (d.counts.checked_in || 0) + ' van ' + (d.counts.total || 0);
    if (d.kind === 'registratie') {
      badgeCtx.eventName = d.event || badgeCtx.eventName;
      if (d.brand) badgeCtx.brand = d.brand;
      if (d.badge_settings !== undefined) badgeCtx.settings = d.badge_settings;
      if (Array.isArray(d.types)) badgeCtx.types = d.types;
      if (!REG) startReg();
    }
  }

  // ---------- signalen ----------
  function beep(kind) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = audio || new AC();
      if (audio.state === 'suspended') audio.resume();
      var tones = kind === 'ok' ? [[880, 0, .12]] : kind === 'used' ? [[440, 0, .12], [440, .18, .12]] : [[220, 0, .35]];
      tones.forEach(function (tn) {
        var o = audio.createOscillator(), g = audio.createGain();
        o.type = kind === 'ok' ? 'sine' : 'square';
        o.frequency.value = tn[0];
        g.gain.setValueAtTime(.0001, audio.currentTime + tn[1]);
        g.gain.exponentialRampToValueAtTime(.25, audio.currentTime + tn[1] + .01);
        g.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + tn[1] + tn[2]);
        o.connect(g); g.connect(audio.destination);
        o.start(audio.currentTime + tn[1]); o.stop(audio.currentTime + tn[1] + tn[2] + .02);
      });
    } catch (e) {}
  }
  // iOS laat pas geluid toe na een tik: bij de eerste tik de audio klaarzetten.
  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audio = audio || new AC();
      if (audio.state === 'suspended') audio.resume();
    } catch (e) {}
  }
  function buzz(kind) {
    try { if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? [90] : kind === 'used' ? [90, 70, 90] : [300]); } catch (e) {}
  }

  // ---------- resultaat ----------
  function showResult(kind, title, main, sub, isTest) {
    var r = $('result');
    r.className = 'result ' + kind;
    $('r-title').textContent = title;
    $('r-main').textContent = main || '';
    $('r-sub').textContent = sub || '';
    $('r-test').hidden = !isTest;
    void r.offsetWidth; r.classList.add('pop');
    clearTimeout(resetTimer);
    if (kind !== 'idle' && kind !== 'busy') {
      beep(kind); buzz(kind);
      // Na een geldige scan snel klaar voor de volgende; een weigering blijft langer staan.
      resetTimer = setTimeout(function () {
        r.className = 'result idle';
        $('r-title').textContent = 'Klaar om te scannen';
        $('r-main').textContent = ''; $('r-sub').textContent = ''; $('r-test').hidden = true;
      }, kind === 'ok' ? 4000 : 9000);
    }
  }
  function usedText(iso) {
    if (!iso) return '';
    var today = T.day(new Date().toISOString(), 'nl'), tm = T.time(iso, 'nl');
    if (!tm) return '';
    return T.day(iso, 'nl') === today ? 'om ' + tm : 'op ' + T.shortMoment(iso, 'nl');
  }
  function join(a, b) { return [a, b].filter(Boolean).join(' · '); }

  function handle(raw, manual) {
    var code = String(raw || '').trim();
    if (!code || inFlight) return Promise.resolve('');
    if (tab !== 'scan' && !manual) return Promise.resolve(''); // de camera staat op pauze buiten het tabblad Scannen
    var now = Date.now();
    // Dezelfde code binnen 3 seconden: de camera ziet het ticket nog, niet opnieuw scannen.
    if (code.toUpperCase() === lastCode && now - lastAt < 3000) return Promise.resolve('');
    lastCode = code.toUpperCase(); lastAt = now;
    inFlight = true;
    $('result').classList.add('busy');
    var outcome = '';
    return T.api('scan', {}, { k: k, code: code }).then(function (res) {
      var d = res.data || {};
      lastAt = Date.now();
      outcome = String(d.result || '');
      if (d.result === 'bad_link') { badLink(); return; }
      if (res.status === 429 || d.result === 'rate_limited') { showResult('bad', 'Even wachten', 'Te veel scans achter elkaar', 'Probeer het over een minuut opnieuw.'); return; }
      if (!res.ok) { showResult('bad', 'Storing', 'Scannen lukte niet', 'Probeer het opnieuw.'); lastCode = ''; return; }
      setInfo(d);
      var b = REG && d.badge && typeof d.badge === 'object' ? d.badge : null;
      if (b && d.result === 'ok') { showResult('ok', 'Ingecheckt', b.name || d.holder, join(b.job_title, b.company) || b.type, d.is_test); setBadge(b, !d.is_test); }
      else if (b && d.result === 'already_used') { showResult('used', 'Al ingecheckt', b.name || d.holder, usedText(d.used_at) ? 'Eerder binnen ' + usedText(d.used_at) : join(b.job_title, b.company), d.is_test); setBadge(b, false); }
      else if (d.result === 'ok') showResult('ok', 'Geldig', d.type || 'Ticket', join(d.valid_label, d.holder), d.is_test);
      else if (d.result === 'already_used') showResult('used', 'Al gescand', join(d.type, d.holder), usedText(d.used_at) ? 'Eerder binnen ' + usedText(d.used_at) : 'Dit ticket is al gebruikt', d.is_test);
      else if (d.result === 'void') showResult('bad', 'Ongeldig', join(d.type, d.holder), 'Dit ticket is ingetrokken of terugbetaald', d.is_test);
      else showResult('bad', 'Onbekend', 'Deze code hoort niet bij dit event', code.slice(0, 24));
      if (manual) { $('code').value = ''; }
    }).catch(function () {
      lastCode = '';
      showResult('bad', 'Geen verbinding', 'De scan is niet verwerkt', 'Controleer het internet en scan opnieuw.');
    }).then(function () { inFlight = false; $('result').classList.remove('busy'); return outcome; });
  }

  // ---------- zakelijk event: badge, zoeken op naam, nieuwe gast ----------
  function autoPrint() { try { return localStorage.getItem(AUTO_KEY) === '1'; } catch (e) { return false; } }
  function loadBadges() {
    if (!badgeMod) badgeMod = import('./badge.js').catch(function (e) { badgeMod = null; throw e; });
    return badgeMod;
  }
  function setBadge(b, fresh) {
    lastBadge = { name: b.name, company: b.company, job_title: b.job_title, type: b.type, code: b.code };
    $('bb-name').textContent = b.name || '';
    $('bb-sub').textContent = join(b.job_title, b.company) || b.type || '';
    $('badgebar').hidden = false;
    $('print-msg').textContent = '';
    if (fresh && autoPrint()) printBadge();
  }
  function printBadge() {
    if (!lastBadge) return;
    var btn = $('bb-print');
    if (btn.disabled) return;
    btn.disabled = true; $('print-msg').textContent = '';
    loadBadges().then(function (m) { return m.printBadges([lastBadge], badgeCtx); }).catch(function () {
      $('print-msg').textContent = 'De badge printen lukte niet. Controleer de verbinding en probeer het opnieuw.';
    }).then(function () { btn.disabled = false; });
  }

  function setTab(name, focus) {
    tab = name;
    ['scan', 'search', 'new'].forEach(function (n) {
      var on = n === name, b = $('tab-' + n);
      $('panel-' + n).hidden = !on;
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    // De camera hoeft niet mee te kijken terwijl je zoekt of iemand aanmeldt.
    try {
      if (reader && camOn && name !== 'scan' && !paused) { reader.pause(true); paused = true; }
      else if (reader && camOn && name === 'scan' && paused) { reader.resume(); paused = false; }
    } catch (e) { paused = false; }
    if (name === 'search') { try { $('sq').focus(); } catch (e2) {} }
    if (name === 'new') { try { $('n-name').focus(); } catch (e3) {} }
  }

  function startReg() {
    REG = true;
    document.documentElement.classList.add('reg');
    var tabs = $('tabs');
    tabs.hidden = false; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', 'Manier van inchecken');
    ['scan', 'search', 'new'].forEach(function (n) {
      var b = $('tab-' + n), p = $('panel-' + n);
      b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'panel-' + n);
      p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-labelledby', 'tab-' + n);
    });
    setTab('scan');
    $('autoprint-wrap').hidden = false;
    $('autoprint').checked = autoPrint();
    $('cam-msg').textContent = 'Tik om de camera te starten en richt hem op de QR-code van de gast.';
    loadBadges().catch(function () {}); // alvast laden, zodat de eerste badge meteen print
  }

  $('tabs').addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-tab]') : null;
    if (b) setTab(b.getAttribute('data-tab'));
  });
  $('tabs').addEventListener('keydown', function (e) {
    var order = ['scan', 'search', 'new'], i = order.indexOf(tab);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setTab(order[(i + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length], true);
    }
  });
  $('bb-print').addEventListener('click', printBadge);
  $('autoprint').addEventListener('change', function () {
    try { if ($('autoprint').checked) localStorage.setItem(AUTO_KEY, '1'); else localStorage.removeItem(AUTO_KEY); } catch (e) {}
  });

  // Zoeken tijdens het typen, met een korte vertraging. Alleen het antwoord op de laatste vraag telt.
  var searchTimer = null, searchSeq = 0;
  function searchHint(text) { $('s-hint').textContent = text; }
  function renderGuests(list) {
    var box = $('s-results'); box.textContent = '';
    list.forEach(function (g) {
      if (!g || !g.code) return;
      var used = g.status === 'used';
      var b = T.el('button', 's-guest' + (used ? ' used' : '')); b.type = 'button';
      var who = T.el('span', 's-who');
      who.appendChild(T.el('strong', null, g.name || ''));
      var sub = join(g.job_title, g.company);
      if (sub) who.appendChild(T.el('span', null, sub));
      b.appendChild(who);
      var side = T.el('span', 's-side');
      if (g.type) side.appendChild(T.el('span', 's-type', g.type));
      var mark = T.el('span', 'badge ' + (used ? 'warn' : 'ok'), used ? 'Al binnen' : 'Inchecken');
      side.appendChild(mark);
      b.appendChild(side);
      b.addEventListener('click', function () {
        if (inFlight) return;
        lastAt = 0; unlockAudio();
        handle(g.code, true).then(function (res) {
          if (res === 'ok' || res === 'already_used') { g.status = 'used'; b.classList.add('used'); mark.className = 'badge warn'; mark.textContent = 'Al binnen'; }
          try { window.scrollTo(0, 0); $('sq').select(); } catch (e) {}
        });
      });
      box.appendChild(b);
    });
  }
  function runSearch() {
    var q = $('sq').value.trim(), seq = ++searchSeq;
    if (q.length < 2) { $('s-results').textContent = ''; searchHint('Typ minstens 2 letters. Tik op een gast om in te checken.'); return; }
    T.api('scan-search', {}, { k: k, q: q.slice(0, 80) }).then(function (res) {
      if (seq !== searchSeq) return;
      var d = res.data || {};
      if (d.result === 'bad_link') { badLink(); return; }
      if (!res.ok || !Array.isArray(d.guests)) { $('s-results').textContent = ''; searchHint(d.error || 'Zoeken lukte niet. Probeer het opnieuw.'); return; }
      renderGuests(d.guests);
      searchHint(!d.guests.length ? 'Niemand gevonden. Kijk de spelling na, of meld de gast aan bij Nieuwe gast.'
        : d.guests.length >= 25 ? 'De eerste 25 gasten. Typ verder om preciezer te zoeken.'
        : d.guests.length === 1 ? '1 gast gevonden.' : d.guests.length + ' gasten gevonden.');
    }).catch(function () {
      if (seq === searchSeq) searchHint('Geen verbinding. Controleer het internet en probeer het opnieuw.');
    });
  }
  $('sq').addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 250); });

  // Aanmelden aan de deur: de gast is meteen ingecheckt.
  $('new-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('n-submit');
    if (btn.disabled) return;
    var name = $('n-name').value.trim(), email = $('n-email').value.trim();
    var bad = function (id, text) {
      $(id + '-err').textContent = text || '';
      if (text) $(id).setAttribute('aria-invalid', 'true'); else $(id).removeAttribute('aria-invalid');
      return !!text;
    };
    $('n-msg').textContent = '';
    var e1 = bad('n-name', name.length < 2 ? 'Vul de naam van de gast in.' : '');
    var e2 = bad('n-email', email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) ? 'Dit e-mailadres klopt niet. Laat het leeg of verbeter het.' : '');
    if (e1) { $('n-name').focus(); return; }
    if (e2) { $('n-email').focus(); return; }
    var body = { k: k, name: name, company: $('n-company').value.trim(), job_title: $('n-job').value.trim() };
    if (email) body.email = email;
    btn.disabled = true; unlockAudio();
    T.api('scan-register', {}, body).then(function (res) {
      var d = res.data || {};
      btn.disabled = false;
      if (d.result === 'bad_link') { badLink(); return; }
      if (!res.ok || !d.ok || !d.badge) {
        if (d.code === 'bad_name') { bad('n-name', 'Vul de naam van de gast in.'); $('n-name').focus(); return; }
        $('n-msg').textContent = d.code === 'no_credits' ? 'Het tegoed van de organisator is op. Nieuwe gasten aanmelden kan nu niet.'
          : d.code === 'not_registration' ? 'Bij dit event kun je geen gasten aanmelden aan de deur.'
          : (d.error || 'Aanmelden lukte niet. Probeer het opnieuw.');
        return;
      }
      if (d.counts) setInfo({ brand: badgeCtx.brand, counts: d.counts, label: $('link-label').textContent });
      showResult('ok', 'Aangemeld en binnen', d.badge.name || name, join(d.badge.job_title, d.badge.company) || d.badge.type);
      setBadge(d.badge, true);
      $('new-form').reset();
      try { window.scrollTo(0, 0); } catch (e3) {}
    }).catch(function () {
      btn.disabled = false;
      $('n-msg').textContent = 'Geen verbinding. De gast is niet aangemeld. Controleer het internet en probeer het opnieuw.';
    });
  });
  $('new-form').addEventListener('input', function (e) {
    var n = e.target;
    if (n && n.getAttribute && n.getAttribute('aria-invalid')) { n.removeAttribute('aria-invalid'); var er = $(n.id + '-err'); if (er) er.textContent = ''; }
  });

  // ---------- camera ----------
  function camMessage(text) { $('cam-msg').textContent = text; }
  function startCamera() {
    if (camOn) return;
    unlockAudio();
    if (typeof window.Html5Qrcode !== 'function') { camMessage('De camera werkt niet in deze browser. Typ de code hieronder.'); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      camMessage('Deze browser geeft geen toegang tot de camera. Open de scanlink in Safari of Chrome, of typ de code hieronder.');
      return;
    }
    var btn = $('start'); btn.disabled = true;
    camMessage('Camera starten');
    try { reader = reader || new window.Html5Qrcode('reader'); } catch (e) { btn.disabled = false; camMessage('De camera starten lukte niet. Typ de code hieronder.'); return; }
    reader.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: function (w, h) { var s = Math.floor(Math.min(w, h) * 0.72); return { width: s, height: s }; } },
      function (text) { handle(text, false); },
      function () {}
    ).then(function () {
      camOn = true; paused = false; btn.disabled = false;
      $('camstart').hidden = true; $('stop').hidden = false;
      wake();
    }).catch(function (err) {
      btn.disabled = false; camOn = false;
      var s = String((err && (err.name || err.message)) || err || '');
      if (/NotAllowed|Permission|denied/i.test(s)) {
        camMessage('Je hebt de camera geweigerd. Sta de camera toe in de instellingen van je browser (het slotje in de adresbalk) en tik opnieuw op Start scannen. Je kunt ook de code typen.');
      } else if (/NotFound|Overconstrained|DevicesNotFound/i.test(s)) {
        camMessage('Er is geen camera gevonden op dit apparaat. Typ de code hieronder.');
      } else {
        camMessage('De camera starten lukte niet. Sluit andere apps die de camera gebruiken en probeer het opnieuw, of typ de code hieronder.');
      }
    });
  }
  function stopCamera() {
    if (!reader || !camOn) return;
    camOn = false; paused = false;
    reader.stop().catch(function () {}).then(function () {
      try { reader.clear(); } catch (e) {}
      $('camstart').hidden = false; $('stop').hidden = true;
      camMessage('Tik om de camera te starten en richt hem op de QR-code van het ticket.');
    });
  }
  var lock = null;
  function wake() {
    try {
      if ('wakeLock' in navigator && camOn) navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () {});
    } catch (e) {}
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') { wake(); refresh(); }
  });

  $('start').addEventListener('click', startCamera);
  $('stop').addEventListener('click', stopCamera);
  $('manual').addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('code').value.trim();
    if (!v) { $('code').focus(); return; }
    lastAt = 0; // handmatig controleren mag altijd direct
    unlockAudio();
    handle(v, true);
  });
  $('bad-retry').addEventListener('click', function () { showOnly('loading'); init(); });

  // ---------- starten en tellers bijhouden ----------
  function refresh() {
    if ($('scanner').hidden || inFlight) return;
    T.api('scan', {}, { k: k, code: '' }).then(function (res) {
      var d = res.data || {};
      if (d.result === 'bad_link') badLink();
      else if (res.ok) setInfo(d);
    }).catch(function () {});
  }
  function init() {
    if (!/^[0-9a-f]{32,80}$/.test(k)) { badLink(); return; }
    T.api('scan', {}, { k: k, code: '' }).then(function (res) {
      var d = res.data || {};
      if (d.result === 'bad_link' || res.status === 403) { badLink(); return; }
      if (!res.ok) { badLink('De scanner laden lukte niet', 'Probeer het over een minuut opnieuw.', true); return; }
      setInfo(d);
      showOnly('scanner');
    }).catch(function () {
      badLink('Geen verbinding', 'Controleer het internet en probeer het opnieuw.', true);
    });
  }
  setInterval(refresh, 20000);
  init();
})();
