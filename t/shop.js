// Ticketshop: t/?e=<slug>[&preview=<token>][&embed=1][&code=<kortingscode>][&via=<trackinglink>][&parent=<adres>]
// Bij een zakelijk event (kind = 'registratie') is dit de aanmeldpagina; [&u=<uitnodigingstoken>] vult de gegevens vooraf in.
(function () {
  'use strict';
  var T = window.EntreeT, el = T.el;
  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(location.search);
  var slug = params.get('e') || '';
  var previewToken = params.get('preview') || '';
  var EMBED = params.get('embed') === '1';
  var parentUrl = T.linkUrl(params.get('parent') || '');
  // Trackinglink: uit het adres, en bewaard voor de rest van de sessie zodat hij
  // meegaat bij opnieuw ophalen (kortingscode) en na het herladen van de pagina.
  var via = (function () {
    var key = 'entree-via-' + slug;
    var v = (params.get('via') || '').trim().toLowerCase();
    if (!/^[a-z0-9-]{2,40}$/.test(v)) v = '';
    try {
      if (v) sessionStorage.setItem(key, v);
      else { v = sessionStorage.getItem(key) || ''; if (!/^[a-z0-9-]{2,40}$/.test(v)) v = ''; }
    } catch (e) { /* geen opslag (privémodus of embed): alleen voor deze paginaweergave */ }
    return v;
  })();

  var data = null;          // laatste antwoord van ?a=shop
  var qty = {};             // { type-id: aantal }
  var activeCode = '';      // toegepaste kortingscode
  var lang = 'nl';
  var busy = false;
  var rows = {};            // DOM per tickettype
  var pixelOn = false;
  var codeError = '';       // melding bij het kortingscode-veld
  // Zakelijk event: gasten melden zich aan in plaats van tickets te kopen.
  var REG = false;
  var uToken = (function () { var v = (params.get('u') || '').trim(); return /^[A-Za-z0-9_-]{8,120}$/.test(v) ? v : ''; })();
  var inviteState = '';     // '', 'invited', 'declined', 'registered' of 'pending'
  var pendingDone = '';     // zojuist verstuurd: 'approval' (aanvraag) of 'waitlist' (wachtlijst)
  var reopen = false;       // afgemeld via de uitnodiging, maar wil zich toch aanmelden
  var prefilled = false;
  var askDecline = params.get('afmelden') === '1'; // link 'Ik kan er niet bij zijn' uit de uitnodigingsmail: eerst bevestigen
  var sessPicker = null, sessLang = ''; // keuzelijst van het programma (sessies.js)
  var colleagues = [];      // blokken 'collega mee aanmelden': { box, legend, remove, name, email, job, jobWrap, company }
  var colSeq = 0;
  var pendingCount = 1;     // voor hoeveel personen de aanvraag of wachtlijst geldt

  var DICT = {
    nl: {
      loading: 'Shop laden', tickets: 'Tickets', yourOrder: 'Je bestelling', codeLabel: 'Kortingscode', apply: 'Toepassen',
      remove: 'Verwijderen', yourDetails: 'Je gegevens', name: 'Naam', email: 'E-mailadres',
      emailHint: 'Hier sturen we je tickets naartoe.', toCheckout: 'Verder',
      free: 'Gratis', soldOut: 'Uitverkocht', comingSoon: 'Binnenkort te koop', saleStarts: 'Verkoop start {when}',
      ended: 'Verkoop gesloten', left: 'Nog {n} beschikbaar', admits: 'Geldig voor {n} personen',
      minOrder: 'Minimaal {n} per bestelling', less: 'Minder {name}', more: 'Meer {name}', qtyOf: 'Aantal {name}',
      noTypes: 'Er zijn op dit moment geen tickets te koop.', emptyCart: 'Kies eerst je tickets.',
      discount: 'Korting ({code})', fee: 'Servicekosten', total: 'Totaal', feeIncl: 'incl. {fee} servicekosten', feeOf: 'Waarvan servicekosten',
      codeApplied: 'Code {code} toegepast', codeEmpty: 'Vul een code in.',
      bad_code: 'Deze code klopt niet.', code_used_up: 'Deze code is op.', code_not_started: 'Deze code is nog niet geldig.',
      code_ended: 'Deze code is verlopen.', codeNoEffect: 'Deze code geldt niet voor de tickets die je nu hebt gekozen.',
      choose: 'Maak een keuze', termsPlain: 'Ik ga akkoord met de voorwaarden', termsPre: 'Ik ga akkoord met de ', termsLink: 'voorwaarden',
      errName: 'Vul je naam in.', errEmail: 'Vul een geldig e-mailadres in.', errRequired: 'Dit veld is verplicht.',
      errTerms: 'Ga akkoord met de voorwaarden om te bestellen.', errForm: 'Nog niet alles is ingevuld. Kijk de velden hierboven na.',
      errNetwork: 'Er is geen verbinding. Controleer je internet en probeer het opnieuw.', errGeneric: 'Bestellen lukte niet. Probeer het opnieuw.',
      order: 'Bestellen', orderPay: 'Bestellen en betalen', orderTest: 'Testbestelling plaatsen', busy: 'Bezig',
      payNote: 'Je betaalt veilig via Mollie. Daarna staan je tickets klaar en krijg je ze ook per mail.',
      freeNote: 'Na het bestellen staan je tickets direct klaar en krijg je ze ook per mail.',
      testNote: 'Dit is een voorbeeld. Er wordt niets afgeschreven.',
      payNone: 'Online betalen is voor dit event nog niet ingesteld. Betaalde tickets kun je daarom nog niet bestellen.',
      previewBanner: 'Voorbeeld: bestellingen zijn testbestellingen, er wordt niets afgeschreven.',
      testBanner: 'Testmodus van Mollie: betalingen zijn nep, er wordt niets afgeschreven.',
      offlineTitle: 'De verkoop is nog niet gestart', offlineText: 'Kom later terug of houd de kanalen van {org} in de gaten.',
      notFoundTitle: 'Deze ticketshop bestaat niet (meer)', notFoundText: 'Controleer de link of vraag de organisator om de juiste.',
      errorTitle: 'De shop laden lukte niet', errorText: 'Controleer je internetverbinding en probeer het opnieuw.', retry: 'Opnieuw proberen',
      ticketsCount: '{n} tickets', ticketCount: '1 ticket', continuePay: 'Ga verder naar betalen',
      foot: 'Tickets van {org}', powered: 'Ticketverkoop via {brand}', titleSuffix: 'tickets',
      // registratie: eigen woorden (reg_<sleutel> vervangt <sleutel> bij een zakelijk event)
      reg_tickets: 'Kies hoe je deelneemt', reg_yourOrder: 'Aanmelden', reg_emailHint: 'Hier sturen we je bevestiging naartoe.',
      reg_toCheckout: 'Aanmelden', reg_soldOut: 'Vol', reg_comingSoon: 'Aanmelden kan binnenkort', reg_saleStarts: 'Aanmelden kan vanaf {when}',
      reg_ended: 'Aanmelden gesloten', reg_left: 'Nog {n} plekken', reg_noTypes: 'Aanmelden kan op dit moment niet.',
      reg_emptyCart: 'Kies eerst hoe je deelneemt.', reg_codeNoEffect: 'Deze code geldt niet voor je keuze.',
      reg_errTerms: 'Ga akkoord met de voorwaarden om je aan te melden.', reg_errGeneric: 'Aanmelden lukte niet. Probeer het opnieuw.',
      reg_order: 'Aanmelden', reg_orderPay: 'Aanmelden en betalen', reg_orderTest: 'Testaanmelding plaatsen',
      reg_payNote: 'Je betaalt veilig via Mollie. Daarna staat je aanmelding klaar en krijg je een bevestiging per mail.',
      reg_freeNote: 'Je krijgt direct een bevestiging per mail, met je QR-code voor de ingang.',
      reg_payNone: 'Online betalen is voor dit event nog niet ingesteld. Voor deze keuze kun je je daarom nog niet aanmelden.',
      reg_previewBanner: 'Voorbeeld: aanmeldingen zijn testaanmeldingen en tellen niet mee.',
      reg_offlineTitle: 'Aanmelden kan nog niet', reg_errorTitle: 'De pagina laden lukte niet', reg_continuePay: 'Ga verder',
      reg_foot: 'Een event van {org}', reg_powered: 'Aanmelden via {brand}', reg_titleSuffix: 'aanmelden',
      company: 'Bedrijf', jobTitle: 'Functie', linkedin: 'LinkedIn-adres', optional: '(optioneel)',
      networkOpt: 'Zet mij op de deelnemerslijst, zodat andere gasten mij kunnen vinden',
      networkHint: 'Andere gasten zien je naam, bedrijf en functie. Je e-mailadres is nooit zichtbaar.',
      errCompany: 'Vul je bedrijf in.', errJob: 'Vul je functie in.', errType: 'Kies hoe je deelneemt.',
      errLinkedin: 'Vul het adres van je LinkedIn-profiel in, bijvoorbeeld linkedin.com/in/jouwnaam.',
      invitedTitle: 'Je bent uitgenodigd', invitedText: 'Je gegevens staan al klaar. Kijk ze na en meld je aan.',
      invitedHi: 'Dag {name}, {org} nodigt je uit. Je gegevens staan al klaar. Kijk ze na en meld je aan.',
      declineAskTitle: 'Je kunt er niet bij zijn', declineAskText: 'Bevestig je afmelding, dan weet {org} dat je niet komt.', declineConfirm: 'Bevestig afmelding',
      decline: 'Ik kan er niet bij zijn', declineFail: 'Afmelden lukte niet. Probeer het opnieuw.',
      declinedTitle: 'Je hebt je afgemeld', declinedText: 'We hebben doorgegeven dat je er niet bij bent. Kun je toch komen, dan kun je je alsnog aanmelden.',
      declinedClosed: 'We hebben doorgegeven dat je er niet bij bent.', registerAnyway: 'Toch aanmelden',
      registeredTitle: 'Je bent al aangemeld', registeredText: 'De link naar je aanmelding, met je QR-code voor de ingang, staat in je bevestigingsmail.',
      viewReg: 'Bekijk je aanmelding',
      closedCreditsTitle: 'Aanmelden is tijdelijk gesloten', closedCreditsText: 'Neem contact op met {org} als je erbij wilt zijn.',
      closedDeadlineTitle: 'De aanmeldtermijn is voorbij', closedDeadlineText: 'Aanmelden kon tot {when}.', closedDeadlinePlain: 'Je kunt je voor dit event niet meer aanmelden.',
      deadline: 'Aanmelden kan tot {when}', theOrganizer: 'de organisator',
      e_missing_company: 'Vul je bedrijf in.', e_missing_job_title: 'Vul je functie in.',
      e_already_registered: 'Dit e-mailadres is al aangemeld. De link naar je aanmelding staat in je bevestigingsmail.',
      e_no_credits: 'Aanmelden is tijdelijk gesloten. Neem contact op met de organisator.',
      e_reg_closed: 'Aanmelden is gesloten.', e_one_per_registration: 'Je kunt per aanmelding één persoon aanmelden.',
      e_already_requested: 'Met dit e-mailadres is al een aanvraag gedaan of sta je al op de wachtlijst. Je krijgt een mail zodra er nieuws is.',
      fullWaitlist: 'Vol, wachtlijst', orderRequest: 'Aanvraag versturen', orderWaitlist: 'Zet mij op de wachtlijst',
      approvalNote: '{org} bevestigt je aanmelding eerst. Daarna krijg je een mail met je QR-code voor de ingang.',
      waitlistNote: 'Er is op dit moment geen plek. Je komt op de wachtlijst en krijgt een mail zodra er een plek voor je is.',
      requestDoneTitle: 'Je aanvraag is binnen',
      requestDoneText: '{org} bekijkt je aanvraag. Er is een mail naar je onderweg als ontvangstbewijs. Na de bevestiging krijg je een tweede mail met je QR-code voor de ingang.',
      waitlistDoneTitle: 'Je staat op de wachtlijst',
      waitlistDoneText: 'Je hebt nog geen plek. Komt er een plek vrij, dan krijg je een mail met je bevestiging en je QR-code. Er is nu een mail naar je onderweg waarin staat dat je op de wachtlijst staat.',
      pendingTitle: 'Je aanvraag is in behandeling',
      pendingText: 'Je hebt je al opgegeven. Je hoeft niets te doen: je krijgt een mail zodra je aanmelding is bevestigd of er een plek voor je is.',
      // programma (sessies kiezen)
      programTitle: 'Kies je programma', programHint: 'Je kunt je keuze tot de start van het event nog wijzigen op je aanmelding.',
      programDropped: 'Deze sessie is intussen vol: {titles}. Kies een andere.', programDroppedMany: 'Deze sessies zijn intussen vol: {titles}. Kies andere.',
      e_session_full: 'Een sessie die je koos is net vol geraakt. Kies een andere.',
      e_session_round: 'Je hebt twee sessies in dezelfde ronde gekozen. Kies er per ronde één.',
      e_session_unknown: 'Het programma is gewijzigd. Kijk je keuze na en probeer het opnieuw.',
      // collega mee aanmelden
      colTitle: 'Collega mee aanmelden', colHint: 'Elke collega krijgt een eigen bevestiging per mail en kan daar zelf sessies kiezen.',
      colHintPlain: 'Elke collega krijgt een eigen bevestiging per mail, met een eigen QR-code.',
      colAdd: 'Collega toevoegen', colAddMore: 'Nog een collega toevoegen', colMax: 'Je kunt hoogstens {n} collega\'s mee aanmelden.', colMax1: 'Je kunt één collega mee aanmelden.',
      colN: 'Collega {i}', colRemove: 'Verwijderen', colRemoveN: 'Collega {i} verwijderen',
      colCompany: 'Bedrijf: {company} (overgenomen van jouw aanmelding)', colCompanyEmpty: 'Het bedrijf nemen we over van jouw aanmelding.',
      errColName: 'Vul de naam van je collega in.', errColEmail: 'Vul een geldig e-mailadres van je collega in.',
      errColSelf: 'Dit is je eigen e-mailadres. Vul het adres van je collega in.', errColDouble: 'Dit adres staat er al bij. Elke collega heeft een eigen e-mailadres nodig.',
      errColTooMany: 'Je hebt meer collega\'s toegevoegd dan er mee kunnen. Verwijder er {n}.',
      orderN: 'Meld {n} personen aan', orderTestN: 'Testaanmelding voor {n} personen', orderRequestN: 'Aanvraag versturen voor {n} personen', orderWaitlistN: 'Zet {n} personen op de wachtlijst',
      freeNoteN: 'Iedereen krijgt direct een eigen bevestiging per mail, met een eigen QR-code voor de ingang.',
      approvalNoteN: '{org} bevestigt de aanmeldingen eerst. Daarna krijgt iedereen een mail met een eigen QR-code voor de ingang.',
      waitlistNoteN: 'Er is op dit moment geen plek. Jullie komen alle {n} op de wachtlijst en krijgen een mail zodra er plek is.',
      requestDoneTitleN: 'De aanvraag voor {n} personen is binnen',
      requestDoneTextN: 'De aanvraag geldt voor jou en voor de collega\'s die je hebt opgegeven. {org} bekijkt hem. Na de bevestiging krijgt iedereen een eigen mail met een QR-code voor de ingang.',
      waitlistDoneTitleN: 'Jullie staan met {n} personen op de wachtlijst',
      waitlistDoneTextN: 'Dat geldt voor jou en voor de collega\'s die je hebt opgegeven: niemand heeft nog een plek. Komt er plek vrij, dan krijgt wie aan de beurt is een eigen mail met bevestiging en QR-code.',
      e_too_many_colleagues: 'Je hebt meer collega\'s toegevoegd dan er mee kunnen.',
      e_colleague_duplicate: 'Een e-mailadres staat er twee keer bij. Elke persoon heeft een eigen adres nodig.',
      e_colleague_name: 'Bij een collega ontbreekt de naam.', e_colleague_email: 'Bij een collega klopt het e-mailadres niet.',
      e_colleagues_free_only: 'Een collega mee aanmelden kan alleen bij een gratis aanmelding. Verwijder de collega\'s of kies een andere deelname.',
      e_colleague_failed: 'Aanmelden lukte niet voor een van je collega\'s. Er is niemand aangemeld. Kijk de gegevens na en probeer het opnieuw.'
    },
    en: {
      loading: 'Loading shop', tickets: 'Tickets', yourOrder: 'Your order', codeLabel: 'Discount code', apply: 'Apply',
      remove: 'Remove', yourDetails: 'Your details', name: 'Name', email: 'Email address',
      emailHint: 'We will send your tickets here.', toCheckout: 'Continue',
      free: 'Free', soldOut: 'Sold out', comingSoon: 'On sale soon', saleStarts: 'On sale from {when}',
      ended: 'Sales closed', left: 'Only {n} left', admits: 'Valid for {n} people',
      minOrder: 'Minimum {n} per order', less: 'Fewer {name}', more: 'More {name}', qtyOf: 'Quantity {name}',
      noTypes: 'There are no tickets on sale right now.', emptyCart: 'Choose your tickets first.',
      discount: 'Discount ({code})', fee: 'Service fee', total: 'Total', feeIncl: 'incl. {fee} service fee', feeOf: 'Of which service fee',
      codeApplied: 'Code {code} applied', codeEmpty: 'Enter a code.',
      bad_code: 'This code is not valid.', code_used_up: 'This code has been used up.', code_not_started: 'This code is not valid yet.',
      code_ended: 'This code has expired.', codeNoEffect: 'This code does not apply to the tickets you have chosen.',
      choose: 'Choose an option', termsPlain: 'I agree to the terms', termsPre: 'I agree to the ', termsLink: 'terms',
      errName: 'Please enter your name.', errEmail: 'Please enter a valid email address.', errRequired: 'This field is required.',
      errTerms: 'Please agree to the terms to order.', errForm: 'Some fields still need your attention.',
      errNetwork: 'There is no connection. Check your internet and try again.', errGeneric: 'Ordering failed. Please try again.',
      order: 'Order', orderPay: 'Order and pay', orderTest: 'Place test order', busy: 'One moment',
      payNote: 'You pay securely via Mollie. Your tickets are ready right after and are also sent by email.',
      freeNote: 'Your tickets are ready right after ordering and are also sent by email.',
      testNote: 'This is a preview. Nothing will be charged.',
      payNone: 'Online payment has not been set up for this event yet. Paid tickets cannot be ordered for now.',
      previewBanner: 'Preview: orders are test orders, nothing will be charged.',
      testBanner: 'Mollie test mode: payments are fake, nothing will be charged.',
      offlineTitle: 'Ticket sales have not started yet', offlineText: 'Come back later or keep an eye on the channels of {org}.',
      notFoundTitle: 'This ticket shop does not exist (anymore)', notFoundText: 'Check the link or ask the organiser for the right one.',
      errorTitle: 'The shop could not be loaded', errorText: 'Check your internet connection and try again.', retry: 'Try again',
      ticketsCount: '{n} tickets', ticketCount: '1 ticket', continuePay: 'Continue to payment',
      foot: 'Tickets by {org}', powered: 'Ticketing by {brand}', titleSuffix: 'tickets',
      reg_tickets: 'Choose how you attend', reg_yourOrder: 'Register', reg_emailHint: 'We will send your confirmation here.',
      reg_toCheckout: 'Register', reg_soldOut: 'Full', reg_comingSoon: 'Registration opens soon', reg_saleStarts: 'Registration opens {when}',
      reg_ended: 'Registration closed', reg_left: '{n} places left', reg_noTypes: 'Registration is not possible right now.',
      reg_emptyCart: 'Choose how you attend first.', reg_codeNoEffect: 'This code does not apply to your choice.',
      reg_errTerms: 'Please agree to the terms to register.', reg_errGeneric: 'Registration failed. Please try again.',
      reg_order: 'Register', reg_orderPay: 'Register and pay', reg_orderTest: 'Place test registration',
      reg_payNote: 'You pay securely via Mollie. Your registration is ready right after and you get a confirmation by email.',
      reg_freeNote: 'You get a confirmation by email right away, with your QR code for the entrance.',
      reg_payNone: 'Online payment has not been set up for this event yet. You cannot register for this option for now.',
      reg_previewBanner: 'Preview: registrations are test registrations and do not count.',
      reg_offlineTitle: 'Registration is not open yet', reg_errorTitle: 'The page could not be loaded', reg_continuePay: 'Continue',
      reg_foot: 'An event by {org}', reg_powered: 'Registration by {brand}', reg_titleSuffix: 'register',
      company: 'Company', jobTitle: 'Job title', linkedin: 'LinkedIn address', optional: '(optional)',
      networkOpt: 'Put me on the attendee list, so other guests can find me',
      networkHint: 'Other guests see your name, company and job title. Your email address is never visible.',
      errCompany: 'Please enter your company.', errJob: 'Please enter your job title.', errType: 'Choose how you attend.',
      errLinkedin: 'Enter the address of your LinkedIn profile, for example linkedin.com/in/yourname.',
      invitedTitle: 'You are invited', invitedText: 'Your details are filled in already. Check them and register.',
      invitedHi: 'Hi {name}, {org} invites you. Your details are filled in already. Check them and register.',
      declineAskTitle: 'You cannot attend', declineAskText: 'Confirm that you decline, so {org} knows you will not be there.', declineConfirm: 'Confirm decline',
      decline: 'I cannot attend', declineFail: 'Declining failed. Please try again.',
      declinedTitle: 'You have declined', declinedText: 'We have passed on that you will not attend. If you can make it after all, you can still register.',
      declinedClosed: 'We have passed on that you will not attend.', registerAnyway: 'Register after all',
      registeredTitle: 'You are already registered', registeredText: 'The link to your registration, with your QR code for the entrance, is in your confirmation email.',
      viewReg: 'View your registration',
      closedCreditsTitle: 'Registration is temporarily closed', closedCreditsText: 'Contact {org} if you would like to attend.',
      closedDeadlineTitle: 'The registration deadline has passed', closedDeadlineText: 'Registration was open until {when}.', closedDeadlinePlain: 'You can no longer register for this event.',
      deadline: 'Register by {when}', theOrganizer: 'the organiser',
      e_missing_company: 'Please enter your company.', e_missing_job_title: 'Please enter your job title.',
      e_already_registered: 'This email address is already registered. The link to your registration is in your confirmation email.',
      e_no_credits: 'Registration is temporarily closed. Please contact the organiser.',
      e_reg_closed: 'Registration is closed.', e_one_per_registration: 'You can register one person per registration.',
      e_already_requested: 'This email address already has a request pending or is already on the waiting list. You will get an email as soon as there is news.',
      fullWaitlist: 'Full, waiting list', orderRequest: 'Send request', orderWaitlist: 'Put me on the waiting list',
      approvalNote: '{org} confirms your registration first. After that you get an email with your QR code for the entrance.',
      waitlistNote: 'There are no places left right now. You join the waiting list and get an email as soon as there is a place for you.',
      requestDoneTitle: 'We have received your request',
      requestDoneText: '{org} is reviewing your request. An email is on its way to you as a receipt. Once you are confirmed, you get a second email with your QR code for the entrance.',
      waitlistDoneTitle: 'You are on the waiting list',
      waitlistDoneText: 'You do not have a place yet. If one becomes available, you get an email with your confirmation and your QR code. An email is on its way to you now, saying that you are on the waiting list.',
      pendingTitle: 'Your request is being reviewed',
      pendingText: 'You have already signed up. There is nothing you need to do: you get an email as soon as your registration is confirmed or a place becomes available.',
      programTitle: 'Choose your programme', programHint: 'You can change your choice on your registration until the event starts.',
      programDropped: 'This session has filled up in the meantime: {titles}. Please choose another.', programDroppedMany: 'These sessions have filled up in the meantime: {titles}. Please choose others.',
      e_session_full: 'A session you chose has just filled up. Please choose another.',
      e_session_round: 'You chose two sessions in the same round. Choose one per round.',
      e_session_unknown: 'The programme has changed. Check your choice and try again.',
      colTitle: 'Register a colleague too', colHint: 'Each colleague gets their own confirmation by email and can choose sessions there.',
      colHintPlain: 'Each colleague gets their own confirmation by email, with their own QR code.',
      colAdd: 'Add a colleague', colAddMore: 'Add another colleague', colMax: 'You can register up to {n} colleagues.', colMax1: 'You can register one colleague.',
      colN: 'Colleague {i}', colRemove: 'Remove', colRemoveN: 'Remove colleague {i}',
      colCompany: 'Company: {company} (taken from your registration)', colCompanyEmpty: 'We take the company from your registration.',
      errColName: 'Please enter the name of your colleague.', errColEmail: 'Please enter a valid email address for your colleague.',
      errColSelf: 'This is your own email address. Enter the address of your colleague.', errColDouble: 'This address is already listed. Each colleague needs their own email address.',
      errColTooMany: 'You added more colleagues than allowed. Remove {n}.',
      orderN: 'Register {n} people', orderTestN: 'Test registration for {n} people', orderRequestN: 'Send request for {n} people', orderWaitlistN: 'Put {n} people on the waiting list',
      freeNoteN: 'Everyone gets their own confirmation by email right away, with their own QR code for the entrance.',
      approvalNoteN: '{org} confirms the registrations first. After that everyone gets an email with their own QR code for the entrance.',
      waitlistNoteN: 'There are no places left right now. All {n} of you join the waiting list and get an email as soon as there is a place.',
      requestDoneTitleN: 'We have received the request for {n} people',
      requestDoneTextN: 'The request covers you and the colleagues you entered. {org} is reviewing it. Once confirmed, everyone gets their own email with a QR code for the entrance.',
      waitlistDoneTitleN: 'All {n} of you are on the waiting list',
      waitlistDoneTextN: 'This covers you and the colleagues you entered: nobody has a place yet. When a place becomes available, whoever is next gets their own email with a confirmation and QR code.',
      e_too_many_colleagues: 'You added more colleagues than allowed.',
      e_colleague_duplicate: 'An email address is listed twice. Each person needs their own address.',
      e_colleague_name: 'A colleague is missing a name.', e_colleague_email: 'The email address of a colleague is not valid.',
      e_colleagues_free_only: 'Registering a colleague is only possible with a free registration. Remove the colleagues or choose another option.',
      e_colleague_failed: 'Registration failed for one of your colleagues. Nobody has been registered. Check the details and try again.'
    }
  };
  function t(key, vars) {
    var d = DICT[lang] || DICT.nl;
    var s = (REG && (d['reg_' + key] || DICT.nl['reg_' + key])) || d[key] || DICT.nl[key] || key;
    Object.keys(vars || {}).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
    return s;
  }
  function price(cents) { return cents === 0 ? t('free') : T.euro(cents); }
  // Servicekosten horen in de eerste prijs die een koper ziet (regel van de ACM voor verplichte kosten per kaartje).
  // De shop toont daarom overal de prijs inclusief servicekosten; wat de organisator instelt, is wat hij ontvangt.
  function feePer(tp) { return tp.price_cents > 0 ? (tp.admits || 1) * ((data && data.fee_cents) || 0) : 0; }
  function allIn(tp) { return tp.price_cents + feePer(tp); }
  function priceBlock(tp) {
    var box = el('div', 'type-pricebox');
    box.appendChild(el('div', 'type-price', price(allIn(tp))));
    if (feePer(tp) > 0) box.appendChild(el('div', 'type-fee', t('feeIncl', { fee: T.euro(feePer(tp)) })));
    return box;
  }

  // ---------- rekenen (zelfde regels als de server) ----------
  function totals() {
    var d = data && data.discount, types = (data && data.types) || [];
    var sub = 0, base = 0, persons = 0, units = 0, lines = [];
    types.forEach(function (tp) {
      var q = qty[tp.id] || 0;
      if (!q) return;
      var amount = q * tp.price_cents;
      sub += amount; units += q;
      if (tp.price_cents > 0) persons += q * (tp.admits || 1);
      if (d && (!d.applies_to || d.applies_to.indexOf(tp.id) > -1)) base += amount;
      lines.push({ label: q + '× ' + tp.name, amount: amount + q * feePer(tp), free: tp.price_cents === 0 });
    });
    var discount = 0;
    if (d) discount = d.kind === 'percent' ? Math.floor(base * Math.min(Number(d.value) || 0, 100) / 100) : Math.min(base, Number(d.value) || 0);
    var fee = sub - discount > 0 ? persons * (data.fee_cents || 0) : 0;
    // De regels tonen bedragen inclusief servicekosten. Vervallen de servicekosten omdat er door een korting niets te betalen blijft,
    // dan hoort dat bedrag bij de korting die de koper ziet, zodat de optelsom klopt.
    var feeGross = persons * ((data && data.fee_cents) || 0);
    return { lines: lines, sub: sub, discount: discount, shownDiscount: discount + (feeGross - fee), fee: fee, total: sub - discount + fee, units: units };
  }

  // ---------- toestanden ----------
  function show(which) {
    $('loading').hidden = which !== 'loading';
    $('message').hidden = which !== 'message';
    $('shop').hidden = which !== 'shop';
  }
  function showMessage(title, text, retry) {
    // Nog geen huisstijl bekend (bijvoorbeeld bij een link die niet klopt): de standaardstijl van het platform.
    if (!document.documentElement.style.getPropertyValue('--e-primary')) window.EntreeBrand.apply({});
    $('message-title').textContent = title;
    $('message-text').textContent = text;
    var b = $('message-retry');
    b.hidden = !retry;
    if (retry) { b.textContent = t('retry'); b.onclick = function () { show('loading'); load(activeCode); }; }
    show('message');
  }
  function staticTexts() {
    document.documentElement.lang = lang;
    Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (n) { n.textContent = t(n.getAttribute('data-t')); });
  }
  function banner(text) {
    var b = el('div', 'banner');
    b.appendChild(el('span', 'dot'));
    b.appendChild(el('span', null, text));
    return b;
  }

  // ---------- tekenen ----------
  function renderHeader() {
    var shop = data.shop || {}, ev = data.event || {}, brand = shop.brand || {};
    window.EntreeBrand.apply(brand);
    lang = shop.lang === 'en' ? 'en' : 'nl';
    staticTexts();
    document.title = (ev.name || 'Tickets') + ' | ' + t('titleSuffix');

    var logo = $('logo'), logoUrl = T.imageUrl(brand.logo_url);
    logo.hidden = !logoUrl;
    if (logoUrl) { if (logo.getAttribute('src') !== logoUrl) logo.src = logoUrl; logo.alt = ev.organizer || ''; } else logo.removeAttribute('src');
    logo.onerror = function () { logo.hidden = true; $('organizer').hidden = false; };
    $('organizer').textContent = ev.organizer || '';
    $('organizer').hidden = !!logoUrl || !ev.organizer;
    $('brandbar').hidden = !logoUrl && !ev.organizer;

    var cover = $('cover'), coverUrl = T.imageUrl(brand.cover_url);
    $('cover-wrap').hidden = !coverUrl;
    if (coverUrl) { if (cover.getAttribute('src') !== coverUrl) cover.src = coverUrl; } else cover.removeAttribute('src');
    cover.onerror = function () { $('cover-wrap').hidden = true; };

    $('event-name').textContent = ev.name || '';
    var meta = $('meta'); meta.textContent = '';
    var when = T.when(ev.starts_at, ev.ends_at, lang);
    if (when) { var li = el('li'); li.appendChild(T.icon('calendar')); li.appendChild(el('span', null, when)); meta.appendChild(li); }
    if (ev.location) { var li2 = el('li'); li2.appendChild(T.icon('pin')); li2.appendChild(el('span', null, ev.location)); meta.appendChild(li2); }
    var reg = REG && data.reg;
    if (reg && reg.deadline && !reg.closed && data.state === 'open') {
      var dl = T.shortMoment(reg.deadline, lang);
      if (dl) { var li3 = el('li'); li3.appendChild(T.icon('clock')); li3.appendChild(el('span', null, t('deadline', { when: dl }))); meta.appendChild(li3); }
    }
    meta.hidden = !meta.children.length;
    $('intro').textContent = shop.intro || ''; $('intro').hidden = !shop.intro;
    $('description').textContent = ev.description || ''; $('description').hidden = !ev.description;

    var foot = $('foot'); foot.textContent = '';
    var parts = [];
    if (ev.organizer) parts.push(t('foot', { org: ev.organizer }));
    parts.push(t('powered', { brand: T.brandName }));
    foot.appendChild(document.createTextNode(parts.join(' · ')));
    var mail = shop.contact_email;
    if (mail && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) {
      foot.appendChild(document.createTextNode(' · '));
      var a = el('a', null, mail); a.href = 'mailto:' + mail; foot.appendChild(a);
    }
  }

  function renderBanners() {
    var b = $('banners'); b.textContent = '';
    if (!data || data.state !== 'open') return;
    if (data.preview || data.pay_mode === 'demo') b.appendChild(banner(t('previewBanner')));
    else if (data.pay_mode === 'test') b.appendChild(banner(t('testBanner')));
  }

  function typeBadge(tp) {
    var shop = data.shop || {};
    if (tp.state === 'sold_out') return waitPick(tp) ? el('span', 'badge warn', t('fullWaitlist')) : el('span', 'badge bad', t('soldOut'));
    if (tp.state === 'coming_soon') {
      var w = T.shortMoment(tp.sale_starts_at, lang);
      return el('span', 'badge', w ? t('saleStarts', { when: w }) : t('comingSoon'));
    }
    if (tp.state === 'ended') return el('span', 'badge', t('ended'));
    if (shop.show_remaining !== false && tp.left !== null && tp.left !== undefined && tp.left <= 25) {
      return el('span', 'badge warn', t('left', { n: tp.left }));
    }
    return null;
  }

  function renderTypes() {
    if (REG) { renderRegTypes(); return; }
    var wrap = $('types'), brand = (data.shop && data.shop.brand) || {};
    wrap.className = 'types ' + (brand.layout === 'cards' ? 'cards' : 'list');
    wrap.textContent = ''; rows = {};
    var types = data.types || [];
    // aantallen opschonen: type weg of niet meer te koop
    Object.keys(qty).forEach(function (id) {
      var tp = types.filter(function (x) { return x.id === id; })[0];
      if (!tp || tp.state !== 'available') { delete qty[id]; return; }
      var max = tp.max_per_order, min = Math.max(1, tp.min_per_order || 1);
      if (qty[id] > max) qty[id] = max;
      if (qty[id] < min) delete qty[id];
    });
    if (!types.length) { wrap.className = 'types list'; wrap.appendChild(el('div', 'notypes', t('noTypes'))); return; }

    types.forEach(function (tp) {
      var can = tp.state === 'available' && tp.max_per_order >= Math.max(1, tp.min_per_order || 1);
      var row = el('div', 'type' + (can ? '' : ' off'));
      var info = el('div', 'type-info');
      info.appendChild(el('div', 'type-name', tp.name));
      if (tp.description) info.appendChild(el('div', 'type-desc', tp.description));
      var tags = el('div', 'type-tags');
      if (tp.valid_label) { var v = el('span'); v.appendChild(T.icon('clock')); v.appendChild(el('span', null, tp.valid_label)); tags.appendChild(v); }
      if ((tp.admits || 1) > 1) { var p = el('span'); p.appendChild(T.icon('people')); p.appendChild(el('span', null, t('admits', { n: tp.admits }))); tags.appendChild(p); }
      if (can && (tp.min_per_order || 1) > 1) tags.appendChild(el('span', null, t('minOrder', { n: tp.min_per_order })));
      info.appendChild(tags);
      var badges = el('div', 'type-badges'), badge = typeBadge(tp);
      if (badge) badges.appendChild(badge);
      info.appendChild(badges);
      row.appendChild(info);

      var side = el('div', 'type-side');
      side.appendChild(priceBlock(tp));
      var refs = { row: row, type: tp };
      if (can) {
        var st = el('div', 'stepper');
        st.setAttribute('role', 'group'); st.setAttribute('aria-label', t('qtyOf', { name: tp.name }));
        var minus = el('button', null, '−'); minus.type = 'button'; minus.setAttribute('aria-label', t('less', { name: tp.name }));
        var out = el('output', null, '0'); out.setAttribute('aria-live', 'polite');
        var plus = el('button', null, '+'); plus.type = 'button'; plus.setAttribute('aria-label', t('more', { name: tp.name }));
        minus.addEventListener('click', function () { step(tp, -1); });
        plus.addEventListener('click', function () { step(tp, 1); });
        st.appendChild(minus); st.appendChild(out); st.appendChild(plus);
        side.appendChild(st);
        refs.minus = minus; refs.plus = plus; refs.out = out;
      }
      row.appendChild(side);
      wrap.appendChild(row);
      rows[tp.id] = refs;
    });
    syncSteppers();
  }

  // Eerste klik springt naar het minimum; onder het minimum is het weer nul.
  function step(tp, dir) {
    var min = Math.max(1, tp.min_per_order || 1), max = tp.max_per_order, q = qty[tp.id] || 0;
    if (dir > 0) q = q === 0 ? min : Math.min(max, q + 1);
    else q = q <= min ? 0 : q - 1;
    if (q) qty[tp.id] = q; else delete qty[tp.id];
    syncSteppers();
    renderSummary();
  }
  function syncSteppers() {
    Object.keys(rows).forEach(function (id) {
      var r = rows[id], q = qty[id] || 0;
      r.row.classList.toggle('selected', q > 0);
      if (!r.out) return;
      r.out.textContent = String(q);
      r.minus.disabled = q === 0;
      r.plus.disabled = q >= r.type.max_per_order;
    });
  }

  function line(label, value, cls) {
    var d = el('div', 'line' + (cls ? ' ' + cls : ''));
    d.appendChild(el('span', null, label)); d.appendChild(el('span', null, value));
    return d;
  }

  function renderSummary() {
    if (REG) { renderRegSummary(); return; }
    var tt = totals(), lines = $('lines');
    lines.textContent = '';
    var has = tt.units > 0;
    if (!has) lines.appendChild(el('p', 'empty', t('emptyCart')));
    tt.lines.forEach(function (l) { lines.appendChild(line(l.label, l.free ? t('free') : T.euro(l.amount))); });
    if (has && tt.discount > 0) lines.appendChild(line(t('discount', { code: data.discount.code }), '− ' + T.euro(tt.shownDiscount), 'sub'));
    if (has) lines.appendChild(line(t('total'), tt.total === 0 ? t('free') : T.euro(tt.total), 'total'));
    if (has && tt.fee > 0) lines.appendChild(line(t('feeOf'), T.euro(tt.fee), 'sub incl'));

    $('order-form').hidden = !has;
    var demo = data.pay_mode === 'demo';
    var blocked = data.pay_mode === 'none' && tt.total > 0;
    var pn = $('pay-none');
    pn.hidden = !blocked; pn.className = 'msg err'; pn.textContent = blocked ? t('payNone') : '';
    var btn = $('submit');
    if (!busy) {
      btn.disabled = blocked;
      btn.textContent = demo ? t('orderTest') : tt.total > 0 ? t('orderPay') + ' · ' + T.euro(tt.total) : t('order');
    }
    $('paynote').textContent = demo ? t('testNote') : tt.total > 0 ? t('payNote') : t('freeNote');
    var ic = $('paynote-icon'); ic.textContent = ''; ic.appendChild(T.icon(tt.total > 0 && !demo ? 'lock' : 'check'));

    // kortingscode
    var d = data.discount;
    $('code-form').hidden = !!d;
    $('code-chip').hidden = !d;
    if (d) {
      $('code-chip-text').textContent = t('codeApplied', { code: d.code });
    }
    var cm = $('code-msg');
    if (d && has && tt.discount === 0 && tt.sub > 0) { cm.className = 'small muted'; cm.style.marginTop = '6px'; cm.textContent = t('codeNoEffect'); }
    else { cm.className = 'fielderr'; cm.style.marginTop = ''; cm.textContent = codeError; }

    // balk onderaan op mobiel
    var bar = $('stickybar');
    bar.dataset.has = has ? '1' : '';
    $('sticky-count').textContent = tt.units === 1 ? t('ticketCount') : t('ticketsCount', { n: tt.units });
    $('sticky-total').textContent = tt.total === 0 ? t('free') : T.euro(tt.total);
    updateSticky();
    reportHeight();
  }

  function renderFields() {
    var wrap = $('fields'), fields = (data.shop && data.shop.fields) || [];
    var old = {};
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-key]'), function (n) {
      old[n.getAttribute('data-key')] = n.type === 'checkbox' ? n.checked : n.value;
    });
    wrap.textContent = '';
    fields.forEach(function (f, i) {
      if (!f || !f.key || !f.label) return;
      var id = 'f-' + i, box = el('div', 'field'), input;
      var star = function () { var s = el('span', 'req', '*'); s.setAttribute('aria-hidden', 'true'); return s; };
      if (f.type === 'checkbox') {
        var lab = el('label', 'check');
        input = el('input'); input.type = 'checkbox'; input.id = id;
        input.checked = old[f.key] === true;
        var txt = el('span', null, f.label);
        if (f.required) txt.appendChild(star());
        lab.appendChild(input); lab.appendChild(txt); box.appendChild(lab);
      } else {
        var l = el('label'); l.htmlFor = id; l.appendChild(el('span', null, f.label));
        if (f.required) l.appendChild(star());
        box.appendChild(l);
        if (f.type === 'select') {
          input = el('select', 'select'); input.id = id;
          var o0 = el('option', null, t('choose')); o0.value = ''; input.appendChild(o0);
          (f.options || []).forEach(function (opt) { var o = el('option', null, opt); o.value = opt; input.appendChild(o); });
          if (typeof old[f.key] === 'string') input.value = old[f.key];
        } else {
          input = el('input', 'input'); input.type = 'text'; input.id = id; input.maxLength = 300;
          if (typeof old[f.key] === 'string') input.value = old[f.key];
        }
        box.appendChild(input);
      }
      input.setAttribute('data-key', f.key);
      if (f.required) { input.required = true; input.setAttribute('aria-required', 'true'); }
      var err = el('div', 'fielderr'); err.id = id + '-err';
      input.setAttribute('aria-describedby', err.id);
      box.appendChild(err);
      wrap.appendChild(box);
    });

    var termsUrl = T.linkUrl(data.shop && data.shop.terms_url);
    $('terms-wrap').hidden = !termsUrl;
    var tx = $('terms-text'); tx.textContent = '';
    if (termsUrl) {
      tx.appendChild(document.createTextNode(t('termsPre')));
      var a = el('a', null, t('termsLink')); a.href = termsUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
      tx.appendChild(a);
      var s = el('span', 'req', '*'); s.setAttribute('aria-hidden', 'true'); tx.appendChild(s);
    }
  }

  // ---------- registratie (zakelijk event) ----------
  // Vol, maar met de wachtlijst aan toch te kiezen. Alleen gratis types: een betaald type loopt via de betaling.
  function waitPick(tp) { return REG && !!data.reg && data.reg.waitlist === true && tp.state === 'sold_out' && !tp.price_cents; }
  // Bij een vol type geeft de server max_per_order 0 terug; voor de wachtlijst telt dat niet.
  function canPick(tp) { return waitPick(tp) || (tp.state === 'available' && tp.max_per_order >= Math.max(1, tp.min_per_order || 1)); }
  function pickedType() { return (data.types || []).filter(function (tp) { return qty[tp.id]; })[0] || null; }
  function allFree() { return (data.types || []).every(function (tp) { return !tp.price_cents; }); }
  function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
  function orgName() { return (data.event && data.event.organizer) || t('theOrganizer'); }

  // Eén type is vanzelf gekozen; bij meer types kies je er precies één.
  function renderRegTypes() {
    var wrap = $('types'), types = data.types || [], section = wrap.parentNode;
    wrap.className = 'types list'; wrap.textContent = ''; rows = {};
    $('types-err').textContent = '';
    var avail = types.filter(canPick);
    var chosen = Object.keys(qty)[0];
    qty = {};
    if (avail.length === 1) qty[avail[0].id] = 1;
    else if (chosen && avail.some(function (tp) { return tp.id === chosen; })) qty[chosen] = 1;
    section.hidden = false;
    if (!types.length) { wrap.removeAttribute('role'); wrap.appendChild(el('div', 'notypes', t('noTypes'))); return; }
    var free = allFree(), single = types.length === 1;
    if (single && avail.length === 1 && free && !types[0].description && !typeBadge(types[0])) { section.hidden = true; return; }
    if (single) wrap.removeAttribute('role');
    else { wrap.setAttribute('role', 'radiogroup'); wrap.setAttribute('aria-labelledby', 'types-title'); }

    types.forEach(function (tp, i) {
      var can = canPick(tp);
      var row = el(single ? 'div' : 'label', 'type' + (single ? '' : ' choice') + (can ? '' : ' off'));
      var refs = { row: row, type: tp };
      if (!single) {
        var radio = el('input'); radio.type = 'radio'; radio.name = 'regtype'; radio.id = 'regtype-' + i; radio.value = tp.id;
        radio.disabled = !can; radio.checked = qty[tp.id] === 1;
        radio.addEventListener('change', function () {
          qty = {}; qty[tp.id] = 1;
          $('types-err').textContent = '';
          syncSteppers(); renderSummary();
        });
        row.appendChild(radio); refs.radio = radio;
      }
      var info = el('div', 'type-info');
      info.appendChild(el('div', 'type-name', tp.name));
      if (tp.description) info.appendChild(el('div', 'type-desc', tp.description));
      var tags = el('div', 'type-tags');
      if (tp.valid_label) { var v = el('span'); v.appendChild(T.icon('clock')); v.appendChild(el('span', null, tp.valid_label)); tags.appendChild(v); }
      info.appendChild(tags);
      var badges = el('div', 'type-badges'), badge = typeBadge(tp);
      if (badge) badges.appendChild(badge);
      info.appendChild(badges);
      row.appendChild(info);
      if (!free) {
        var side = el('div', 'type-side');
        side.appendChild(priceBlock(tp));
        row.appendChild(side);
      }
      wrap.appendChild(row);
      rows[tp.id] = refs;
    });
    syncSteppers();
  }

  function renderRegFields() {
    var reg = data.reg || {};
    [['company', reg.company || 'required', 'company'], ['job', reg.job_title || 'optional', 'job_title']].forEach(function (f) {
      var mode = f[1] === 'off' || f[1] === 'optional' ? f[1] : 'required', input = $(f[2]);
      $(f[0] + '-wrap').hidden = mode === 'off';
      $(f[0] + '-req').hidden = mode !== 'required';
      $(f[0] + '-opt').hidden = mode !== 'optional';
      input.required = mode === 'required';
      if (mode === 'required') input.setAttribute('aria-required', 'true'); else input.removeAttribute('aria-required');
    });
    var net = reg.network !== false;
    $('linkedin-wrap').hidden = !net;
    $('network-wrap').hidden = !net;
    $('linkedin').placeholder = lang === 'en' ? 'linkedin.com/in/yourname' : 'linkedin.com/in/jouwnaam';
  }

  function renderRegSummary() {
    var tt = totals(), lines = $('lines'), free = allFree(), has = tt.units > 0;
    lines.textContent = '';
    lines.hidden = free;
    $('checkout').classList.toggle('plain', free);
    if (!free) {
      if (!has) lines.appendChild(el('p', 'empty', t('emptyCart')));
      (data.types || []).forEach(function (tp) {
        if (qty[tp.id]) lines.appendChild(line(tp.name, tp.price_cents === 0 ? t('free') : T.euro(allIn(tp))));
      });
      if (has && tt.discount > 0) lines.appendChild(line(t('discount', { code: data.discount.code }), '− ' + T.euro(tt.shownDiscount), 'sub'));
      if (has && tt.sub > 0) lines.appendChild(line(t('total'), tt.total === 0 ? t('free') : T.euro(tt.total), 'total'));
      if (has && tt.fee > 0) lines.appendChild(line(t('feeOf'), T.euro(tt.fee), 'sub incl'));
    }
    // Alles vol of gesloten: geen formulier, wel een duidelijke regel.
    var none = !(data.types || []).some(canPick);
    $('order-form').hidden = none;
    if (none && (data.types || []).length) { lines.hidden = false; lines.textContent = ''; lines.appendChild(el('p', 'empty', t('noTypes'))); }
    var demo = data.pay_mode === 'demo';
    var blocked = data.pay_mode === 'none' && tt.total > 0;
    var pn = $('pay-none');
    pn.hidden = !blocked; pn.className = 'msg err'; pn.textContent = blocked ? t('payNone') : '';
    var btn = $('submit');
    // Wachtlijst (het gekozen type is vol) of eerst goedkeuren (gratis keuze): de gast doet een aanvraag in plaats van een aanmelding.
    var pick = pickedType(), reg = data.reg || {};
    var mode = pick && waitPick(pick) ? 'waitlist' : reg.approval === true && tt.total === 0 && (pick ? !pick.price_cents : free) ? 'approval' : '';
    renderColleagues();
    // Met collega's erbij telt de knop mee: "Meld 3 personen aan".
    var people = 1 + sentColleagues().length, group = people > 1;
    if (!busy) {
      btn.disabled = blocked;
      btn.textContent = group
        ? t(mode === 'waitlist' ? 'orderWaitlistN' : mode === 'approval' ? 'orderRequestN' : demo ? 'orderTestN' : 'orderN', { n: people })
        : mode === 'waitlist' ? t('orderWaitlist') : mode === 'approval' ? t('orderRequest') : demo ? t('orderTest') : tt.total > 0 ? t('orderPay') + ' · ' + T.euro(tt.total) : t('order');
    }
    $('paynote').textContent = group
      ? (mode === 'waitlist' ? t('waitlistNoteN', { n: people }) : mode === 'approval' ? t('approvalNoteN', { org: cap(orgName()) }) : demo ? t('testNote') : t('freeNoteN'))
      : mode === 'waitlist' ? t('waitlistNote') : mode === 'approval' ? t('approvalNote', { org: cap(orgName()) }) : demo ? t('testNote') : tt.total > 0 ? t('payNote') : t('freeNote');
    var ic = $('paynote-icon'); ic.textContent = ''; ic.appendChild(T.icon(mode ? 'clock' : tt.total > 0 && !demo ? 'lock' : 'check'));
    $('decline-row').hidden = inviteState !== 'invited';

    // kortingscode: alleen zinvol als er iets te betalen valt
    var d = data.discount, box = document.querySelector('.codebox');
    box.hidden = free;
    $('code-form').hidden = !!d;
    $('code-chip').hidden = !d;
    if (d) $('code-chip-text').textContent = t('codeApplied', { code: d.code });
    var cm = $('code-msg');
    if (d && has && tt.discount === 0 && tt.sub > 0) { cm.className = 'small muted'; cm.style.marginTop = '6px'; cm.textContent = t('codeNoEffect'); }
    else { cm.className = 'fielderr'; cm.style.marginTop = ''; cm.textContent = codeError; }

    // balk onderaan op mobiel: altijd een knop naar het formulier
    var bar = $('stickybar'), many = (data.types || []).length > 1;
    bar.dataset.has = none ? '' : '1';
    $('sticky-count').textContent = many && pick ? pick.name : '';
    $('sticky-total').textContent = tt.total > 0 ? T.euro(tt.total) : '';
    bar.classList.toggle('solo', !(many && pick) && !(tt.total > 0));
    updateSticky();
    reportHeight();
  }

  // ---------- programma: sessies kiezen ----------
  function hasSessions() { return REG && !!data && Array.isArray(data.sessions) && data.sessions.length > 0 && !!window.EntreeSessies; }
  // Tekent de keuzelijst (of ververst hem met behoud van de keuze). Geeft de titels terug van keuzes die vervielen omdat de sessie vol is.
  function renderProgram() {
    var wrap = $('program-wrap');
    if (!hasSessions()) { wrap.hidden = true; return []; }
    wrap.hidden = false;
    if (sessPicker && sessLang === lang) return sessPicker.set(data.sessions);
    var selected = sessPicker ? sessPicker.value() : [];
    sessPicker = window.EntreeSessies.picker({ sessions: data.sessions, selected: selected, lang: lang, prefix: 'prog', onChange: function () {
      if (!$('order-form').querySelector('[aria-invalid]')) $('order-msg').textContent = '';
      reportHeight();
    } });
    sessLang = lang;
    var box = $('program'); box.textContent = ''; box.appendChild(sessPicker.node);
    return [];
  }

  // ---------- collega mee aanmelden ----------
  function colMax() {
    var n = REG && data && data.reg ? parseInt(data.reg.colleagues, 10) : 0;
    return n > 0 ? Math.min(9, n) : 0;
  }
  // Alleen bij een gratis keuze: een betaald type loopt per persoon via de betaling.
  function colAllowed() {
    if (!colMax()) return false;
    var pick = pickedType();
    return pick ? !pick.price_cents : allFree();
  }
  function sentColleagues() { return colAllowed() ? colleagues : []; }
  function colField(id, labelText, type, optional) {
    var box = el('div', 'field'), l = el('label'); l.htmlFor = id;
    var lt = el('span', null, labelText); l.appendChild(lt);
    var mark;
    if (optional) { mark = el('span', 'opt', t('optional')); }
    else { mark = el('span', 'req', '*'); mark.setAttribute('aria-hidden', 'true'); }
    l.appendChild(mark);
    var input = el('input', 'input'); input.id = id; input.type = type; input.maxLength = type === 'email' ? 254 : 120;
    input.autocomplete = 'off';
    if (type === 'email') { input.inputMode = 'email'; input.autocapitalize = 'none'; input.spellcheck = false; }
    if (!optional) { input.required = true; input.setAttribute('aria-required', 'true'); }
    var err = el('div', 'fielderr'); err.id = id + '-err';
    input.setAttribute('aria-describedby', err.id);
    box.appendChild(l); box.appendChild(input); box.appendChild(err);
    return { box: box, input: input, label: lt, mark: mark };
  }
  function addColleague() {
    if (colleagues.length >= colMax()) return;
    var id = 'col-' + (++colSeq);
    var box = el('fieldset', 'colleague');
    var legend = el('legend'); box.appendChild(legend);
    var name = colField(id + '-name', t('name'), 'text', false);
    var email = colField(id + '-email', t('email'), 'email', false);
    var job = colField(id + '-job', t('jobTitle'), 'text', true);
    var company = el('p', 'small muted colleague-company');
    var remove = el('button', 'linkbtn colleague-remove'); remove.type = 'button';
    box.appendChild(name.box); box.appendChild(email.box); box.appendChild(job.box); box.appendChild(company); box.appendChild(remove);
    var c = { box: box, legend: legend, remove: remove, name: name, email: email, job: job, company: company };
    remove.addEventListener('click', function () {
      var i = colleagues.indexOf(c);
      if (i > -1) colleagues.splice(i, 1);
      box.remove();
      renderSummary();
      try { (colleagues[i] ? colleagues[i].name.input : $('colleague-add')).focus(); } catch (e) {}
    });
    colleagues.push(c);
    $('colleagues').appendChild(box);
    renderSummary();
    try { name.input.focus(); } catch (e) {}
  }
  function renderColleagues() {
    var wrap = $('colleagues-wrap'), max = colMax(), on = colAllowed();
    wrap.hidden = !on;
    if (!on) return;
    $('colleagues-title').textContent = t('colTitle');
    $('colleagues-hint').textContent = t(hasSessions() ? 'colHint' : 'colHintPlain');
    var jobOff = (data.reg || {}).job_title === 'off';
    var companyOn = !$('company-wrap').hidden, company = companyOn ? $('company').value.trim() : '';
    colleagues.forEach(function (c, i) {
      c.legend.textContent = t('colN', { i: i + 1 });
      c.remove.textContent = t('colRemove');
      c.remove.setAttribute('aria-label', t('colRemoveN', { i: i + 1 }));
      c.name.label.textContent = t('name'); c.email.label.textContent = t('email'); c.job.label.textContent = t('jobTitle');
      c.job.mark.textContent = t('optional');
      c.job.box.hidden = jobOff;
      c.company.hidden = !companyOn;
      c.company.textContent = company ? t('colCompany', { company: company }) : t('colCompanyEmpty');
    });
    var add = $('colleague-add'), full = colleagues.length >= max;
    add.textContent = '';
    add.appendChild(T.icon('plus'));
    add.appendChild(el('span', null, t(colleagues.length ? 'colAddMore' : 'colAdd')));
    add.hidden = full;
    var note = $('colleague-max');
    note.hidden = !full;
    note.textContent = max === 1 ? t('colMax1') : t('colMax', { n: max });
  }
  $('colleague-add').addEventListener('click', addColleague);
  $('company').addEventListener('input', function () { if (REG && data && colleagues.length) renderColleagues(); });

  function renderInvite() {
    var box = $('invite'), inv = data.invite;
    box.textContent = '';
    box.hidden = inviteState !== 'invited';
    if (box.hidden) return;
    box.appendChild(el('h2', null, t('invitedTitle')));
    var first = String((inv && inv.name) || '').trim().split(/\s+/)[0];
    box.appendChild(el('p', null, first && data.event && data.event.organizer ? t('invitedHi', { name: first, org: data.event.organizer }) : t('invitedText')));
  }

  function decline(btn, msgEl) {
    if (!uToken || btn.disabled) return;
    btn.disabled = true; msgEl.textContent = '';
    T.api('decline', {}, { u: uToken }).then(function (r) {
      btn.disabled = false;
      if (!r.ok || !r.data || !r.data.ok) { msgEl.textContent = (r.data && r.data.error) || t('declineFail'); return; }
      inviteState = 'declined'; reopen = false; askDecline = false;
      if (data.invite) data.invite.status = 'declined';
      renderAll();
      try { window.scrollTo(0, 0); $('notice-title').focus(); } catch (e) {}
    }).catch(function () { btn.disabled = false; msgEl.textContent = t('errNetwork'); });
  }

  // Eindstaten van een aanmeldpagina: al aangemeld, afgemeld of gesloten. Geeft true als er zo'n staat getoond is.
  function regNotice() {
    var reg = data.reg || {}, closed = reg.closed === 'credits' || reg.closed === 'deadline' ? reg.closed : '';
    var title = '', text = '', acts = [];
    if (pendingDone) {
      var grp = pendingCount > 1 ? 'N' : '';
      title = t((pendingDone === 'waitlist' ? 'waitlistDoneTitle' : 'requestDoneTitle') + grp, { n: pendingCount });
      text = t((pendingDone === 'waitlist' ? 'waitlistDoneText' : 'requestDoneText') + grp, { org: cap(orgName()), n: pendingCount });
      closed = '';
    } else if (inviteState === 'pending') {
      title = t('pendingTitle'); text = t('pendingText');
      closed = '';
    } else if (inviteState === 'registered') {
      title = t('registeredTitle'); text = t('registeredText');
      var tok = data.invite && data.invite.order_token;
      if (typeof tok === 'string' && /^[0-9a-f]{32,80}$/.test(tok)) {
        var a = el('a', 'btn', t('viewReg')); a.href = 'ticket.html?order=' + tok; a.target = '_top'; acts.push(a);
      }
    } else if (inviteState === 'invited' && askDecline) {
      title = t('declineAskTitle'); text = t('declineAskText', { org: orgName() });
      var cb = el('button', 'btn', t('declineConfirm')); cb.type = 'button'; cb.id = 'decline-confirm';
      cb.addEventListener('click', function () { decline(cb, $('notice-msg')); });
      acts.push(cb);
      if (!closed) {
        var rb = el('button', 'btn ghost', t('registerAnyway')); rb.type = 'button'; rb.id = 'register-anyway';
        rb.addEventListener('click', function () { askDecline = false; renderAll(); try { $('name').focus(); } catch (e) {} });
        acts.push(rb);
      }
    } else if (inviteState === 'declined' && !reopen) {
      title = t('declinedTitle'); text = closed ? t('declinedClosed') : t('declinedText');
      if (!closed) {
        var b = el('button', 'btn', t('registerAnyway')); b.type = 'button'; b.id = 'register-anyway';
        b.addEventListener('click', function () { reopen = true; renderAll(); try { $('name').focus(); } catch (e) {} });
        acts.push(b);
      }
    } else if (closed === 'credits') {
      title = t('closedCreditsTitle'); text = t('closedCreditsText', { org: orgName() });
    } else if (closed === 'deadline') {
      var w = T.shortMoment(reg.deadline, lang);
      title = t('closedDeadlineTitle'); text = w ? t('closedDeadlineText', { when: w }) : t('closedDeadlinePlain');
    } else return false;
    if (closed && inviteState === 'invited' && !askDecline) {
      var db = el('button', 'btn ghost', t('decline')); db.type = 'button'; db.id = 'decline-closed';
      db.addEventListener('click', function () { decline(db, $('notice-msg')); });
      acts.push(db);
    }
    $('cols').hidden = true; $('notice').hidden = false; $('stickybar').hidden = true;
    var nt = $('notice-title'); nt.textContent = title; nt.tabIndex = -1;
    var p = $('notice-text'); p.textContent = text;
    var mail = data.shop && data.shop.contact_email;
    if (closed === 'credits' && title === t('closedCreditsTitle') && mail && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) {
      p.appendChild(document.createTextNode(' '));
      var ml = el('a', null, mail); ml.href = 'mailto:' + mail; p.appendChild(ml);
    }
    var na = $('notice-actions');
    acts.forEach(function (n) { na.appendChild(n); });
    na.hidden = !acts.length;
    return true;
  }

  function renderAll() {
    renderHeader();
    renderBanners();
    document.documentElement.classList.toggle('reg', REG);
    var na = $('notice-actions'); na.textContent = ''; na.hidden = true;
    $('notice-msg').textContent = ''; $('invite').hidden = true;
    if (REG && data.state !== 'offline') {
      if (!regNotice()) {
        $('cols').hidden = false; $('notice').hidden = true;
        renderInvite(); renderTypes(); renderRegFields(); renderFields();
        var gone = renderProgram();
        renderSummary();
        if (gone.length && sessPicker) sessPicker.error(t(gone.length > 1 ? 'programDroppedMany' : 'programDropped', { titles: gone.join(', ') }));
      }
    } else if (data.state === 'offline') {
      $('cols').hidden = true; $('notice').hidden = false;
      $('notice-title').textContent = t('offlineTitle');
      $('notice-text').textContent = t('offlineText', { org: (data.event && data.event.organizer) || 'de organisator' });
      $('stickybar').hidden = true;
    } else {
      $('cols').hidden = false; $('notice').hidden = true;
      renderTypes(); renderFields(); renderSummary();
    }
    show('shop');
    reportHeight();
  }

  // ---------- laden ----------
  function load(code, fromCodeForm) {
    if (!/^[a-z0-9-]{1,80}$/.test(slug)) { lang = 'nl'; showMessage(t('notFoundTitle'), t('notFoundText')); return Promise.resolve(); }
    return T.api('shop', { e: slug, code: code || '', preview: previewToken, via: via, u: uToken }).then(function (r) {
      var d = r.data || {};
      if (r.status === 404 || d.state === 'not_found') { showMessage(t('notFoundTitle'), t('notFoundText')); return; }
      if (!r.ok || (d.state !== 'open' && d.state !== 'offline')) { showMessage(t('errorTitle'), t('errorText'), true); return; }
      data = d;
      lang = d.shop && d.shop.lang === 'en' ? 'en' : 'nl';
      codeError = '';
      REG = d.kind === 'registratie';
      var inv = REG && d.invite && typeof d.invite === 'object' ? d.invite : null;
      inviteState = inv && /^(invited|declined|registered|pending)$/.test(inv.status || '') ? inv.status : '';
      if (inv && !prefilled) {
        prefilled = true;
        [['name', inv.name], ['email', inv.email], ['company', inv.company], ['job_title', inv.job_title]].forEach(function (f) {
          if (typeof f[1] === 'string' && f[1] && !$(f[0]).value) $(f[0]).value = f[1].slice(0, 254);
        });
      }
      if (d.state === 'open') {
        if (code && d.discount) { activeCode = d.discount.code; $('code').value = ''; }
        else {
          activeCode = '';
          if (code && d.code_error) { codeError = t(d.code_error); if (!fromCodeForm) $('code').value = code; }
        }
      }
      renderAll();
      startPixel();
    }).catch(function () {
      if (data) { codeError = t('errNetwork'); renderSummary(); }
      else showMessage(t('errorTitle'), t('errorText'), true);
    });
  }

  function startPixel() {
    if (pixelOn || !data || data.state !== 'open' || data.preview || previewToken) return;
    if (T.pixel(data.shop && data.shop.pixel_id)) { pixelOn = true; T.track('PageView'); }
  }

  // ---------- kortingscode ----------
  $('code-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var code = $('code').value.trim();
    if (!code) { codeError = t('codeEmpty'); renderSummary(); $('code').focus(); return; }
    var btn = $('code-btn'); btn.disabled = true;
    load(code, true).then(function () { btn.disabled = false; });
  });
  $('code-remove').addEventListener('click', function () {
    load('').then(function () { try { $('code').focus(); } catch (e) {} });
  });

  // ---------- bestellen ----------
  function setErr(input, errEl, text) {
    if (errEl) errEl.textContent = text || '';
    if (input) { if (text) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
    return !text;
  }
  function validate() {
    var first = null, ok = true;
    function check(input, errEl, text) { if (!setErr(input, errEl, text)) { ok = false; first = first || input; } }
    var name = $('name').value.trim(), email = $('email').value.trim();
    check($('name'), $('name-err'), name.length < 2 ? t('errName') : '');
    check($('email'), $('email-err'), /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) ? '' : t('errEmail'));
    if (REG) {
      if (!totals().units) {
        $('types-err').textContent = t('errType'); ok = false;
        first = $('types').querySelector('input[type="radio"]:not(:disabled)') || first;
      }
      if (!$('company-wrap').hidden) check($('company'), $('company-err'), $('company').required && !$('company').value.trim() ? t('errCompany') : '');
      if (!$('job-wrap').hidden) check($('job_title'), $('job_title-err'), $('job_title').required && !$('job_title').value.trim() ? t('errJob') : '');
      if (!$('linkedin-wrap').hidden) {
        var li = $('linkedin').value.trim();
        check($('linkedin'), $('linkedin-err'), li && !T.linkedinUrl(li) ? t('errLinkedin') : '');
      }
    }
    Array.prototype.forEach.call($('fields').querySelectorAll('[data-key]'), function (n) {
      var empty = n.type === 'checkbox' ? !n.checked : !n.value.trim();
      check(n, $(n.id + '-err'), n.required && empty ? t('errRequired') : '');
    });
    if (REG) {
      // Collega's: naam, geldig adres, en geen adres dat er al staat (ook niet dat van de aanmelder).
      var mailOk = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/, seen = {};
      if (mailOk.test(email)) seen[email.toLowerCase()] = 'self';
      sentColleagues().forEach(function (c) {
        var cn = c.name.input.value.trim(), ce = c.email.input.value.trim(), k = ce.toLowerCase();
        check(c.name.input, $(c.name.input.id + '-err'), cn.length < 2 ? t('errColName') : '');
        check(c.email.input, $(c.email.input.id + '-err'), !mailOk.test(ce) ? t('errColEmail') : seen[k] === 'self' ? t('errColSelf') : seen[k] ? t('errColDouble') : '');
        if (mailOk.test(ce) && !seen[k]) seen[k] = 'col';
      });
    }
    if (!$('terms-wrap').hidden) check($('terms'), $('terms-err'), $('terms').checked ? '' : t('errTerms'));
    else setErr($('terms'), $('terms-err'), '');
    if (first) first.focus();
    return ok;
  }
  function clearErr(e) {
    var n = e.target;
    if (n && n.getAttribute && n.getAttribute('aria-invalid')) {
      n.removeAttribute('aria-invalid');
      var err = $(n.id + '-err'); if (err) err.textContent = '';
      if (!$('order-form').querySelector('[aria-invalid]')) $('order-msg').textContent = '';
    }
  }
  $('order-form').addEventListener('input', clearErr);
  $('order-form').addEventListener('change', clearErr);
  $('decline-btn').addEventListener('click', function () { decline($('decline-btn'), $('order-msg')); });

  function goTo(url) {
    var link = $('fallback-link');
    link.href = url; link.textContent = t('continuePay');
    $('fallback').hidden = false;
    if (EMBED && window.top !== window) {
      try { window.top.location.href = url; return; } catch (e) { /* top-navigatie geblokkeerd */ }
      var w = null;
      try { w = window.open(url, '_blank'); } catch (e2) {}
      if (w) return;
    }
    location.href = url;
  }

  $('order-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy || !data) return;
    var msg = $('order-msg'); msg.textContent = '';
    $('fallback').hidden = true;
    if (sessPicker) sessPicker.error('');
    if (!validate()) { msg.textContent = t('errForm'); return; }
    var tt = totals();
    if (!tt.units) return;
    var cols = REG ? sentColleagues() : [];
    if (cols.length > colMax()) { msg.textContent = t('errColTooMany', { n: cols.length - colMax() }); return; }
    var custom = {};
    Array.prototype.forEach.call($('fields').querySelectorAll('[data-key]'), function (n) {
      custom[n.getAttribute('data-key')] = n.type === 'checkbox' ? (n.checked ? 'ja' : '') : n.value.trim();
    });
    var items = (data.types || []).filter(function (tp) { return qty[tp.id] > 0; })
      .map(function (tp) { return { ticket_type_id: tp.id, qty: qty[tp.id] }; });
    var body = {
      slug: slug, items: items, name: $('name').value.trim(), email: $('email').value.trim(), locale: lang,
      custom: custom, source: EMBED ? 'embed' : 'shop', website: $('website').value,
      return_url: EMBED ? parentUrl : (T.linkUrl(data.shop && data.shop.website_url) || '')
    };
    if (previewToken) body.preview = previewToken;
    if (activeCode) body.code = activeCode;
    if (via) body.via = via;
    if (REG) {
      body.items = items.slice(0, 1).map(function (i) { return { ticket_type_id: i.ticket_type_id, qty: 1 }; });
      body.company = $('company-wrap').hidden ? '' : $('company').value.trim();
      body.job_title = $('job-wrap').hidden ? '' : $('job_title').value.trim();
      body.network = !$('network-wrap').hidden && $('network').checked;
      body.linkedin = $('linkedin-wrap').hidden ? '' : T.linkedinUrl($('linkedin').value);
      if (uToken) body.u = uToken;
      var chosen = pickedType();
      if (chosen && waitPick(chosen)) body.waitlist = true;
      if (hasSessions() && sessPicker) body.sessions = sessPicker.value();
      if (cols.length) {
        body.colleagues = cols.map(function (c) {
          return { name: c.name.input.value.trim(), email: c.email.input.value.trim(), job_title: c.job.box.hidden ? '' : c.job.input.value.trim() };
        });
      }
    }

    var btn = $('submit');
    busy = true; btn.disabled = true; btn.textContent = '';
    var sp = el('span', 'spinner'); sp.setAttribute('aria-hidden', 'true');
    btn.appendChild(sp); btn.appendChild(el('span', null, t('busy')));
    if (pixelOn) T.track('InitiateCheckout', { value: tt.total / 100, currency: 'EUR', num_items: tt.units });

    var done = function () { busy = false; renderSummary(); };
    T.api('order', {}, body).then(function (r) {
      var d = r.data || {};
      var url = T.linkUrl(d.checkout_url);
      // Aanvraag of wachtlijst: er is nog geen aanmelding, dus geen doorsturen. De eindstaat staat op de pagina zelf.
      if (REG && r.ok && d.ok && !url && (d.pending === 'approval' || d.pending === 'waitlist')) {
        pendingDone = d.pending; busy = false;
        pendingCount = 1 + (typeof d.colleagues === 'number' && d.colleagues >= 0 ? d.colleagues : cols.length);
        renderAll();
        try { window.scrollTo(0, 0); $('notice-title').focus(); } catch (e) {}
        return;
      }
      if (r.ok && d.ok && url) { goTo(url); setTimeout(done, 6000); return; }
      var code = String(d.code || '');
      // Bij een volle sessie of een collega bij wie het niet lukt, noemt de server om wie of wat het gaat: die melding gaat voor.
      var serverFirst = REG && /^(session_full|colleague_failed)$/.test(code) && typeof d.error === 'string' && d.error;
      msg.textContent = serverFirst || (REG && DICT.nl['e_' + code] ? t('e_' + code) : '') || d.error || t('errGeneric');
      done();
      // Programma veranderd of een sessie vol: shop verversen zodat dat zichtbaar is, met de melding bij de keuzelijst.
      if (REG && /^session_(full|round|unknown)$/.test(code)) {
        var sessMsg = msg.textContent;
        load(activeCode).then(function () {
          if (!sessPicker || $('program-wrap').hidden) return;
          sessPicker.error(sessMsg);
          try { $('program-title').focus(); $('program-wrap').scrollIntoView({ block: 'center' }); } catch (e) {}
        });
      }
      if (REG && code === 'too_many_colleagues') load(activeCode);
      if (REG && /^colleague_(name|email|duplicate|failed)$/.test(code) && cols[0]) { try { cols[0].name.input.focus(); } catch (e) {} }
      if (REG && code === 'missing_company' && !$('company-wrap').hidden) { setErr($('company'), $('company-err'), t('errCompany')); $('company').focus(); }
      if (REG && code === 'missing_job_title' && !$('job-wrap').hidden) { setErr($('job_title'), $('job_title-err'), t('errJob')); $('job_title').focus(); }
      // aanmelden kan intussen gesloten zijn: pagina verversen zodat dat zichtbaar is
      if (REG && /^(no_credits|reg_closed)$/.test(code)) load(activeCode);
      // voorraad of code kan veranderd zijn: shop verversen
      if (/sold_out|type_not_available|not_on_sale|max_per_order|min_per_order|code/.test(d.code || '')) load(activeCode);
    }).catch(function () { msg.textContent = t('errNetwork'); done(); });
  });

  // ---------- balk onderaan (mobiel, niet in een embed) ----------
  var formVisible = false;
  function updateSticky() {
    var bar = $('stickybar');
    bar.hidden = EMBED || !bar.dataset.has || formVisible || !data || data.state !== 'open' || (REG && !$('notice').hidden);
  }
  $('sticky-btn').addEventListener('click', function () {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('checkout').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  });
  if ('IntersectionObserver' in window && !EMBED) {
    new IntersectionObserver(function (entries) {
      formVisible = entries[0].isIntersecting; updateSticky();
    }, { rootMargin: '0px 0px -120px 0px' }).observe($('checkout'));
  }

  // ---------- embed: hoogte melden aan de bovenliggende pagina ----------
  var lastHeight = 0;
  function reportHeight() {
    if (!EMBED || window.parent === window) return;
    var h = Math.ceil($('app').getBoundingClientRect().height);
    if (!h || h === lastHeight) return;
    lastHeight = h;
    try { window.parent.postMessage({ entreeShop: slug, height: h }, '*'); } catch (e) {}
  }
  if (EMBED) {
    if ('ResizeObserver' in window) new ResizeObserver(reportHeight).observe($('app'));
    else setInterval(reportHeight, 600);
    window.addEventListener('load', reportHeight);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { try { window.parent.postMessage({ entreeShop: slug, close: true }, '*'); } catch (e2) {} }
    });
  }

  // ---------- live voorbeeld vanuit het dashboard ----------
  window.addEventListener('message', function (e) {
    var p = e.data && e.data.entreePreview;
    if (!p || typeof p !== 'object' || e.origin !== location.origin || !data) return;
    if (!(data.preview === true || previewToken)) return;
    if (p.shop && typeof p.shop === 'object') data.shop = p.shop;
    if (p.event && typeof p.event === 'object') {
      ['name', 'location', 'starts_at', 'ends_at', 'description'].forEach(function (k) {
        if (k in p.event) data.event[k] = p.event[k];
      });
    }
    renderAll();
  });

  staticTexts();
  var startCode = (params.get('code') || '').trim().slice(0, 40);
  load(startCode);
})();
