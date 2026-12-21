#!/usr/bin/env node
// Bouwt de marketingpagina's van actigate.nl uit de bronnen in site/inhoud/.
// Geen packages. De uitvoer (HTML, sitemap.xml, robots.txt, feed, llms.txt) staat in de repo
// en gaat zo live: Vercel heeft geen build-stap. Zie site/README.md.
//
//   node site/bouw.mjs                 alles bouwen naar de repo
//   node site/bouw.mjs --uit <map>     bouwen naar een losse map (om te bekijken; kopieert ook /m/)
//   node site/bouw.mjs --controleer site/inhoud/blog/x.html   alleen die bron nakijken, niets schrijven
//   node site/bouw.mjs --streng        waarschuwingen tellen als fout

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HIER = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HIER, '..');
const INHOUD = path.join(HIER, 'inhoud');
const SITE = 'https://actigate.nl';
const NAAM = 'Actigate';

const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const UIT = opt('--uit') ? path.resolve(String(opt('--uit'))) : REPO;
const CONTROLEER = opt('--controleer') ? path.resolve(String(opt('--controleer'))) : null;
const STRENG = !!opt('--streng');

// Adressen die bestaan buiten deze generator (dashboard, juridische pagina's, bestanden).
const VAST = ['/dashboard/', '/embed.js', '/sitemap.xml', '/blog/feed.xml', '/llms.txt'];

const fouten = [], waarschuwingen = [];
const fout = (f, m) => fouten.push(`${f}: ${m}`);
const waarschuw = (f, m) => waarschuwingen.push(`${f}: ${m}`);

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kaal = (html) => String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&euro;/g, '€').replace(/\s+/g, ' ').trim();
const MAANDEN = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const datumNL = (d) => { const [j, m, dag] = d.split('-').map(Number); return `${dag} ${MAANDEN[m - 1]} ${j}`; };
const hash = (f) => { try { return crypto.createHash('sha1').update(fs.readFileSync(path.join(REPO, f))).digest('hex').slice(0, 8); } catch { return '0'; } };

// ---------- bronnen lezen ----------
function lees(bestand) {
  const rel = path.relative(REPO, bestand);
  const ruw = fs.readFileSync(bestand, 'utf8');
  const m = ruw.match(/^\s*<!--\s*(\{[\s\S]*?\})\s*-->/);
  if (!m) { fout(rel, 'begint niet met een commentaarblok met JSON (zie site/README.md)'); return null; }
  let k;
  try { k = JSON.parse(m[1]); } catch (e) { fout(rel, 'de JSON bovenaan klopt niet: ' + e.message); return null; }
  const p = { ...k, bron: rel, body: ruw.slice(m[0].length).trim() };
  p.soort = p.soort || 'pagina';
  if (!p.pad || !/^\/([a-z0-9-]+\/)*$/.test(p.pad)) fout(rel, `"pad" ontbreekt of klopt niet (kleine letters, cijfers en streepjes, begint en eindigt met /): ${p.pad}`);
  for (const veld of ['titel', 'beschrijving', 'datum']) if (!p[veld]) fout(rel, `"${veld}" ontbreekt`);
  if (p.datum && !/^\d{4}-\d{2}-\d{2}$/.test(p.datum)) fout(rel, '"datum" moet JJJJ-MM-DD zijn');
  if (p.bijgewerkt && !/^\d{4}-\d{2}-\d{2}$/.test(p.bijgewerkt)) fout(rel, '"bijgewerkt" moet JJJJ-MM-DD zijn');
  if (p.soort !== 'vrij' && !p.kop) fout(rel, '"kop" ontbreekt (de h1 van de pagina)');
  p.uit = p.uit || (p.pad === '/' ? 'start/index.html' : p.pad.slice(1) + 'index.html');
  p.woorden = kaal(p.body).split(' ').filter(Boolean).length;
  p.leestijd = Math.max(1, Math.round(p.woorden / 220));
  p.ogslug = p.pad === '/' ? 'home' : p.pad.replace(/^\/|\/$/g, '').replace(/\//g, '--');
  return p;
}
function alleBronnen(dir) {
  const uit = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) uit.push(...alleBronnen(f));
    else if (e.name.endsWith('.html') && !e.name.startsWith('_')) uit.push(f);
  }
  return uit.sort();
}

const paginas = alleBronnen(INHOUD).map(lees).filter(Boolean);
const perPad = new Map();
for (const p of paginas) {
  if (perPad.has(p.pad)) fout(p.bron, `het pad ${p.pad} wordt ook gebruikt door ${perPad.get(p.pad).bron}`);
  perPad.set(p.pad, p);
}
const artikelen = paginas.filter((p) => p.soort === 'artikel').sort((a, b) => b.datum.localeCompare(a.datum) || a.pad.localeCompare(b.pad));
const hulp = paginas.filter((p) => p.soort === 'hulp');
const bekend = new Set([...perPad.keys(), ...VAST, '/blog/', '/hulp/']);
for (const f of ['privacy.html', 'voorwaarden.html']) if (fs.existsSync(path.join(REPO, f))) bekend.add('/' + f);
if (fs.existsSync(path.join(REPO, 'zakelijk/index.html'))) bekend.add('/zakelijk/');

// ---------- controles per bron ----------
function controleer(p) {
  const f = p.bron;
  if (p.titel.length > 62) waarschuw(f, `titel is ${p.titel.length} tekens (richtlijn: hoogstens 60)`);
  if (p.beschrijving.length < 110 || p.beschrijving.length > 165) waarschuw(f, `beschrijving is ${p.beschrijving.length} tekens (richtlijn: 120 tot 160)`);
  const tekst = [p.titel, p.beschrijving, p.kop, p.intro, p.body, JSON.stringify(p.faq || [])].join(' ');
  if (/[—–]/.test(kaal(tekst))) fout(f, 'bevat een gedachtestreepje (— of –). Schrijf de zin om, of gebruik een komma, punt of dubbele punt.');
  if (/<h1[\s>]/i.test(p.body) && p.soort !== 'vrij') fout(f, 'de body bevat een <h1>; de h1 komt uit "kop"');
  if (p.soort === 'vrij' && (p.body.match(/<h1[\s>]/gi) || []).length !== 1) fout(f, 'een vrije pagina heeft precies één <h1> nodig');
  if (/style="/i.test(p.body)) waarschuw(f, 'bevat inline style-attributen; gebruik de klassen uit /m/site.css');
  if (/<script(?![^>]*application\/ld\+json)/i.test(p.body)) waarschuw(f, 'bevat een <script>; zet gedrag in /m/site.js');
  if (/lorem ipsum|TODO|XXX/i.test(tekst)) fout(f, 'bevat plaatshoudertekst (lorem ipsum, TODO of XXX)');
  for (const m of p.body.matchAll(/<img\b[^>]*>/gi)) if (!/\balt="/i.test(m[0])) fout(f, 'een <img> mist een alt-tekst');
  const links = [...p.body.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).concat(p.verwant || []);
  for (const h of links) {
    if (/^(https?:|mailto:|tel:|#)/.test(h)) continue;
    if (!h.startsWith('/')) { fout(f, `interne link "${h}" moet met / beginnen (geen relatieve paden)`); continue; }
    const doel = h.split('#')[0].split('?')[0];
    if (!bekend.has(doel)) (STRENG || CONTROLEER ? waarschuw : waarschuw)(f, `link naar ${doel}: die pagina bestaat (nog) niet`);
  }
  if (p.soort === 'artikel') {
    if (!p.categorie) fout(f, '"categorie" ontbreekt');
    if (!p.intro) fout(f, '"intro" ontbreekt (de inleiding onder de kop)');
    if (p.woorden < 600) waarschuw(f, `artikel telt ${p.woorden} woorden (richtlijn: minstens 700)`);
    if (!/<h2[\s>]/i.test(p.body)) waarschuw(f, 'artikel heeft geen tussenkoppen (<h2>)');
    if (!links.some((h) => h.startsWith('/') && !h.startsWith('/blog/'))) waarschuw(f, 'artikel linkt niet naar een productpagina');
  }
  for (const q of p.faq || []) if (!q.v || !q.a) fout(f, 'een faq-item mist "v" (vraag) of "a" (antwoord)');
}
paginas.forEach(controleer);

if (CONTROLEER) {
  const rel = path.relative(REPO, CONTROLEER);
  const mijn = (l) => l.filter((x) => x.startsWith(rel + ':'));
  const p = paginas.find((x) => x.bron === rel);
  console.log(p ? `${rel}: ${p.woorden} woorden, titel ${p.titel.length} tekens, beschrijving ${p.beschrijving.length} tekens, pad ${p.pad}` : `${rel}: niet gelezen`);
  for (const w of mijn(waarschuwingen)) console.log('  let op  ' + w.slice(rel.length + 2));
  for (const e of mijn(fouten)) console.log('  FOUT    ' + e.slice(rel.length + 2));
  process.exit(mijn(fouten).length ? 1 : 0);
}

// ---------- vaste onderdelen ----------
const MARK = (px = 26) => `<svg width="${px}" height="${px}" viewBox="0 0 32 32" aria-hidden="true"><path fill="#0F5C66" fill-rule="evenodd" d="M7 4H25a3 3 0 0 1 3 3V12.5a3.5 3.5 0 0 0 0 7V25a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V19.5a3.5 3.5 0 0 0 0-7V7a3 3 0 0 1 3-3ZM11 10h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-4.5l-3.5 3v-3H11a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 11 10Z"/></svg>`;
const NAV = [['/functies/', 'Functies'], ['/prijzen/', 'Prijzen'], ['/zakelijk/', 'Zakelijke events'], ['/blog/', 'Blog']];
const VOET = [
  ['Product', [['/functies/', 'Functies'], ['/prijzen/', 'Prijzen'], ['/ai-assistent/', 'Assistent'], ['/ticketshop-op-je-eigen-website/', 'Shop op je eigen site'], ['/tickets-scannen/', 'Tickets scannen'], ['/vergelijken/', 'Ticketsystemen vergelijken']]],
  ['Voor', [['/tickets-verkopen-festival/', 'Festivals'], ['/tickets-verkopen-vereniging/', 'Verenigingen en stichtingen'], ['/tickets-verkopen-feest/', 'Feesten en clubavonden'], ['/tickets-verkopen-theater-concert/', 'Theater en concerten'], ['/tickets-verkopen-proeverij-workshop/', 'Proeverijen en workshops'], ['/zakelijk/', 'Zakelijke events']]],
  ['Meer', [['/blog/', 'Blog'], ['/hulp/', 'Hulp'], ['/gratis-ticketsysteem/', 'Gratis ticketsysteem'], ['/over-ons/', 'Over ons']]],
  ['Account', [['/dashboard/#/signup', 'Account maken'], ['/dashboard/#/login', 'Inloggen'], ['/voorwaarden.html', 'Voorwaarden'], ['/privacy.html', 'Privacy']]],
];
const bestaat = (h) => bekend.has(h.split('#')[0].split('?')[0]);

function kop(p) {
  const nu = (h) => (p.pad === h || (h !== '/' && p.pad.startsWith(h)) ? ' aria-current="page"' : '');
  const links = NAV.filter(([h]) => bestaat(h));
  return `<a class="skip" href="#inhoud">Naar de inhoud</a>
<header class="kop">
  <div class="wrap kop-in">
    <a class="merk" href="/" aria-label="${NAAM}, naar de homepage">${MARK()}<span>${NAAM}</span></a>
    <nav class="nav" aria-label="Hoofdmenu">${links.map(([h, t]) => `<a href="${h}"${nu(h)}>${t}</a>`).join('')}</nav>
    <div class="kop-acties">
      <a class="knop knop-stil" href="/dashboard/#/login">Inloggen</a>
      <a class="knop knop-donker knop-klein" href="${p.zakelijk ? '/dashboard/?soort=zakelijk#/signup' : '/dashboard/#/signup'}">Account maken</a>
      <details class="menu"><summary aria-label="Menu"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></summary>
        <div class="menu-lijst">${links.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}<a href="/dashboard/#/login">Inloggen</a></div>
      </details>
    </div>
  </div>
</header>`;
}
function voet() {
  return `<footer class="voet">
  <div class="wrap">
    <div class="voet-in">
      <div class="voet-merk"><a class="merk" href="/">${MARK(24)}<span>${NAAM}</span></a><p>Bouw je ticketshop door te chatten. Geen abonnement: de koper betaalt € 1,00 servicekosten per betaald ticket.</p></div>
      ${VOET.map(([t, ls]) => { const l = ls.filter(([h]) => bestaat(h)); return l.length ? `<nav aria-label="${t}"><h2>${t}</h2><ul>${l.map(([h, n]) => `<li><a href="${h}">${n}</a></li>`).join('')}</ul></nav>` : ''; }).join('\n      ')}
    </div>
    <div class="voet-onder"><span>${NAAM} is een product van The Grape Agency</span><span>© ${new Date().getFullYear()} The Grape Agency</span></div>
  </div>
</footer>`;
}
const slot = (zakelijk) => `<section class="sectie">
  <div class="wrap">
    <div class="slot">
      <div class="slot-tekst"><h2 class="h h2">Vertel wat je organiseert</h2><p>Een account is gratis. Je richt alles in en test het voordat je live gaat.</p></div>
      <form class="slot-form" data-start-form novalidate>
        <label class="sr" for="start-input">Vertel wat je organiseert</label>
        <textarea id="start-input" rows="3" maxlength="800" placeholder="Bijvoorbeeld: Zomerfeest op 26 juni in het Stadspark. Tickets € 25, early bird € 19,50 tot 1 mei."></textarea>
        <div class="onder"><small>Je maakt eerst een gratis account. Daarna gaat je assistent hiermee aan de slag.</small><button class="knop knop-primair" type="submit">Bouw mijn shop</button></div>
      </form>
    </div>
  </div>
</section>`;
const ctaBlok = () => `<div class="cta-blok"><div><b>Probeer het met je eigen event</b><span>Een account is gratis. Je betaalt geen abonnement en geen opstartkosten.</span></div><a class="knop knop-primair" href="/dashboard/#/signup">Maak gratis een account</a></div>`;
const faqBlok = (p, smal) => !p.faq || !p.faq.length ? '' : `<section class="sectie sectie-lijn" id="vragen">
  <div class="wrap${smal ? ' wrap-smal' : ' wrap-midden'}">
    <div class="sectie-kop"><h2 class="h h2">${esc(p.faqkop || 'Veelgestelde vragen')}</h2></div>
    <div class="faq">${p.faq.map((q) => `<details><summary>${esc(q.v)}</summary><div class="antwoord"><p>${q.a}</p></div></details>`).join('')}</div>
  </div>
</section>`;
const kaart = (q) => `<li><a class="kaart" href="${q.pad}"><b>${esc(q.kaart || q.kop || q.titel)}</b><span>${esc(q.kaarttekst || q.beschrijving)}</span><span class="meer">Lees verder</span></a></li>`;
const blogKaart = (a) => `<li><a class="blog-kaart" href="${a.pad}"><span class="label">${esc(a.categorie)}</span><b>${esc(a.kop)}</b><p>${esc(a.beschrijving)}</p><span class="meta"><time datetime="${a.datum}">${datumNL(a.datum)}</time><span>${a.leestijd} min lezen</span></span></a></li>`;
function verwantBlok(p) {
  let lijst = (p.verwant || []).map((h) => perPad.get(h)).filter(Boolean);
  if (p.soort === 'artikel' && lijst.length < 3) {
    const rest = artikelen.filter((a) => a !== p && !lijst.includes(a));
    lijst = lijst.concat(rest.filter((a) => a.categorie === p.categorie), rest.filter((a) => a.categorie !== p.categorie)).slice(0, 3);
  }
  if (lijst.length > 3) lijst = lijst.slice(0, lijst.length >= 6 ? 6 : 3); // geen losse kaart op een tweede rij
  if (!lijst.length) return '';
  const alleBlog = lijst.every((q) => q.soort === 'artikel');
  return `<section class="sectie sectie-lijn">
  <div class="wrap">
    <div class="sectie-kop"><h2 class="h h2">${alleBlog ? 'Lees ook' : 'Meer hierover'}</h2></div>
    <ul class="${alleBlog ? 'blog-lijst' : 'kaarten'}">${lijst.map((q) => (alleBlog ? blogKaart(q) : kaart(q))).join('')}</ul>
  </div>
</section>`;
}
function kruimel(p) {
  const pad = [['/', 'Home']];
  if (p.soort === 'artikel') pad.push(['/blog/', 'Blog']);
  if (p.soort === 'hulp') pad.push(['/hulp/', 'Hulp']);
  for (const h of p.onder || []) { const q = perPad.get(h); if (q) pad.push([q.pad, q.kruimel || q.kop]); }
  pad.push([p.pad, p.kruimel || p.kop || p.titel]);
  return pad;
}
const kruimelHtml = (pad) => `<nav aria-label="Kruimelpad"><ol class="kruimel">${pad.map(([h, t], i) => (i === pad.length - 1 ? `<li aria-current="page">${esc(t)}</li>` : `<li><a href="${h}">${esc(t)}</a></li>`)).join('')}</ol></nav>`;

// ---------- gestructureerde gegevens ----------
const ORG = { '@type': 'Organization', '@id': SITE + '/#organisatie', name: NAAM, url: SITE + '/', logo: SITE + '/m/logo.png', parentOrganization: { '@type': 'Organization', name: 'The Grape Agency', url: 'https://www.thegrapeagency.nl/' } };
function schema(p) {
  const g = [];
  const url = SITE + p.pad;
  if (p.pad === '/') {
    g.push(ORG, { '@type': 'WebSite', '@id': SITE + '/#website', url: SITE + '/', name: NAAM, inLanguage: 'nl-NL', publisher: { '@id': ORG['@id'] } },
      { '@type': 'SoftwareApplication', name: NAAM, url: SITE + '/', applicationCategory: 'BusinessApplication', operatingSystem: 'Web', inLanguage: 'nl-NL', description: p.beschrijving,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR', description: 'Geen abonnement en geen opstartkosten. De koper betaalt € 1,00 servicekosten per betaald ticket.' }, publisher: { '@id': ORG['@id'] } });
  } else {
    const k = kruimel(p);
    g.push({ '@type': 'BreadcrumbList', itemListElement: k.map(([h, t], i) => ({ '@type': 'ListItem', position: i + 1, name: t, item: SITE + h })) });
  }
  if (p.soort === 'artikel') {
    g.push({ '@type': 'BlogPosting', headline: p.kop, description: p.beschrijving, datePublished: p.datum, dateModified: p.bijgewerkt || p.datum, inLanguage: 'nl-NL',
      mainEntityOfPage: url, image: SITE + ogPad(p), articleSection: p.categorie, wordCount: p.woorden,
      author: { '@type': 'Organization', name: 'Redactie ' + NAAM, url: SITE + '/' }, publisher: ORG });
  } else if (p.pad !== '/') {
    g.push({ '@type': 'WebPage', '@id': url, url, name: p.titel, description: p.description || p.beschrijving, inLanguage: 'nl-NL', dateModified: p.bijgewerkt || p.datum, isPartOf: { '@id': SITE + '/#website' } });
  }
  if (p.faq && p.faq.length) g.push({ '@type': 'FAQPage', mainEntity: p.faq.map((q) => ({ '@type': 'Question', name: q.v, acceptedAnswer: { '@type': 'Answer', text: kaal(q.a) } })) });
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': g }).replace(/</g, '\\u003c');
}
const ogPad = (p) => (fs.existsSync(path.join(REPO, 'm/og', p.ogslug + '.png')) ? `/m/og/${p.ogslug}.png` : '/m/og/home.png');

// ---------- pagina opbouwen ----------
const CSSV = hash('m/site.css'), JSV = hash('m/site.js');
function document_(p, main) {
  const url = SITE + p.pad;
  const titel = p.pad === '/' ? p.titel : `${p.titel} · ${NAAM}`;
  return `<!doctype html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(titel)}</title>
<meta name="description" content="${esc(p.beschrijving)}">
<link rel="canonical" href="${url}">
<meta name="robots" content="${p.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large'}">
<meta property="og:type" content="${p.soort === 'artikel' ? 'article' : 'website'}">
<meta property="og:site_name" content="${NAAM}">
<meta property="og:locale" content="nl_NL">
<meta property="og:title" content="${esc(p.kop && p.pad !== '/' ? p.kop : p.titel)}">
<meta property="og:description" content="${esc(p.beschrijving)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${ogPad(p)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
${p.soort === 'artikel' ? `<meta property="article:published_time" content="${p.datum}">\n<meta property="article:modified_time" content="${p.bijgewerkt || p.datum}">\n` : ''}<meta name="theme-color" content="#FFFFFF">
<link rel="icon" href="/m/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/m/apple-touch-icon.png">
<link rel="alternate" type="application/atom+xml" title="${NAAM} blog" href="/blog/feed.xml">
<link rel="preload" href="/m/fonts/geist-latin.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/m/site.css?v=${CSSV}">
<script>if(/github\\.io$/.test(location.hostname))location.replace(${JSON.stringify(url)});</script>
<script>window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };</script>
<script defer src="/_vercel/insights/script.js"></script>
<script type="application/ld+json">${schema(p)}</script>
</head>
<body>
${kop(p)}
<main id="inhoud">
${main}
</main>
${voet()}
<script defer src="/m/site.js?v=${JSV}"></script>
</body>
</html>
`;
}

function bouwPagina(p) {
  if (p.soort === 'vrij') return document_(p, `${p.body}\n${faqBlok(p)}\n${verwantBlok(p)}\n${p.slot === false ? '' : slot(p.zakelijk)}`);
  const smal = p.soort === 'artikel' || p.soort === 'hulp';
  const k = kruimelHtml(kruimel(p));
  if (smal) {
    const meta = p.soort === 'artikel'
      ? `<p class="meta"><span>${esc(p.categorie)}</span><time datetime="${p.datum}">${datumNL(p.datum)}</time><span>${p.leestijd} min lezen</span>${p.bijgewerkt && p.bijgewerkt !== p.datum ? `<span>Bijgewerkt op ${datumNL(p.bijgewerkt)}</span>` : ''}</p>`
      : `<p class="meta"><span>Hulp</span><span>Bijgewerkt op ${datumNL(p.bijgewerkt || p.datum)}</span></p>`;
    return document_(p, `<article>
  <div class="wrap wrap-smal">
    ${k}
    <header class="pagina-kop">${meta}<h1 class="h h1-pagina">${esc(p.kop)}</h1>${p.intro ? `<p class="lead">${p.intro}</p>` : ''}</header>
    <div class="prose">
${p.body}
${ctaBlok()}
    </div>
  </div>
</article>
${faqBlok(p, true)}
${verwantBlok(p)}`);
  }
  const knoppen = p.knoppen === false ? '' : `<div class="knoppen"><a class="knop knop-primair" href="${p.zakelijk ? '/dashboard/?soort=zakelijk#/signup' : '/dashboard/#/signup'}">Maak gratis een account</a>${p.tweedeknop ? `<a class="knop" href="${p.tweedeknop[0]}">${esc(p.tweedeknop[1])}</a>` : ''}</div>`;
  return document_(p, `<div class="wrap">
  ${k}
  <header class="pagina-kop">${p.label ? `<p class="label">${esc(p.label)}</p>` : ''}<h1 class="h h1-pagina">${esc(p.kop)}</h1>${p.intro ? `<p class="lead">${p.intro}</p>` : ''}${knoppen}</header>
</div>
${p.body}
${faqBlok(p)}
${verwantBlok(p)}
${p.slot === false ? '' : slot(p.zakelijk)}`);
}

// ---------- overzichten ----------
const extra = [];
if (artikelen.length) {
  const p = { pad: '/blog/', soort: 'pagina', titel: 'Blog over tickets verkopen en events organiseren', kop: 'Blog', kruimel: 'Blog', ogslug: 'blog',
    beschrijving: 'Praktische artikelen over kaartverkoop, ticketprijzen, promotie en de deur van je event. Geschreven voor organisatoren van kleine en middelgrote events.',
    intro: 'Praktische stukken over kaartverkoop, prijzen, promotie en de deur van je event.', knoppen: false, datum: artikelen[0].datum, bijgewerkt: artikelen[0].bijgewerkt || artikelen[0].datum, uit: 'blog/index.html',
    body: `<section class="sectie-krap"><div class="wrap"><ul class="blog-lijst">${artikelen.map(blogKaart).join('')}</ul></div></section>` };
  extra.push(p); perPad.set(p.pad, p);
}
if (hulp.length) {
  const GROEPEN = ['Beginnen', 'Tickets en shop', 'Betalen', 'Aan de deur en daarna', 'Zakelijke events'];
  const groepen = new Map(GROEPEN.map((g) => [g, []]));
  for (const hp of hulp.sort((a, b) => (a.volgorde || 99) - (b.volgorde || 99) || a.kop.localeCompare(b.kop))) { const g = hp.groep || 'Algemeen'; if (!groepen.has(g)) groepen.set(g, []); groepen.get(g).push(hp); }
  const laatste = hulp.map((x) => x.bijgewerkt || x.datum).sort().pop();
  const p = { pad: '/hulp/', soort: 'pagina', titel: 'Hulp bij Actigate: van account tot scannen aan de deur', kop: 'Hulp', kruimel: 'Hulp', ogslug: 'hulp',
    beschrijving: 'Stap voor stap uitleg bij Actigate: je account en eerste event, tickets en kortingscodes, de shop op je site, betalingen, scannen aan de deur en zakelijke events.',
    intro: 'Stap voor stap uitleg, van je eerste event tot scannen aan de deur.', knoppen: false, datum: laatste, uit: 'hulp/index.html',
    body: [...groepen].filter(([, l]) => l.length).map(([g, l]) => `<section class="sectie-krap"><div class="wrap"><div class="sectie-kop"><h2 class="h h2">${esc(g)}</h2></div><ul class="kaarten">${l.map(kaart).join('')}</ul></div></section>`).join('\n') };
  extra.push(p); perPad.set(p.pad, p);
}

// ---------- schrijven ----------
const schrijf = (rel, inhoud) => {
  const doel = path.join(UIT, rel);
  fs.mkdirSync(path.dirname(doel), { recursive: true });
  const oud = fs.existsSync(doel) ? fs.readFileSync(doel, 'utf8') : null;
  if (oud !== inhoud) fs.writeFileSync(doel, inhoud);
  return oud !== inhoud;
};
if (fouten.length) {
  console.error(`\n${fouten.length} fout(en), er is niets geschreven:\n` + fouten.map((e) => '  FOUT  ' + e).join('\n'));
  if (waarschuwingen.length) console.error(waarschuwingen.map((w) => '  let op  ' + w).join('\n'));
  process.exit(1);
}
const alles = [...paginas, ...extra];
let gewijzigd = 0;
for (const p of alles) if (schrijf(p.uit, bouwPagina(p))) gewijzigd++;

const index = alles.filter((p) => !p.noindex).sort((a, b) => a.pad.localeCompare(b.pad));
schrijf('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${index.map((p) => `  <url><loc>${SITE}${p.pad}</loc><lastmod>${p.bijgewerkt || p.datum}</lastmod></url>`).join('\n')}\n</urlset>\n`);
schrijf('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
if (artikelen.length) {
  schrijf('blog/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="nl">\n  <title>${NAAM} blog</title>\n  <id>${SITE}/blog/</id>\n  <link href="${SITE}/blog/"/>\n  <link rel="self" href="${SITE}/blog/feed.xml"/>\n  <updated>${artikelen[0].datum}T08:00:00+01:00</updated>\n  <author><name>Redactie ${NAAM}</name></author>\n${artikelen.slice(0, 30).map((a) => `  <entry>\n    <title>${esc(a.kop)}</title>\n    <id>${SITE}${a.pad}</id>\n    <link href="${SITE}${a.pad}"/>\n    <published>${a.datum}T08:00:00+01:00</published>\n    <updated>${a.bijgewerkt || a.datum}T08:00:00+01:00</updated>\n    <summary>${esc(a.beschrijving)}</summary>\n  </entry>`).join('\n')}\n</feed>\n`);
}
const groep = (t, l) => (l.length ? `\n## ${t}\n\n${l.map((p) => `- [${p.kop || p.titel}](${SITE}${p.pad}): ${p.beschrijving}`).join('\n')}\n` : '');
schrijf('llms.txt', `# ${NAAM}\n\n> ${NAAM} is een Nederlands self-service ticketplatform van The Grape Agency. Een organisator maakt gratis een account, bouwt zijn ticketshop door te chatten met een assistent, zet de shop met twee regels code op zijn eigen site en scant tickets aan de deur zonder app. Geen abonnement en geen opstartkosten: de koper betaalt € 1,00 servicekosten per betaald ticket. Voor zakelijke events is er gastregistratie met uitnodigingen, badges en inchecken.\n${groep('Product', index.filter((p) => p.soort !== 'artikel' && p.soort !== 'hulp'))}${groep('Hulp', index.filter((p) => p.soort === 'hulp'))}${groep('Blog', artikelen)}`);

if (UIT !== REPO) fs.cpSync(path.join(REPO, 'm'), path.join(UIT, 'm'), { recursive: true });

const totaal = alles.reduce((s, p) => s + (p.woorden || 0), 0);
console.log(`${alles.length} pagina's (${artikelen.length} artikelen, ${hulp.length} hulp), ${totaal} woorden, ${gewijzigd} bestand(en) gewijzigd${UIT !== REPO ? ' in ' + UIT : ''}.`);
if (waarschuwingen.length) console.log(waarschuwingen.map((w) => '  let op  ' + w).join('\n'));
if (STRENG && waarschuwingen.length) process.exit(1);
