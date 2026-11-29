// Badges tekenen en printen. ES-module, gebruikt door de scanner (/t/scan.html) en het dashboard.
//
//   import { BADGE_FORMATS, badgeHtml, badgeCss, printBadges } from '/t/badge.js'
//
//   badgeHtml(guest, ctx)      HTML van één badge; guest = { name, company, job_title, type, code }
//   badgeCss(ctx)              CSS voor scherm en print (alle formaten, @page voor het gekozen formaat)
//   printBadges(guests, ctx)   print elke badge op een eigen pagina, via een verborgen iframe
//   fitBadges(root)            maakt te lange regels kleiner; aanroepen nadat badgeHtml in de pagina staat
//   loadBadgeFonts(ctx)        laadt de lettertypes van de huisstijl in de pagina; wacht hierop vóór fitBadges
//   badgeColor(type, ctx)      kleur van de balk voor dit registratietype
//
// Zelf een voorbeeld tonen (dashboard): zet badgeCss in een <style> en badgeHtml in de pagina,
// daarna `await loadBadgeFonts(ctx); fitBadges(element)`. printBadges doet dit allemaal zelf.
//
//   ctx = { eventName, brand (event.shop.brand), settings (reg.badge), types: [naam van elk registratietype] }
//
// Alle maten staan in millimeters, zodat een badge op scherm en op papier dezelfde verhoudingen heeft.
// De module staat op zichzelf: ze laadt alleen de QR-bibliotheek die naast dit bestand staat.

export const BADGE_FORMATS = {
  a6: { label: 'A6 staand (badgehouder), 105 x 148 mm', w_mm: 105, h_mm: 148 },
  card: { label: 'Kaart, 86 x 54 mm', w_mm: 86, h_mm: 54 },
  label: { label: 'Etiket (labelprinter), 100 x 62 mm', w_mm: 100, h_mm: 62 }
};

// Vaste kleur per registratietype, op volgorde van ctx.types. Donker genoeg voor witte letters.
const TYPE_COLORS = ['#1f5f68', '#b3401f', '#3451b2', '#2b7a3d', '#7b2d8e', '#b4235a', '#8a5a00', '#3f4a54'];
const FALLBACK_ACCENT = '#14323a';

// Lettergroottes en ruimte per formaat, in mm. [grootst, kleinst] per regel; width = ruimte voor tekst met en zonder QR ernaast.
const SIZES = {
  a6: { first: [18, 8], last: [10, 5.5], company: [6.4, 4], job: [4.8, 3.4], type: [7, 4], event: [3.6, 2.6], width: [87, 87] },
  card: { first: [9, 4.6], last: [5.2, 3.3], company: [3.7, 2.6], job: [3.1, 2.3], type: [3.3, 2.2], event: [2.5, 1.9], width: [57, 76] },
  label: { first: [11, 5.2], last: [6.2, 3.8], company: [4.3, 3], job: [3.5, 2.6], type: [3.7, 2.4], event: [2.8, 2.1], width: [68, 90] }
};

// ---------- QR-bibliotheek (dezelfde als de ticketpagina gebruikt) ----------
function loadQr() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  if (typeof window.qrcode === 'function') return Promise.resolve();
  return new Promise(function (resolve) {
    const s = document.createElement('script');
    s.src = new URL('qrcode.min.js', import.meta.url).href;
    s.onload = s.onerror = function () { resolve(); };
    document.head.appendChild(s);
  });
}
// De module is pas klaar als de QR-bibliotheek er is: badgeHtml kan daarna direct een QR tekenen.
await loadQr();

// ---------- hulpjes ----------
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function clean(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max || 120); }
function hex(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : ''; }
function onColor(h) {
  const n = parseInt(h.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.4 ? '#111111' : '#ffffff';
}
function imageUrl(u) {
  return typeof u === 'string' && (/^https:\/\/[^\s"'<>]+$/.test(u) || /^http:\/\/localhost(:\d+)?\/[^\s"'<>]*$/.test(u)) ? u : '';
}
function fontOk(name) { return typeof name === 'string' && /^[A-Za-z0-9 ]{1,40}$/.test(name); }
const SERIF = /Fraunces|Playfair|Serif|Bodoni|Cormorant|Baskerville|Lora|Merriweather|Garamond|Crete|Abril/;
function stack(name) {
  const sys = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  if (!fontOk(name)) return sys;
  return '"' + name + '", ' + (SERIF.test(name) ? 'Georgia, serif' : sys);
}
function fonts(ctx) {
  const b = (ctx && ctx.brand) || {};
  const head = fontOk(b.font_heading) ? b.font_heading : fontOk(b.font_body) ? b.font_body : '';
  const body = fontOk(b.font_body) ? b.font_body : '';
  return { head: head, body: body };
}
function fontsHref(ctx) {
  const f = fonts(ctx), names = [f.head, f.body].filter(function (n, i, a) { return n && a.indexOf(n) === i; });
  if (!names.length) return '';
  return 'https://fonts.googleapis.com/css2?' + names.map(function (n) {
    return 'family=' + encodeURIComponent(n).replace(/%20/g, '+') + ':wght@400;600;700';
  }).join('&') + '&display=swap';
}

function conf(ctx) {
  const s = (ctx && ctx.settings) || {};
  return {
    format: Object.prototype.hasOwnProperty.call(BADGE_FORMATS, s.format) ? s.format : 'a6',
    company: s.show_company !== false, job: s.show_job !== false, type: s.show_type !== false, qr: s.show_qr !== false,
    accent: s.accent === 'type' ? 'type' : 'brand'
  };
}

// Kleur van de balk. Een etiket is altijd zwart: een labelprinter drukt geen kleur en maakt van een kleurvlak een grijs raster.
export function badgeColor(type, ctx) {
  const c = conf(ctx);
  if (c.format === 'label') return '#000000';
  if (c.accent === 'type') {
    const want = clean(type).toLowerCase();
    const types = Array.isArray(ctx && ctx.types) ? ctx.types.map(function (t) { return clean(t).toLowerCase(); }) : [];
    let i = types.indexOf(want);
    if (i < 0) { i = 0; for (let k = 0; k < want.length; k++) i = (i * 31 + want.charCodeAt(k)) >>> 0; }
    return TYPE_COLORS[i % TYPE_COLORS.length];
  }
  return hex(ctx && ctx.brand && ctx.brand.primary) || FALLBACK_ACCENT;
}

function qrSvg(code) {
  code = String(code || '');
  if (!/^[A-Za-z0-9]{6,40}$/.test(code) || typeof window === 'undefined' || typeof window.qrcode !== 'function') return '';
  try {
    const q = window.qrcode(0, 'M');
    q.addData(code); q.make();
    // De SVG komt uit de bibliotheek en bevat alleen blokjes, geen tekst van buiten.
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch (e) { return ''; }
}

// Eerste schatting van de lettergrootte op het aantal tekens; fitBadges meet het daarna precies na.
function size(text, range, widthMm, emPerChar) {
  const fit = widthMm / (Math.max(1, text.length) * emPerChar);
  return Math.max(range[1], Math.min(range[0], fit)).toFixed(2);
}
function fitLine(cls, text, range, widthMm, emPerChar) {
  if (!text) return '';
  return '<div class="' + cls + ' bdg-fit" data-min="' + range[1] + '" style="font-size:' + size(text, range, widthMm, emPerChar) + 'mm">' + esc(text) + '</div>';
}

export function badgeHtml(guest, ctx) {
  guest = guest || {}; ctx = ctx || {};
  const c = conf(ctx), sz = SIZES[c.format];
  const name = clean(guest.name, 120) || ' ';
  // Voornaam groot, de rest (tussenvoegsel en achternaam) kleiner: op afstand lees je de voornaam.
  const cut = name.indexOf(' ');
  const first = cut > 0 ? name.slice(0, cut) : name, last = cut > 0 ? name.slice(cut + 1) : '';
  const company = c.company ? clean(guest.company, 120) : '';
  const job = c.job ? clean(guest.job_title, 120) : '';
  const type = c.type ? clean(guest.type, 60) : '';
  const event = clean(ctx.eventName, 120);
  const qr = c.qr ? qrSvg(guest.code) : '';
  const logo = imageUrl(ctx.brand && ctx.brand.logo_url);
  const accent = badgeColor(guest.type, ctx);
  const w = sz.width[qr && c.format !== 'a6' ? 0 : 1];

  let h = '<article class="bdg bdg-' + c.format + (c.format === 'a6' ? '' : ' bdg-wide') + '" style="--bdg-accent:' + accent + ';--bdg-on:' + onColor(accent) + '">';
  h += '<div class="bdg-top">';
  if (logo) h += '<img class="bdg-logo" src="' + esc(logo) + '" alt="" />';
  if (event) h += '<div class="bdg-event bdg-fit" data-min="' + sz.event[1] + '" style="font-size:' + size(event, sz.event, logo && c.format !== 'a6' ? sz.width[1] - 30 : sz.width[1], 0.84) + 'mm">' + esc(event) + '</div>';
  h += '</div><div class="bdg-main"><div class="bdg-who">';
  h += fitLine('bdg-first', first, sz.first, w, 0.68);
  h += fitLine('bdg-last', last, sz.last, w, 0.62);
  h += fitLine('bdg-company', company, sz.company, w, 0.64);
  h += fitLine('bdg-job', job, sz.job, w, 0.58);
  h += '</div>';
  if (qr) h += '<div class="bdg-qr">' + qr + '</div>';
  h += '</div><div class="bdg-bar' + (type ? '' : ' bdg-bar-thin') + '">';
  if (type) h += '<span class="bdg-fit" data-min="' + sz.type[1] + '" style="font-size:' + size(type, sz.type, sz.width[1] - 4, 0.9) + 'mm">' + esc(type) + '</span>';
  h += '</div></article>';
  return h;
}

export function badgeCss(ctx) {
  const c = conf(ctx), f = BADGE_FORMATS[c.format], ff = fonts(ctx);
  const head = stack(ff.head), body = stack(ff.body);
  return [
    '@page { size: ' + f.w_mm + 'mm ' + f.h_mm + 'mm; margin: 0; }',
    '.bdg { box-sizing: border-box; position: relative; flex: none; overflow: hidden; display: flex; flex-direction: column; background: #ffffff; color: #111111;',
    '  font-family: ' + body + '; line-height: 1.12; text-align: left; -webkit-print-color-adjust: exact; print-color-adjust: exact; break-inside: avoid; page-break-inside: avoid; }',
    '.bdg *, .bdg *::before, .bdg *::after { box-sizing: border-box; margin: 0; padding: 0; }',
    '.bdg-fit { display: block; max-width: 100%; white-space: nowrap; }',
    '.bdg-wrap { white-space: normal; overflow-wrap: anywhere; }',
    '.bdg-first { font-family: ' + head + '; font-weight: 700; line-height: 1.04; letter-spacing: -.01em; }',
    '.bdg-last { font-family: ' + head + '; font-weight: 600; line-height: 1.1; }',
    '.bdg-company { font-weight: 700; }',
    '.bdg-job { color: #3d3d3d; }',
    '.bdg-event { font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: #3d3d3d; min-width: 0; }',
    '.bdg-logo { display: block; flex: none; width: auto; height: auto; object-fit: contain; }',
    '.bdg-qr { flex: none; line-height: 0; }',
    '.bdg-qr svg { display: block; width: 100%; height: auto; }',
    '.bdg-bar { flex: none; display: flex; align-items: center; background: var(--bdg-accent, ' + FALLBACK_ACCENT + '); color: var(--bdg-on, #ffffff); font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }',
    '.bdg-bar > span { width: 100%; text-align: center; }',

    /* A6 staand: hangt in een badgehouder, de bovenste rand blijft vrij voor het koord. */
    '.bdg-a6 { width: 105mm; height: 148mm; text-align: center; }',
    '.bdg-a6 .bdg-top { flex: none; display: flex; flex-direction: column; align-items: center; gap: 3mm; padding: 14mm 9mm 0; }',
    '.bdg-a6 .bdg-logo { max-height: 15mm; max-width: 60mm; }',
    '.bdg-a6 .bdg-event { width: 100%; }',
    '.bdg-a6 .bdg-main { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; padding: 0 9mm 6mm; }',
    '.bdg-a6 .bdg-who { flex: 1; min-height: 0; width: 100%; display: flex; flex-direction: column; justify-content: center; }',
    '.bdg-a6 .bdg-last { margin-top: 1.5mm; }',
    '.bdg-a6 .bdg-company { margin-top: 7mm; }',
    '.bdg-a6 .bdg-job { margin-top: 1.5mm; }',
    '.bdg-a6 .bdg-qr { width: 24mm; }',
    '.bdg-a6 .bdg-bar { height: 17mm; padding: 0 9mm; }',
    '.bdg-a6 .bdg-bar-thin { height: 6mm; }',

    /* Kaart en etiket: liggend, tekst links en de QR rechts. */
    '.bdg-wide .bdg-top { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 3mm; }',
    '.bdg-wide .bdg-top .bdg-logo { order: 2; }',
    '.bdg-wide .bdg-event { flex: 1; }',
    '.bdg-wide .bdg-main { flex: 1; min-height: 0; display: flex; align-items: center; gap: 3mm; }',
    '.bdg-wide .bdg-who { flex: 1; min-width: 0; }',
    '.bdg-card { width: 86mm; height: 54mm; }',
    '.bdg-card .bdg-top { padding: 4mm 5mm 0; min-height: 8mm; }',
    '.bdg-card .bdg-logo { max-height: 7mm; max-width: 26mm; }',
    '.bdg-card .bdg-main { padding: 0 5mm; }',
    '.bdg-card .bdg-last { margin-top: .6mm; }',
    '.bdg-card .bdg-company { margin-top: 2.2mm; }',
    '.bdg-card .bdg-job { margin-top: .6mm; }',
    '.bdg-card .bdg-qr { width: 16mm; }',
    '.bdg-card .bdg-bar { height: 7mm; padding: 0 5mm; }',
    '.bdg-card .bdg-bar-thin { height: 2.5mm; }',
    '.bdg-label { width: 100mm; height: 62mm; }',
    '.bdg-label .bdg-top { padding: 4.5mm 5mm 0; min-height: 9mm; }',
    '.bdg-label .bdg-logo { max-height: 8mm; max-width: 30mm; }',
    '.bdg-label .bdg-main { padding: 0 5mm; }',
    '.bdg-label .bdg-last { margin-top: .8mm; }',
    '.bdg-label .bdg-company { margin-top: 2.6mm; }',
    '.bdg-label .bdg-job { margin-top: .7mm; }',
    '.bdg-label .bdg-qr { width: 19mm; }',
    '.bdg-label .bdg-bar { height: 8mm; padding: 0 5mm; }',
    '.bdg-label .bdg-bar-thin { height: 2.5mm; }',
    '.bdg-label .bdg-job, .bdg-label .bdg-event { color: #000000; }',

    '@media screen { .bdg { box-shadow: 0 0 0 1px rgba(0, 0, 0, .16); } }',
    '@media print { .bdg { break-after: page; page-break-after: always; box-shadow: none; } .bdg:last-child { break-after: auto; page-break-after: auto; } }'
  ].join('\n');
}

// Maakt regels die niet passen kleiner, tot de kleinste maat. Past het dan nog niet, dan mag de regel afbreken:
// er wordt nooit iets afgekapt. Leest eerst alles en schrijft daarna, zodat het ook met 1500 badges vlot gaat.
export function fitBadges(root) {
  if (!root || !root.querySelectorAll) return;
  let els = Array.prototype.slice.call(root.querySelectorAll('.bdg-fit:not(.bdg-wrap)'));
  for (let pass = 0; pass < 8 && els.length; pass++) {
    const over = [];
    els.forEach(function (e) {
      const cw = e.clientWidth, sw = e.scrollWidth;
      if (cw > 0 && sw > cw + 0.5) over.push([e, cw / sw]);
    });
    if (!over.length) break;
    els = [];
    over.forEach(function (o) {
      const e = o[0], cur = parseFloat(e.style.fontSize) || 0, min = parseFloat(e.getAttribute('data-min')) || 2;
      if (cur <= min + 0.01) { e.classList.add('bdg-wrap'); return; }
      e.style.fontSize = Math.max(min, cur * o[1] * 0.985).toFixed(2) + 'mm';
      els.push(e);
    });
  }
}

// Laadt de lettertypes van de huisstijl in een document (standaard de pagina zelf) en wacht tot ze bruikbaar zijn.
export async function loadBadgeFonts(ctx, doc) {
  doc = doc || (typeof document !== 'undefined' ? document : null);
  if (!doc) return;
  const href = fontsHref(ctx), f = fonts(ctx);
  if (!href) return;
  try {
    const has = Array.prototype.some.call(doc.querySelectorAll('link[rel="stylesheet"]'), function (l) { return l.getAttribute('href') === href; });
    if (!has) {
      await Promise.race([new Promise(function (resolve) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet'; link.href = href;
        link.onload = link.onerror = function () { resolve(); };
        doc.head.appendChild(link);
      }), wait(5000)]);
    }
    const jobs = [];
    if (doc.fonts && doc.fonts.load) {
      if (f.head) { jobs.push(doc.fonts.load('700 20px "' + f.head + '"')); jobs.push(doc.fonts.load('600 20px "' + f.head + '"')); }
      if (f.body) { jobs.push(doc.fonts.load('400 20px "' + f.body + '"')); jobs.push(doc.fonts.load('600 20px "' + f.body + '"')); jobs.push(doc.fonts.load('700 20px "' + f.body + '"')); }
    }
    await Promise.race([Promise.all(jobs.map(function (p) { return Promise.resolve(p).catch(function () {}); })), wait(5000)]);
  } catch (e) {}
}

function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

// Wacht tot de stijlen, lettertypes en afbeeldingen in het printdocument geladen zijn (met een grens, zodat printen nooit blijft hangen).
function ready(win, doc, ctx) {
  const loaded = doc.readyState === 'complete' ? Promise.resolve() : new Promise(function (r) { win.addEventListener('load', r, { once: true }); });
  const all = loaded.then(function () { return loadBadgeFonts(ctx, doc); }).then(function () {
    return doc.fonts && doc.fonts.ready ? doc.fonts.ready.catch(function () {}) : null;
  }).then(function () {
    // Het logo staat op elke badge, maar is één bestand: de eerste afbeelding nakijken is genoeg.
    const img = doc.querySelector('img.bdg-logo');
    if (!img) return null;
    if (img.complete) { if (!img.naturalWidth) hideLogos(doc); return null; }
    return new Promise(function (r) {
      img.addEventListener('load', r, { once: true });
      img.addEventListener('error', function () { hideLogos(doc); r(); }, { once: true });
    });
  });
  return Promise.race([all, wait(7000)]);
}
function hideLogos(doc) {
  Array.prototype.forEach.call(doc.querySelectorAll('img.bdg-logo'), function (n) { n.remove(); });
}

const FRAME_ID = 'entree-badge-print';

// Print elke badge op een eigen pagina. Werkt voor één badge en voor een hele gastenlijst.
// Geeft { count } terug zodra het printvenster is geopend (of gesloten, waar de browser dat meldt).
export async function printBadges(guests, ctx) {
  const list = (Array.isArray(guests) ? guests : [guests]).filter(function (g) { return g && typeof g === 'object'; });
  if (!list.length || typeof document === 'undefined') return { count: 0 };
  ctx = ctx || {};
  const old = document.getElementById(FRAME_ID);
  if (old) old.remove();

  const parts = new Array(list.length);
  for (let i = 0; i < list.length; i++) parts[i] = badgeHtml(list[i], ctx);
  const href = fontsHref(ctx);
  const title = 'Badges' + (ctx.eventName ? ' ' + clean(ctx.eventName, 80) : '');
  const html = '<!doctype html><html lang="nl"><head><meta charset="utf-8" /><title>' + esc(title) + '</title>' +
    (href ? '<link rel="stylesheet" href="' + esc(href) + '" />' : '') +
    '<style>html, body { margin: 0; padding: 0; background: #ffffff; }\n' + badgeCss(ctx) + '</style></head><body>' + parts.join('') + '</body></html>';

  const frame = document.createElement('iframe');
  frame.id = FRAME_ID;
  frame.title = title;
  frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true');
  // Buiten beeld, maar met echte afmetingen: zo kan de browser meten en printen.
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;opacity:0;pointer-events:none;';
  document.body.appendChild(frame);
  const win = frame.contentWindow, doc = win.document;
  doc.open(); doc.write(html); doc.close();

  await ready(win, doc, ctx);
  fitBadges(doc.body);

  await new Promise(function (resolve) {
    let done = false;
    const finish = function () { if (!done) { done = true; resolve(); } };
    win.addEventListener('afterprint', function () {
      finish();
      // Opruimen als het printen klaar is; een volgende printopdracht ruimt anders zelf op.
      setTimeout(function () { if (frame.parentNode && document.getElementById(FRAME_ID) === frame) frame.remove(); }, 1500);
    }, { once: true });
    try { win.focus(); win.print(); } catch (e) { finish(); }
    // Op telefoons komt print() meteen terug: dan niet blijven wachten.
    setTimeout(finish, 1500);
  });
  return { count: list.length };
}
