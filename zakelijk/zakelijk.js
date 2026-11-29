// Pagina voor zakelijke events: naam en woordmerk invullen, de keuze voor een
// zakelijk event meegeven aan het dashboard, en de rekenhulp bij de prijs.
(function () {
  'use strict';
  var P = window.EntreePlatform;
  if (P) {
    P.fill(document);
    P.title('zakelijk · gastregistratie, badges en inchecken');
    var logo = document.querySelector('.top-logo');
    if (logo) logo.setAttribute('aria-label', P.name + ', naar de startpagina');
  }

  // Wie hier een account maakt, organiseert een zakelijk event. Het dashboard leest deze sleutel na het aanmelden.
  Array.prototype.forEach.call(document.querySelectorAll('[data-zakelijk]'), function (a) {
    a.addEventListener('click', function () {
      try { localStorage.setItem('actigate_start_kind', 'registratie'); } catch (e) { /* geen opslag */ }
    });
  });

  // ---------- rekenhulp ----------
  // Bedragen in centen, exclusief btw. De eerste 25 aanmeldingen zijn gratis.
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

  function getal(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function euro(cent) {
    var c = Math.round(cent);
    return '€ ' + getal(Math.floor(c / 100)) + ',' + ('0' + (c % 100)).slice(-2);
  }

  var veld = document.getElementById('calc-n'), schuif = document.getElementById('calc-range');
  var uit = document.getElementById('calc-out');
  if (!veld || !schuif || !uit) return;
  var totaal = uit.querySelector('[data-totaal]'), regels = uit.querySelector('[data-regels]'), noot = uit.querySelector('[data-noot]');
  var vakken = document.querySelectorAll('[data-bundel]');

  function regel(links, rechts) {
    var li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
    a.textContent = links; b.textContent = rechts;
    li.appendChild(a); li.appendChild(b);
    return li;
  }

  function toon(gasten) {
    var r = bereken(gasten);
    totaal.textContent = '';
    totaal.appendChild(document.createTextNode(euro(r.cent)));
    var klein = document.createElement('small');
    klein.textContent = r.cent ? 'Exclusief btw, voor ' + getal(gasten) + ' aanmeldingen' : 'De eerste 25 aanmeldingen zijn gratis';
    totaal.appendChild(klein);

    regels.textContent = '';
    regels.appendChild(regel('Gratis aanmeldingen', getal(Math.min(gasten, GRATIS))));
    regels.appendChild(regel('Aanmeldingen met tegoed', getal(r.betaald)));
    BUNDELS.forEach(function (b, i) {
      if (r.aantal[i]) regels.appendChild(regel(r.aantal[i] + ' × bundel van ' + getal(b.n), euro(r.aantal[i] * b.cent)));
    });
    if (r.cent) regels.appendChild(regel('Gemiddeld per aanmelding', euro(r.cent / gasten)));

    if (!r.cent) noot.textContent = gasten < GRATIS ? 'Je hebt geen tegoed nodig. Er blijven ' + (GRATIS - gasten) + ' gratis aanmeldingen over.' : 'Je hebt geen tegoed nodig.';
    else if (r.over) noot.textContent = 'Je koopt tegoed voor ' + getal(r.tegoed) + ' aanmeldingen. Er blijft tegoed over voor ' + getal(r.over) + ' aanmeldingen.';
    else noot.textContent = 'Je koopt tegoed voor ' + getal(r.tegoed) + ' aanmeldingen. Dat komt precies uit.';

    Array.prototype.forEach.call(vakken, function (li, i) {
      li.classList.toggle('is-used', !!r.aantal[i]);
      var x = li.querySelector('.pack-x');
      if (x) x.textContent = r.aantal[i] ? r.aantal[i] + ' × nodig' : '';
    });
  }

  function lees(v) {
    var n = parseInt(v, 10);
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(n, MAX);
  }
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

  window.ActigateRekenhulp = { bereken: bereken };
})();
