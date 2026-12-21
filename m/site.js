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
    try { if (zakelijk) localStorage.setItem('actigate_start_kind', 'zakelijk'); else localStorage.removeItem('actigate_start_kind'); } catch (e) { /* geen opslag */ }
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
