#!/usr/bin/env node
// Maakt de deelafbeeldingen (1200 × 630) voor elke pagina, plus het logo en het icoon voor telefoons.
// Draait lokaal met Playwright (niet op Vercel). Bestaande afbeeldingen blijven staan, tenzij je --alles meegeeft.
//   node site/og.mjs            alleen wat ontbreekt
//   node site/og.mjs --alles    alles opnieuw
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const HIER = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HIER, '..');
const ALLES = process.argv.includes('--alles');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const font = (f) => 'data:font/woff2;base64,' + fs.readFileSync(path.join(REPO, 'm/fonts', f)).toString('base64');
const MARK = (px, kleur = '#0F5C66') => `<svg width="${px}" height="${px}" viewBox="0 0 32 32"><path fill="${kleur}" fill-rule="evenodd" d="M7 4H25a3 3 0 0 1 3 3V12.5a3.5 3.5 0 0 0 0 7V25a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V19.5a3.5 3.5 0 0 0 0-7V7a3 3 0 0 1 3-3ZM11 10h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-4.5l-3.5 3v-3H11a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 11 10Z"/></svg>`;
const basis = `<style>@font-face{font-family:Geist;font-weight:100 900;src:url(${font('geist-latin.woff2')}) format("woff2")}*{box-sizing:border-box;margin:0}body{font-family:Geist,sans-serif;color:#101618;background:#fff}</style>`;

function kaart(p) {
  const kop = p.pad === '/' ? 'Bouw je ticketshop door te chatten' : (p.kop || p.titel);
  const label = p.soort === 'artikel' ? p.categorie : p.soort === 'hulp' ? 'Hulp' : (p.label || '');
  const groot = kop.length > 70 ? 54 : kop.length > 44 ? 64 : 76;
  return `<!doctype html><meta charset="utf-8">${basis}
<body style="width:1200px;height:630px;display:flex;flex-direction:column;justify-content:space-between;padding:64px 72px;background:#fff">
  <div style="display:flex;align-items:center;gap:14px;font-weight:700;font-size:34px;letter-spacing:-0.02em">${MARK(46)}Actigate</div>
  <div style="display:flex;flex-direction:column;gap:20px;max-width:1000px">
    ${label ? `<div style="font-size:26px;color:#0F5C66;font-weight:500">${esc(label)}</div>` : ''}
    <div style="font-size:${groot}px;line-height:1.04;font-weight:600;letter-spacing:-0.035em;text-wrap:balance">${esc(kop)}</div>
  </div>
  <div style="display:flex;justify-content:space-between;align-items:flex-end;border-top:2px solid #E6E9EA;padding-top:26px;font-size:26px;color:#4B5559">
    <span>Geen abonnement · € 1,00 servicekosten per betaald ticket, voor de koper</span><span style="color:#101618;font-weight:600">actigate.nl</span>
  </div>
</body>`;
}

// De bronnen lezen op dezelfde manier als bouw.mjs (alleen de kopregels zijn nodig).
function bronnen(dir) {
  const uit = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) uit.push(...bronnen(f));
    else if (e.name.endsWith('.html') && !e.name.startsWith('_')) {
      const m = fs.readFileSync(f, 'utf8').match(/^\s*<!--\s*(\{[\s\S]*?\})\s*-->/);
      if (m) try { uit.push(JSON.parse(m[1])); } catch { /* bouw.mjs meldt dit */ }
    }
  }
  return uit;
}
const paginas = bronnen(path.join(HIER, 'inhoud'));
paginas.push({ pad: '/blog/', kop: 'Blog over tickets verkopen en events organiseren' }, { pad: '/hulp/', kop: 'Hulp bij Actigate' });
const slug = (pad) => (pad === '/' ? 'home' : pad.replace(/^\/|\/$/g, '').replace(/\//g, '--'));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
fs.mkdirSync(path.join(REPO, 'm/og'), { recursive: true });
let n = 0;
for (const p of paginas) {
  if (!p.pad) continue;
  const doel = path.join(REPO, 'm/og', slug(p.pad) + '.png');
  if (fs.existsSync(doel) && !ALLES) continue;
  await page.setContent(kaart(p), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: doel });
  n++;
}
const icoon = async (doel, px, html) => {
  if (fs.existsSync(doel) && !ALLES) return;
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<!doctype html><meta charset="utf-8">${basis}<body style="width:${px}px;height:${px}px;display:grid;place-items:center;${html.bg}">${html.in}</body>`, { waitUntil: 'load' });
  await page.screenshot({ path: doel, omitBackground: !!html.doorzichtig });
  n++;
};
await icoon(path.join(REPO, 'm/apple-touch-icon.png'), 180, { bg: 'background:#0F5C66', in: MARK(132, '#fff') });
await icoon(path.join(REPO, 'm/logo.png'), 512, { bg: 'background:#0F5C66', in: MARK(380, '#fff') });
await browser.close();
console.log(`${n} afbeelding(en) gemaakt.`);
