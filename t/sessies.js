// Programma van een zakelijk event: de keuzelijst met sessies. Gedeeld door de aanmeldpagina
// (shop.js) en de aanmelding van de gast (ticket.js). Verwacht window.EntreeT uit common.js.
//
//   EntreeSessies.picker({ sessions, selected, keep, lang, prefix, onChange })
//     sessions  [{ id, title, description, speaker, location, round, starts_at, ends_at, left, full }]
//     selected  [id, ...] wat nu gekozen is
//     keep      [id, ...] keuzes die de gast al heeft: die blijven kiesbaar, ook als de sessie vol is
//     geeft { node, value(), set(sessions), error(text), focus() }
//   EntreeSessies.sorted(sessions)        op begintijd, daarna de volgorde van de server
//   EntreeSessies.timeRange(sessie, lang) "10:00 tot 10:45"
//
// Sessies met dezelfde ronde sluiten elkaar uit (keuzerondjes, met "Geen van deze");
// sessies zonder ronde zijn losse vinkjes.
(function () {
  'use strict';
  var T = window.EntreeT, el = T.el;
  var LONG = 150;   // langer dan dit: de omschrijving klapt in
  var FEW = 10;     // zoveel plekken of minder: het aantal staat erbij

  var DICT = {
    nl: { none: 'Geen van deze', full: 'Vol', left: 'Nog {n} plekken', left1: 'Nog 1 plek', to: ' tot ', more: 'Meer lezen', less: 'Minder',
      moreAbout: 'Meer lezen over {title}', pickOne: 'Kies er hoogstens één', empty: 'Er staan geen sessies in het programma.' },
    en: { none: 'None of these', full: 'Full', left: '{n} places left', left1: '1 place left', to: ' to ', more: 'Read more', less: 'Less',
      moreAbout: 'Read more about {title}', pickOne: 'Choose one at most', empty: 'There are no sessions in the programme.' }
  };
  function tr(lang, key, vars) {
    var s = (DICT[lang] || DICT.nl)[key] || DICT.nl[key] || key;
    Object.keys(vars || {}).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  }
  function key(id) { return String(id); }
  function stamp(iso) { var d = new Date(iso); return iso && !isNaN(d) ? d.getTime() : Infinity; }

  function sorted(sessions) {
    return (Array.isArray(sessions) ? sessions : [])
      .filter(function (s) { return s && s.id != null && s.title; })
      .map(function (s, i) { return { s: s, i: i, at: stamp(s.starts_at) }; })
      .sort(function (a, b) { return a.at === b.at ? a.i - b.i : a.at < b.at ? -1 : 1; })
      .map(function (x) { return x.s; });
  }
  function timeRange(s, lang) {
    var a = T.time(s.starts_at, lang), b = T.time(s.ends_at, lang);
    return a && b ? a + tr(lang, 'to') + b : a;
  }
  // Rondes en losse sessies, op het moment dat de eerste sessie van de groep begint.
  function groups(list) {
    var out = [], byRound = {};
    list.forEach(function (s) {
      var round = typeof s.round === 'string' ? s.round.trim() : '';
      if (!round) {
        var last = out[out.length - 1];
        if (last && !last.round) last.items.push(s); else out.push({ round: '', items: [s] });
        return;
      }
      if (!byRound[round]) { byRound[round] = { round: round, items: [] }; out.push(byRound[round]); }
      byRound[round].items.push(s);
    });
    return out;
  }

  var seq = 0;
  function picker(opts) {
    opts = opts || {};
    var lang = opts.lang === 'en' ? 'en' : 'nl';
    var prefix = (opts.prefix || 'sess') + '-' + (++seq);
    var keep = {}; (opts.keep || []).forEach(function (id) { keep[key(id)] = true; });
    var chosen = {}; (opts.selected || []).forEach(function (id) { chosen[key(id)] = true; });
    var open = {};      // uitgeklapte omschrijvingen
    var list = [];
    var root = el('div', 'sess');
    var body = el('div', 'sess-groups');
    var err = el('div', 'fielderr sess-err'); err.id = prefix + '-err'; err.setAttribute('role', 'alert');
    root.appendChild(body); root.appendChild(err);

    function canPick(s) { return !s.full || keep[key(s.id)] === true; }
    function changed() { err.textContent = ''; sync(); if (opts.onChange) opts.onChange(value()); }
    function sync() {
      Array.prototype.forEach.call(body.querySelectorAll('.sess-opt'), function (row) {
        var input = row.querySelector('input');
        row.classList.toggle('on', !!input && input.checked && !row.classList.contains('none'));
      });
    }

    function option(s, type, name, n) {
      var id = prefix + '-' + n, can = canPick(s), k = key(s.id);
      var row = el('div', 'sess-opt' + (can ? '' : ' off'));
      var input = el('input'); input.type = type; input.id = id; input.name = name; input.value = k;
      input.disabled = !can; input.checked = can && chosen[k] === true;
      input.addEventListener('change', function () {
        if (type === 'radio') list.forEach(function (o) { if ((o.round || '') === (s.round || '')) delete chosen[key(o.id)]; });
        if (input.checked) chosen[k] = true; else delete chosen[k];
        changed();
      });
      row.appendChild(input);

      var box = el('div', 'sess-body');
      var lab = el('label', 'sess-head'); lab.htmlFor = id;
      lab.appendChild(el('span', 'sess-title', String(s.title)));
      var meta = el('span', 'sess-meta');
      var add = function (iconName, text) {
        if (!text) return;
        var m = el('span'); m.appendChild(T.icon(iconName)); m.appendChild(el('span', null, String(text))); meta.appendChild(m);
      };
      add('clock', timeRange(s, lang)); add('pin', s.location); add('people', s.speaker);
      if (meta.children.length) lab.appendChild(meta);
      var badge = null;
      if (s.full) badge = el('span', 'badge bad', tr(lang, 'full'));
      else if (typeof s.left === 'number' && s.left <= FEW) badge = el('span', 'badge warn', s.left === 1 ? tr(lang, 'left1') : tr(lang, 'left', { n: s.left }));
      if (badge) { var bw = el('span', 'sess-badges'); bw.appendChild(badge); lab.appendChild(bw); }
      box.appendChild(lab);

      var text = typeof s.description === 'string' ? s.description.trim() : '';
      if (text) {
        var p = el('p', 'sess-desc', text); p.id = id + '-desc';
        input.setAttribute('aria-describedby', p.id);
        box.appendChild(p);
        if (text.length > LONG || text.split('\n').length > 3) {
          var more = el('button', 'linkbtn sess-more'); more.type = 'button';
          more.setAttribute('aria-controls', p.id);
          var paint = function () {
            p.classList.toggle('clamp', !open[k]);
            more.textContent = tr(lang, open[k] ? 'less' : 'more');
            more.setAttribute('aria-expanded', open[k] ? 'true' : 'false');
            more.setAttribute('aria-label', open[k] ? tr(lang, 'less') : tr(lang, 'moreAbout', { title: String(s.title) }));
          };
          more.addEventListener('click', function () { open[k] = !open[k]; paint(); });
          paint();
          box.appendChild(more);
        }
      }
      row.appendChild(box);
      return row;
    }

    function draw() {
      body.textContent = '';
      var n = 0;
      if (!list.length) { body.appendChild(el('p', 'muted', tr(lang, 'empty'))); return; }
      groups(list).forEach(function (g, gi) {
        if (!g.round) {
          var free = el('div', 'sess-group');
          g.items.forEach(function (s) { free.appendChild(option(s, 'checkbox', prefix + '-c' + (n + 1), ++n)); });
          body.appendChild(free);
          return;
        }
        var fs = el('fieldset', 'sess-group round');
        var lg = el('legend');
        lg.appendChild(el('span', 'sess-round', g.round));
        lg.appendChild(el('span', 'sess-hint', tr(lang, 'pickOne')));
        fs.appendChild(lg);
        var name = prefix + '-r' + gi;
        g.items.forEach(function (s) { fs.appendChild(option(s, 'radio', name, ++n)); });
        var none = el('div', 'sess-opt none'), nid = prefix + '-' + (++n);
        var ni = el('input'); ni.type = 'radio'; ni.name = name; ni.id = nid; ni.value = '';
        ni.checked = !g.items.some(function (s) { return canPick(s) && chosen[key(s.id)]; });
        ni.addEventListener('change', function () { g.items.forEach(function (s) { delete chosen[key(s.id)]; }); changed(); });
        var nl = el('label', 'sess-head'); nl.htmlFor = nid; nl.appendChild(el('span', 'sess-nonetext', tr(lang, 'none')));
        none.appendChild(ni); none.appendChild(nl);
        fs.appendChild(none);
        body.appendChild(fs);
      });
      sync();
    }

    // Nieuwe lijst van de server. Keuzes die niet meer kunnen (vol of verdwenen) vervallen;
    // geeft de titels daarvan terug.
    function set(sessions) {
      list = sorted(sessions);
      var dropped = [], seen = {}, rounds = {};
      list.forEach(function (s) {
        var k = key(s.id), round = typeof s.round === 'string' ? s.round.trim() : '';
        seen[k] = true;
        if (!chosen[k]) return;
        if (!canPick(s)) { delete chosen[k]; dropped.push(String(s.title)); return; }
        if (round) { if (rounds[round]) delete chosen[k]; else rounds[round] = true; }
      });
      Object.keys(chosen).forEach(function (k) { if (!seen[k]) delete chosen[k]; });
      draw();
      return dropped;
    }
    function value() {
      return list.filter(function (s) { return chosen[key(s.id)] === true; }).map(function (s) { return s.id; });
    }
    function error(text) { err.textContent = text || ''; }
    function focus() {
      var first = body.querySelector('input:checked:not(:disabled)') || body.querySelector('input:not(:disabled)');
      if (first) { try { first.focus(); } catch (e) {} }
    }

    set(opts.sessions);
    return { node: root, value: value, set: set, error: error, focus: focus };
  }

  window.EntreeSessies = { picker: picker, sorted: sorted, timeRange: timeRange };
})();
