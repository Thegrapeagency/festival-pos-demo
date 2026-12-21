# De marketingsite van Actigate: redactiehandleiding

Alles wat een bezoeker ziet vóór hij inlogt (homepage, landingspagina's, blog, hulp) komt uit deze map.
Bronnen staan in `site/inhoud/`, de generator `site/bouw.mjs` maakt er statische HTML van in de root van de repo.
Die uitvoer staat in git en gaat live bij een merge naar `main`. Vercel heeft geen build-stap.

```
node site/bouw.mjs --controleer site/inhoud/blog/mijn-artikel.html   # één bron nakijken, schrijft niets
node site/bouw.mjs --uit /tmp/uit                                    # alles bouwen naar een losse map om te bekijken
node site/og.mjs                                                     # deelafbeeldingen maken voor nieuwe pagina's
node site/bouw.mjs                                                   # alles bouwen naar de repo (daarna committen)
```

Bekijken: `python3 -m http.server 8900 --directory /tmp/uit` en open `http://localhost:8900/start/` (de homepage) of `/blog/`.

## Een bron

Elk bestand in `site/inhoud/` is een HTML-fragment dat begint met een commentaarblok met JSON:

```html
<!--
{
  "pad": "/blog/early-bird-tickets/",
  "soort": "artikel",
  "titel": "Early bird tickets: zo zet je ze slim in",
  "kop": "Early bird tickets: zo zet je ze slim in",
  "beschrijving": "Wanneer een early bird werkt, hoeveel korting je geeft en hoe lang hij loopt. Met een rekenvoorbeeld voor een event met 400 bezoekers.",
  "intro": "Een early bird haalt geld en zekerheid naar voren. Maar te veel korting kost je meer dan het oplevert.",
  "categorie": "Kaartverkoop",
  "datum": "2026-12-21",
  "faq": [{ "v": "Hoeveel korting geef je op een early bird?", "a": "Meestal 15 tot 25 procent." }]
}
-->
<p>Eerste alinea…</p>
<h2>Tussenkop</h2>
```

| veld | verplicht | uitleg |
|---|---|---|
| `pad` | ja | Adres op de site, begint en eindigt met `/`, kleine letters en streepjes. Blog: `/blog/<slug>/`, hulp: `/hulp/<slug>/`. |
| `soort` | nee | `pagina` (landingspagina, standaard), `artikel` (blog), `hulp` (helpartikel) of `vrij` (alleen de homepage). |
| `titel` | ja | De `<title>`, hoogstens 60 tekens. " · Actigate" komt er vanzelf achter. Zet het zoekwoord vooraan. |
| `kop` | ja | De h1. Mag gelijk zijn aan de titel. |
| `beschrijving` | ja | Metabeschrijving, 120 tot 160 tekens, een hele zin die zegt wat de lezer krijgt. |
| `intro` | artikel: ja | De inleiding onder de kop (1 tot 3 zinnen). |
| `datum` | ja | `JJJJ-MM-DD`. `bijgewerkt` zet je erbij als je later inhoudelijk wijzigt. |
| `categorie` | artikel: ja | Eén van: `Kaartverkoop`, `Prijzen`, `Promotie`, `Aan de deur`, `Organiseren`, `Zakelijke events`. |
| `label` | nee | Klein regeltje boven de h1 van een landingspagina. |
| `faq` | nee | Lijst van `{ "v": vraag, "a": antwoord }`. Komt onderaan de pagina én als FAQPage in de gestructureerde gegevens. Het antwoord mag `<a>` bevatten. |
| `verwant` | nee | Lijst van paden voor "Meer hierover" / "Lees ook". Artikelen krijgen vanzelf drie andere artikelen. |
| `groep`, `volgorde` | hulp | Onder welk kopje het artikel op `/hulp/` staat en op welke plek. |
| `zakelijk` | nee | `true`: de knoppen gaan naar een account voor zakelijke events. |
| `tweedeknop` | nee | `["/pad/", "Tekst"]`: tweede knop in de kop van een landingspagina. |
| `kaart`, `kaarttekst` | nee | Korte titel en tekst als de pagina als kaart op een andere pagina staat. |
| `noindex` | nee | `true`: niet in zoekmachines en niet in de sitemap. |

De generator zet zelf: canonical, Open Graph, gestructureerde gegevens (Organization, BreadcrumbList, BlogPosting, FAQPage), kruimelpad, menu, voet, sitemap, feed, `llms.txt`, leestijd en het blokje "Probeer het met je eigen event".

## Bouwstenen (klassen uit `/m/site.css`)

Gebruik geen `style="…"` en geen eigen `<style>` of `<script>`. Een artikel of hulpartikel is gewone HTML (`<p>`, `<h2>`, `<h3>`, `<ul>`, `<ol>`, `<blockquote>`, `<strong>`, `<a>`), de opmaak komt uit `.prose`.

In lopende tekst:
- Kader met een tip of kernpunt: `<div class="kader"><strong>Vuistregel</strong><span>Tekst.</span></div>` (`kader kader-neutraal` voor een grijze variant)
- Rekenvoorbeeld: `<div class="reken"><div class="rij"><span>400 tickets × € 25,00</span><span>€ 10.000</span></div><div class="rij totaal"><span>Totaal</span><span>€ 10.000</span></div></div>`
- Tabel: `<div class="tabel-wrap"><table class="tabel"><thead><tr><th>…</th></tr></thead><tbody><tr><th>rij</th><td class="num">€ 1,00</td></tr></tbody></table></div>`
- Code: `<pre><code>…</code></pre>` (tekens `<` en `>` als `&lt;` en `&gt;`)

Op een landingspagina (`soort: pagina`) bestaat de body uit secties:

```html
<section class="sectie sectie-lijn">          <!-- sectie-lijn: lijn erboven; sectie-vlak: lichtgrijs vlak -->
  <div class="wrap">
    <div class="sectie-kop"><h2 class="h h2">Kop</h2><p class="muted">Optionele toelichting.</p></div>
    … één van de blokken hieronder …
  </div>
</section>
```

- Stappen: `<ol class="stappen"><li><h3>…</h3><p>…</p></li></ol>` (nummers komen vanzelf)
- Kenmerken in rijen: `<ul class="rijen"><li><b>…</b><span>…</span></li></ul>`
- Kaarten met link: `<ul class="kaarten"><li><a class="kaart" href="/pad/"><b>…</b><span>…</span><span class="meer">Lees verder</span></a></li></ul>`
- Twee kolommen: `<div class="duo"><div class="duo-tekst"><h2 class="h h2">…</h2><p class="muted">…</p></div><ul class="vinkjes"><li>…</li></ul></div>`
- Opties naast elkaar: `<div class="opties"><article class="optie"><h3>…</h3><p>…</p><p class="noot">…</p></article></div>`
- Donkere band met code: `<div class="band"><div class="band-tekst"><b>…</b><span>…</span></div><pre class="code"><code>…</code></pre></div>`
- Lopende tekst in een sectie: `<div class="wrap wrap-smal"><div class="prose">…</div></div>`
- Knoppen: `<div class="knoppen"><a class="knop knop-primair" href="/dashboard/#/signup">Maak gratis een account</a><a class="knop" href="/prijzen/">Bekijk de prijs</a></div>`

Het menu, de voet, de veelgestelde vragen, "Meer hierover" en het donkere slotblok met het invoerveld komen vanzelf.

## Schrijfregels

1. Nederlands, je-vorm, voor organisatoren van kleine en middelgrote events. Schrijf zoals je het een collega uitlegt.
2. Geen gedachtestreepjes (— of –): de bouw keurt ze af. Geen retorische vragen, geen clichés, geen uitroeptekens, geen zelfbedachte slogans, geen "in de wereld van vandaag".
3. Concreet boven abstract: bedragen, aantallen, voorbeelden, stappen. Een rekenvoorbeeld zegt meer dan een bijvoeglijk naamwoord.
4. **Beweer niets wat het product niet kan.** Wat Actigate wel en niet doet staat in `site/FEITEN.md`. Staat het daar niet, kijk dan in de code of laat het weg.
5. **Verzin geen klanten, citaten, reviews, cijfers of onderzoeken.** Actigate is nieuw; schrijf dat niet weg en dik niets aan. Een feit over de markt of over een andere aanbieder heeft een bron (link naar de officiële pagina) en een datum, of het staat er niet.
6. Noem andere aanbieders alleen zakelijk en feitelijk. Geen waardeoordelen over concurrenten.
7. Bedragen als `€ 1,00` (spatie na het euroteken, komma). Data voluit: 26 juni 2027.
8. Elke pagina linkt naar minstens twee andere pagina's op de site, met een linktekst die zegt wat je er vindt (niet "klik hier").
9. Eén onderwerp en één zoekintentie per pagina. Het zoekwoord staat in de titel, de h1, de eerste alinea en een tussenkop, in gewone zinnen.
10. Geen juridisch of fiscaal advies als zekerheid: bij btw, regels en vergunningen verwijs je naar de bron (Belastingdienst, ACM, gemeente) en zeg je dat de lezer het moet nagaan.

## Nieuwe pagina in het menu of de voet

De lijsten `NAV` en `VOET` staan bovenin `site/bouw.mjs`. Een link naar een pagina die nog niet bestaat wordt vanzelf weggelaten.

## Publiceren

1. `node site/bouw.mjs --controleer <bron>` tot er geen fouten en geen meldingen meer zijn.
2. `node site/og.mjs` en daarna `node site/bouw.mjs`.
3. Bekijk de pagina op 1440 en 390 pixels breed.
4. Commit de bron én de uitvoer op een eigen branch en maak een pull request. Merge naar `main` is live.
