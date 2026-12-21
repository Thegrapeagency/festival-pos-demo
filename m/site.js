// Marketingpagina's van Actigate: de klikbare demo, het invoerveld dat meegaat naar het dashboard
// en de embed-code met het echte adres. Geen afhankelijkheden.
(function () {
  'use strict';

  // ----- klikbare demo: een opdracht in de chat verandert de shop -----
  var demo = document.querySelector('[data-demo]');
  if (demo) {
    var script = [
      { me: 'Zomerfeest op 26 juni in het Stadspark. Tickets € 25, early bird € 19,50 tot 1 mei.', bot: 'Je shop staat klaar als concept: Zomerfeest, za 26 juni, Stadspark. Regulier € 25,00 en early bird € 19,50 tot 1 mei.' },
      { me: 'Maak hem donkergroen.', bot: 'Gedaan. De kop en de knoppen van je shop zijn nu donkergroen.' },
      { me: 'Voeg code VROEG10 toe voor 10% korting.', bot: 'Code VROEG10 staat erin: 10% korting op alle tickets. Zeg het als je een maximum of einddatum wilt.' },
      { me: 'Laat de early birds twee weken langer lopen.', bot: 'De early bird loopt nu tot 15 mei. Regulier begint op 16 mei.' }
    ];
    var q = function (s) { return demo.querySelector(s); };
    var msgs = q('[data-demo-berichten]'), chips = q('[data-demo-opdrachten]');
    var bubble = function (text, me) {
      var p = document.createElement('p');
      p.className = 'bel ' + (me ? 'bel-ik' : 'bel-bot');
      p.textContent = text;
      return p;
    };
    var buttons = [];
    var render = function (step) {
      msgs.textContent = '';
      for (var i = 0; i <= step; i++) { msgs.appendChild(bubble(script[i].me, true)); msgs.appendChild(bubble(script[i].bot, false)); }
      buttons.forEach(function (el, i) { el.setAttribute('aria-pressed', i <= step ? 'true' : 'false'); });
      demo.style.setProperty('--brand', step >= 1 ? '#1F4D3A' : '#2E3A44');
      q('[data-demo-early]').textContent = step >= 3 ? 'Tot 15 mei' : 'Tot 1 mei';
      q('[data-demo-regulier]').textContent = step >= 3 ? 'Vanaf 16 mei' : 'Vanaf 2 mei';
      q('[data-demo-code]').hidden = step < 2;
      q('[data-demo-totaal]').textContent = step >= 2 ? '€ 37,10' : '€ 41,00';
    };
    // De opdrachten staan als knoppen in de HTML (ook zonder JavaScript leesbaar); hier krijgen ze hun werking.
    buttons = Array.prototype.slice.call(chips.querySelectorAll('button'));
    buttons.forEach(function (el, i) { el.addEventListener('click', function () { render(i); }); });
    var reset = q('[data-demo-reset]');
    if (reset) reset.addEventListener('click', function () { render(0); });
    render(0);
  }

  // ----- embed-code met het adres van deze site -----
  var code = document.querySelector('[data-embed-code]');
  if (code) {
    var base = /actigate\.nl$/.test(location.hostname) || location.hostname === 'localhost' ? location.origin : 'https://actigate.nl';
    code.textContent = '<div data-entree-shop="' + (code.getAttribute('data-embed-code') || 'jouw-event') + '"></div>\n<script async src="' + base + '/embed.js"></' + 'script>';
  }

  // ----- wie hier een account maakt, komt voor tickets (of voor een zakelijk event) -----
  var setKind = function (zakelijk) {
    try { if (zakelijk) localStorage.setItem('actigate_start_kind', 'registratie'); else localStorage.removeItem('actigate_start_kind'); } catch (e) { /* geen opslag */ }
  };
  Array.prototype.forEach.call(document.querySelectorAll('a[href*="#/signup"]'), function (a) {
    a.addEventListener('click', function () { setKind(/soort=zakelijk/.test(a.getAttribute('href'))); });
  });

  // ----- wat de bezoeker typt, gaat mee naar de assistent in het dashboard -----
  var form = document.querySelector('[data-start-form]');
  if (form) {
    var input = form.querySelector('textarea');
    var go = function () {
      var v = input.value.trim().slice(0, 800);
      try { if (v) localStorage.setItem('actigate_start_prompt', v); else localStorage.removeItem('actigate_start_prompt'); } catch (e) { /* geen opslag */ }
      setKind(false);
      location.href = '/dashboard/#/signup';
    };
    form.addEventListener('submit', function (e) { e.preventDefault(); go(); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go(); } });
  }

  // ----- het menu op een klein scherm sluit bij een klik erbuiten of op Escape -----
  var menu = document.querySelector('.menu');
  if (menu) {
    document.addEventListener('click', function (e) { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
  }
})();

/* ---------- zakelijk: rekenhulp ---------- */
// Pagina /zakelijk/: wat kost gastenregistratie bij N aanmeldingen, en het badge-voorbeeld.
// Aangestuurd met data-attributen: data-rekenhulp (met data-reken-aantal, data-reken-schuif, data-reken-totaal,
// data-reken-onder, data-reken-regels, data-reken-noot), data-reken-bundel en data-badge-demo.
(function () {
  'use strict';

  // Bedragen in centen, exclusief btw. De eerste 25 aanmeldingen per organisatie zijn gratis.
  var GRATIS = 25;
  var BUNDELS = [
    { n: 25, cent: 2375 },
    { n: 100, cent: 8900 },
    { n: 500, cent: 39500 },
    { n: 2000, cent: 119000 }
  ];
  var MAX = 20000;

  // Goedkoopste combinatie van bundels voor minstens `gasten` aanmeldingen.
  // Elke bundel is een veelvoud van 25, dus rekenen we in blokken van 25.
  function bereken(gasten) {
    var betaald = Math.max(0, gasten - GRATIS);
    var nodig = Math.ceil(betaald / 25);
    var top = nodig + 80; // verder dan één grootste bundel erboven wordt het nooit goedkoper
    var kost = [0], keuze = [-1], u, i;
    for (u = 1; u <= top; u++) {
      kost[u] = Infinity; keuze[u] = -1;
      for (i = 0; i < BUNDELS.length; i++) {
        var v = u - BUNDELS[i].n / 25;
        if (v >= 0 && kost[v] + BUNDELS[i].cent < kost[u]) { kost[u] = kost[v] + BUNDELS[i].cent; keuze[u] = i; }
      }
    }
    var best = nodig;
    for (u = nodig; u <= top; u++) if (kost[u] < kost[best] || (kost[u] === kost[best] && u > best)) best = u;
    var aantal = BUNDELS.map(function () { return 0; });
    for (u = best; u > 0; u -= BUNDELS[keuze[u]].n / 25) aantal[keuze[u]]++;
    return { gasten: gasten, betaald: betaald, tegoed: best * 25, over: best * 25 - betaald, cent: kost[best], aantal: aantal };
  }
  window.ActigateRekenhulp = { bereken: bereken };

  function getal(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function euro(cent) {
    var c = Math.round(cent);
    return '€ ' + getal(Math.floor(c / 100)) + ',' + ('0' + (c % 100)).slice(-2);
  }

  var hulp = document.querySelector('[data-rekenhulp]');
  if (hulp) {
    var veld = hulp.querySelector('[data-reken-aantal]'), schuif = hulp.querySelector('[data-reken-schuif]');
    var totaal = hulp.querySelector('[data-reken-totaal]'), onder = hulp.querySelector('[data-reken-onder]');
    var regels = hulp.querySelector('[data-reken-regels]'), noot = hulp.querySelector('[data-reken-noot]');
    var vakken = document.querySelectorAll('[data-reken-bundel]');
    if (veld && schuif && totaal && onder && regels && noot) {
      var regel = function (links, rechts, dik) {
        var rij = document.createElement('div'), a = document.createElement('span'), b = document.createElement('span');
        rij.className = 'rij' + (dik ? ' totaal' : '');
        a.textContent = links; b.textContent = rechts;
        rij.appendChild(a); rij.appendChild(b);
        return rij;
      };
      var toon = function (gasten) {
        var r = bereken(gasten);
        totaal.textContent = euro(r.cent);
        onder.textContent = r.cent ? 'Exclusief btw, voor ' + getal(gasten) + (gasten === 1 ? ' aanmelding' : ' aanmeldingen') : 'De eerste 25 aanmeldingen zijn gratis';

        regels.textContent = '';
        regels.appendChild(regel('Gratis aanmeldingen', getal(Math.min(gasten, GRATIS))));
        regels.appendChild(regel('Aanmeldingen met tegoed', getal(r.betaald)));
        BUNDELS.forEach(function (b, i) {
          if (r.aantal[i]) regels.appendChild(regel(r.aantal[i] + ' × bundel van ' + getal(b.n), euro(r.aantal[i] * b.cent)));
        });
        if (r.cent) regels.appendChild(regel('Gemiddeld per aanmelding', euro(r.cent / gasten), true));

        if (!r.cent) noot.textContent = gasten < GRATIS ? 'Je hebt geen tegoed nodig. Er blijven ' + (GRATIS - gasten) + ' gratis aanmeldingen over.' : 'Je hebt geen tegoed nodig.';
        else if (r.over) noot.textContent = 'Je koopt tegoed voor ' + getal(r.tegoed) + ' aanmeldingen. Er blijft tegoed over voor ' + getal(r.over) + (r.over === 1 ? ' aanmelding' : ' aanmeldingen') + '. Dat verloopt niet.';
        else noot.textContent = 'Je koopt tegoed voor ' + getal(r.tegoed) + ' aanmeldingen. Dat komt precies uit.';

        Array.prototype.forEach.call(vakken, function (li, i) {
          li.classList.toggle('is-nodig', !!r.aantal[i]);
          var x = li.querySelector('[data-reken-x]');
          if (x) x.textContent = r.aantal[i] ? r.aantal[i] + ' × nodig' : '';
        });
      };
      var lees = function (v) {
        var n = parseInt(v, 10);
        if (!isFinite(n) || n < 0) n = 0;
        return Math.min(n, MAX);
      };
      veld.addEventListener('input', function () {
        var n = lees(veld.value);
        schuif.value = Math.min(n, Number(schuif.max));
        toon(n);
      });
      veld.addEventListener('blur', function () { veld.value = lees(veld.value); });
      schuif.addEventListener('input', function () {
        veld.value = schuif.value;
        toon(lees(schuif.value));
      });
      toon(lees(veld.value));
    }
  }

  // ----- badge-voorbeeld: formaat en registratietype kiezen -----
  var demo = document.querySelector('[data-badge-demo]');
  if (demo) {
    var badge = demo.querySelector('[data-badge]'), balk = demo.querySelector('[data-badge-type]'), maat = demo.querySelector('[data-badge-maat]');
    var groep = function (attr, kies) {
      var knoppen = Array.prototype.slice.call(demo.querySelectorAll('[' + attr + ']'));
      knoppen.forEach(function (k) {
        k.addEventListener('click', function () {
          knoppen.forEach(function (x) { x.setAttribute('aria-pressed', x === k ? 'true' : 'false'); });
          kies(k);
        });
      });
    };
    if (badge) {
      groep('data-badge-formaat', function (k) {
        badge.setAttribute('data-formaat', k.getAttribute('data-badge-formaat'));
        if (maat) maat.textContent = k.getAttribute('data-maat') || '';
      });
      groep('data-badge-kleur', function (k) {
        badge.style.setProperty('--zk-accent', k.getAttribute('data-badge-kleur'));
        if (balk) balk.textContent = k.textContent;
      });
    }
  }
})();
