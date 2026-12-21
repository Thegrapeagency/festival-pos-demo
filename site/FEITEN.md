# Wat Actigate wel en niet doet (stand 21 december 2026)

Dit is de bron voor alle teksten op de marketingsite. Staat iets hier niet, controleer het dan in de code
(`dashboard/js/`, `t/`, en de backend in de repo `Nachtvandewijn-website`, map `supabase/functions/entree/` en
`supabase/entree-dev/README.md`) of laat het weg. Werk dit bestand bij als het product verandert.

## Het bedrijf
- Actigate (actigate.nl) is een product van The Grape Agency, het bureau achter onder meer het festival Nacht van de Wijn. The Grape Agency doet de kaartverkoop van Nacht van de Wijn in eigen beheer (op een eigen systeem; dat is niet Actigate zelf). Toegestane zin: "Gemaakt door The Grape Agency, het team achter de eigen kaartverkoop van Nacht van de Wijn."
- Actigate is nieuw (live sinds november 2026). Er zijn nog geen klantverhalen, reviews of gebruikscijfers. Verzin ze niet en suggereer ze niet ("duizenden organisatoren", "bewezen" enz. mag niet).
- Er is geen telefonische helpdesk en geen genoemd contactadres op de site. Verwijs voor hulp naar `/hulp/` en naar de assistent in het dashboard. Noem geen e-mailadres of telefoonnummer.

## Tickets verkopen
- Een organisator maakt zelf gratis een account (organisatienaam, e-mail, wachtwoord) en kan daarna meteen beginnen.
- **Assistent** (een AI-assistent op basis van Claude) in het dashboard. Hij kan: het overzicht en een event bekijken, een event aanmaken en wijzigen, tickets aanmaken en wijzigen (prijs, voorraad, verkoopperiode), kortingscodes aanmaken en wijzigen, de huisstijl van de shop wijzigen (kleuren, lettertypes, afronding, lijst of kaarten, introtekst, taal) en voorstellen om de verkoop live te zetten. Live zetten gebeurt pas na een klik van de organisator op een bevestigknop. De assistent kan NIET: verwijderen, terugbetalen, betaalinstellingen wijzigen. Er is een limiet aan het aantal berichten per dag per organisatie. Alles wat de assistent doet, kan ook met de hand in het dashboard.
- Wat je op de homepage in het invoerveld typt, staat na het aanmelden klaar voor de assistent.
- **Events**: naam, datum en tijd (begin en eind), locatie, beschrijving, capaciteit. Meer events per organisatie; een event kan worden gearchiveerd.
- **Tickets** (tickettypes): naam, beschrijving, prijs (€ 0 tot € 10.000), voorraad (of onbeperkt), minimum en maximum per bestelling, verkoopperiode (begin en eind, dus early bird en regulier na elkaar), aantal personen per ticket (duoticket = 2, groepsticket), verborgen ticket (alleen zichtbaar met een kortingscode die voor dat ticket geldt), btw-tarief per ticket (9%, 21% of 0%/vrijgesteld), tekst "geldig op", volgorde, aan/uit.
- **Kortingscodes**: percentage of vast bedrag, maximaal aantal keer te gebruiken, looptijd, optioneel alleen voor bepaalde tickets.
- **Vragen bij de bestelling**: eigen velden (tekst, keuzelijst, vinkje), verplicht of optioneel. Bijvoorbeeld dieetwensen.
- **Huisstijl**: logo en omslagfoto uploaden, kleuren en lettertypes kiezen; de shop, de ticketpagina en de mail nemen die over. De assistent kan kleuren aanpassen.
- **Shop**: een losse link (`actigate.nl/t/?e=<event>`) of ingebed op de eigen site met twee regels code (`<div data-entree-shop="…"></div>` plus `<script async src="https://actigate.nl/embed.js"></script>`). De ingebedde shop past zijn hoogte vanzelf aan.
- **Voorbeeld en testbestelling**: zolang de shop niet live staat, is hij alleen met een voorbeeldlink te openen. Bestellingen daar zijn testbestellingen: zonder betaling, wel met ticket en mail, en ze tellen nergens in mee.
- **Koper**: bestelt zonder account, betaalt via Mollie, krijgt een mail met een link naar de ticketpagina; daar staan de tickets met QR-code. In de mail zelf staat geen QR-code en geen bijlage. Een ticket overdragen aan iemand anders doet de organisator in het dashboard, niet de koper zelf.
- **Betalen**: twee manieren. (1) Eigen Mollie-account koppelen met een API-sleutel: het ticketgeld komt rechtstreeks bij de organisator, de betaalmethoden zijn die van zijn Mollie-account (bijvoorbeeld iDEAL, creditcard, Bancontact), Mollie rekent zelf kosten per betaling, en de servicekosten worden achteraf gefactureerd. (2) Uitbetaling via het platform: kopers betalen aan Actigate, het saldo wordt wekelijks overgemaakt naar het IBAN van de organisator. Optie 2 staat nog niet voor iedereen aan; schrijf altijd: "Of deze optie voor jou aan staat, zie je in je dashboard bij Instellingen."
- **Bestellingen**: zoeken, filteren op status, een bestelling bekijken, de ticketmail opnieuw sturen, terugbetalen (hele bestelling), een ticket ongeldig maken of herstellen, met de hand inchecken, exporteren als CSV-bestand (te openen in Excel).
- **Scannen**: de organisator maakt scanlinks (maximaal 25 per event) en deelt die met deurmedewerkers. De scanner werkt in de browser van een telefoon met de camera, zonder app en zonder account. Een ticket dat al gescand is, geeft een melding. Scanlinks kun je uitzetten.
- **Cijfers**: bestellingen, omzet, verkochte tickets per dag, ingecheckt.
- **Trackinglinks**: een link met een code per kanaal (post, mail, partner); het dashboard toont kliks, bestellingen, tickets, omzet en conversie per link (maximaal 100 links per event). Een bestelling telt alleen mee als ze in hetzelfde bezoek wordt gedaan. Een Meta Pixel koppelen aan de shop kan ook (de organisator is dan zelf verantwoordelijk voor de cookiemelding).
- **Licht en donker**: het dashboard heeft een lichte en donkere weergave.

### Wat er (nog) niet is, dus niet beloven
- Geen stoelkeuze of zaalplattegrond met genummerde plaatsen.
- Geen eigen app voor iOS of Android, geen offline scannen.
- Geen kassa of pinbetaling aan de deur binnen Actigate (de aparte festivalkassa van The Grape Agency is een ander product; noem die niet).
- Geen wachtlijst bij uitverkochte betaalde tickets (wachtlijst bestaat alleen bij gratis aanmeldingen voor zakelijke events).
- Geen abonnementen, lidmaatschappen, strippenkaarten, merchandise of donaties als losse producten.
- Geen koppeling met TicketSwap, geen eigen doorverkoopplatform. Overdragen van een ticket kan wel.
- Geen automatische nieuwsbrief- of marketingmails naar kopers; geen koppelingen met Mailchimp, boekhoudpakketten of CRM.
- Taal: de organisator kiest per event Nederlands of Engels voor shop, ticketpagina en mails. De koper kan niet zelf wisselen. Het dashboard is Nederlands.
- Geen termijnbetaling, geen cadeaubonnen.
- Geen garantie op uptime, geen SLA, geen beweringen over beveiliging of certificering.

## Prijs voor tickets
- Geen abonnement, geen opstartkosten, geen kosten per maand.
- De koper betaalt **€ 1,00 servicekosten per betaald ticket**. Gratis tickets (€ 0) kosten niets. "Het actuele bedrag staat altijd in je dashboard."
- **De shop toont de prijs inclusief servicekosten** (besluit 21 december 2026, wordt tegelijk met deze site in de shop doorgevoerd). De organisator stelt € 19,50 in, de koper ziet vanaf het eerste scherm "€ 20,50" met eronder "incl. € 1,00 servicekosten". Reden: de ACM schrijft voor dat verplichte kosten per kaartje in de eerste getoonde prijs zitten (https://consument.acm.nl/prijzen-en-kosten/prijzen/prijsweergave-online-tickets-voor-evenementen). Schrijf dus nooit dat de servicekosten "er pas bij het afrekenen bij komen" of "als aparte regel bovenop de prijs" verschijnen. Schrijf: "de prijs in je shop is inclusief € 1,00 servicekosten".
- Bij een ticket voor meer personen (duoticket) rekent de shop de servicekosten per persoon: een duoticket voor twee is 2 × € 1,00.
- Met een eigen Mollie-account betaalt de organisator daarnaast de transactiekosten van Mollie zelf, volgens zijn eigen afspraak met Mollie. Noem geen Mollie-tarieven als vast gegeven; verwijs naar mollie.com.
- Rekenvoorbeelden mogen, zolang ze deze regels volgen (voorbeeld: jij stelt € 19,50 in, de koper ziet € 20,50 per ticket; 2 tickets = € 41,00, waarvan € 2,00 servicekosten; jij ontvangt € 39,00, min de transactiekosten van je betaalprovider als je je eigen Mollie-account gebruikt).
- Noem GEEN namen en GEEN bedragen van andere aanbieders. Het marktonderzoek kon geen enkele prijspagina live openen; alles komt uit een zoekindex en is dus niet goed genoeg om te publiceren. Beschrijf kostenmodellen in het algemeen. Zeg ook nooit dat Actigate goedkoper is dan anderen, of de enige of de eerste met een AI-assistent: dat klopt niet.

## Zakelijke events: gasten registreren
- Voor events waar je niets verkoopt maar gasten uitnodigt: congres, relatiedag, opening, kennissessie, personeelsfeest.
- Aanmeldpagina in eigen huisstijl met eigen vragen; registratietypes (bijvoorbeeld gast, spreker, pers); ook betaalde types kunnen (dan gelden de gewone servicekosten).
- Gastenlijst importeren, persoonlijk uitnodigen per mail met een persoonlijke link, herinneren, afmelden via de link.
- Goedkeuren (gast doet een aanvraag, organisator keurt goed of wijst af) en wachtlijst, alleen voor gratis types. De wachtlijst schuift vanzelf door bij een afmelding.
- Collega's mee aanmelden (0 tot 9, instelbaar).
- Programma met sessies (titel, spreker, zaal, tijd, maximum); gasten kiezen bij het aanmelden en kunnen tot de start wijzigen; bezetting en presentielijst per sessie.
- Badges printen in drie formaten (A6, kaart, etiket) met naam, bedrijf, functie en QR-code.
- Inchecken met de telefoon: scannen, zoeken op naam, badge printen aan de deur, aanmelden aan de deur.
- Deelnemerslijst waarop alleen gasten staan die dat willen, zonder e-mailadressen; gasten kunnen elkaar via het platform een bericht sturen.
- Enquête na afloop (sterren, aanbevelingsscore, keuze, open vraag; anoniem kan), verstuurd per mail, resultaten met export.
- **Prijs**: de eerste 25 aanmeldingen per organisatie zijn gratis. Daarna één tegoed per aanmelding op een gratis type. Bundels, exclusief btw: 25 voor € 23,75 · 100 voor € 89 · 500 voor € 395 · 2000 voor € 1.190. Geen abonnement, geen licentie. Afmelden geeft het tegoed terug. Is het tegoed op, dan sluit het formulier.
- Betalen van tegoed: via Mollie of op factuur. Btw: Nederland 21%; een bedrijf in een ander EU-land met geldig btw-nummer krijgt de btw verlegd.

## Adressen
- Account maken: `/dashboard/#/signup` (zakelijk: `/dashboard/?soort=zakelijk#/signup`). Inloggen: `/dashboard/#/login`.
- Dashboard met voorbeelddata, zonder account: `/dashboard/?voorbeeld=actief` (tickets) en `/dashboard/?voorbeeld=zakelijk` (gastregistratie).
- Voorwaarden: `/voorwaarden.html`. Privacy: `/privacy.html`.

## Grenzen en gedrag die uit de code blijken (december 2026)

Nagekeken door de schrijvers van de site. Beschrijf het product zoals het hier staat.

- Een ticket is één keer te scannen. Een weekendkaart of een reeks avonden op één ticket werkt dus niet op dag twee. De scanner controleert niet op dag of tickettype.
- Capaciteit geldt per event en telt personen (een duoticket telt als twee). Capaciteit per dag bestaat niet; dat los je op met voorraad per ticket of een event per dag.
- Een verkoopperiode start op een datum, niet vanzelf als een eerdere ronde is uitverkocht. De verkoop sluit niet vanzelf bij de start van het event.
- Eigen vragen: maximaal 8, per bestelling en niet per persoon. Maximaal 20 personen per ticket en 60 per bestelling. Maximaal 25 scanlinks per event.
- Kortingscode: een vast bedrag geldt per bestelling, het maximum aantal telt bestellingen. Een code zonder korting kan niet (minimaal 1% of € 0,01). Maakt een code de bestelling gratis, dan vervallen de servicekosten. Een code kan in de link mee (`&code=`).
- Terugbetalen kan alleen per hele bestelling. De koper krijgt het hele bedrag terug, inclusief servicekosten, en krijgt daarover geen mail van Actigate.
- Een overgedragen ticket blijft geldig als de oorspronkelijke bestelling wordt terugbetaald.
- De voorbeeldlink geeft alleen testbestellingen zolang het event niet live staat. Een testticket scant als geldig, met het label Testbestelling.
- Embed: naast de ingesloten shop bestaat een knop die de shop in een venster opent (`data-entree-button`).
- De assistent: daglimiet per organisatie, maandbudget voor het hele platform. Noem op de site geen getallen. Bij een zakelijk event regelt hij gegevens, types en huisstijl, geen gasten, uitnodigingen, badges of tegoed.
- Het btw-tarief per ticket is alleen een etiket in het dashboard. Er is geen btw-berekening en geen btw-overzicht.
- Scannen: zoeken op naam, badge printen en aanmelden aan de deur bestaan alleen bij zakelijke events.
- Zakelijk: zonder gekochte bundel maximaal 100 uitnodigingen; "Bericht aan gasten" maximaal 5 per dag per event; importeren via plakken of CSV, TXT of TSV tot 2 MB (geen Excel-bestand); tegoed verloopt niet; aanmelden aan de deur stuurt geen bevestigingsmail en kost één tegoed.
- Uitbetaling via het platform: het saldo is de omzet min servicekosten. Er gaan geen transactiekosten van af.
- Eigen Mollie-account: de organisator ontvangt het hele bedrag en krijgt de servicekosten achteraf gefactureerd. Die factuur wordt nog met de hand gemaakt op basis van het maandrapport.
