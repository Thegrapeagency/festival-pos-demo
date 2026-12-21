# Actigate (ticketplatform) en de festival-POS demo

Deze repo bevat twee dingen:

1. **Actigate**: self-service ticketplatform van The Grape Agency. Een organisator maakt zelf een account, richt events en tickets in, zet zijn huisstijl erop, plakt een embed-code op zijn eigen site en verkoopt. Mappen: `site/` (bron en generator van de marketingsite), `m/` (stijl, script, lettertypen en beelden van de marketingsite), de gegenereerde pagina's (`start/`, `functies/`, `prijzen/`, `zakelijk/`, `blog/`, `hulp/` en de rest), `dashboard/`, `t/` (shop, ticketpagina, scanner, ontwerpsysteem), `embed.js`, `entree-config.js`.
2. **De oudere festival-POS demo**: `admin/`, `pos/`, `meekijk/`, `index.html`, `shop.html`, `tickets.html`. Gebouwde bestanden die `deploy.sh` vanaf Milans Mac uit een lokale map overschrijft. Niet met de hand aanpassen.

De technische namen heten nog `entree` (functies `entree_*`, edge function `entree`, `window.ENTREE`). Dat is bewust zo gelaten; alleen de zichtbare naam is Actigate.

## Waar het draait

- **actigate.nl**: Vercel-project `actigate` (team "thegrapeagency's projects"), gekoppeld aan deze repo. Elke merge naar `main` gaat direct live. De homepage staat op `/`: `vercel.json` serveert daar `start/index.html` en stuurt `/start/` door naar `/`. Het bestand `index.html` in de hoofdmap is de POS-demo en gaat niet mee naar Vercel (`.vercelignore`). `www` stuurt door naar het hoofddomein. DNS staat bij Hostnet.
- **GitHub Pages** (`thegrapeagency.github.io/festival-pos-demo`): dezelfde bestanden, blijft bestaan voor de POS-demo en oudere links. Zet hier geen eigen domein op: dat verhuist ook de kassa-demo en breekt de hoogte-afstemming van shops die op het oude adres zijn ingebed.
- **Backend**: Supabase-project `nvdw-partnerportal`, schema `festival_pos`. De code staat in de repo `Thegrapeagency/Nachtvandewijn-website`: `supabase/migrations/2026111*_entree_*.sql`, `supabase/functions/entree/` (`index.ts`, `handler.ts`, `assistant.ts`) en de lokale testomgeving in `supabase/entree-dev/` (README met het volledige API-contract). Alles is uitgerold en gemerged.

## Voorkant

Statische HTML, CSS en vanilla JavaScript (ES-modules), geen build-stap, geen packages.

- `entree-config.js`: Supabase-adres, publieke sleutel, `BRAND_NAME`, `BASE_URL` (leeg = automatisch).
- `t/platform.css`: ontwerpsysteem. Petrol, crème en een zacht oranje accent. Barlow Condensed (vet, hoofdletters) voor koppen en Barlow voor tekst: robuust en stoer, niet chic. De signatuur is het kader: doorlopende lijnen met vakken en een oranje merkteken op de hoeken (zie `dashboard/`). Geen poort-ornament, ruiten of dubbele lijnen op nieuwe schermen. Het beeldmerk is een ticket met een tekstballon; het grote ornament is een chatvenster uit kaderlijnen (`t/platform.js`).
- Kleuren gebruik je via rollen, niet direct via het palet: `--ink`, `--ink2`, `--head`, `--link`, `--paper`, `--cream`, `--sand`, `--raise`, `--line`, `--edge-*`, `--on-dark`. Het blok `:root[data-theme="dark"]` zet ze om naar donker. Vaste petrolvlakken (bovenbalk, hero) gebruiken `--petrol-800/900/950` met `--on-dark` als tekstkleur.
- `t/theme.js`: licht of donker, volgt het apparaat en onthoudt een eigen keuze. Staat in de `<head>`.
- De shop, de ticketpagina en de scanner (`t/`) draaien in de huisstijl van de organisator en wisselen niet mee met licht en donker.
- `dashboard/js/`: `app.js` (kader en routes), `api.js`, `ui.js`, `store.js`, `auth.js`, `home.js`, `event.js`, `brand.js`, `palette.js`, `orders.js`, `payouts.js`, `assistant.js`, `tracking.js`, `platformcockpit.js`, `voorbeeld.js`, `voorbeeld-platform.js`.
- Voorbeeldmodus: `dashboard/?voorbeeld=nieuw|actief|inloggen|aanmelden|platform` toont het dashboard met voorbeelddata, zonder serververzoeken. Handig om schermen te bekijken en te screenshotten zonder backend.

## Marketingsite

De openbare site (homepage, productpagina's, doelgroeppagina's, blog, helpcentrum) is statisch en wordt gegenereerd. Er is geen build-stap bij het uitrollen: de gegenereerde bestanden staan in de repo.

- Bron: `site/inhoud/` (fragmenten met JSON-frontmatter: `home.html`, `paginas/`, `blog/`, `hulp/`). Schrijfregels en opmaak: `site/README.md`. Wat het product wel en niet kan, en dus wat je mag beweren: `site/FEITEN.md`.
- Bouwen: `node site/bouw.mjs` schrijft elke pagina naar `<pad>/index.html` (de homepage naar `start/index.html`), plus `sitemap.xml`, `robots.txt`, `llms.txt`, `blog/feed.xml` en de overzichten `/blog/` en `/hulp/`. Met `--streng` falen ook waarschuwingen, met `--controleer <bestand>` controleer je één bron, met `--uit <map>` bouw je naar een losse map om te bekijken.
- Deelbeelden: `node site/og.mjs` maakt per pagina een kaart in `m/og/` (Playwright). `--alles` maakt ze allemaal opnieuw.
- Pas een gegenereerde pagina nooit met de hand aan. Wijzig de bron, bouw opnieuw en commit bron en uitvoer samen.
- Ontwerp: `m/site.css` en `m/site.js`. Wit, inkt en petrol, Geist (zelf gehost in `m/fonts/`), product eerst. Dit is een ander systeem dan `t/platform.css` van het dashboard. De map `site/` gaat niet mee naar Vercel.
- Op de site staan geen namen of prijzen van concurrenten, geen verzonnen klanten of cijfers, en geen "goedkoopste", "enige" of "eerste".
- De shop toont de prijs inclusief servicekosten (eis van de ACM: verplichte kosten per kaartje horen in de eerste prijs die de koper ziet). De organisator stelt € 19,50 in, de koper ziet € 20,50 met "incl. € 1,00 servicekosten".

## Positionering

Actigate presenteert zich als ticketshop die je bouwt door te chatten, niet als klassieke ticketprovider. De assistent staat centraal: het chatvenster op de landingspagina (wat je daar typt gaat via `localStorage` `actigate_start_prompt` mee naar de welkomststap), de welkomststap "Vertel wat je organiseert", de vraagbalk op de startpagina van het dashboard (`askBar` in `home.js`) en het paneel rechts (`assistant.js`, `assistantAsk()`). Vaste boodschap: geen abonnement en geen opstartkosten, de koper betaalt de servicekosten. Beloof niets wat de assistent niet kan (zie de tools in `assistant.ts`).

## Zakelijke events: gasten registreren

Een event is van het soort `tickets` of `registratie` (kolom `events.kind`). Bij registratie verkoopt de organisator niets maar melden gasten zich aan. Een aanmelding is technisch een bestelling met precies één ticket; een registratietype is een tickettype. Daardoor werken scannen, mails, huisstijl en embed ook hier.

- Landingspagina: `zakelijk/` (eigen pagina met rekenhulp). Knoppen gaan naar `dashboard/?soort=zakelijk#/signup` en zetten `localStorage` `actigate_start_kind`.
- Dashboard: `reg.js` (soort kiezen, instellingen), `guests.js` (gastenlijst, importeren, uitnodigen, mailen, export), `badges.js`, `program.js` (tabblad Programma), `survey.js` (tabblad Enquête), `credits.js` (tegoed, route `#tegoed`), `platformbilling.js` (platformbeheer voor tegoed, onderdeel van `#/platform`). Voorbeeld: `dashboard/?voorbeeld=zakelijk`.
- Publiek: `t/shop.js` in registratiemodus (ook met persoonlijke link `?u=<token>` en `&afmelden=1`), `t/ticket.js` (aanmelding met QR, agenda, afmelden, programma wijzigen), `t/sessies.js` (de keuzelijst met sessies, gedeeld door shop en ticket), `t/enquete.html` en `t/enquete.js` (enquête invullen via een persoonlijke link), `t/gasten.html` (deelnemerslijst: alleen wie wil, nooit e-mailadressen, bericht via mail), `t/badge.js` (badges tekenen en printen: A6, kaart, etiket), `t/scan.js` (zoeken op naam, badge printen, aanmelden aan de deur).
- Prijs: 25 aanmeldingen gratis per organisatie, daarna één tegoed per aanmelding op een gratis type. Bundels exclusief btw: 25 voor € 23,75, 100 voor € 89, 500 voor € 395, 2000 voor € 1.190. Afmelden geeft het tegoed terug. Betaalde types kosten geen tegoed (gewone servicekosten). Tegoed op: het formulier sluit.
- Backend: `supabase/migrations/20261129120000_entree_zakelijk.sql` en `supabase/functions/entree/zakelijk.ts` in `Nachtvandewijn-website`. Volledig additief: geen bestaande `entree_*` functie is vervangen. Contract en tests: `supabase/entree-dev/README.md`, `zakelijk-test.mjs`, `e2e-zakelijk.mjs`.
- Tegoed afrekenen gaat via Mollie zodra er een sleutel is: gekoppeld in het platformscherm, of als secret `ENTREE_MOLLIE_API_KEY` bij de function (dat gaat voor). Zonder sleutel wordt op factuur besteld: het tegoed staat er direct, de factuur gaat per mail met een kopie naar `INVOICE_EMAIL` uit `app_config`, en een platformbeheerder boekt hem af in het platformscherm (Platformbeheer, blok Bestellingen op factuur).
- Goedkeuren en wachtlijst: twee instellingen per event (`reg.approval`, `reg.waitlist`, standaard uit) die alleen voor gratis types gelden. Met goedkeuren doet een gast een aanvraag die de organisator op het tabblad Gasten goedkeurt of afwijst; een aanvraag of een plek op de wachtlijst is nog geen aanmelding en kost geen tegoed, dat gebeurt pas bij goedkeuren of doorschuiven. De wachtlijst schuift vanzelf door als een gast zich afmeldt en goedkeuren uit staat; na een annulering in het dashboard roept de voorkant `waitlist-run` aan. Backend: migratie `20261130120000_entree_wachtlijst_goedkeuren.sql` (tabel `reg_requests`) en de acties `request-decide` en `waitlist-run` in `zakelijk.ts`.
- Programma: de organisator zet sessies op het tabblad Programma (titel, spreker, zaal, tijd, maximum). Sessies met dezelfde ronde sluiten elkaar uit, sessies zonder ronde kiest een gast vrij. Gasten kiezen bij het aanmelden en wijzigen hun keuze tot de start van het event op hun eigen aanmelding; een volle sessie is niet te kiezen. Het dashboard toont de bezetting, de deelnemers per sessie (CSV en presentielijst) en de sessies in het gastvenster en de export.
- Collega's mee aanmelden: instelling `reg.colleagues` (0 tot 9, standaard uit, alleen gratis types). Elke collega wordt een eigen aanmelding met eigen mail, QR-code en badge en kost één tegoed. Het is allemaal of niemand. In het dashboard staat bij de collega wie hem heeft aangemeld.
- Enquête na afloop: één enquête per event (sterren, aanbevelingsscore, keuze, open antwoord; anoniem kan). De organisator zet hem aan op het tabblad Enquête, verstuurt hem per mail met een persoonlijke link naar `t/enquete.html` en ziet de resultaten met export. Elke gast vult hem één keer in. Na de eerste reactie kan een vraag niet meer weg of van soort wisselen.
- Platformbeheer voor tegoed (`platformbilling.js`, alleen voor platformbeheerders): Mollie-sleutel koppelen en ontkoppelen, het rekeningnummer voor op onbetaalde facturen, facturen en creditnota's als pdf, facturen afboeken, herinneringen (dagelijks via pg_cron na 14, 21 en 28 dagen, aan en uit te zetten, en met de hand per factuur), terugbetalen met een creditnota (deels of geheel, met terugstorting via Mollie als daar betaald is; een onbetaalde factuur vervalt in zijn geheel), en de boekhouding: alle facturen en alle creditnota's per periode, btw per kwartaal en de opgaaf ICP, elk met een CSV-export.
- Btw: Nederland 21%. Een bedrijf in een ander EU-land met een btw-nummer dat klopt bij VIES krijgt de btw verlegd, zonder btw-nummer 21%. Buiten de EU geen Nederlandse btw. De organisator kiest het land bij de factuurgegevens in Tegoed.
- Backend hiervan: migraties `20261201120000_entree_programma_enquete.sql` en `20261202120000_entree_platform_mollie.sql`, de acties in `zakelijk.ts` en de pdf's in `factuur.ts`. Tests: `zakelijk-test.mjs`, `platform-test.mjs` (tegen een tweede server zonder platformsleutel: `PORT=8788 NO_PLATFORM_KEY=1 node server.mjs`) en `e2e-zakelijk.mjs` (gebruikt beide servers).

## Platformcockpit: klanten zien, opvolgen en mailen

Platformbeheer (`#/platform`, alleen voor platformbeheerders) heeft zes tabs: Overzicht, Klanten, Berichten, Servicekosten, Uitbetalingen en Tegoed. De laatste twee zijn de bestaande schermen uit `payouts.js` en `platformbilling.js`. De rest staat in `platformcockpit.js`. Voorbeeld met verzonnen klanten: `dashboard/?voorbeeld=platform` (`voorbeeld-platform.js`).

- Overzicht: tegels, de trechter van account naar eerste verkoop (account, event, tickets, betaling, live, verkoop; een klant telt in de verste fase die hij bereikt heeft), zes weekgrafieken met tabelweergave en de lijst Opvolgen. In Opvolgen staat wie een actie heeft die vandaag of eerder gepland is, en elk account van twee tot dertig dagen oud dat nog geen event heeft en de status Nieuw of In gesprek.
- Klanten (`#/platform/klanten`, klantpagina `#/platform/klant/<id>`): zoeken, filteren op fase en status, CSV. Op de klantpagina: opvolging (status, eigenaar, contactpersoon, volgende actie), notities, events, servicekosten per maand, verstuurde berichten en een tijdlijn.
- Interne en testorganisaties tellen nergens mee en krijgen geen bericht naar een selectie of segment. De markering staat op de klantpagina. Alleen organisaties met de module ticketing staan in de cockpit.
- Berichten: een mail aan één klant, een selectie of een segment. Je ziet altijd eerst het aantal ontvangers en een voorbeeld; er gaat niets weg zonder bevestiging. Hoogstens 200 ontvangers per bericht. `{organisatie}` en `{voornaam}` worden ingevuld; de voornaam komt uit de contactpersoon, want het aanmeldformulier vraagt geen naam. Elke mail staat in het logboek.
- Mails bij een nieuwe aanmelding: een melding aan ons en een welkomstmail aan de klant. Beide staan standaard uit en zet je aan op het tabblad Berichten. De welkomstmail gaat alleen uit als er een antwoordadres is ingevuld. pg_cron kijkt elke tien minuten of er iets te versturen is.
- Servicekosten: per maand en per organisatie, met de route (eigen Mollie: nog te factureren; via het platform: ingehouden bij de uitbetaling) en een CSV. Het scherm factureert niet, mailt niet en verplaatst geen geld, en houdt niet bij wat al gefactureerd is.
- Backend: migratie `20261221120000_entree_platform_cockpit.sql` (tabellen `platform_org_meta`, `platform_notes`, `platform_messages`, `platform_activity`; functies `entree_platform_overview`, `_orgs`, `_org_get`, `_org_save`, `_note_save`, `_note_delete`, `_fees`, `_messages`, `_message_recipients`, `_signup_settings` en `_signup_settings_save`) en `supabase/functions/entree/platform.ts` (acties `platform-message` en `platform-signups`). Volledig additief. Contract en test: `supabase/entree-dev/README.md` en `cockpit-test.mjs`.

## Backend in het kort

- Alle logica zit in Postgres-functies `festival_pos.entree_*` met één jsonb-parameter, `security definer`, met een eigen controle op de organisatie. Rechten: niets voor anonieme bezoekers, dashboardfuncties voor ingelogde gebruikers, de rest alleen voor de edge function.
- Edge function `entree`, acties via `?a=`: shop, order, status, demo-pay, webhook, scan, reset-request, reset-confirm, connect, disconnect, refund, resend, transfer, assistant, platform-message, platform-signups.
- Een event dat niet live staat, is alleen met een voorbeeldlink te openen. Bestellingen daar zijn testbestellingen en tellen nergens in mee.
- Betalen: eigen Mollie-sleutel van de organisator, of via het platform met een wekelijkse uitbetaling. Dat laatste staat uit tot `ENTREE_MOLLIE_API_KEY` en `ENTREE_PLATFORM_PAYMENTS=on` bij de function staan.
- Chat-assistent in het dashboard (Claude, via de officiële SDK). Alleen ticketing: events, tickets, kortingscodes, huisstijl. Geen verwijderen, terugbetalen of betaalinstellingen; live zetten alleen via een bevestigknop. Begrensd per dag en per maand per organisatie.
- Trackinglinks (`via=<code>`) en ticket overdragen. Voor TicketSwap is geen openbare API gevonden; dat vraagt een partnerschap.

## Testen

In `Nachtvandewijn-website/supabase/entree-dev/`: een lokale Postgres plus `server.mjs` (nabootsing van Supabase, Mollie, mail en Claude). `./reset-db.sh`, daarna `node server.mjs`, daarna `api-test.mjs`, `zakelijk-test.mjs`, `cockpit-test.mjs`, `e2e-public.mjs`, `e2e-dashboard.mjs` en `e2e-zakelijk.mjs`, en `platform-test.mjs` tegen de tweede server. Controleer gewijzigde JavaScript minstens met `node --check` en bekijk schermen in beide weergaven via de voorbeeldmodus.

## Schrijfstijl

Nederlands, je-vorm. Geen gedachtestreepjes in zinnen, geen clichés, geen retorische vragen. Concreet boven abstract. Beweer in de app niets over beveiliging of opslag wat de code niet waarmaakt.

## Open punten (stand 21 december 2026)

- **De edge function `entree` is nog niet opnieuw uitgerold.** De cockpit-migratie staat in productie (21 december 2026, in drie delen toegepast en per functie vergeleken met de geteste versie), maar de function met `platform.ts` nog niet. Tot die tijd werkt alles in de cockpit behalve mailen, en wijzen ticketmails en wachtwoordmails nog naar het oude adres. Uitrollen vanuit `Nachtvandewijn-website`: `supabase functions deploy entree --project-ref snfojphxsbzfewwfbfka`. De nieuwe versie heeft `https://actigate.nl` als standaardadres; controleer dat de secret `ENTREE_BASE_URL` niet op iets anders staat.
- **Servicekosten innen.** Een organisator met een eigen Mollie-sleutel ontvangt het hele bedrag, inclusief de servicekosten. Actigate krijgt die alleen via een factuur die nog met de hand gemaakt moet worden (overzicht en CSV staan in de cockpit). Uitbetalen via het platform staat uit. Nog te beslissen: welke route de standaard wordt, of € 1,00 inclusief of exclusief btw is, en dat `platform_fee_report()` terugbetaalde bestellingen nog meetelt.
- **Voorwaarden en privacy zijn een concept** en zo gelabeld. Laten toetsen, samen met een verwerkersovereenkomst voor organisatoren.
- **Er staat geen contact- of supportadres op de site.** Zodra er een adres is: voettekst, hulppagina's, voorwaarden, privacy en het antwoordadres in de cockpit (tabblad Berichten).
- De zin over Nacht van de Wijn op de homepage is nog niet door Milan bevestigd.
- Twee testorganisaties met de naam `Actigate rooktest …` en hun twee `rooktest-…@example.com`-logins staan nog in productie. Ze zijn in de cockpit als intern gemarkeerd. Verwijderen vraagt een nieuw akkoord.
- Het Vercel-team staat op Hobby; voor een betaald platform is Pro nodig.
- Mailen vanaf `@actigate.nl` vraagt DNS-records van Resend. SPF staat nu op alleen Hostnet met `-all` en DMARC op `reject`. Mails gaan nu uit vanaf `tickets@send.nachtvandewijn.nl`.
- Er is één platformbeheerder (het account van Milan), met een rij in `admins`.
- In het product gevonden en niet opgelost: een event kan live met een testsleutel van Mollie; de Meta Pixel laadt zonder toestemmingsvraag; een overgedragen ticket blijft geldig als de oorspronkelijke bestelling wordt terugbetaald; het btw-tarief van een event is alleen een etiket; de tekst van de welkomstmail staat vast in `platform.ts`.
- Niet getest: een betaling met een echte Mollie-sleutel, een echte telefoon (iOS Safari, camera-scanner), de chat-assistent en de pop-ups in de donkere weergave, en echte verzending via Resend vanuit de cockpit.
- Nog te beslissen: of de assistent bij "verwijder" alleen uitlegt in plaats van het ticket op inactief te zetten.
- Het record `*.actigate.nl` in de DNS is niet nodig.
- De externe bronnen in de blogartikelen zijn via de zoekindex gecontroleerd, niet op de pagina zelf.
