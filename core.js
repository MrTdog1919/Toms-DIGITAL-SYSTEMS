/* CentPilot – Rechenkern (ohne Oberfläche, auch in Node testbar).
   Logik übernommen aus der Excel-Version v0.2:
   - Alle Umsätze mit Vorzeichen (Minus = Ausgabe).
   - Kategorie/Bezug per Regel (erste passende gewinnt), eigene Angabe hat Vorrang.
   - Umsatz mit Bezug schließt den Planposten im selben Monat → keine Doppelzählung.
   - Restbudget = Kontostand Monatsende (gebucht) − offene Fixkosten/Abos − offene Raten. */
const MP = (() => {
  // ---------- Datum (ISO "YYYY-MM-DD", Rechnen in UTC-Tagen) ----------
  const pad = n => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  const parts = s => s.split('-').map(Number);
  const dayNum = s => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDayNum = n => { const t = new Date(n * 864e5); return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };
  const addDays = (s, n) => fromDayNum(dayNum(s) + n);
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const monthStart = s => { const [y, m] = parts(s); return iso(y, m, 1); };
  const monthEnd = s => { const [y, m] = parts(s); return iso(y, m, daysInMonth(y, m)); };
  const addMonths = (s, k) => { let [y, m, d] = parts(s); m += k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return iso(y, m, Math.min(d, daysInMonth(y, m))); };
  const monthDiff = (a, b) => { const [ya, ma] = parts(a), [yb, mb] = parts(b); return (ya - yb) * 12 + ma - mb; };
  const localToday = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth() + 1, t.getDate()); };
  const round2 = x => Math.round(x * 100) / 100;

  // ---------- Standarddaten ----------
  const CATS = [
    ['Gehalt', 'in'], ['Prämie', 'in'], ['Erstattung', 'in'], ['Zuschuss', 'in'], ['Nebeneinkunft', 'in'], ['Sonstige Einnahmen', 'in'],
    ['Wohnen', 'out'], ['Energie', 'out'], ['Kommunikation', 'out'], ['Streaming & Abos', 'out', 40],
    ['Versicherung', 'out'], ['Mobilität', 'out', 150], ['Lebensmittel', 'out', 450], ['Drogerie', 'out', 40],
    ['Essen gehen', 'out', 100], ['Freizeit', 'out', 120], ['Shopping', 'out', 100], ['Kleidung', 'out', 80],
    ['Gesundheit', 'out'], ['Kredit & Raten', 'out'], ['Fitness', 'out', null, false], ['Sonstige Ausgaben', 'out'],
    ['Umbuchung', 'transfer'],
  ].map(([name, type, limit = null, active = true]) => ({ name, type, limit, active }));

  const RULES = [
    ['UMBUCHUNG', 'Umbuchung'], ['SPARTOPF', 'Umbuchung'], ['POCKET', 'Umbuchung'], ['VAULT', 'Umbuchung'],
    ['GEHALT', 'Gehalt'], ['LOHN', 'Gehalt'], ['ERSTATTUNG', 'Erstattung'],
    ['PRAEMIE', 'Prämie'], ['PRÄMIE', 'Prämie'], ['BONUS', 'Prämie'], ['ZUSCHUSS', 'Zuschuss'], ['KINDERGELD', 'Zuschuss'], ['WOHNGELD', 'Zuschuss'],
    ['MIETE', 'Wohnen', 'Miete'], ['STROM', 'Energie', 'Strom'], ['MOBILFUNK', 'Kommunikation', 'Handyvertrag'],
    ['KFZ-VERS', 'Versicherung', 'Kfz-Versicherung'], ['DARLEHEN 4711', 'Kredit & Raten', 'Autokredit'],
    ['NETFLIX', 'Streaming & Abos', 'Netflix'], ['AMAZON PRIME', 'Streaming & Abos', 'Amazon Prime'],
    ['SPOTIFY', 'Streaming & Abos'], ['DISNEY', 'Streaming & Abos'], ['RUNDFUNK', 'Wohnen'],
    ['REWE', 'Lebensmittel'], ['EDEKA', 'Lebensmittel'], ['LIDL', 'Lebensmittel'], ['ALDI', 'Lebensmittel'],
    ['KAUFLAND', 'Lebensmittel'], ['NETTO', 'Lebensmittel'], ['PENNY', 'Lebensmittel'],
    ['DM-DROGERIE', 'Drogerie'], ['ROSSMANN', 'Drogerie'], ['ARAL', 'Mobilität'], ['SHELL', 'Mobilität'],
    ['ESSO', 'Mobilität'], ['TOTALENERGIES', 'Mobilität'], ['DB VERTRIEB', 'Mobilität'], ['BVG', 'Mobilität'],
    ['LIEFERANDO', 'Essen gehen'], ['APOTHEKE', 'Gesundheit'], ['AMAZON', 'Shopping'], ['ZALANDO', 'Kleidung'],
  ].map(([word, cat, ref = '']) => ({ word, cat, ref }));

  // Einnahmearten für die Auswahl im Eintragen-Fenster (Kategorie, Symbol, Beschriftung, Beispiel „Von wem?“)
  const INCOME_TYPES = [
    ['Gehalt', '💼', 'Gehalt', 'z. B. Arbeitgeber'], ['Prämie', '🎁', 'Prämie', 'z. B. Weihnachtsgeld, Bonus'],
    ['Erstattung', '↩️', 'Erstattung', 'z. B. Krankenkasse, Rücksendung'], ['Zuschuss', '🤝', 'Zuschuss', 'z. B. Kindergeld, Wohngeld'],
    ['Sonstige Einnahmen', '➕', 'Sonstiges', 'z. B. Verkauf, Geschenk'],
  ];
  // Welche Einnahmeart passt zum gesprochenen/getippten Text? ('' = keine eindeutige)
  function incomeCatFor(text) {
    const t = ' ' + String(text || '').toLowerCase() + ' ';
    if (/(^|\s)(gehalt|lohn|monatsgehalt)(?=\s)/.test(t)) return 'Gehalt';
    if (/(^|\s)(prämie|praemie|bonus|weihnachtsgeld|urlaubsgeld|provision)(?=\s)/.test(t)) return 'Prämie';
    if (/(^|\s)(erstattung|zurück|zurückbekommen|rückzahlung|gutschrift)(?=\s)/.test(t)) return 'Erstattung';
    if (/(^|\s)(zuschuss|kindergeld|wohngeld|bafög|elterngeld)(?=\s)/.test(t)) return 'Zuschuss';
    return '';
  }

  let idc = 0;
  const uid = () => Date.now().toString(36) + (idc++).toString(36) + Math.random().toString(36).slice(2, 6);

  function emptyState() {
    return {
      version: 1,
      // calm/round/confirmDel/startTab: Einstellungen (Mehr → Einstellungen). Alte Stände ohne diese Felder bekommen die Standardwerte.
      settings: { startBalance: 0, startDate: '', buffer: 150, testDate: '', calm: false, round: false, confirmDel: true, loeschSec: 2, startTab: 'heute' },
      categories: CATS.map(c => ({ ...c })),
      rules: RULES.map(r => ({ ...r })),
      recurring: [], incomes: [], debts: [], tx: [], corrections: [], wishlist: [], goals: [], vertragNein: [], deleted: {},
    };
  }

  function demoState() {
    const s = emptyState();
    s.settings = { startBalance: 700, startDate: '2026-10-01', buffer: 150, testDate: '2026-11-15' };
    s.recurring = [
      ['Miete', 'Fixkosten', 'Wohnen', 750, 1, '2026-01-01'], ['Strom', 'Fixkosten', 'Energie', 85, 1, '2026-01-28'],
      ['Handyvertrag', 'Fixkosten', 'Kommunikation', 20, 1, '2026-03-15'], ['Kfz-Versicherung', 'Fixkosten', 'Versicherung', 120, 3, '2026-01-01'],
      ['Netflix', 'Abo', 'Streaming & Abos', 13.99, 1, '2026-02-05'], ['Amazon Prime', 'Abo', 'Streaming & Abos', 89.9, 12, '2026-07-10'],
      ['Fitnessstudio', 'Abo', 'Fitness', 29.9, 1, '2026-03-01', '2026-09-30'],
    ].map(([name, type, cat, amount, interval, first, cancelled = '']) => ({ id: uid(), name, type, cat, amount, interval, first, cancelled }));
    s.incomes = [{ id: uid(), name: 'Gehalt', cat: 'Gehalt', amount: 2400, interval: 1, first: '2026-10-01', end: '' }];
    s.debts = [
      { id: uid(), name: 'Autokredit', creditor: 'Musterbank (fiktiv)', principal: 3000, firstRate: '2026-10-01', rate: 150 },
      { id: uid(), name: 'Ratenkauf Laptop', creditor: 'Elektro-Shop (fiktiv)', principal: 600, firstRate: '2026-12-15', rate: 50 },
    ];
    s.tx = [
      ['2026-10-01', 'Arbeitgeber Muster GmbH', 'GEHALT 10/2026', 2400], ['2026-10-01', 'Hausverwaltung Beispiel', 'MIETE OKTOBER WHG 3', -750],
      ['2026-10-01', 'Muster Versicherung AG', 'KFZ-VERSICHERUNG Q4', -120], ['2026-10-01', 'Musterbank AG', 'DARLEHEN 4711 RATE 10/2026', -150],
      ['2026-10-03', 'PODWELT GmbH', 'Monatsabo', -10.99], ['2026-10-04', 'REWE Markt GmbH', 'Kartenzahlung', -160],
      ['2026-10-05', 'NETFLIX.COM', 'Netflix Abo', -13.99], ['2026-10-08', 'ARAL Station 123', 'Kartenzahlung', -65],
      ['2026-10-11', 'EDEKA Center', 'Kartenzahlung', -160], ['2026-10-12', 'Modehaus Beispiel', 'Kartenzahlung', -250, 'Kleidung', 'Winterjacke'],
      ['2026-10-15', 'FunkNetz Mobil GmbH', 'MOBILFUNK RECHNUNG 10/2026', -20], ['2026-10-17', '', 'Kino und Essen', -91.01, 'Freizeit', 'Bar bezahlt'],
      ['2026-10-18', 'LIDL Dienstleistung', 'Kartenzahlung', -160], ['2026-10-22', 'SHELL Deutschland', 'Kartenzahlung', -65],
      ['2026-10-25', 'ALDI SUED', 'Kartenzahlung', -160], ['2026-10-28', 'Stadtwerke Beispiel', 'STROM ABSCHLAG 10/2026', -85],
      ['2026-11-01', 'Hausverwaltung Beispiel', 'MIETE NOVEMBER WHG 3', -750], ['2026-11-02', 'Arbeitgeber Muster GmbH', 'GEHALT 11/2026', 2400],
      ['2026-11-03', 'PODWELT GmbH', 'Monatsabo', -10.99], ['2026-11-05', 'NETFLIX.COM', 'Netflix Abo', -13.99],
      ['2026-11-07', 'REWE Markt GmbH', 'Kartenzahlung', -95], ['2026-11-10', 'Krankenkasse Beispiel', 'ERSTATTUNG Brille', 35],
      ['2026-11-10', 'ARAL Station 123', 'Kartenzahlung', -60], ['2026-11-13', 'Buchladen Seitenweise', 'Kartenzahlung', -24.99],
      ['2026-11-14', 'KAUFLAND', 'Kartenzahlung', -85],
    ].map(([date, payee, purpose, amount, ownCat = '', note = '']) => ({ id: uid(), date, payee, purpose, amount, ownCat, ownRef: '', note }));
    s.demo = true;
    return s;
  }

  // ---------- Händler-Katalog (eingebaut, offline) ----------
  // Bekannte Ketten und typische Wörter → Kategorie. Greift nur, wenn keine eigene Regel passt und du nichts gewählt hast.
  // Nur Ausgaben-Kategorien bei Abbuchungen, nur Einnahme-Kategorien bei Geldeingängen.
  const MERCHANTS = [
    ['Lebensmittel', /\b(rewe|edeka|e center|lidl|aldi|netto|kaufland|penny|norma|globus|tegut|marktkauf|famila|nahkauf|denns|alnatura|bio company|lpg|flink|getir|knuspr|picnic|supermarkt|baeckerei|backerei|backshop|metzgerei|fleischerei|wochenmarkt|kamps|ditsch|back[ -]?factory|backwerk)\b/],
    ['Drogerie', /\b(dm[ -]?drogerie|dm[ -]?markt|rossmann|mueller drogerie|muller drogerie|budni|douglas|drogerie)\b/],
    ['Mobilität', /\b(aral|shell|esso|jet tankstelle|totalenergies|total tankstelle|agip|avia|star tankstelle|hem tankstelle|tankstelle|db vertrieb|deutsche bahn|db fernverkehr|bahn de|deutschlandticket|d ticket|s bahn|bvg|hvv|mvv|vbb|rmv|vrr|kvb|uestra|flixbus|flixtrain|uber(?! eats)|bolt|free now|freenow|voi|share now|sixt|europcar|parkhaus|apcoa|contipark|easypark|parkster|paybyphone|parknow|miles mobility|tier mobility|nextbike|swapfiets|ionity|adac|atu|reifen)\b/],
    ['Essen gehen', /\b(lieferando|wolt|uber eats|too good to go|mcdonald s|mcdonalds|mc donalds|mc donald s|espresso house|coffee fellows|burger king|kfc|subway|starbucks|vapiano|nordsee|dean ?&? ?david|pizzeria|pizza|restaurant|imbiss|doener|kebab|cafe|caf[eé]|bistro|baeckerei cafe|tim hortons|five guys|domino|call a pizza|l osteria|block house|hans im glueck|sushi|trattoria|gaststaette|kantine|mensa)\b/],
    ['Shopping', /\b(amazon|amzn|ebay|otto|ikea|mediamarkt|media markt|saturn|cyberport|notebooksbilliger|alternate|conrad|galaxus|kaufhof|karstadt|tchibo|tedi|kik|woolworth|obi|hornbach|bauhaus|toom|hagebau|globus baumarkt|thalia|hugendubel|butlers|nanu nana|temu|shein|aliexpress|etsy|kleinanzeigen|idealo|apple store|smyths|mytoys)\b/],
    ['Kleidung', /\b(zalando|about you|h&m|h & m|primark|c&a|c & a|deichmann|snipes|zara|bershka|pull&bear|new yorker|tk maxx|peek|breuninger|esprit|s oliver|jack&jones|uniqlo|footlocker|foot locker|nike|adidas|puma|decathlon)\b/],
    ['Freizeit', /\b(booking com|airbnb|expedia|hostelworld|cinemaxx|cineplex|uci|kino|steam|valve|playstation store|psn|nintendo eshop|xbox store|epic games|ticketmaster|eventim|thalia theater|museum|zoo|tierpark|freibad|schwimmbad|therme|bowling|kletterhalle|lotto|spielbank|thalia buch|bandcamp|humble)\b/],
    ['Gesundheit', /\b(apotheke|docmorris|shop apotheke|medpex|arzt|zahnarzt|praxis|klinik|krankenhaus|optiker|fielmann|apollo optik|physio|physiotherapie)\b/],
    ['Streaming & Abos', /\b(netflix|spotify|disney|dazn|sky|wow tv|youtube premium|audible|crunchyroll|paramount|joyn|rtl\+|rtl plus|apple com bill|itunes|icloud|google one|google storage|google play|microsoft 365|office 365|adobe|dropbox|canva|github|duolingo|chatgpt|openai|anthropic|claude ai|elevenlabs|patreon|twitch)(?![a-z0-9])/],
    ['Kommunikation', /\b(telekom|vodafone|o2|telefonica|1&1|congstar|aldi talk|fraenk|freenet|mobilcom|klarmobil|otelo|winsim|drillisch|pyur|kabel)\b/],
    ['Energie', /\b(stadtwerke|vattenfall|e on|eon|enbw|gasag|eprimo|yello|tibber|octopus|ostrom|lichtblick|naturstrom|strom|gas abschlag)\b/],
    ['Versicherung', /\b(versicherung|allianz|huk|ergo|axa|devk|r\+v|generali|signal iduna|debeka|cosmos direkt|check24 versicherung|lvm|wgv|provinzial|barmenia|gothaer)\b/],
    ['Wohnen', /\b(miete|hausverwaltung|wohnungsbau|hausgeld|nebenkosten|beitragsservice|rundfunk|vonovia|deutsche wohnen|degewo|gewobag|howoge|saga)\b/],
    ['Fitness', /\b(mcfit|clever fit|fitx|john reed|urban sports|fitness|gym|kieser|ems training)\b/],
    ['Gehalt', /\b(gehalt|lohn|bezuege|rentenversicherung|rente|pension|versorgungsbezuege)\b/],
    ['Erstattung', /\b(erstattung|rueckerstattung|gutschrift retoure|refund|ruecklastschrift|steuererstattung|finanzamt)\b/],
    ['Zuschuss', /\b(kindergeld|familienkasse|wohngeld|bafoeg|elterngeld|jobcenter|buergergeld|arbeitsagentur|bundesagentur)\b/],
  ];
  // Zweiter Durchgang (v0.40.0): typische Wortteile. Deutsche Namen sind oft zusammengesetzt („Löwenapotheke“, „Stadtbäckerei“,
  // „Zahnarztpraxis“), der Katalog oben sucht nur ganze Wörter. Greift nur, wenn oben nichts passt.
  // „Bäcker“ und „Burger“ sind auch Nachnamen und zählen deshalb nur am Anfang.
  const WORTTEILE = [
    ['Versicherung', /versicherung|krankenkasse|haftpflicht|rechtsschutz/], // zuerst: „Fahrradversicherung“ ist keine Mobilität
    ['Mobilität', /tankstelle|parkhaus|parkplatz|parkgebuehr|parkraum|tiefgarage|autohaus|autowerkstatt|kfz werkstatt|kfz service|autoservice|autowasch|waschstrasse|waschpark|autovermietung|mietwagen|carsharing|car sharing|\btaxi|verkehrsbetrieb|verkehrsverbund|ladesaeule|fahrrad/],
    ['Gesundheit', /apotheke|zahnarzt|hausarzt|facharzt|arztpraxis|zahnmedizin|hautarzt|augenarzt|physiotherapie|sanitaetshaus|\boptik/],
    ['Drogerie', /drogerie|parfuemerie/],
    ['Lebensmittel', /baeckerei|^ baecker\b|konditorei|metzgerei|fleischerei|getraenke|supermarkt|lebensmittel|feinkost|biomarkt|bioladen|spaetkauf|\bspaeti|wochenmarkt|hofladen|\bkiosk/],
    ['Essen gehen', /restaurant|ristorante|pizzeria|pizza|doener|\bkebap|^ burger\b|burger(laden|haus|bar|meister|braterei)|sushi|imbiss|gasthaus|gasthof|wirtshaus|brauhaus|biergarten|bistro|\bcafe|coffee|kaffeehaus|kaffeeroesterei|eiscafe|eisdiele|lieferservice|\bramen\b/],
    ['Shopping', /baumarkt|moebel|elektronikmarkt|buchhandlung|buchladen|schreibwaren|spielwaren|blumenladen|\bblumen\b|gartencenter|onlineshop/],
    ['Kleidung', /schuhhaus|schuhgeschaeft|\bschuhe\b|modehaus|\bmode\b|bekleidung/],
    ['Freizeit', /\bkino|lichtspiel|theaterkasse|schwimmhalle|hallenbad|freizeitpark|\bhotel|\bhostel|kletter|\bkneipe|cocktail|nachtclub|diskothek/],
    ['Energie', /stadtwerk|stromabschlag|fernwaerme/],
    ['Kommunikation', /mobilfunk|handyvertrag|handyrechnung|prepaid aufladung/],
    ['Wohnen', /hausverwaltung|wohnungsgenossenschaft|wohnungsbau|kaltmiete|warmmiete|nebenkostenabrechnung|betriebskostenabrechnung/],
    ['Kredit & Raten', /\bdarlehen|ratenzahlung|ratenkauf|\bkreditrate|consors finanz|santander consumer|easycredit|auxmoney/],
    ['Freizeit', /\bfitness/], // „Fitness“ ist ab Werk ausgeblendet, dann zählt es zur Freizeit
    ['Sonstige Ausgaben', /geldautomat|bargeldauszahlung|bargeldabhebung|barabhebung|cash withdrawal|\bcash at\b|kontofuehrung|kontogebuehr|entgeltabschluss|\bspende\b|bussgeld|verwarngeld|buergeramt|bezirksamt|landeshauptkasse|steuerberat|rechtsanwalt|rechtsanwaelt/],
  ];
  // Dritter Durchgang (v0.41.0): weitere bekannte Namen. Mehrdeutige Kurznamen („dm“, „Jet“, „Action“) stehen unten bei KURZNAMEN.
  const WEITERE = [
    ['Lebensmittel', /\b(hit markt|hit verbrauchermarkt|mix markt|konsum|nah (und )?gut|cap markt|v markt|treff 3000|diska|wasgau|combi verbrauchermarkt|hello ?fresh|marley spoon|gorillas|bringmeister|flaschenpost|reformhaus|backstube|lila baecker|wiener feinbaecker(ei)?|frischeparadies)\b/],
    ['Mobilität', /\b(orlen|omv|sprint tank|hoyer tank|raiffeisen tank\w*|westfalen tank\w*|chargepoint|fastned|allego|maingau|elli (charging|mobility)|lime (ride|scooter)|li me|emmy sharing|stadtmobil|greenwheels|hertz (rent|autovermietung)|buchbinder rent|starcar|omio|trainline|oebb|sbb cff|odeg|bahncard|toll collect|asfinag|tank (& |und |u )?rast|serways|sanifair|autohof|rastpark|rasthof|raststaette|autobahnraststaette|park (& )?control|parkdepot|park depot|q park|goldbeck parking|tuev|dekra|a t u|atu|vergoelst|pit stop|euromaster|reifen \w+)\b/],
    ['Essen gehen', /\b(dunkin|le crobag|yormas|yorma s|haferkater|peter pane|sausalitos|enchilada|maredo|cinnabon|pret a manger|joe the juice|risa chicken|sodexo|aramark|eurest|grillhaus|grillstube|currywurst|curry \d+|wok|noodle\w*|gelateria|gelato|tapas|steakhaus|steakhouse|pommes|falafel|shawarma|poke bowl)\b/],
    ['Shopping', /\b(pepco|euroshop|m(ae|a)c geiz|thomas philipps|sonderpreis baumarkt|xxxlutz|xxxl|poco (einrichtung\w*|domaene)|moemax|jysk|westwing|home24|wayfair|gravis|euronics|medimax|mindfactory|caseking|thomann (gmbh|music|musik)|musikhaus thomann|logitech|razer|elgato|philips hue|tado|back market|refurbed|qvc|vinted|zooplus|fressnapf|futterhaus|dehner (gmbh|garten\w*))\b/],
    ['Kleidung', /\b(nkd|takko|ernsting s family|ernstings family|zeeman|tom tailor|tommy hilfiger|best ?secret|asos|jd sports|sportscheck|intersport|sidestep)\b/],
    ['Drogerie', /\b(rituals|sephora|flaconi|notino|yves rocher|body shop|lush)\b/],
    ['Freizeit', /\b(ryanair|easyjet|lufthansa|eurowings|condor flug\w*|wizz ?air|tuifly|trip com|agoda|vrbo|getyourguide|gog com|instant gaming|eneba|kinguin|ubisoft|electronic arts|blizzard|riot games|rockstar games|xbox|playstation|nintendo|eventbrite|irish pub|cocktailbar|shishabar|shisha bar|weinbar)\b/],
    ['Streaming & Abos', /\b(prime video|discord|midjourney|notion labs|figma|linkedin|nordvpn|surfshark|expressvpn|proton (ag|vpn|mail)|1password|headspace|strava|komoot|freeletics|hetzner|strato (ag|gmbh|de|hosting)|ionos|godaddy|namecheap|squarespace|wix com|shopify|hostinger|storytel|bookbeat|blinkist|tidal|deezer|soundcloud|waipu|zattoo|mubi)\b/],
    ['Kommunikation', /\b(simyo|lebara|lycamobile|sim24|premiumsim|airalo|holafly|deutsche glasfaser)\b/],
    ['Gesundheit', /\b(doctolib|redcare|mister spex)\b/],
    ['Versicherung', /\b(aok|barmer|dak gesundheit|techniker krankenkasse|knappschaft|ikk|bkk|huk24)\b/],
    ['Sonstige Ausgaben', /\b(finanzamt|bundeskasse|zollamt|deutsche post|dhl|hermes (germany|versand|paket\w*)|dpd|gls (germany|paket\w*)|friseur\w*|haarstudio|barber ?shop|textilreinigung|schluesseldienst|volkshochschule|tierarzt\w*|tierheim|deutsches rotes kreuz)\b/],
  ];
  // Vierter Durchgang (v0.45.0): typische Wörter. Sie zählen nur im Namen des Ladens und nur, wenn sonst nichts passt, damit keine Buchung ihre Kategorie wechselt.
  // Wörter, die auch Nachnamen sind („Grill“, „Hammer“, „Roller“), stehen hier nicht allein.
  const TYPISCH = [
    ['Lebensmittel', /\b(verbrauchermarkt|frischemarkt|asia ?markt|obst (und|&) gemuese|trinkgut|brotmeisterei|zeit fuer brot|brotzeit)\b/],
    ['Essen gehen', /\b(creperie|osteria|losteria|popeyes|taco bell|pizza hut|smash ?burger\w*|bubble ?tea|food ?truck|catering|snack ?automat\w*|selecta|cafeteria|schnellrestaurant|suppenbar|saftbar|teehaus|city grill|\w*kebab|\w*kebap)\b/],
    ['Mobilität', /\b(park (and|&|und|\+) ride|autowaesche|mr wash|(imo )?car ?wash|sbahn|db (automat|bahn)|eisenbahn (ag|gmbh|gesellschaft)|bp (station|tank\w*|\d+)|tankpool24|autoteile|kfz ?teile24|autodoc|zulassungsstelle|kfz meisterbetrieb|reifenservice|reifenhandel)\b|^ parking (?=[a-z\d])/],
    ['Freizeit', /\b(ferienwohnung|ferienhaus|campingplatz|camping ?park|reisebuero|tui (deutschland|reise\w*|com|gmbh|ag)|holidaycheck|tropical islands|escape ?room|minigolf|lasertag|billard|steamgames|resident advisor|trampolin\w*|botanischer garten)\b/],
    ['Streaming & Abos', /\b(microsoft|google (youtube|one|ireland|commerce|workspace|cloud|play)|youtube ?premium|apple services)\b/],
    ['Shopping', /\b(mediamarkt ?saturn|daenisches bettenlager|flying tiger|s(oe|o)strene grene|galeria|kadewe|blume ?2000|fleurop|hammer (fachmarkt|raumstylisten)|gamestop|tabakwaren|tabakladen|press (and|&) books|orion versand|roller (gmbh|moebel)|lego (store|com|system))\b/],
    ['Kleidung', /\b(hunkemoeller|levi s (store|outlet|strauss|jeans)|levis (store|outlet|strauss|jeans)|jack ?& ?jones|pimkie|humanic|vero moda|hugo boss|calvin klein|superdry|designer outlet|schuhcenter)\b/],
    ['Gesundheit', /\b(mvz|medizinisches versorgungszentrum|gemeinschaftspraxis|hoergeraete|hoerakustik|medikamente per klick|labor (gmbh|dr)|osteopathie|ergotherapie|logopaedie)\b/],
    ['Energie', /\b(ewe (vertrieb|ag|gmbh|energie)|e dis (netz|ag|gmbh))\b/],
    ['Sonstige Ausgaben', /\b(hair ?(salon|studio|cut\w*)|frisoer\w*|nagelstudio|kosmetikstudio|sonnenstudio|tattoo ?studio|waschsalon|bundesdruckerei|standesamt|einwohnermeldeamt)\b|^ landkreis (?=[a-z])/],
  ];
  // Kurznamen, die auch etwas anderes heißen können: nur ganz am Anfang und nur, wenn danach nichts Eigenes mehr kommt
  // („DM Fil.1234“, „JET 0815“, aber nicht „Jet Reisen Muster“). Bei sehr mehrdeutigen („Star“, „Müller“) muss etwas Typisches folgen.
  const KURZ_DANACH = '\\d{3}|fil |filiale |station |tankstelle |sagt danke|handels|drogerie';
  const KURZNAMEN = [['Drogerie', 'dm', 1], ['Drogerie', 'mueller', 0], ['Mobilität', 'jet|hem|q1|lime|dott', 1], ['Mobilität', 'star|total|tier', 0], ['Shopping', 'action', 1], ['Shopping', 'expert', 0], ['Lebensmittel', 'hit', 0]]
    .map(([cat, w, allein]) => [cat, new RegExp(`^ (?:${w}) (?=${KURZ_DANACH}${allein ? '|\\d|\\s*$|gmbh |se |kg |deutschland ' : ''})`)]);
  // Eigene Texte der Bank, vor allem Revolut: Geld wandert nur zwischen eigenen Töpfen (Tagesgeld, Währungstausch). Zählt in beide Richtungen als Umbuchung.
  // Eng gefasst, weil eine Umbuchung nicht als Ausgabe zählt: nur ganze Texte, nur echte Währungen, keine Zinsen.
  const WAEHRUNG = '(?:eur|usd|gbp|chf|pln|czk|sek|nok|dkk|huf|ron|bgn|try|jpy|cad|aud|nzd|thb|aed|ars|brl|cny|egp|hkd|idr|ils|inr|isk|krw|mad|mxn|myr|php|qar|rsd|sar|sgd|zar)';
  const EIGENES = new RegExp(`^ (?:(?:exchanged (?:to|from)|umgetauscht in|umtausch in|gewechselt in|getauscht in) ${WAEHRUNG}|waehrungstausch`
    + '|(?:to|from|an|auf|von|vom|nach) (?:my |mein \\w+ |dein \\w+ |(?:eur|usd|gbp|chf) )?(?:tagesgeld(?:konto)?|sofortsparen|sparkonto|instant access savings|savings(?: account| vault)?|flexible cash(?: funds)?|flexibles? geld)'
    + '|balance migration to another region.*|(?:deposit to )?flexible cash funds) *$');
  const BANKGEBUEHR = /^ (?:(?:premium|metal|plus|ultra|standard) (?:plan|abo|tarif) (?:fee|gebuehr)|gebuehr fuer (?:das |dein |den )?(?:premium|metal|plus|ultra)(?: abo| tarif)?|(?:atm|weekend|card delivery|fair usage) fee|(?:kartenliefer|wochenend|abhebe)gebuehr) *$/;
  // Text der Bank steht im Empfänger. Im Verwendungszweck nur, wenn es keinen Empfänger gibt oder die Bank selbst (Revolut) dort steht.
  const bankText = t => { const p = (t.payee || '').trim(); return ' ' + foldM((p && !/^revolut\b/i.test(p) ? p : t.purpose || '').toLowerCase()) + ' '; };
  const foldM = s => s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[*_\/.,;:'"()-]+/g, ' ').replace(/\s+/g, ' ');
  // Treffer je Text merken: Bei jeder Änderung wird alles neu gerechnet, die Muster müssen nur einmal laufen.
  const trefferCache = new Map();
  function trefferFuer(hay) {
    let l = trefferCache.get(hay);
    if (!l) {
      const h = ' ' + foldM(hay) + ' ';
      l = [...MERCHANTS, ...WORTTEILE].filter(([, re]) => re.test(h)).map(x => x[0]);
      if (trefferCache.size > 8000) trefferCache.clear();
      trefferCache.set(hay, l);
    }
    return l;
  }
  // Weitere Namen gelten nur für den Laden selbst, nicht für den Verwendungszweck („Max Mustermann, Nintendo gebraucht“ ist kein Laden).
  const nameCache = new Map();
  function namenTreffer(name) {
    let l = nameCache.get(name);
    if (!l) { const h = ' ' + foldM(name) + ' '; l = [...KURZNAMEN, ...WEITERE].filter(([, re]) => re.test(h)).map(x => x[0]); if (nameCache.size > 8000) nameCache.clear(); nameCache.set(name, l); }
    return l;
  }
  // Letzte Runde (v0.45.0), wieder nur für den Namen: Akzente zählen nicht („Café“ = „Cafe“), dazu die typischen Wörter.
  // Umlaute zuerst zusammensetzen, manche Banken schicken „u“ und „¨“ getrennt.
  const ohneAkzent = s => /[^\x00-\x7fäöüß]/.test(s) ? s.normalize('NFC').replace(/[äöüß]/g, c => ({ ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' })[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'oe').replace(/æ/g, 'ae') : s;
  const typischCache = new Map();
  function typischTreffer(name) {
    let l = typischCache.get(name);
    if (!l) {
      const n = ohneAkzent(name), h = ' ' + foldM(n) + ' ';
      l = [...(n === name ? [] : [...MERCHANTS, ...WORTTEILE, ...KURZNAMEN, ...WEITERE]), ...TYPISCH].filter(([, re]) => re.test(h)).map(x => x[0]);
      if (typischCache.size > 8000) typischCache.clear();
      typischCache.set(name, l);
    }
    return l;
  }
  // Nur in dieser letzten Runde erkannt? Für neue Verträge zählt so eine Buchung wie eine unbekannte: Ein „Campingplatz“ jeden Monat ist eher ein Vertrag als ein Einkauf.
  const nurTypisch = (state, t) => !t.ownCat && !regelFuer(state, t) && !trefferFuer(((t.payee || '') + ' ' + (t.purpose || '')).toLowerCase()).length && !namenTreffer(ladenRoh(t).toLowerCase()).length && typischTreffer(ladenRoh(t).toLowerCase()).includes(t.cat);
  function merchantCat(state, hay, amount, t) {
    const cats = state.categories || [];
    for (const cat of [...trefferFuer(hay), ...namenTreffer(ladenRoh(t).toLowerCase()), ...(BANKGEBUEHR.test(bankText(t)) ? ['Sonstige Ausgaben'] : []), ...typischTreffer(ladenRoh(t).toLowerCase())]) {
      const c = cats.find(x => x.name === cat);
      if (!c || c.active === false && c.type !== 'in') continue; // ausgeblendete Kategorie (z. B. Fitness aus) → weiter suchen
      if ((amount > 0) !== (c.type === 'in')) continue;
      return cat;
    }
    return '';
  }
  // Kategorie des Vertrags oder der Rate, der die Buchung zugeordnet ist (Bezug). Vorher blieb sie „Unkategorisiert“.
  function bezugCat(state, ref, amount) {
    if (!ref || !(amount < 0)) return '';
    const r = (state.recurring || []).find(x => x.name === ref);
    const name = r ? r.cat : (state.debts || []).some(d => d.name === ref) ? 'Kredit & Raten' : '';
    return name && (state.categories || []).some(c => c.name === name && c.type !== 'in') ? name : '';
  }

  // ---------- Einsortieren ----------
  function regelFuer(state, t, hay = ((t.payee || '') + ' ' + (t.purpose || '')).toLowerCase()) {
    // Einnahme-Regeln (z. B. „BONUS“ → Prämie) gelten nur für Geldeingänge, nie für Ausgaben
    const inSet = new Set((state.categories || []).filter(c => c.type === 'in').map(c => c.name));
    let laden = null; // nur einmal je Buchung bestimmen
    return state.rules.find(r => r.word && (r.laden ? ladenPasst(r.word, t, !!r.kern, laden = laden || ladenNamen(t)) : hay.includes(r.word.toLowerCase())) && !(t.amount < 0 && inSet.has(r.cat)));
  }
  function classify(state, t) {
    const hay = ((t.payee || '') + ' ' + (t.purpose || '')).toLowerCase(), rule = regelFuer(state, t, hay);
    const ref = t.ownRef || (rule && rule.ref) || '';
    const auto = !t.ownCat && !rule ? bezugCat(state, ref, t.amount) || (EIGENES.test(bankText(t)) && (state.categories || []).find(c => c.type === 'transfer') || {}).name || merchantCat(state, hay, t.amount, t) : '';
    const cat = t.ownCat || (rule ? rule.cat : auto || (t.amount > 0 ? 'Sonstige Einnahmen' : 'Unkategorisiert'));
    return { cat, ref };
  }

  // Offen = braucht noch eine Kategorie. Prüf-Buchungen über 0 € (Kartenprüfung) zählen nicht, sie ändern nichts.
  const istOffen = t => t.cat === 'Unkategorisiert' && !t.transfer && Math.abs(t.amount) >= 0.01;

  const today = state => state.settings.testDate || localToday();

  // ---------- Umbuchungen ----------
  // Kategorie vom Typ "transfer" (z. B. Umbuchung) oder automatisch erkannt:
  // gleicher Tag, genau entgegengesetzter Betrag, zwei verschiedene eigene Bankkonten.
  function markTransfers(state, tx) {
    const tCats = new Set(state.categories.filter(c => c.type === 'transfer').map(c => c.name));
    const firstT = state.categories.find(c => c.type === 'transfer');
    const open = {};
    tx.forEach(t => {
      if (tCats.has(t.cat)) { t.transfer = true; return; }
      if (t.ownCat || !t.bankId || !firstT || Math.abs(t.amount) < 0.01) return;
      const k = `${t.date}|${Math.abs(t.amount).toFixed(2)}`;
      const list = open[k] || (open[k] = []);
      const i = list.findIndex(o => Math.sign(o.amount) === -Math.sign(t.amount) && (!o.acct || !t.acct || o.acct !== t.acct));
      if (i >= 0) { const o = list.splice(i, 1)[0]; for (const x of [o, t]) { x.transfer = true; x.cat = firstT.name; x.autoTransfer = true; } }
      else list.push(t);
    });
  }

  // Abstand zwischen Guthaben und allen gelieferten Bankumsätzen. Bleibt gleich, solange beide denselben Stand haben.
  const bankBasis = (state, summe) => round2(summe - state.tx.reduce((a, t) => a + (t.bankId ? +t.amount || 0 : 0), 0));

  // Gehaltsprognose ausschließlich aus gebuchten, eindeutig monatlich wiederkehrenden Eingängen.
  // Keine KI, keine externe Übermittlung, keine hypothetischen Einnahmen.
  function salaryForecast(tx, now, incomes = []) {
    const groups = new Map(), current = monthStart(now);
    const median = xs => { const a = [...xs].sort((a,b)=>a-b), mid = Math.floor(a.length/2); return a.length % 2 ? a[mid] : (a[mid-1]+a[mid])/2; };
    for (const t of tx) {
      if (t.transfer || t.cat !== 'Gehalt' || !(t.amount > 0) || t.date > now || t.date < addMonths(current,-8)) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date) || fromDayNum(dayNum(t.date)) !== t.date) continue;
      if (t.pending === true || /\b(bonus|praemie|prämie|weihnachtsgeld|urlaubsgeld|erstattung|abfindung|rente|rentenversicherung|pension|versorgungsbezüge|versorgungsbezuege)\b/i.test((t.payee||'')+' '+(t.purpose||''))) continue;
      const key = String(t.payee || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim() || (t.ref ? 'bezug:'+t.ref : '');
      if (!key) continue;
      const g = groups.get(key) || new Map(), m = monthStart(t.date);
      const old = g.get(m) || [];
      if (!old.some(x => x.date===t.date && x.amount===t.amount)) old.push(t);
      g.set(m,old); groups.set(key,g);
    }
    const candidates = [];
    for (const [key, g] of groups) {
      const dates = [];
      for (const list of g.values()) {
        list.sort((a,b)=>b.amount-a.amount);
        if (list.length>1 && list[1].amount>list[0].amount*0.55) continue;
        dates.push(list[0]);
      }
      dates.sort((a,b)=>a.date.localeCompare(b.date));
      const recent = dates.slice(-6);
      if (recent.length < 3 || dayNum(now)-dayNum(recent.at(-1).date)>45) continue;
      const consecutive = recent.slice(-3).every((x,i,a)=>i===0||monthDiff(x.date,a[i-1].date)===1);
      if (!consecutive) continue;
      const sample = recent.filter((x,i)=>recent.length-i===1||monthDiff(recent.at(-1).date,x.date)===recent.length-i-1);
      if (sample.length < 3) continue;
      const amount=median(sample.map(x=>x.amount));
      if (sample.some(x=>x.amount<amount*.55 || x.amount>amount*1.6)) continue;
      candidates.push({key,sample,amount,name:sample.at(-1).payee||sample.at(-1).ref||'Gehalt'});
    }
    candidates.sort((a,b)=>b.amount-a.amount);
    const c=candidates[0];
    if (!c || (candidates[1] && candidates[1].amount>c.amount*.67)) return null;
    // A configured ended salary stream must not be extrapolated.
    if (incomes.some(i => i.cat==='Gehalt' && i.end && i.end<now && (i.name===c.name || c.sample.some(t=>t.ref===i.name)))) return null;
    const weekday = date=>new Date(dayNum(date)*864e5).getUTCDay();
    const shift=(d,mode)=>{if(!mode)return d;while(weekday(d)===0||weekday(d)===6)d=addDays(d,mode);return d;};
    const models=[];
    for (const mode of [0,-1,1]) {
      for(let d=1;d<=31;d++)models.push({predict:m=>shift(iso(...parts(m).slice(0,2),Math.min(d,+monthEnd(m).slice(8))),mode)});
      for(let offset=0;offset<=7;offset++)models.push({predict:m=>shift(addDays(monthEnd(m),-offset),mode)});
    }
    for (const m of models) {
      m.errors=c.sample.map(t=>dayNum(t.date)-dayNum(m.predict(monthStart(t.date))));
      m.score=m.errors.reduce((a,e)=>a+Math.abs(e),0);
      m.max=Math.max(...m.errors.map(Math.abs));
    }
    models.sort((a,b)=>a.score-b.score||a.max-b.max);
    const best=models[0];
    if(best.max>3 || best.score/c.sample.length>1.5)return null;
    const cycle=addMonths(monthStart(c.sample.at(-1).date),1);
    // Compare similarly good calendar/weekday models and allow observed lateness + 2 days.
    const plausible=models.filter(m=>m.max<=3&&m.score<=best.score+1);
    const dates=plausible.map(m=>m.predict(cycle)).sort();
    const expected=fromDayNum(Math.round(median(dates.map(dayNum))));
    const safe=plausible.map(m=>addDays(m.predict(cycle),Math.max(0,...m.errors)+2)).sort().at(-1);
    const spread=dayNum(dates.at(-1))-dayNum(dates[0]);
    if(spread>4)return null;
    const high=c.sample.length>=4&&best.max<=2&&spread<=2;
    const overdue=expected<now;
    // An overdue salary must never shorten the budget to zero/one day.
    const until=overdue&&safe<addDays(now,7)?addDays(now,7):safe;
    if(dayNum(until)-dayNum(now)>45)return null;
    return {expected,until,last:c.sample.at(-1).date,samples:c.sample.length,confidence:high?'high':'medium',overdue,amount:round2(c.amount),name:c.name};
  }

  // ---------- Hauptrechnung ----------
  // bank (optional, v0.38.3): { summe, tag, vor } = Summe der Guthaben aller verbundenen Konten, Tag dieses Stands
  // und bankBasis der Stände der letzten Tage.
  // Ist sie da, gilt sie als Kontostand. Ohne Bankabruf wird er wie bisher aus Startkontostand und Buchungen gerechnet.
  // weit: wie viele Tage der Ausblick reicht (Standard 30, der Kalender in Planen nimmt ein Jahr).
  function compute(state, now = today(state), bank = null, weit = 30) {
    const tx = state.tx.filter(t => t.date && Number.isFinite(+t.amount))
      .map(t => ({ ...t, amount: +t.amount, ...classify(state, t) }))
      .sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
    markTransfers(state, tx);
    const all = tx;
    const btx = tx.filter(t => !t.transfer); // Umbuchungen zählen weder als Ein- noch als Ausgabe
    const cur = monthStart(now);
    const startDay = state.settings.startDate || '0000-00-00';
    const first = state.settings.startDate ? monthStart(state.settings.startDate) : cur;
    const inMonth = (t, s, e) => t.date >= s && t.date <= e;
    const schon = new Set(); // laut Guthaben schon gebucht, Umsatz fehlt noch (siehe unten)
    const refBooked = (name, s, e) => (s === cur && schon.has(name)) || tx.some(t => t.ref === name && inMonth(t, s, e));
    const debtRest = d => round2(+d.principal + tx.filter(t => t.ref === d.name).reduce((a, t) => a + t.amount, 0));
    // Als eingegangen gilt: Umsatz mit diesem Bezug im Monat oder Geldeingang derselben Kategorie ohne anderen Bezug.
    const incomeNames = new Set((state.incomes || []).map(i => i.name));
    const incomeIn = (inc, s, e) => (s === cur && schon.has('+' + inc.name)) || tx.some(t => inMonth(t, s, e) && t.amount > 0 && !t.transfer &&
      (t.ref === inc.name || (!(t.ref && incomeNames.has(t.ref)) && inc.cat && t.cat === inc.cat)));

    // Guthaben sind oft frischer als die Umsätze (die kommen zweimal am Tag). Ist z. B. die Miete schon vom Guthaben weg,
    // der Umsatz aber noch nicht da, würde sie doppelt abgezogen. Darum: Passt der Sprung seit einem früheren Stand
    // zu fälligen Posten ab 50 € (höchstens 10 % oder 25 € daneben), gelten sie als gebucht.
    const vonBank = !!bank && Number.isFinite(bank.summe) && !state.settings.testDate;
    if (vonBank && (bank.vor || []).length) {
      const faellig = [], basis = bankBasis(state, bank.summe);
      const dazu = (key, a, start, iv, end) => {
        const md = start ? monthDiff(cur, start) : -1; if (md < 0 || md % iv || (end && end < cur) || Math.abs(a) < 50) return;
        const [cy, cm] = parts(cur); if (iso(cy, cm, Math.min(parts(start)[2], daysInMonth(cy, cm))) <= addDays(now, 1)) faellig.push({ key, a });
      };
      state.recurring.forEach(r => { if (r.name && !refBooked(r.name, cur, monthEnd(cur))) dazu(r.name, -(+r.amount || 0), r.first, +r.interval || 1, r.cancelled); });
      state.debts.forEach(d => { if (d.name && !refBooked(d.name, cur, monthEnd(cur))) dazu(d.name, -Math.min(+d.rate || 0, Math.max(0, debtRest(d))), d.firstRate, 1, ''); });
      (state.incomes || []).forEach(i => { if (i.name && !incomeIn(i, cur, monthEnd(cur))) dazu('+' + i.name, +i.amount || 0, i.first, +i.interval || 1, i.end); });
      faellig.sort((x, y) => Math.abs(y.a) - Math.abs(x.a));
      bank.vor.forEach(v => {
        const sprung = basis - v, passt = []; let rest = Math.abs(sprung);
        faellig.forEach(f => { if (f.a * sprung > 0 && Math.abs(f.a) <= rest + 1) { passt.push(f.key); rest -= Math.abs(f.a); } });
        if (rest <= Math.max(25, Math.abs(sprung) * 0.1)) passt.forEach(k => schon.add(k));
      });
    }

    const months = [];
    let prevClose = +state.settings.startBalance || 0;
    for (let m = first; m <= cur; m = addMonths(m, 1)) {
      const s = m, e = monthEnd(m);
      const mt = btx.filter(t => inMonth(t, s, e) && t.date >= startDay); // vor dem Stichtag zählt nichts
      const inc = mt.filter(t => t.amount > 0).reduce((a, t) => a + t.amount, 0);
      const exp = -mt.filter(t => t.amount < 0).reduce((a, t) => a + t.amount, 0);
      const refExp = -mt.filter(t => t.amount < 0 && t.ref).reduce((a, t) => a + t.amount, 0);
      const corr = state.corrections.filter(c => c.month && c.month >= s && c.month <= e).reduce((a, c) => a + (+c.amount || 0), 0);
      const open = prevClose + corr;
      const close = open + inc - exp;
      let planOpen = 0;
      for (const r of state.recurring) {
        if (!r.name || !r.first) continue;
        const md = monthDiff(s, r.first);
        if (md >= 0 && md % (+r.interval || 1) === 0 && (!r.cancelled || r.cancelled >= s) && !refBooked(r.name, s, e)) planOpen += +r.amount || 0;
      }
      let ratesOpen = 0;
      for (const d of state.debts) {
        if (!d.name || !d.firstRate) continue;
        const rest = debtRest(d);
        if (d.firstRate <= e && rest > 0 && !refBooked(d.name, s, e)) ratesOpen += Math.min(+d.rate || 0, rest);
      }
      months.push({ month: s, inc: round2(inc), exp: round2(exp), variable: round2(exp - refExp), corr, open: round2(open), close: round2(close), planOpen: round2(planOpen), ratesOpen: round2(ratesOpen) });
      prevClose = close;
    }
    const M = months[months.length - 1] || { close: 0, planOpen: 0, ratesOpen: 0, variable: 0, inc: 0, exp: 0 };
    // Kontostand: mit Bankabruf genau die Summe der Konten. „offen“ = Buchungen, die in diesem Stand noch nicht stecken können:
    // nach dem Tag des Stands gebucht oder in den letzten 3 Tagen von Hand eingetragen. Hat die Bank einen Handeintrag schon geliefert
    // (gleicher Betrag, bis 3 Tage daneben, jeder Bankumsatz passt nur einmal), zählt er nicht noch einmal.
    const konto = { stand: round2(M.close), vonBank, offen: 0, schon: [...schon].map(k => k.replace(/^\+/, '')) };
    if (vonBank) {
      konto.stand = round2(bank.summe);
      const frei = btx.filter(b => b.bankId);
      const geliefert = t => { const i = frei.findIndex(b => b.amount === t.amount && Math.abs(dayNum(b.date) - dayNum(t.date)) <= 3); if (i >= 0) frei.splice(i, 1); return i >= 0; };
      const nachStand = t => !!bank.tag && t.date > bank.tag;
      const offen = t => t.date <= now && (t.bankId ? nachStand(t) : (t.date >= addDays(now, -3) || nachStand(t)) && !geliefert(t));
      konto.offen = round2(btx.filter(offen).reduce((a, t) => a + t.amount, 0));
      const d = konto.stand + konto.offen - M.close; // alle Monatsenden um denselben Betrag verschieben, damit Verlauf und heutiger Stand zusammenpassen
      new Set([...months, M]).forEach(m => { m.close = round2(m.close + d); if ('open' in m) m.open = round2(m.open + d); });
    }
    const payday = salaryForecast(btx, now, state.incomes || []);
    const budgetUntil = payday ? payday.until : monthEnd(now);
    const budgetLabel = payday ? 'bis ' + budgetUntil.slice(8) + '.' + budgetUntil.slice(5,7) + '.' : 'bis Monatsende';
    // Keep existing month figures for statistics. Use current booked funds only, and reserve every
    // outstanding due payment through the safety horizon (including payday), not future salary.
    let budgetReserve = M.planOpen + M.ratesOpen, budgetFunds = M.close;
    if (payday) {
      const booked = (name, m) => (m===cur&&schon.has(name)) || tx.some(t=>t.ref===name && t.amount<0 && t.date<=now && monthStart(t.date)===m);
      // M.close includes all pre-entered current-month transactions in local mode.
      // Reconstruct today's funds; reserve actual planned debits once within the horizon.
      if(!vonBank) budgetFunds -= btx.filter(t=>t.date>now&&t.date<=monthEnd(now)&&t.date>=startDay).reduce((a,t)=>a+t.amount,0);
      const future=btx.filter(t=>t.date>now&&t.date<=budgetUntil&&t.date>=startDay&&t.amount<0);
      const futureDebit=(name,m)=>future.filter(t=>t.ref===name&&monthStart(t.date)===m).reduce((a,t)=>a-t.amount,0);
      budgetReserve=future.reduce((a,t)=>a-t.amount,0);
      const due=(start,m)=>iso(...parts(m).slice(0,2),Math.min(parts(start)[2],+monthEnd(m).slice(8)));
      for(const r of state.recurring){
        if(!r.name||!r.first||!(+r.amount>0))continue;
        for(let m=cur;m<=monthStart(budgetUntil);m=addMonths(m,1)){
          const diff=monthDiff(m,r.first),d=due(r.first,m);
          if(diff<0||diff%(+r.interval||1)!==0||d>budgetUntil||r.cancelled&&d>r.cancelled||booked(r.name,m))continue;
          budgetReserve+=Math.max(0,+r.amount-futureDebit(r.name,m));
        }
      }
      for(const d of state.debts){
        if(!d.name||!d.firstRate||!(+d.rate>0))continue;
        let remaining=Math.max(0,round2(+d.principal+tx.filter(t=>t.ref===d.name&&t.date<=now).reduce((a,t)=>a+t.amount,0)));
        for(let m=cur;m<=monthStart(budgetUntil)&&remaining>0;m=addMonths(m,1)){
          const date=due(d.firstRate,m),planned=futureDebit(d.name,m);
          if(d.firstRate>date||date>budgetUntil||booked(d.name,m)){remaining=Math.max(0,remaining-planned);continue;}
          const rate=Math.min(+d.rate,remaining);
          budgetReserve+=Math.max(0,rate-planned);
          remaining=Math.max(0,remaining-Math.max(rate,planned));
        }
      }
    }
    const rest = round2(budgetFunds - budgetReserve);
    const daysLeft = Math.max(1,dayNum(budgetUntil) - dayNum(now) + 1);
    const daily = Math.max(0, rest) / daysLeft;
    // The budget gauge and spending pace must use the same period as the daily allowance.
    // If the last salary predates the recorded opening balance, avoid extrapolating missing history.
    const budgetStart = payday ? (startDay > payday.last ? startDay : payday.last) : cur;
    const budgetElapsed = Math.max(0,dayNum(now)-dayNum(budgetStart));
    const budgetVariable = payday ? round2(-btx.filter(t=>t.amount<0&&!t.ref&&t.pending!==true&&t.date>=budgetStart&&t.date<=now).reduce((a,t)=>a+t.amount,0)) : M.variable;
    const budgetGone = budgetElapsed / Math.max(1,budgetElapsed+daysLeft);
    const free = Math.max(0, rest) + budgetVariable;
    const spentShare = free <= 0 ? (budgetVariable > 0 ? 1 : 0) : budgetVariable / free;
    const [ny, nm, nd] = parts(now);
    const monthGone = (nd - 1) / daysInMonth(ny, nm);
    const buffer = +state.settings.buffer || 0;
    const light = rest < 0 ? 'red' : (rest < buffer || payday?.overdue || spentShare > budgetGone + 0.15) ? 'yellow' : 'green';

    // Fälligkeiten
    const items = [];
    const consider = (name, type, amount, start, iv, end, alive) => {
      if (!name || !start) return;
      const mthis = monthDiff(cur, start);
      const dueThis = alive && mthis >= 0 && mthis % iv === 0 && (!end || end >= cur);
      const [, , sd] = parts(start);
      const [cy, cm] = parts(cur);
      const dateThis = iso(cy, cm, Math.min(sd, daysInMonth(cy, cm)));
      const booked = refBooked(name, cur, monthEnd(cur));
      const mnext = mthis + 1;
      const k = mnext <= 0 ? 0 : Math.ceil(mnext / iv) * iv;
      const dn = addMonths(start, k);
      const next = alive && (!end || dn <= end) ? dn : '';
      const date = dueThis && !booked ? dateThis : next;
      if (!date) return;
      items.push({ name, type, amount: +amount || 0, date, overdue: dueThis && !booked && dateThis < now, booked });
    };
    state.recurring.forEach(r => consider(r.name, r.type, r.amount, r.first, +r.interval || 1, r.cancelled, true));
    state.debts.forEach(d => consider(d.name, 'Rate', Math.min(+d.rate || 0, Math.max(0, debtRest(d))), d.firstRate, 1, '', debtRest(d) > 0));
    items.sort((a, b) => a.date < b.date ? -1 : 1);

    // Regelmäßige Einnahmen (z. B. Gehalt): zählen erst fürs Budget, wenn sie gebucht sind.
    const incoming = [];
    (state.incomes || []).forEach(inc => {
      if (!inc.name || !inc.first) return;
      const iv = +inc.interval || 1, end = inc.end || '';
      const mthis = monthDiff(cur, inc.first);
      const dueThis = mthis >= 0 && mthis % iv === 0 && (!end || end >= cur);
      const [, , sd] = parts(inc.first); const [cy, cm] = parts(cur);
      const dateThis = iso(cy, cm, Math.min(sd, daysInMonth(cy, cm)));
      const received = dueThis && incomeIn(inc, cur, monthEnd(cur));
      const mnext = mthis + 1;
      const dn = addMonths(inc.first, mnext <= 0 ? 0 : Math.ceil(mnext / iv) * iv);
      const next = !end || dn <= end ? dn : '';
      const open = dueThis && !received;
      const date = open ? dateThis : next;
      if (!date) return;
      incoming.push({ name: inc.name, cat: inc.cat, type: 'Einnahme', amount: +inc.amount || 0, date, received, late: open && dateThis < now, openThisMonth: open });
    });
    incoming.sort((a, b) => a.date < b.date ? -1 : 1);
    const soon = items.filter(i => i.amount > 0 && i.date <= addDays(now, 7));

    // Hinweise je Umsatz
    const key = t => `${t.date}|${t.amount}|${(t.payee || '').toLowerCase()}`;
    const keyCount = {}; tx.forEach(t => { keyCount[key(t)] = (keyCount[key(t)] || 0) + 1; });
    const aboKey = t => `${(t.payee || '').toLowerCase()}|${t.amount}`;
    const aboCount = {}; btx.forEach(t => { if (t.amount <= -3 && !t.ref && t.payee) aboCount[aboKey(t)] = (aboCount[aboKey(t)] || 0) + 1; });
    const aboSeen = new Set();
    const aboCandidates = [];
    btx.forEach(t => {
      t.hint = keyCount[key(t)] > 1 ? 'Doppelt?' : istOffen(t) ? 'Kategorie fehlt'
        : (t.amount <= -3 && !t.ref && t.payee && aboCount[aboKey(t)] >= 2) ? 'Mögliches Abo' : '';
      if (t.amount <= -3 && !t.ref && t.payee && aboCount[aboKey(t)] >= 2 && !aboSeen.has(aboKey(t))) {
        aboSeen.add(aboKey(t)); aboCandidates.push({ payee: t.payee, amount: -t.amount });
      }
    });

    // Budget-Töpfe (aktueller Monat)
    const curTx = btx.filter(t => inMonth(t, cur, monthEnd(cur)));
    const pots = state.categories.filter(c => c.type === 'out' && +c.limit > 0).map(c => {
      const spent = Math.abs(round2(-curTx.filter(t => t.cat === c.name && t.amount < 0).reduce((a, t) => a + t.amount, 0)));
      return { name: c.name, limit: +c.limit, spent, share: spent / +c.limit };
    });

    // ---------- Ausblick: was kommt in den nächsten 30 Tagen? ----------
    // Alle geplanten Abbuchungen (Fixkosten, Abos, Raten) und erwarteten Einnahmen bis now+H.
    // Diesen Monat schon gebuchte Posten zählen nicht noch einmal. Überfälliges steht auf "heute".
    const H = weit, until = addDays(now, H), fc = [];
    const occ = (name, type, amount, start, iv, end, sign, isBooked) => {
      const naechster = typeof amount === 'function' ? amount : () => amount; // Raten: Betrag je Termin, 0 = Schuld bezahlt
      if (!name || !start) return;
      for (let k = 0; k < 600; k += iv) {
        const d = addMonths(start, k);
        if (d > until) break;
        if (end && d > end) break;
        const ms = monthStart(d);
        if (ms < cur) continue;
        if (ms === cur && isBooked(cur)) continue;
        const late = d < now, betrag = Math.abs(+naechster()) || 0;
        if (!betrag) break;
        fc.push({ name, type, amount: round2(sign * betrag), date: late ? now : d, late });
      }
    };
    state.recurring.forEach(r => occ(r.name, r.type || 'Fixkosten', r.amount, r.first, +r.interval || 1, r.cancelled, -1, m => refBooked(r.name, m, monthEnd(m))));
    state.debts.forEach(d => { let rest = debtRest(d); if (rest > 0) occ(d.name, 'Rate', () => { const r = Math.min(+d.rate || 0, rest); rest = round2(rest - r); return r; }, d.firstRate, 1, '', -1, m => refBooked(d.name, m, monthEnd(m))); });
    (state.incomes || []).forEach(i => occ(i.name, 'Einnahme', i.amount, i.first, +i.interval || 1, i.end, 1, m => incomeIn(i, m, monthEnd(m))));
    fc.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.amount - b.amount);
    // Alltagsausgaben pro Tag: Schnitt des Vormonats (sonst bisheriger Monat)
    const prevM = months.length > 1 ? months[months.length - 2] : null;
    const [py, pm] = prevM ? parts(prevM.month) : [0, 0];
    const perDay = round2(prevM && prevM.variable > 0 ? prevM.variable / daysInMonth(py, pm) : (M.variable || 0) / Math.max(1, nd));
    let bal = konto.stand, low = { bal, date: now };
    const curve = [{ date: now, bal, start: true }]; // Startpunkt: Kontostand jetzt, vor den heutigen Posten
    for (let i = 0; i <= H; i++) {
      const d = addDays(now, i);
      if (i > 0) bal -= perDay; else bal += konto.offen;
      fc.filter(f => f.date === d).forEach(f => { bal += f.amount; });
      bal = round2(bal);
      curve.push({ date: d, bal });
      if (bal < low.bal) low = { bal, date: d };
    }
    const sumOut = round2(-fc.filter(f => f.amount < 0).reduce((a, f) => a + f.amount, 0));
    const sumIn = round2(fc.filter(f => f.amount > 0).reduce((a, f) => a + f.amount, 0));
    const monthlyFixed = round2(state.recurring.filter(r => r.name && (!r.cancelled || r.cancelled >= now)).reduce((a, r) => a + Math.abs(+r.amount || 0) / (+r.interval || 1), 0));
    const yearlyAbos = round2(state.recurring.filter(r => r.name && r.type === 'Abo' && (!r.cancelled || r.cancelled >= now)).reduce((a, r) => a + Math.abs(+r.amount || 0) * 12 / (+r.interval || 1), 0));
    const forecast = { days: H, until, list: fc, perDay, sumOut, sumIn, start: konto.stand, end: curve[curve.length - 1].bal, low, curve, monthlyFixed, yearlyAbos, belowBuffer: low.bal < buffer };

    const lastTx = tx.length ? tx[0].date : '';
    return {
      now, cur, months, M, konto, rest, daysLeft, daily, payday, budgetUntil, budgetLabel, budgetReserve:round2(budgetReserve), budgetStart, budgetElapsed, budgetVariable, budgetGone, light, spentShare, monthGone, buffer, tx: all, items, soon, pots,
      incoming, incomingSoon: incoming.filter(i => i.date <= addDays(now, 7)), incomeLate: incoming.filter(i => i.late),
      nextIncome: incoming.find(i => i.date >= now) || null,
      expectedOpen: round2(incoming.filter(i => i.openThisMonth).reduce((a, i) => a + i.amount, 0)),
      nFix: state.recurring.filter(r => r.active !== false && (!r.cancelled || r.cancelled >= now)).length, // laufende Fixkosten/Abos; 0 = Tagesbudget ist zu hoch
      forecast, aboCandidates, lastTx, daysSinceTx: lastTx ? dayNum(now) - dayNum(lastTx) : 999,
      uncategorized: btx.filter(istOffen).length,
      duplicates: btx.filter(t => t.hint === 'Doppelt?').length,
      transfers: all.filter(t => t.transfer).length,
      overdue: items.filter(i => i.overdue),
      debts: state.debts.map(d => ({ ...d, rest: Math.max(0, debtRest(d)), months: +d.rate > 0 ? Math.ceil(Math.max(0, debtRest(d)) / +d.rate) : null })),
    };
  }

  // ---------- Erkennung: Abos & Fixkosten (läuft komplett auf dem Gerät, ohne KI-Dienst, ohne Kosten) ----------
  // Sucht wiederkehrende Abbuchungen: gleicher Empfänger (bereinigt), ähnlicher Betrag, regelmäßiger Abstand
  // (monatlich, vierteljährlich, halbjährlich, jährlich). Ergebnis sind nur Vorschläge – du bestätigst oder lehnst ab.
  const BRANDS = [
    // [Suchmuster, Anzeigename ('' = Empfängername nehmen), Typ, Kategorie]
    [/netflix/, 'Netflix', 'Abo', 'Streaming & Abos'], [/spotify/, 'Spotify', 'Abo', 'Streaming & Abos'],
    [/disney/, 'Disney+', 'Abo', 'Streaming & Abos'], [/amazon ?prime|prime video|amzn ?prime/, 'Amazon Prime', 'Abo', 'Streaming & Abos'],
    [/dazn/, 'DAZN', 'Abo', 'Streaming & Abos'], [/\bsky\b|wow tv/, 'Sky/WOW', 'Abo', 'Streaming & Abos'],
    [/youtube/, 'YouTube Premium', 'Abo', 'Streaming & Abos'], [/audible/, 'Audible', 'Abo', 'Streaming & Abos'],
    [/apple|itunes|icloud/, 'Apple', 'Abo', 'Streaming & Abos'], [/google ?(one|play|storage)/, 'Google', 'Abo', 'Streaming & Abos'],
    [/crunchyroll/, 'Crunchyroll', 'Abo', 'Streaming & Abos'], [/paramount/, 'Paramount+', 'Abo', 'Streaming & Abos'],
    [/rtl ?\+|joyn/, 'TV-Abo', 'Abo', 'Streaming & Abos'], [/xbox|game ?pass/, 'Xbox Game Pass', 'Abo', 'Streaming & Abos'],
    [/playstation|psn/, 'PlayStation Plus', 'Abo', 'Streaming & Abos'], [/nintendo/, 'Nintendo Online', 'Abo', 'Streaming & Abos'],
    [/microsoft|office ?365/, 'Microsoft 365', 'Abo', 'Streaming & Abos'], [/adobe/, 'Adobe', 'Abo', 'Streaming & Abos'],
    [/openai|chatgpt/, 'ChatGPT', 'Abo', 'Streaming & Abos'], [/anthropic|claude\.ai/, 'Claude', 'Abo', 'Streaming & Abos'],
    [/patreon/, 'Patreon', 'Abo', 'Streaming & Abos'], [/fitness|mcfit|gym|clever ?fit|urban ?sports/, 'Fitnessstudio', 'Abo', 'Fitness'],
    [/deutschlandticket|d-ticket/, 'Deutschlandticket', 'Abo', 'Mobilität'],
    [/beitragsservice|rundfunk/, 'Rundfunkbeitrag', 'Fixkosten', 'Wohnen'],
    [/miete|hausverwaltung|wohnungsbau|hausgeld/, '', 'Fixkosten', 'Wohnen'],
    [/strom|stadtwerke|vattenfall|eon\b|e\.on|enbw|gasag|abschlag/, '', 'Fixkosten', 'Energie'],
    [/telekom|vodafone|o2|telefonica|1&1|congstar|mobilfunk|internet|dsl/, '', 'Fixkosten', 'Kommunikation'],
    [/versicherung|allianz|huk|ergo|axa|devk|r\+v|krankenkasse/, '', 'Fixkosten', 'Versicherung'],
    [/darlehen|kredit|ratenkauf|finanzierung/, '', 'Fixkosten', 'Kredit & Raten'],
  ];
  const ABO_WORDS = /\b(abo|abonnement|monatsabo|jahresabo|mitgliedschaft|membership|subscription|premium|plus)\b/;
  const VARIABLE_CATS = ['Lebensmittel', 'Drogerie', 'Mobilität', 'Essen gehen', 'Freizeit', 'Shopping', 'Kleidung'];
  const NOISE = /\b(gmbh|ag|se|kg|co|ltd|inc|llc|eu|sarl|s\.a\.r\.l|bv|b\.v|ug|ohg|e\.?v|deutschland|germany|europe|payments?|services?|digital|online|com|de|www|sagt danke|lastschrift|kartenzahlung|sepa|rechnung|rg|nr|kd|kunde|zahlung|ref|mandat)\b/g;
  const fold = s => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  // Empfänger bereinigen: "NETFLIX.COM 123" → "netflix", "PAYPAL *SPOTIFY" → "spotify", „…/PP.1234.PP/. Netflix, Ihr Einkauf bei Netflix“ → "netflix"
  const PP_NR = /\bpp\W*\d+\W*pp\b/, PP_TEXT = /\bpp\W*\d+\W*pp\b|\b(ihr einkauf( bei)?|abbuchung( vom)?|pay ?pal([- ]konto)?|konto|lastschrift)\b/g;
  function payeeKey(t) {
    let p = fold(t.payee).trim() || fold(t.purpose);
    const dienst = DIENST.test(p);
    if (dienst || /^(google|apple) pay/.test(p)) {
      const laden = fold(dienst ? ladenGanz(t) : (t.payee || '').split('*')[1]).trim();
      p = laden || (fold(t.purpose).replace(PP_TEXT, ' ').replace(/[\d\W]+/g, ' ').trim() ? fold(t.purpose).replace(PP_TEXT, ' ') : p.split(/\W/)[0]); // Laden unbekannt: Name des Dienstes
    }
    p = p.replace(/\.(com|de|net|eu|io)\b/g, ' ').replace(/[^a-z0-9&+ ]+/g, ' ').replace(NOISE, ' ').replace(/\b\d[\d ]*\b/g, ' ').replace(/\s+/g, ' ').trim();
    return p.split(' ').filter(w => w.length > 1).slice(0, 2).join(' ');
  }
  const prettyName = k => k.split(' ').map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  const IVS = [[1, 6], [3, 10], [6, 15], [12, 20]]; // Monate, erlaubte Abweichung in Tagen
  const IV_TXT = { 1: 'monatlich', 3: 'vierteljährlich', 6: 'halbjährlich', 12: 'jährlich' };
  function findInterval(dates) {
    const gaps = []; for (let i = 1; i < dates.length; i++) gaps.push(dayNum(dates[i]) - dayNum(dates[i - 1]));
    if (!gaps.length) return null;
    for (const [iv, tol] of IVS) {
      const len = 30.44 * iv;
      const per = gaps.map(g => Math.round(g / len));
      if (per.some(n => n < 1)) continue;
      if (!gaps.every((g, i) => Math.abs(g - per[i] * len) <= tol + per[i] * 2)) continue;
      const single = per.filter(n => n === 1).length;
      if (single / per.length < 0.6) continue;
      return { iv, missed: per.reduce((a, n) => a + n - 1, 0), allSingle: single === per.length };
    }
    return null;
  }
  const near = (a, b) => Math.abs(a - b) <= Math.max(1, 0.15 * Math.max(a, b));
  const nameHit = (rName, key) => { const n = fold(rName).replace(/[^a-z0-9 ]+/g, ' '); return key.split(' ').some(w => w.length > 2 && n.includes(w)) || n.split(' ').some(w => w.length > 3 && key.includes(w)); };
  const detSig = s => `${s.kind}|${s.key}|${s.interval || 0}|${Math.round(s.amount)}|${s.kind === 'neu' ? '' : s.name}`;

  // ---------- Gelernt aus deinen Zuordnungen (v0.43.0) ----------
  // CentPilot lernt je Vertrag aus den Buchungen, die ihm zugeordnet sind: Namen des Empfängers, Abstand, übliche Beträge.
  // Das wird jedes Mal aus den Buchungen berechnet und nirgends extra gespeichert. Darum gilt es auf allen Geräten gleich
  // und ist sofort vergessen, wenn du eine Zuordnung zurücknimmst.
  // Beträge und Namen lehren nur Buchungen, die du bestätigt hast. Was CentPilot selbst zugeordnet hat (refAuto), zählt nur für den Zeitpunkt.
  // Sonst würde sich ein kleiner Irrtum Schritt für Schritt vergrößern.
  const TAGE = 30.44;
  const fenster = iv => ({ 1: 8, 3: 12, 6: 17, 12: 22 })[iv] || 6 + 2 * iv; // so viele Tage darf eine Buchung neben dem erwarteten Tag liegen
  const allgemeinKey = k => ALLGEMEIN.test(k); // „paypal“ ohne Laden: Der Name sagt nichts, also muss der Betrag genau stimmen
  // Alle Ausgaben für Erkennen und Lernen: Kategorie, Kurzname, Bezug nur, wenn es den Eintrag wirklich gibt
  // (Standard-Regeln wie „MIETE“ nennen einen Bezug, auch wenn dein Eintrag anders heißt). o = die gespeicherte Buchung.
  function ausgaben(state) {
    const namen = new Set([...(state.recurring || []), ...(state.debts || [])].map(r => r.name).filter(Boolean));
    const tx = state.tx.filter(t => t.date && Number.isFinite(+t.amount) && +t.amount <= -0.5).map(t => ({ ...t, amount: +t.amount, ...classify(state, t), o: t }));
    markTransfers(state, tx);
    return tx.filter(t => !t.transfer).map(t => ({ ...t, a: -t.amount, d: dayNum(t.date), key: payeeKey(t), ref: namen.has(t.ref) ? t.ref : '' }));
  }
  const naechste = (list, d) => list.reduce((m, x) => !m || Math.abs(x.d - d) < Math.abs(m.d - d) ? x : m, null);
  const frei = (g, d, dazu = []) => { const n = naechste(dazu.length ? [...g.list, ...dazu] : g.list, d); return !n || Math.abs(n.d - d) >= 0.6 * TAGE * g.iv; }; // je Zeitraum nur eine Buchung
  // Kommt die Buchung ungefähr dann, wenn sie dran ist? (ein oder mehrere Abstände neben der nächsten bekannten Buchung)
  const versatz = (g, t) => { const n = naechste(g.list, t.d); if (!n) return { tage: 0, k: 1 }; const tage = Math.abs(t.d - n.d), k = Math.max(1, Math.round(tage / (TAGE * g.iv))); return { tage: Math.abs(tage - k * TAGE * g.iv), k }; };
  const imTakt = (g, t) => { const v = versatz(g, t); return v.tage <= fenster(g.iv) + 2 * (v.k - 1); };
  const gleich = (a, b) => Math.abs(a - b) < 0.005;
  const genau = (g, t) => { const n = naechste(g.fest, t.d); return !!n && gleich(n.a, t.a); };
  function wissenRechnen(g) {
    g.list.sort((x, y) => x.d - y.d);
    const n = new Map(); g.list.forEach(t => n.set(t.key, (n.get(t.key) || 0) + 1));
    const haupt = [...n.keys()].sort((x, y) => n.get(y) - n.get(x))[0] || '', hl = g.list.filter(t => t.key === haupt);
    const f = g.r && hl.length >= 3 ? findInterval([...new Set(hl.map(t => t.date))]) : null;
    g.iv = f && f.allSingle ? f.iv : (g.r && +g.r.interval) || 1;
    // keys = Empfänger → wie viele Buchungen du bestätigt hast (0 = nur durch eine Regel oder von selbst zugeordnet).
    // Weitere Namen zählen nur, wenn sie an die Stelle einer Buchung treten. Ein falsch zugeordneter Einkauf im selben Monat lehrt nichts.
    g.keys = new Map();
    g.list.forEach(t => { if (!t.key || t.key !== haupt && hl.some(x => Math.abs(x.d - t.d) < 0.6 * TAGE * g.iv)) return; g.keys.set(t.key, (g.keys.get(t.key) || 0) + (t.o.ownRef === g.name && !t.o.refAuto ? 1 : 0)); });
    const l = g.list.filter(t => g.keys.has(t.key)); g.fest = l.filter(t => !t.o.refAuto);
    const a = g.fest.slice(-6).map(t => t.a), wechsel = a.filter((x, i) => i && Math.abs(x - a[i - 1]) > Math.max(1, 0.03 * x)).length;
    g.letzte = l[l.length - 1] || null;
    g.schwankt = a.length >= 3 && wechsel >= 2 && wechsel > (a.length - 1) / 2;
    g.min = Math.min(...a); g.max = Math.max(...a);
    g.schnitt = round2(a.reduce((x, y) => x + y, 0) / (a.length || 1));
    if (g.schuld) g.rest = round2((+g.schuld.principal || 0) - g.list.reduce((x, t) => x + t.a, 0));
    return g;
  }
  function vertragsWissen(state, tx = ausgaben(state)) {
    const W = new Map(), neu = (e, r) => { if (e.name) W.set(e.name, { name: e.name, r, schuld: r ? null : e, list: [], merk: [] }); };
    (state.debts || []).forEach(d => neu(d, null));
    (state.recurring || []).forEach(r => neu(r, r));
    tx.forEach(t => { if (t.ref) W.get(t.ref).list.push(t); });
    W.forEach(wissenRechnen);
    return W;
  }
  const nichtDas = (t, name) => (t.o.nichtRef || []).includes(name); // du hast diese Zuordnung aufgehoben
  function betragPasst(g, t) {
    const n = naechste(g.fest, t.d), m = g.merk.filter(x => x.key === t.key);
    if (allgemeinKey(t.key)) return [...g.fest, ...m].some(x => gleich(x.a, t.a));
    return !!n && near(n.a, t.a) || m.some(x => near(x.a, t.a)) || !!(g.letzte && g.r && t.d > g.letzte.d && near(Math.abs(+g.r.amount || 0), t.a)) || g.schwankt && t.a >= 0.85 * g.min && t.a <= 1.15 * g.max;
  }
  // Schulden: Jede Zuordnung senkt den Restbetrag. Darum nur Raten ab der ersten Rate und nur, solange noch etwas offen ist.
  const schuldPasst = (g, t) => !g.schuld || g.rest > 0.005 && t.a <= g.rest + 0.005 && (!g.schuld.firstRate || t.d >= dayNum(g.schuld.firstRate) - 5);
  // Darf CentPilot ohne Rückfrage zuordnen? Nur bei einem Empfänger, den du bestätigt hast.
  // Zwei Bestätigungen: ähnlicher Betrag zur gewohnten Zeit, oder genau gleicher Betrag. Eine: nur genau gleicher Betrag zur gewohnten Zeit.
  function stillPasst(g, t) {
    if (nichtDas(t, g.name) || g.r && g.r.cancelled && t.date > g.r.cancelled || !frei(g, t.d) || !betragPasst(g, t) || !schuldPasst(g, t)) return false;
    if (g.schuld && !(g.fest.length && t.d > g.fest[0].d)) return false; // alte Raten nie von selbst nachtragen
    const n = g.keys.get(t.key) || 0;
    return n === 1 ? genau(g, t) && imTakt(g, t) : genau(g, t) || imTakt(g, t);
  }

  // ---------- „Nein“ merken: gilt für diesen Empfänger und ähnliche Beträge, auf allen Geräten (state.vertragNein) ----------
  const neinPasst = (n, s) => n.kind === s.kind && (n.key === s.key || n.key === 'pp pp' && !!s.pp) && (s.kind === 'neu' || n.name === s.name)
    && (s.kind === 'abstand' ? +n.interval === +s.interval : s.kind === 'preis' ? Math.abs(n.amount - s.amount) <= Math.max(1, 0.05 * s.amount) : near(n.amount, s.amount));
  const abgelehnt = (state, s, declined = {}) => !!declined[s.sig || detSig(s)] || (state.vertragNein || []).some(n => neinPasst(n, s));
  function ablehnen(state, s, id = uid()) {
    const n = { id, sig: s.sig, kind: s.kind, key: s.key, name: s.kind === 'neu' ? '' : s.name, interval: +s.interval || 0, amount: round2(s.amount), mt: Date.now() };
    (state.vertragNein = state.vertragNein || []).push(n);
    return n;
  }
  // „Nein“ aus älteren Versionen lag nur auf dem Gerät (no = { Kennung: Zeit oder id }). Übernimmt es in den gemeinsamen Stand
  // und vergisst hier, was auf dem anderen Gerät wieder eingeblendet wurde. Gibt die Zahl der Änderungen zurück.
  function neinAbgleichen(state, no) {
    let n = 0;
    Object.keys(no || {}).forEach(sig => {
      const id = typeof no[sig] === 'string' ? no[sig] : 'vn_' + sig, [kind, key, interval, amount, name] = sig.split('|');
      if (state.deleted && state.deleted[id]) { delete no[sig]; n++; return; }
      if (!kind || !(+amount > 0) || (state.vertragNein || []).some(x => x.id === id || x.sig === sig)) return;
      ablehnen(state, { sig, kind, key, name, interval, amount: +amount }, id); n++;
    });
    return n;
  }

  // Vorschläge zu Verträgen, die du schon hast: anderer Abstand, neuer Preis, neuer Name.
  function vertragAenderungen(W, offen, now, ok) {
    const out = [], weg = new Set(), vor = s => { s.sig = detSig(s); if (!ok(s)) return false; out.push(s); s.txIds.forEach(id => weg.add(id)); return true; };
    const eur = x => x.toFixed(2).replace('.', ',') + ' €';
    W.forEach(g => {
      const r = g.r, l = g.letzte; if (!r || !l || r.cancelled && r.cancelled < now) return;
      const eigene = offen.filter(t => g.keys.has(t.key) && !allgemeinKey(t.key) && !nichtDas(t, g.name)), evIv = +r.interval || 1, betrag = Math.abs(+r.amount || 0);
      const ueblich = g.schwankt ? g.schnitt : l.a, veraltet = g.schwankt ? betrag < 0.85 * g.min || betrag > 1.15 * g.max : Math.abs(l.a - betrag) >= Math.max(1, 0.05 * betrag); // stimmt der eingetragene Betrag noch?
      const basis = { key: l.key, name: g.name, last: l.date, score: 88 };
      // Abstand: gebucht wird anders, als eingetragen ist
      // Erst mit den passenden Beträgen, sonst mit allen ähnlich großen. Zählt nur, wenn alle zusammen genau einen Abstand ergeben.
      for (const p of [eigene.filter(t => betragPasst(g, t)), eigene.filter(t => t.a >= 0.5 * l.a && t.a <= 2 * l.a)]) {
        const tage = [...new Set([...g.list.filter(t => g.keys.has(t.key)), ...p].map(t => t.date))].sort(), f = tage.length >= 2 ? findInterval(tage) : null;
        if (f && f.allSingle && f.iv !== evIv && (f.iv > evIv || tage.length >= 3) && vor({ ...basis, kind: 'abstand', interval: f.iv, alt: evIv, amount: ueblich, altBetrag: veraltet ? betrag || 0.01 : 0, first: tage[0], count: tage.length, txIds: p.map(t => t.id), level: tage.length >= 3 ? 'sicher' : 'wahrscheinlich',
          reason: `Gebucht wird ${IV_TXT[f.iv]}, eingetragen ist ${IV_TXT[evIv] || `alle ${evIv} Monate`}` })) return;
      }
      // Neuer Preis: genau zur erwarteten Zeit kommt vom selben Empfänger ein anderer Betrag (schwankt er ohnehin, nur zuordnen)
      const e = k => l.d + k * TAGE * g.iv, imFenster = (t, k) => Math.abs(t.d - e(k)) <= fenster(g.iv) + 2 * (k - 1);
      const anders = eigene.filter(t => t.d > l.d && !betragPasst(g, t) && t.a >= 0.4 * (betrag || l.a) && t.a <= 2.5 * (betrag || l.a));
      for (const k of [1, 2]) {
        // Kommen mehrere infrage, zählt die, auf die im gleichen Abstand ähnliche Beträge folgen
        const folge = t => [1, 2].filter(j => eigene.some(x => near(x.a, t.a) && Math.abs(x.d - t.d - j * TAGE * g.iv) <= fenster(g.iv))).length;
        const da = anders.filter(t => imFenster(t, k)).map(t => ({ t, n: folge(t) })).sort((x, y) => y.n - x.n); if (!da.length) continue;
        const { t, n } = da[0], fremd = eigene.filter(x => x.d > l.d + 0.3 * TAGE * g.iv && x.d < e(k) + 0.7 * TAGE * g.iv && !near(x.a, t.a)).length;
        if ((da.length === 1 || n > da[1].n) && (n || fremd <= 1) && vor({ ...basis, kind: g.schwankt ? 'zuordnen' : 'preis', interval: evIv, alt: betrag, amount: round2(t.a), last: t.date, count: 1, txIds: [t.id], level: !g.schwankt && g.fest.length >= 2 && (n || !fremd) ? 'sicher' : 'wahrscheinlich',
          reason: g.schwankt ? `Zur erwarteten Zeit, ungewohnter Betrag: ${eur(t.a)}, sonst ${eur(g.min)} bis ${eur(g.max)}` : `${eur(t.a)} statt ${eur(betrag || l.a)}` })) { eigene.forEach(x => { if (x.d > t.d && near(x.a, t.a)) weg.add(x.id); }); return; }
        break;
      }
      // Eintrag veraltet: Die Buchungen sind zugeordnet, aber dein Eintrag nennt noch den alten Betrag
      const v = g.list[g.list.length - 2];
      if (betrag && veraltet && (g.schwankt || g.iv >= 3 || v && gleich(v.a, l.a))
        && vor({ ...basis, kind: 'preis', interval: evIv, alt: betrag, amount: round2(ueblich), count: 0, txIds: [], level: 'sicher', reason: `Abgebucht werden ${g.schwankt ? 'im Schnitt ' : ''}${eur(ueblich)}, eingetragen sind ${eur(betrag)}` })) return;
      // Neuer Name: gleicher Betrag auf den Cent, erwarteter Tag, und der Empfänger ist vorher nie aufgetaucht
      if (g.list.length < 2) return;
      const neu = offen.filter(t => t.key && !g.keys.has(t.key) && !allgemeinKey(t.key) && Math.abs(t.a - l.a) < 0.005 && Math.abs(t.d - e(1)) <= 7 && !nichtDas(t, g.name) && !offen.some(x => x.key === t.key && x.d <= l.d));
      if (neu.length === 1) vor({ ...basis, kind: 'zuordnen', key: neu[0].key, interval: evIv, amount: neu[0].a, last: neu[0].date, count: 1, txIds: [neu[0].id], score: 70, level: 'wahrscheinlich',
        reason: `Gleicher Betrag zur erwarteten Zeit, neuer Empfänger „${(neu[0].payee || neu[0].purpose || '').trim().slice(0, 40)}“` });
    });
    return { out, weg };
  }
  // Alle Buchungen eines Empfängers als ein Vertrag, obwohl die Beträge auseinanderliegen: Preis gestiegen (nacheinander) oder schwankend (Strom, Wasser).
  // Zwei Verträge beim selben Anbieter bleiben getrennt, wenn jeder für sich regelmäßig ist und kaum schwankt.
  function einVertrag(list, clusters) {
    if (clusters.length < 2 || list.length < 3 || allgemeinKey(list[0].key)) return null;
    const l = list.slice().sort((x, y) => x.d - y.d), tage = [...new Set(l.map(t => t.date))]; if (tage.length < l.length) return null;
    const f = findInterval(tage), a = l.map(t => t.a), min = Math.min(...a), max = Math.max(...a); if (!f || !f.allSingle || max > 2.5 * min) return null;
    const c = clusters.map(x => x.slice().sort((p, q) => p.d - q.d)).sort((p, q) => p[0].d - q[0].d);
    if (c.length <= 3 && c.every((x, i) => (i === c.length - 1 || x.length >= 2) && (!i || c[i - 1][c[i - 1].length - 1].d < x[0].d))) return { art: 'preis', min, max };
    const eigen = c.every(x => x.length >= 2 && (findInterval(x.map(t => t.date)) || {}).allSingle && Math.max(...x.map(t => t.a)) <= 1.1 * Math.min(...x.map(t => t.a)));
    return l.length >= 4 && !eigen ? { art: 'schwankt', min, max } : null;
  }

  function detectRecurring(state, now = today(state), declined = {}) {
    const tx = ausgaben(state), W = vertragsWissen(state, tx), ok = s => !abgelehnt(state, s, declined);
    const alleOffen = tx.filter(t => !t.ref), { out, weg } = vertragAenderungen(W, alleOffen, now, ok);
    const groups = {};
    alleOffen.forEach(t => { if (t.key && !weg.has(t.id)) (groups[t.key] = groups[t.key] || []).push(t); });
    const rec = (state.recurring || []).filter(r => r.name && !(r.cancelled && r.cancelled < now));
    Object.keys(groups).forEach(key => {
      // Beträge bündeln: ähnliche Beträge (±15 %, mind. 1 €) gehören zusammen (z. B. Preiserhöhung)
      const list = groups[key].sort((a, b) => a.a - b.a), bekannt = [...W.values()].filter(g => g.keys.has(key));
      let clusters = [], ganz = null;
      list.forEach(t => { const c = clusters[clusters.length - 1]; if (c && near(c[0].a, t.a)) c.push(t); else clusters.push([t]); });
      if (!bekannt.length) { ganz = einVertrag(list, clusters); if (ganz) clusters = [list.slice()]; }
      clusters.forEach(cl => {
        cl.sort((a, b) => a.date < b.date ? -1 : 1);
        const last = cl[cl.length - 1], hay = fold(cl.map(t => t.payee + ' ' + t.purpose).join(' '));
        const brand = BRANDS.find(b => b[0].test(hay)), pp = PP_NR.test(hay);
        const markeHit = r => !!(brand && brand[1] && fold(r.name).includes(fold(brand[1]).split(/[ /+]/)[0]));
        // 1) Gehört zu etwas, das du schon angelegt hast? → zuordnen. Höchstens eine Buchung je Zeitraum, was darüber hinausgeht, ist ein normaler Einkauf.
        const klar = (g, t) => genau(g, t) || imTakt(g, t);
        const plaetze = (g, passt) => [...cl.filter(t => klar(g, t)), ...cl.filter(t => !klar(g, t))].reduce((m, t) => { if (passt(t) && !nichtDas(t, g.name) && frei(g, t.d, m) && !(g.schuld && m.reduce((a, x) => a + x.a, t.a) > g.rest + 0.005)) m.push(t); return m; }, []);
        const ziele = [
          ...bekannt.filter(g => !g.r || rec.includes(g.r)).map(g => ({ g, l: plaetze(g, t => betragPasst(g, t) && schuldPasst(g, t)) })).map(z => ({ ...z, sicher: !z.g.schuld && z.l.every(t => klar(z.g, t)) && (z.g.fest.filter(t => t.key === key).length >= 2 || z.l.every(t => genau(z.g, t))) })),
          ...rec.map(r => W.get(r.name)).filter(g => !g.keys.has(key) && near(Math.abs(+g.r.amount || 0), last.a) && (nameHit(g.name, key) || markeHit(g.r))).map(g => ({ g, l: plaetze(g, () => true), sicher: !g.list.length && !cl.some(t => nichtDas(t, g.name)) })),
          // Eingetragene Schuld ohne Buchungen, Rate auf den Cent gleich: fragen statt einen zweiten Eintrag vorschlagen
          ...[...W.values()].filter(g => g.schuld && !g.list.length && gleich(+g.schuld.rate || 0, last.a)).map(g => ({ g, l: plaetze(g, t => gleich(t.a, last.a) && schuldPasst(g, t)) })).filter(z => z.l.length >= 2 || nameHit(z.g.name, key)),
        ];
        for (const z of ziele) {
          const n = z.l.length; if (!n) continue;
          const s = { kind: 'zuordnen', key, pp, name: z.g.name, amount: last.a, interval: (z.g.r && +z.g.r.interval) || 0, count: n, txIds: z.l.map(t => t.id), last: last.date, score: z.sicher ? 90 : 60, level: z.sicher ? 'sicher' : 'wahrscheinlich',
            reason: `${n} ${n === 1 ? 'Buchung' : 'Buchungen'} von „${prettyName(key)}“ ${n === 1 ? 'passt' : 'passen'} zu „${z.g.name}“${z.sicher ? '' : z.g.schuld ? '. Danach sinkt der Restbetrag' : z.g.keys.has(key) ? ' (ähnlicher Betrag, ungewohnter Tag)' : ' (ähnlicher Name und Betrag)'}` };
          s.sig = detSig(s); if (ok(s)) { out.push(s); return; }
        }
        // Raten einer eingetragenen Schuld (auch die vor der ersten eingetragenen Rate) sind kein zusätzlicher Vertrag, sonst wird doppelt abgezogen
        if ([...W.values()].some(g => g.schuld && (g.keys.has(key) || nameHit(g.name, key)) && near(+g.schuld.rate || 0, last.a) && (g.rest > 0.005 || g.letzte && last.d <= g.letzte.d))) return;
        // 2) Neues Abo / neue Fixkosten?
        const dates = [...new Set(cl.map(t => t.date))].sort();
        if (dates.length < (bekannt.length ? 3 : 2)) return; // beim selben Empfänger gibt es schon einen Vertrag: erst bei klarem Rhythmus ein zweiter
        const f = findInterval(dates);
        if (!f) return;
        const nextDue = addMonths(last.date, f.iv);
        const stale = dayNum(now) > dayNum(nextDue) + 10;
        if (dayNum(now) > dayNum(addMonths(last.date, 2 * f.iv)) + 10) return; // lange nichts mehr → vermutlich beendet
        const variable = VARIABLE_CATS.includes(cl[0].cat) && !brand && !nurTypisch(state, cl[0]);
        const aboWord = ABO_WORDS.test(hay);
        const exact = cl.every(t => t.a === cl[0].a), amount = ganz && ganz.art === 'schwankt' ? cl.slice(-6).reduce((a, t) => a + t.a, 0) / Math.min(6, cl.length) : last.a;
        // Eintrag von Hand mit anderem Abstand, aber gleichen Kosten im Jahr (240 € jährlich eingetragen, 60 € im Vierteljahr gebucht)
        const anders = rec.find(r => !W.get(r.name).list.length && (+r.interval || 1) !== f.iv && near(12 * Math.abs(+r.amount || 0) / (+r.interval || 1), 12 * amount / f.iv) && (nameHit(r.name, key) || markeHit(r)));
        if (anders) {
          const alt = +anders.interval || 1, s = { kind: 'abstand', key, pp, name: anders.name, interval: f.iv, alt, altBetrag: Math.abs(+anders.amount || 0), amount: round2(amount), first: cl[0].date, last: last.date, count: dates.length, txIds: cl.map(t => t.id), score: 85,
            level: dates.length >= 3 ? 'sicher' : 'wahrscheinlich', reason: `Gebucht wird ${IV_TXT[f.iv]}, eingetragen ist ${IV_TXT[alt] || `alle ${alt} Monate`}` };
          s.sig = detSig(s); if (ok(s)) { out.push(s); return; }
        }
        let score = dates.length >= 5 ? 85 : dates.length === 4 ? 75 : dates.length === 3 ? 65 : 45;
        if (f.allSingle) score += 10; else score -= 5 * f.missed;
        if (brand || aboWord) score += 10;
        if (exact) score += 5;
        if (variable) score -= 35;
        if (stale) score -= 15;
        score = Math.max(0, Math.min(99, score));
        if (score < 50) return;
        const type = brand ? brand[2] : aboWord ? 'Abo' : amount >= 40 ? 'Fixkosten' : 'Abo';
        const catOk = c => c && c !== 'Unkategorisiert' && (state.categories || []).some(x => x.name === c && x.type === 'out');
        const cat = brand && catOk(brand[3]) ? brand[3] : catOk(cl[0].cat) ? cl[0].cat : type === 'Abo' && catOk('Streaming & Abos') ? 'Streaming & Abos' : 'Sonstige Ausgaben';
        const name = brand && brand[1] ? brand[1] : prettyName(key);
        const rund = x => Math.round(x).toLocaleString('de-DE');
        const why = [`${dates.length}× ${IV_TXT[f.iv]}`, exact ? 'immer gleicher Betrag' : ganz && ganz.art === 'schwankt' ? `Betrag schwankt zwischen ${rund(ganz.min)} € und ${rund(ganz.max)} €, eingetragen wird der Schnitt` : ganz ? 'Preis hat sich geändert' : 'ähnlicher Betrag'];
        if (brand || aboWord) why.push('typischer Abo-/Vertragsname');
        if (stale) why.push(`zuletzt am ${last.date.split('-').reverse().join('.')} – evtl. gekündigt?`);
        const s = { kind: 'neu', key, pp, name, type, cat, amount: round2(amount), interval: f.iv, first: cl[0].date, last: last.date, next: nextDue, count: dates.length,
          txIds: cl.map(t => t.id), score, level: score >= 75 ? 'sicher' : 'wahrscheinlich', stale, reason: why.join(' · ') };
        s.sig = detSig(s); if (ok(s)) out.push(s);
      });
    });
    const rang = { zuordnen: 0, preis: 1, abstand: 2, neu: 3 };
    return out.sort((a, b) => rang[a.kind] - rang[b.kind] || b.score - a.score || b.amount - a.amount);
  }

  // Finanzradar: eine schreibfreie Sicht auf den vorhandenen Erkennungskern.
  // Mailbelege werden ausschließlich im Arbeitsspeicher verglichen; keine Speicherung,
  // kein Abruf, keine automatische Kündigung oder neue Vertragszuordnung.
  const radarDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
  const radarName = s => fold(s).normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const radarGeneric = n => !n || /^(apple|apple com|itunes|google|google play|paypal|amazon|amzn|stripe|klarna|visa|mastercard|bank|abo|subscription)$/.test(n);
  const radarClose = (a,b) => radarDate(a) && radarDate(b) && Math.abs(dayNum(a) - dayNum(b)) <= 7;
  const radarMoney = (a,b) => Number.isFinite(+a) && Number.isFinite(+b) && +a > 0 && +b > 0 && Math.round(+a * 100) === Math.round(+b * 100);
  const radarOwners = (state,name) => [...(state.recurring||[]),...(state.debts||[]),...(state.incomes||[])].filter(r=>radarName(r.name)===radarName(name));
  function radarBlocked(state,s) {
    if(s.kind==='neu')return '';
    const owners=radarOwners(state,s.name);
    if(owners.length>1)return 'Gleicher Name bei mehreren Einträgen. Bitte eindeutige Zuordnung prüfen.';
    if(owners.some(r=>r.active===false))return 'Eintrag ist deaktiviert. Bitte Vertragsstatus prüfen.';
    return '';
  }
  function finanzRadar(state, now = today(state), suggestions = [], mails = [], snoozed = {}) {
    const dated = (state.tx || []).filter(t => radarDate(t.date) && t.date <= now && Number.isFinite(+t.amount) && +t.amount !== 0);
    const dates = dated.map(t => t.date).sort();
    const lastObserved = dates[dates.length - 1] || '', firstObserved = dates[0] || '';
    const debit = ausgaben({ ...state, tx: dated }), W = vertragsWissen(state, debit);
    const known = (state.recurring || []).filter(r => r.type === 'Abo' && r.name).map(r => {
      const ambiguous=radarOwners(state,r.name).length>1, inactive=r.active===false;
      const g = ambiguous ? null : W.get(r.name), list = g?.list || [], last = list[list.length - 1], iv = +r.interval || 1;
      const next = ambiguous || inactive ? '' : last ? addMonths(last.date, iv) : radarDate(r.first) ? r.first : '';
      const confirmedEnd = radarDate(r.cancelled) ? r.cancelled : '';
      const grace = next ? addDays(next, fenster(iv)) : '';
      let status = 'eingetragen', warning = '';
      if (confirmedEnd) status = confirmedEnd < now ? 'beendet' : 'gekündigt';
      else if (inactive) status = 'pausiert';
      else if (ambiguous) { status = 'zuordnung'; warning = 'Mehrere Einträge haben denselben Namen. Abbuchungen keinem davon eindeutig zugeordnet.'; }
      else if (grace && now > grace) {
        status = lastObserved && lastObserved >= grace ? 'prüfen' : 'datenalt';
        warning = status === 'prüfen' ? 'Erwartete Abbuchung fehlt in den vorhandenen Umsätzen. Vertrag prüfen; keine Kündigung abgeleitet.' : 'Umsatzdaten reichen nicht bis zum erwarteten Abbuchungstermin. Status offen.';
      } else if (last) status = 'belegt';
      return { id: r.id, name: r.name, amount: +r.amount || 0, interval: iv, first: r.first || '', last: last?.date || '', lastAmount: last?.a || 0, count: list.length, next, confirmedEnd, status, warning, ambiguous, inactive, g };
    });
    const alerts = [];
    // Ein nach Vertragsende erfolgter, bereits zugeordneter Umsatz ist ein konkreter Prüfhinweis.
    // Ohne Zuordnung nur ein eindeutiger früher bestätigter Empfänger + centgenauer Betrag.
    const postEnd = new Map();
    for (const t of debit) {
      const candidates = known.filter(k => !k.ambiguous && k.confirmedEnd && t.date > k.confirmedEnd &&
        (t.ref === k.name || !t.ref && k.g?.keys.get(t.key) > 0 && !allgemeinKey(t.key) && !radarGeneric(radarName(t.key)) && radarMoney(t.a,k.amount)));
      if (candidates.length === 1) {
        const k = candidates[0], prior = postEnd.get(k.id);
        if (!prior || t.date > prior.date) postEnd.set(k.id,t);
      }
    }
    for (const k of known) {
      const endDebit = postEnd.get(k.id);
      if (endDebit) alerts.push({ kind:'nachEnde', id:k.id, name:k.name, date:endDebit.date, amount:endDebit.a, reason:'Abbuchung nach eingetragenem Vertragsende. Bitte beim Anbieter prüfen.' });
      else if (k.status === 'prüfen') alerts.push({ kind:'fehlt', id:k.id, name:k.name, date:k.next, amount:k.amount, reason:k.warning });
    }
    // Nur ein Hinweis: gleiche Zahlung kann auch ein legitimer zweiter Kauf sein.
    // Nur bekannte oder erkannte Abos, keine allgemeinen Händler-/Zahlungsdienst-Gruppen.
    const relevant = new Set(suggestions.filter(x=>!radarBlocked(state,x) && (x.type==='Abo'||known.some(k=>!k.ambiguous&&!k.inactive&&k.name===x.name))).flatMap(x=>x.txIds||[]));
    const duplicates = new Map();
    for (const t of debit) {
      if (!t.key || allgemeinKey(t.key) || radarGeneric(radarName(t.key))) continue;
      const k = known.find(k=>!k.ambiguous&&k.name===t.ref);
      if (!k && !relevant.has(t.id)) continue;
      const key = JSON.stringify([t.key,t.date,Math.round(t.a*100)]);
      if (!duplicates.has(key)) duplicates.set(key,[]);
      duplicates.get(key).push(t);
    }
    for (const group of duplicates.values()) {
      if (new Set(group.map(t=>t.id)).size < 2) continue;
      const t=group[0]; alerts.push({kind:'doppelt',id:'',name:t.ref||prettyName(t.key),date:t.date,amount:t.a,reason:'Mehrere gleich hohe Abbuchungen beim selben Empfänger am selben Tag. Kann berechtigt sein; beide Buchungen prüfen.'});
    }
    const candidate = suggestions.map(s=>({ ...s, blockedReason:radarBlocked(state,s), snoozed:radarDate(snoozed[s.sig])&&snoozed[s.sig]>now }));
    // Nur eindeutig gleiche Identität, Währung, Preis, Intervall und zeitnahes Datum.
    // Keine Normalisierung über Teilnamen oder Zahlungsdienstleister hinweg.
    const targets = [
      ...known.filter(k=>!k.confirmedEnd || k.confirmedEnd>now).map(k=>({kind:'vertrag',id:k.id,name:k.name,amount:k.amount,interval:k.interval,dates:[k.first,k.last,k.next]})),
      ...candidate.filter(x=>x.kind==='neu'&&x.type==='Abo').map(x=>({kind:'vorschlag',id:x.sig,name:x.name,amount:x.amount,interval:x.interval,dates:[x.first,x.last,x.next]}))
    ];
    const mailBy = new Map(), unmatched = [], seen = new Set();
    for (const m of mails) {
      if (m?.kind !== 'abo' || typeof m.ref !== 'string' || seen.has(m.ref)) continue;
      seen.add(m.ref);
      const n = radarName(m.name);
      const matches = m.status === 'Neu' && m.currency === 'EUR' && +m.interval > 0 && !radarGeneric(n) && radarDate(m.day) ?
        targets.filter(t=>radarName(t.name)===n && radarMoney(t.amount,m.amount) && +t.interval===+m.interval && t.dates.some(d=>radarClose(d,m.day))) : [];
      if (matches.length === 1) {
        const key = matches[0].kind + ':' + matches[0].id;
        if(!mailBy.has(key))mailBy.set(key,[]);
        mailBy.get(key).push(m);
      } else unmatched.push(m);
    }
    const order = {nachEnde:0,doppelt:1,fehlt:2};
    alerts.sort((a,b)=>order[a.kind]-order[b.kind]||b.date.localeCompare(a.date));
    return { lastObserved, firstObserved, known: known.map(({g,...k})=>k), candidate, alerts, mailBy, unmatched };
  }

  // Vorschlag übernehmen: legt den Posten an (neu) oder passt ihn an (preis, abstand) und ordnet die Buchungen zu.
  // Gibt das „Merkmal“ zurück: damit lässt sich alles zurücknehmen, und es hilft, falls die Zuordnungen auf dem Gerät fehlen.
  function acceptDetection(state, s, edit = {}) {
    let name = s.name, alt = null;
    if (s.kind === 'neu') {
      const r = { id: uid(), name: edit.name || s.name, type: edit.type || s.type, cat: edit.cat || s.cat, amount: round2(edit.amount || s.amount), interval: +(edit.interval || s.interval),
        first: edit.first || s.first, cancelled: edit.cancelled || '', auto: true, mt: Date.now() };
      if (edit.account) r.account = edit.account;
      if (edit.contact) r.contact = edit.contact;
      let n = 2; while (state.recurring.some(x => x.name === r.name)) r.name = `${edit.name || s.name} ${n++}`;
      state.recurring.push(r); name = r.name;
    } else if (s.kind === 'preis' || s.kind === 'abstand') {
      const r = state.recurring.find(x => x.name === name);
      if (r) {
        alt = { amount: r.amount, interval: r.interval, first: r.first };
        if (s.kind === 'preis' || s.altBetrag) r.amount = s.amount;
        if (s.kind === 'abstand') { r.interval = s.interval; r.first = s.first; }
        r.mt = Date.now();
      }
    }
    const ids = new Set(s.txIds), da = new Set([...state.recurring, ...(state.debts || []), ...(state.incomes || [])].map(x => x.name));
    const war = []; // [id, Bezug davor] für „Rückgängig“
    state.tx.forEach(t => { if (ids.has(t.id) && !(t.ownRef && da.has(t.ownRef))) { war.push([t.id, t.ownRef || '']); t.ownRef = name; delete t.refAuto; t.mt = Date.now(); } });
    return { key: s.key, amount: s.amount, name, ts: Date.now(), kind: s.kind, war, ...(s.kind === 'neu' ? { amount: round2(edit.amount || s.amount) } : {}), ...(alt ? { alt } : {}) };
  }
  // Übernommenes zurücknehmen (Rückgängig). Was CentPilot danach selbst zugeordnet hat, wird gelöst und beim nächsten applyDetections neu geprüft.
  function undoDetection(state, m) {
    if (m.rec) state.recurring = state.recurring.filter(r => r.id !== m.rec.id);
    if (m.alt) { const r = state.recurring.find(x => x.name === m.name); if (r) { Object.assign(r, m.alt); r.mt = Date.now(); } }
    const war = new Map(m.war || []);
    state.tx.forEach(t => { if (t.ownRef === m.name && (war.has(t.id) || t.refAuto)) { if (war.has(t.id)) t.mt = Date.now(); t.ownRef = war.get(t.id) || ''; delete t.refAuto; } });
  }
  // Gelerntes anwenden: Buchungen von selbst zuordnen, wenn stillPasst() zustimmt. Kommen dabei Schulden und etwas anderes infrage, wird gefragt.
  // Nach einer Kündigung wird nichts mehr zugeordnet, damit eine Abbuchung danach auffällt.
  // Das ist keine Änderung von Hand: refAuto = 1, mt bleibt gleich. So gewinnt beim Abgleich immer, was du auf einem anderen Gerät geändert hast.
  // marks = auf diesem Gerät bestätigte Merkmale. Sie helfen nur, wenn ein anderer Stand die Kopie ersetzt hat und dem Vertrag
  // die bestätigten Buchungen fehlen. Fehlt der Posten selbst, wird er wiederhergestellt, außer er wurde gelöscht. Gibt die Zahl der Änderungen zurück.
  function applyDetections(state, marks) {
    let n = 0;
    (marks || []).forEach(m => {
      if (m.rec && !state.recurring.some(r => r.id === m.rec.id || r.name === m.name) && !(state.deleted && state.deleted[m.rec.id])) { state.recurring.push({ ...m.rec, name: m.name }); n++; }
    });
    // Selbst Zugeordnetes hält nur, solange der Vertrag da ist und du diesen Empfänger dort bestätigt hast
    const verknuepft = state.tx.filter(t => t.ownRef);
    if (verknuepft.some(t => t.refAuto)) {
      const namen = new Set([...(state.recurring || []), ...(state.debts || [])].map(r => r.name)), belegt = new Set(verknuepft.filter(t => !t.refAuto).map(t => t.ownRef + '|' + payeeKey(t)));
      (marks || []).forEach(m => { if (!state.tx.some(t => (t.nichtRef || []).includes(m.name) && payeeKey(t) === m.key)) belegt.add(m.name + '|' + m.key); });
      verknuepft.forEach(t => { if (t.refAuto && !(namen.has(t.ownRef) && belegt.has(t.ownRef + '|' + payeeKey(t)))) { t.ownRef = ''; delete t.refAuto; n++; } });
    }
    const tx = ausgaben(state), W = vertragsWissen(state, tx), offen = tx.filter(t => !t.ref && !t.ownRef && t.key).sort((a, b) => a.d - b.d);
    if (!offen.length) return n;
    const je = new Map(), merke = (k, g) => je.set(k, (je.get(k) || new Set()).add(g));
    W.forEach(g => g.keys.forEach((zahl, k) => { if (zahl) merke(k, g); }));
    (marks || []).forEach(m => { const g = W.get(m.name); if (g && m.key && !g.keys.get(m.key) && !tx.some(t => t.key === m.key && nichtDas(t, m.name))) { g.merk.push({ key: m.key, a: +m.amount }); merke(m.key, g); } });
    // Erst vorwärts, dann rückwärts durch die Zeit
    for (const l of [offen, offen.slice().reverse()]) l.forEach(t => {
      if (t.ref) return;
      const da = [...(je.get(t.key) || [])].filter(g => stillPasst(g, t)); if (!da.length || da.length > 1 && da.some(g => g.schuld)) return;
      const ab = g => Math.abs((naechste(g.fest, t.d) || g.merk[0] || t).a - t.a), g = da.sort((x, y) => ab(x) - ab(y) || versatz(x, t).tage - versatz(y, t).tage)[0]; // gleicher Betrag: der Vertrag, der an dem Tag dran ist
      t.o.ownRef = t.ref = g.name; t.o.refAuto = 1; n++;
      g.list.push(t); wissenRechnen(g);
    });
    return n;
  }

  // ---------- Einsortieren in einem Rutsch (v0.40.0) ----------
  // Bei Zahlungsdiensten steht der Laden im Zweck („… Ihr Einkauf bei Muster GmbH“) oder nach dem Stern („PAYPAL *MUSTER“).
  const DIENST = /^(paypal|pp\b|klarna|sumup|stripe|adyen|zettle|izettle|payone|nexi|mollie)/;
  // Allgemeine Wörter der Bank, die nichts über den Laden sagen: daraus wird nie eine Regel.
  const ALLGEMEIN = /^(paypal|pp|klarna|sumup|stripe|adyen|zettle|izettle|payone|nexi|mollie|google pay|apple pay|girocard|visa|mastercard|maestro|kartenzahlung|kreditkarte|lastschrift|ueberweisung|dauerauftrag|gutschrift|sepa|sofort|giropay|zahlung|payment|transfer|basislastschrift|gesendet|geschickt|ueberwiesen|geld (gesendet|geschickt|an)|sent|money)\b/;
  // „To Erika Beispiel“, „Überweisung an …“, „Geld gesendet an …“: Der Vorsatz gehört nicht zum Namen. Sonst landen alle mit gleichem Vornamen in einer Gruppe.
  const VORSATZ = /^(?:to|an|(?:transfer|payment|sent)(?: money)? to|money sent to|(?:geld )?(?:überweisung|überwiesen|zahlung|gesendet|geschickt|dauerauftrag)(?: geld)? an|geld an)[:\s]+(?!(?:go|der|die|das|den|dem)\b)(?=\p{Lu})/iu;
  const ohneVorsatz = s => { const m = s.match(VORSATZ); return m && /^\p{Lu}/u.test(s.slice(m[0].length)) ? s.slice(m[0].length).trim() : s; };
  // laden = Name des Ladens. '' = steht nicht in der Buchung.
  const ladenRoh = t => ohneVorsatz(ladenGanz(t));
  function ladenGanz(t) {
    const p = (t.payee || '').trim(), z = (t.purpose || '').trim();
    if (!DIENST.test(fold(p || z))) return p || z;
    const m = `${p} ${z}`.match(/(?:einkauf|bestellung|kauf) bei\s+([^,;\/]{3,40})/i);
    return (m ? m[1] : (p || z).split('*')[1] || '').trim();
  }
  // Regeln aus „Einsortieren“ (laden: true) sind enger als Suchwörter: nur Ausgaben, nur am Anfang des Ladennamens, nur ganze Wörter.
  // So nimmt „Anna“ nicht „Johanna“ mit, und Geld, das von derselben Person kommt, bleibt Einnahme.
  // kern (ab v0.41.0): Name ohne „To/An“ davor, auch wenn die Bank keinen Empfänger nennt und der Zweck wie ein Name aussieht.
  // Regeln aus v0.40.0 haben kein kern und gelten genau wie vorher.
  const ladenNamen = t => ({ kern: ladenRoh(t).toLowerCase(), ganz: ladenGanz(t).toLowerCase() });
  function ladenPasst(wort, t, kern = true, namen = ladenNamen(t)) {
    if (!(t.amount < 0) || !(t.payee || '').trim() && !(kern && zweckIstName(t.purpose))) return false;
    const w = wort.toLowerCase(), l = kern ? namen.kern : namen.ganz;
    return l.startsWith(w) && !(/[\p{L}\d]$/u.test(w) && /[\p{L}\d]/u.test(l[w.length] || ''));
  }
  // Freier Text („Rechnung 4711“, „Danke für gestern“) ist kein Name: daraus wird keine Regel und nichts geht an die KI.
  const ZWECKWORT = /\b(rechnung|rechnungsnr|einkauf|danke|miete|beitrag|essen|geschenk|rate|abschlag|kauf|bestellung|betrag|auslagen|anteil|ref|referenz|vom|fuer|von|mandat|kundennummer|vertrag|kunde|taschengeld|geburtstag|urlaub|schulden|und|mit|for|thanks|rent|gift|invoice|order)\b/;
  const zweckIstName = z => { const f = fold((z || '').trim()); return f.length > 3 && f.length <= 40 && !ZWECKWORT.test(f) && !ALLGEMEIN.test(f); };
  // Fasst alle Ausgaben ohne Kategorie nach Laden zusammen, größte Gruppe zuerst. Eine Antwort gilt für alle in der Gruppe.
  // namen: verschiedene Schreibweisen in der Gruppe. getrennt: Gruppen, die nach genauem Namen aufgeteilt werden sollen.
  function ohneKategorie(c, getrennt = new Set()) {
    const g = new Map();
    c.tx.filter(istOffen).forEach(t => {
      const roh = ladenRoh(t), genau = fold(roh).replace(/[^a-z&+]+/g, ' ').trim();
      let k = roh ? payeeKey({ payee: roh }) || roh.toLowerCase() : 'einzeln ' + t.id; // Laden unbekannt: einzeln fragen
      if (getrennt.has(k)) k += '|' + genau;
      const x = g.get(k) || { key: k, name: '', n: 0, summe: 0, letzte: '', zweck: '', ids: [], namen: new Map(), grund: offenGrund(t) };
      if (!x.namen.has(genau)) x.namen.set(genau, roh);
      const gr = offenGrund(t); if (gr === 'person' || x.grund === 'laden') x.grund = gr; // eine Überweisung an jemanden zählt für die ganze Gruppe
      x.n++; x.summe = round2(x.summe - t.amount); x.ids.push(t.id);
      if (t.date > x.letzte) { x.letzte = t.date; x.name = roh || t.payee || t.purpose || 'Ohne Namen'; x.zweck = t.purpose && t.purpose !== x.name ? t.purpose : ''; }
      g.set(k, x);
    });
    return [...g.values()].map(x => ({ ...x, namen: [...x.namen.values()] })).sort((a, b) => b.n - a.n || b.summe - a.summe || (a.key < b.key ? -1 : 1));
  }
  // Überweisung an jemanden: „To …“, „An …“ am Anfang oder „gesendet an“, „Überweisung an“ irgendwo. Solche Namen gehen nie an die KI.
  const UEBERWEISUNG = /^\s*(to|an)\b(?!\s+go\b)|\b(gesendet|geschickt|ueberweisung|ueberwiesen|dauerauftrag|zahlung|transfer|payment|sent|geld|money)( geld| money)? (an|to)\b/;
  // Warum ist eine Buchung offen? Grundlage für die Aufteilung im Selbsttest (nur Anzahlen, keine Namen oder Beträge).
  //   person = Überweisung an jemanden · dienst = Zahlungsdienst (PayPal …) ohne Ladenname · zweck = Bank nennt keinen Empfänger · laden = Name da, aber unbekannt
  function offenGrund(t) {
    const p = (t.payee || '').trim(), z = (t.purpose || '').trim();
    if (!ladenRoh(t)) return p || z ? 'dienst' : 'zweck';
    if ([p, z].some(x => UEBERWEISUNG.test(fold(x)))) return 'person';
    return p ? 'laden' : 'zweck';
  }
  function offenGruende(c) { const g = { laden: 0, person: 0, dienst: 0, zweck: 0 }; c.tx.filter(istOffen).forEach(t => { g[offenGrund(t)]++; }); return g; }
  // Wie viele offene Buchungen sind höchstens so viele Tage alt? (Selbsttest: neue oder alte Lücken?)
  const offenSeit = (c, tage) => { const ab = addDays(c.now, -tage); return c.tx.filter(t => istOffen(t) && t.date >= ab).length; };
  // Suchwort für eine Regel, die genau diese Gruppe trifft (gemeinsamer Anfang der Namen). '' = keine sichere Regel möglich.
  function gruppenWort(state, ids) {
    const set = new Set(ids), drin = state.tx.filter(t => set.has(t.id)), namen = drin.map(t => ladenRoh(t).toLowerCase());
    if (!namen.length || namen.some(n => !n)) return '';
    let w = namen[0]; for (const n of namen) { let i = 0; while (i < w.length && i < n.length && w[i] === n[i]) i++; w = w.slice(0, i); }
    if (namen.some(n => n.length > w.length && /[\p{L}\d]/u.test(n[w.length]))) w = w.replace(/[\p{L}\d]+$/u, ''); // nicht mitten im Wort enden
    w = w.replace(/[\s\d#*.,:;\/&+()-]+$/u, '').slice(0, 60).trim();
    if (w.replace(/[^\p{L}]/gu, '').length < 4 || ALLGEMEIN.test(fold(w)) || !drin.every(t => ladenPasst(w, t))) return '';
    return state.tx.some(t => !set.has(t.id) && !t.ownCat && ladenPasst(w, t)) ? '' : w; // trifft auch andere Buchungen: lieber keine Regel
  }
  // Ganze Gruppe einsortieren. Legt wenn möglich eine Regel an (gilt auch für neue Buchungen, sichtbar unter Mehr → Regeln).
  // Gibt zurück, was sich geändert hat, damit „Rückgängig“ genau das zurücknimmt.
  function gruppeEinsortieren(state, ids, cat, jetzt = Date.now(), ohneRegel = false) {
    const wort = ohneRegel ? '' : gruppenWort(state, ids), set = new Set(ids), einzeln = [], regel = wort ? uid() : '';
    if (wort) state.rules.push({ id: regel, word: wort, cat, ref: '', laden: true, kern: true, mt: jetzt });
    state.tx.forEach(t => { if (set.has(t.id) && !t.ownCat && classify(state, t).cat !== cat) { t.ownCat = cat; t.mt = jetzt; einzeln.push(t.id); } });
    return { wort, regel, cat, einzeln, n: ids.length };
  }
  // KI-Vorschläge (nur auf Knopfdruck): Gesendet wird je Laden nur der Name (lange Nummern unkenntlich) und ein auf ganze Euro gerundeter Betrag.
  // Kein Zweck, kein Datum. Überweisungen an Personen und freier Text bleiben draußen. Gleiche Server-Funktion wie bei „Unklare Buchungen“.
  function kiGruppen(state, c, max = 60) {
    const byId = new Map(state.tx.map(t => [t.id, t]));
    return ohneKategorie(c).filter(g => g.ids.every(id => { const t = byId.get(id), w = offenGrund(t); return w === 'laden' || w === 'zweck' && zweckIstName(t.purpose); }))
      .slice(0, max).map((g, i) => ({ id: 'g' + (i + 1), name: g.name, n: g.n, ids: g.ids, zweck: g.ids.some(id => offenGrund(byId.get(id)) === 'zweck'), senden: { id: 'g' + (i + 1), payee: mask(g.name).slice(0, 60), purpose: '', amounts: [Math.max(1, Math.round(g.summe / g.n))], dates: [''] } }));
  }
  // Antworten prüfen: nur bekannte Gruppen, nur Kategorien von dir. Unter 60 % Sicherheit: unsicher = true.
  // Bis v0.44.0 fielen unsichere Antworten still weg. Der alte Server fragt „Ist das ein Vertrag?“, seine Sicherheit sagt über die Kategorie wenig aus.
  function kiVorschlaege(gruppen, antworten, kategorien) {
    const klein = s => fold(s).trim(), erlaubt = new Map(kategorien.map(k => [klein(k), k]));
    const je = new Map((Array.isArray(antworten) ? antworten : []).filter(r => r && erlaubt.has(klein(r.cat))).map(r => [r.id, r]));
    return gruppen.filter(g => je.has(g.id)).map(g => { const r = je.get(g.id); return { ...g, cat: erlaubt.get(klein(r.cat)), unsicher: !(+r.confidence >= 60) }; });
  }
  function gruppeZurueck(state, m, jetzt = Date.now()) {
    if (m.regel) { const i = state.rules.findIndex(r => r.id === m.regel); if (i >= 0) state.rules.splice(i, 1); (state.deleted = state.deleted || {})[m.regel] = jetzt; } // auch auf dem anderen Gerät weg
    const set = new Set(m.einzeln); state.tx.forEach(t => { if (set.has(t.id) && t.ownCat === m.cat) { t.ownCat = ''; t.mt = jetzt; } });
  }

  // ---------- KI-Hilfe (optional, nur auf Knopfdruck): unklare Gruppen für die KI vorbereiten ----------
  // Gesendet werden nur Empfänger, gekürzter Verwendungszweck (lange Zahlen wie IBAN/Kundennummer werden zu #),
  // Beträge und Daten. Kein Kontostand, keine IBAN, keine Namen aus Notizen.
  // IBAN auch mit Buchstaben darin (z. B. Niederlande) und mit geschützten Leerzeichen
  const mask = s => String(s || '').replace(/\s+/g, ' ').replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3}\b)?/gi, m => m.replace(/\D/g, '').length >= 8 ? '#' : m)
    .replace(/[A-Z]{2}\d{2}[ \d]{10,}/gi, '#').replace(/\d[\d ./-]{3,}\d/g, '#').slice(0, 80);
  function kiCandidates(state, now = today(state), sugg = [], declined = {}, max = 60) {
    const since = addMonths(now, -13);
    const taken = new Set(sugg.map(s => s.key));
    const groups = {}, nein = new Set([...Object.keys(declined).map(sig => sig.split('|')[1]), ...(state.vertragNein || []).map(n => n.key)]);
    ausgaben(state).filter(t => t.date >= since && !t.ref).forEach(t => { if (t.key && !taken.has(t.key)) (groups[t.key] = groups[t.key] || []).push(t); });
    return Object.keys(groups).filter(k => groups[k].length >= 2 && !nein.has(k))
      .sort((a, b) => groups[b].length - groups[a].length).slice(0, max)
      .map(k => {
        const list = groups[k].sort((a, b) => a.date < b.date ? -1 : 1).slice(-12);
        return { id: k, payee: mask(list[list.length - 1].payee), purpose: mask(list[list.length - 1].purpose), amounts: list.map(t => round2(-t.amount)), dates: list.map(t => t.date), txIds: list.map(t => t.id) };
      });
  }
  // Antwort der KI in einen normalen Vorschlag umwandeln (gleiche Knöpfe: Übernehmen / Anpassen / Nein)
  function kiToSuggestion(state, g, r) {
    if (!r || !r.recurring || !['Abo', 'Fixkosten'].includes(r.type) || !(r.confidence >= 60)) return null;
    const cats = (state.categories || []).filter(c => c.type === 'out').map(c => c.name);
    const s = { kind: 'neu', source: 'ki', key: g.id, name: String(r.name || prettyName(g.id)).slice(0, 40), type: r.type,
      cat: cats.includes(r.cat) ? r.cat : r.type === 'Abo' && cats.includes('Streaming & Abos') ? 'Streaming & Abos' : 'Sonstige Ausgaben',
      amount: round2(g.amounts[g.amounts.length - 1]), interval: [1, 3, 6, 12].includes(+r.interval) ? +r.interval : 1,
      first: g.dates[0], last: g.dates[g.dates.length - 1], count: g.dates.length, txIds: g.txIds,
      score: Math.min(99, Math.round(r.confidence)), level: r.confidence >= 80 ? 'sicher' : 'wahrscheinlich',
      reason: 'KI: ' + String(r.reason || '').slice(0, 120) };
    s.sig = detSig(s);
    return s;
  }

  // ---------- Vertragswecker: rechtzeitig kündigen ----------
  // Für Fixkosten/Abos mit „Vertrag läuft bis“ (endDate) und Kündigungsfrist in Monaten (notice, Standard 1).
  // kündigen bis = endDate − Frist. soon = in den nächsten 30 Tagen. Verpasst: Verträge ab 1.3.2022 sind nach der
  // Verlängerung meist monatlich kündbar (§ 309 Nr. 9 BGB) – das zeigt die App nur als Hinweis, keine Rechtsberatung.
  function contractAlerts(state, now = today(state), days = 30) {
    const out = [];
    (state.recurring || []).forEach(r => {
      if (!r.name || !r.endDate || r.cancelled || !/^\d{4}-\d{2}-\d{2}$/.test(r.endDate)) return;
      const notice = Math.max(0, Math.min(24, Math.round(+r.notice || 1)));
      const deadline = addMonths(r.endDate, -notice);
      const left = dayNum(deadline) - dayNum(now);
      const missed = left < 0 && r.endDate >= now;
      out.push({ name: r.name, id: r.id, end: r.endDate, notice, deadline, left, soon: left >= 0 && left <= days, missed, lvl: left >= 0 && left <= 7 ? 'bad' : 'warn' });
    });
    return out.sort((a, b) => a.deadline < b.deadline ? -1 : 1);
  }

  // ---------- Statistik: Monate, Kategorien, Händler, frei verfügbar ----------
  function stats(state, c, nMonths = 6) {
    c = c || compute(state);
    const tx = c.tx.filter(t => !t.transfer);
    const months = c.months.slice(-nMonths).map(m => ({ month: m.month, in: m.inc, out: m.exp, saldo: round2(m.inc - m.exp) }));
    const cur = c.cur, prev = c.months.slice(-4, -1).map(m => m.month);
    const sumBy = (list, key) => { const o = {}; list.forEach(t => { const k = key(t); if (k) o[k] = round2((o[k] || 0) - t.amount); }); return o; };
    const outIn = ms => tx.filter(t => t.amount < 0 && t.date >= ms && t.date <= monthEnd(ms));
    const nowCat = sumBy(outIn(cur), t => t.cat);
    const prevCat = prev.map(ms => sumBy(outIn(ms), t => t.cat));
    const cats = Object.keys(Object.assign({}, nowCat, ...prevCat)).map(cat => {
      const avg = prev.length ? round2(prevCat.reduce((a, o) => a + (o[cat] || 0), 0) / prev.length) : 0;
      return { cat, now: nowCat[cat] || 0, avg, diff: round2((nowCat[cat] || 0) - avg) };
    }).filter(x => x.now || x.avg).sort((a, b) => b.now - a.now || b.avg - a.avg);
    const pay = {}; outIn(cur).forEach(t => { const k = payeeKey(t) || (t.payee || t.purpose || '').toLowerCase().slice(0, 20); if (!k) return; const p = pay[k] || (pay[k] = { name: t.payee || t.purpose, sum: 0, n: 0 }); p.sum = round2(p.sum - t.amount); p.n++; });
    const top = Object.values(pay).sort((a, b) => b.sum - a.sum).slice(0, 5);
    // Frei verfügbar pro Monat = geplante Einnahmen (sonst Ø der letzten vollen Monate) − Fixkosten/Abos − Raten
    const planned = (state.incomes || []).filter(i => !i.end || i.end >= c.now).reduce((a, i) => a + (+i.amount || 0) / (+i.interval || 1), 0);
    const full = c.months.slice(-4, -1);
    const avgIn = full.length ? full.reduce((a, m) => a + m.inc, 0) / full.length : 0;
    const income = round2(planned || avgIn);
    const rates = round2(c.debts.filter(d => d.rest > 0).reduce((a, d) => a + Math.min(+d.rate || 0, d.rest), 0));
    const free = round2(income - c.forecast.monthlyFixed - rates);
    const avgOut = prev.length ? round2(prev.reduce((a, ms) => a + outIn(ms).reduce((x, t) => x - t.amount, 0), 0) / prev.length) : 0;
    const curOut = round2(outIn(cur).reduce((x, t) => x - t.amount, 0));
    // Hochrechnung bis Monatsende (erst ab dem 5. Tag)
    const day = +c.now.slice(8, 10), dim = +monthEnd(c.now).slice(8, 10);
    const projected = day >= 5 ? round2(curOut / day * dim) : null;
    // Fairer Vergleich: bis heute vs. die Vormonate bis zum gleichen Tag (Miete am 1. verzerrt sonst die Hochrechnung)
    const toDay = ms => { const e = iso(+ms.slice(0, 4), +ms.slice(5, 7), Math.min(day, +monthEnd(ms).slice(8, 10))); return outIn(ms).filter(t => t.date <= e).reduce((x, t) => x - t.amount, 0); };
    const avgToDay = prev.length ? round2(prev.reduce((a, ms) => a + toDay(ms), 0) / prev.length) : 0;
    const curCount = outIn(cur).length;
    return { months, cats, top, free: { income, incomeSource: planned ? 'geplant' : 'Durchschnitt', fixed: c.forecast.monthlyFixed, rates, free }, avgOut, curOut, projected, avgToDay, curCount, day, prevMonths: prev.length };
  }

  // ---------- Kaufcheck ----------
  function buyCheck(c, price) {
    price = +price || 0;
    if (price <= 0) return null;
    const after = c.rest - price;
    const dailyAfter = Math.max(0, after) / c.daysLeft;
    // Ohne eingetragene Fixkosten ist der Rest zu hoch: „Nein“ stimmt trotzdem, ein „Ja“ wäre geraten → „offen“ (v0.39.1)
    const noFix = c.nFix === 0;
    if (after < 0) return { verdict: 'nein', after, dailyAfter, noFix, missing: -after };
    if (after < c.buffer || price > c.daily * 3) return { verdict: 'knapp', after, dailyAfter, noFix };
    return { verdict: noFix ? 'offen' : 'ja', after, dailyAfter, noFix };
  }

  // ---------- CSV-Import ----------
  function splitLine(line, sep) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === sep) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim());
  }
  const norm = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z]/g, '');
  const COLS = {
    date: ['buchungstag', 'buchung', 'buchungsdatum', 'datum', 'wertstellung', 'valutadatum', 'valuta', 'date', 'bookingdate', 'completeddate', 'transactiondate', 'starteddate', 'valuedate'],
    amount: ['betrag', 'betrageur', 'umsatz', 'betraginEUR', 'amount'],
    payee: ['beguenstigterzahlungspflichtiger', 'auftraggeberempfaenger', 'empfaenger', 'zahlungsempfaenger', 'namezahlungsbeteiligter', 'auftraggeber', 'name', 'gegenpartei', 'payee', 'partnername', 'counterparty', 'merchant', 'description'],
    purpose: ['verwendungszweck', 'buchungstext', 'beschreibung', 'umsatztext', 'purpose', 'vorgangverwendungszweck', 'paymentreference', 'reference'],
  };
  // Zusatzspalten (zählen nicht für die Kopfzeilen-Erkennung): Soll/Haben-Kennzeichen (Volksbank u. a.: Betrag ohne Vorzeichen),
  // Status (Revolut: abgelehnte/zurückgebuchte Zahlungen nicht übernehmen), Zahlungspflichtige*r (DKB: Absender bei Geldeingang)
  const XCOLS = { dc: ['sollhaben', 'sh', 'debitcredit', 'creditdebitindicator'], state: ['state', 'status'], payer: ['zahlungspflichtiger', 'zahlungspflichtigerin'] };
  function detect(header) {
    const n = header.map(norm);
    let score = 0;
    const pick = keys => {
      for (const k of keys) { const i = n.indexOf(norm(k)); if (i >= 0) { score += 2; return i; } }
      for (const k of keys) { if (norm(k).length < 6) continue; const i = n.findIndex(h => h.startsWith(norm(k)) && h.length < norm(k).length + 12); if (i >= 0) { score += 1; return i; } }
      return -1;
    };
    const map = { date: pick(COLS.date), amount: pick(COLS.amount), payee: pick(COLS.payee), purpose: pick(COLS.purpose) };
    if (map.purpose === map.payee) map.purpose = -1;
    Object.keys(XCOLS).forEach(k => { map[k] = n.findIndex(h => XCOLS[k].includes(h)); });
    if (map.payer === map.payee) map.payer = -1;
    map.score = header.filter(h => h).length >= 3 ? score : 0;
    return map;
  }
  function parseDate(s) {
    s = (s || '').trim();
    let m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return iso(y, +m[2], +m[1]); }
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return iso(+m[1], +m[2], +m[3]);
    return '';
  }
  function parseAmount(s) {
    s = (s || '').replace(/[€\s]|EUR/g, '');
    if (!s) return NaN;
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 1.200 = tausendzweihundert
    else s = s.replace(/,/g, '');
    return +s;
  }
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
    const sep = (lines.slice(0, 30).join('\n').match(/;/g) || []).length >= (lines.slice(0, 30).join('\n').match(/,/g) || []).length / 2 ? ';' : ',';
    const rows = lines.map(l => splitLine(l, sep));
    let hi = 0, best = 0;
    rows.slice(0, 60).forEach((r, i) => { const m = detect(r); if (m.date >= 0 && m.amount >= 0 && m.score > best) { best = m.score; hi = i; } });
    const header = rows[hi] || [];
    const width = Math.max(...rows.slice(hi).map(r => r.length));
    return { header, rows: rows.slice(hi + 1).filter(r => r.length >= Math.min(3, width)), map: detect(header) };
  }
  function toTx(parsed, map) {
    const ok = [], bad = [];
    parsed.rows.forEach(r => {
      const date = parseDate(r[map.date]); let amount = parseAmount(r[map.amount]);
      if (!date || !Number.isFinite(amount)) { bad.push(r); return; }
      if (map.state >= 0 && /declined|reverted|failed|abgelehnt|storniert|abgebrochen/i.test(r[map.state] || '')) { bad.push(r); return; }
      const dc = map.dc >= 0 ? String(r[map.dc] || '').trim().toLowerCase() : '';
      if (/^(s|soll|d|debit|dbit)$/.test(dc)) amount = -Math.abs(amount); else if (/^(h|haben|c|credit|crdt)$/.test(dc)) amount = Math.abs(amount);
      let payee = map.payee >= 0 ? r[map.payee] || '' : '', purpose = map.purpose >= 0 ? r[map.purpose] || '' : '';
      if (amount > 0 && map.payer >= 0 && r[map.payer]) payee = r[map.payer];
      // comdirect u. a.: Empfänger steht im Buchungstext („Auftraggeber: X Buchungstext: Y“)
      const m = !payee && purpose.match(/^\s*(?:auftraggeber|empf(?:ä|ae)nger|zahlungspflichtiger|zahlungsempf(?:ä|ae)nger)\s*:\s*(.+?)\s+buchungstext\s*:\s*(.*)$/i);
      if (m) { payee = m[1].trim(); purpose = m[2].trim(); }
      ok.push({ date, amount: round2(amount), payee, purpose });
    });
    return { ok, bad };
  }
  const dupKey = t => `${t.date}|${round2(+t.amount)}|${(t.payee || '').trim().toLowerCase()}`;

  // ---------- Gerätesync: zwei Stände zusammenführen ----------
  // Nur diese Felder bleiben auf dem Gerät (nicht hochladen):
  const LOCAL_ONLY = ['sync', 'syncStatus', 'welcome', 'cloudVer', 'cloudDirty', 'cloudAt', 'cloudErr', 'demo'];

  // Explicitly shared Home Assistant setup. Credentials, session and write permissions are never part of this record.
  function normalizeSmartHomeSetup(v){
    if(!v || typeof v!=='object' || v.v!==1 || !Number.isSafeInteger(v.mt) || v.mt<1 || typeof v.enabled!=='boolean')return null;
    if(!v.enabled)return {v:1,mt:v.mt,enabled:false};
    if(typeof v.url!=='string'||v.url.length>250||!/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?\/?$/i.test(v.url))return null;
    let u;try{u=new URL(v.url)}catch(e){return null}
    if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)return null;
    const h=u.hostname,ip=/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|100\.(?:6[4-9]|[789]\d|1[01]\d|12[0-7])\.)\d+(?:\.\d+){1,2}$/.test(h);
    if(!ip&&!/^[a-z0-9][a-z0-9.-]*\.(?:local|home\.arpa|ts\.net)$/.test(h))return null;
    if(!Array.isArray(v.entities)||v.entities.length>20||v.entities.some(x=>typeof x!=='string'||!/^(light|fan|switch)\.[a-z0-9_]{1,100}$/.test(x)))return null;
    const entities=[...new Set(v.entities)],todo=v.todo||'';
    if(typeof todo!=='string'||(todo&&!/^todo\.[a-z0-9_]{1,100}$/.test(todo))||(!entities.length&&!todo))return null;
    const aliases={};
    for(const id of entities.filter(x=>x.startsWith('light.'))){
      const a=v.aliases?.[id];if(typeof a==='string'&&a.trim()&&a.trim().length<=40&&!/[\p{Cc}\p{Cf}<>]/u.test(a))aliases[id]=a.trim();
    }
    return {v:1,mt:v.mt,enabled:true,url:u.origin,entities,todo,aliases};
  }
  function sharedPart(state) {
    const out = {};
    Object.keys(state).forEach(k => { if (!LOCAL_ONLY.includes(k) && k!=='smartHomeSetup') out[k] = state[k]; });
    const sh=normalizeSmartHomeSetup(state.smartHomeSetup);if(sh)out.smartHomeSetup=sh;
    return out;
  }
  const LISTS = ['tx', 'recurring', 'incomes', 'debts', 'wishlist', 'corrections', 'goals', 'vertragNein'];
  // local/remote = geteilte Teile. Ergebnis = zusammengeführter geteilter Stand.
  function mergeState(local, remote) {
    if (!remote) return local;
    if (!local) return remote;
    if ((remote.resetAt || 0) > (local.resetAt || 0)) return remote;
    if ((local.resetAt || 0) > (remote.resetAt || 0)) return local;
    const newer = (local.mt || 0) > (remote.mt || 0) ? local : remote;
    const out = { ...newer };
    const deleted = { ...(remote.deleted || {}), ...(local.deleted || {}) };
    const cutoff = Date.now() - 120 * 864e5;
    Object.keys(deleted).forEach(k => { if (deleted[k] < cutoff) delete deleted[k]; });
    out.deleted = deleted;
    const key = x => (x && x.id) || JSON.stringify(x);
    LISTS.forEach(name => {
      const a = remote[name] || [], b = local[name] || [];
      if (!a.length && !b.length && !(name in newer)) return;
      const map = new Map();
      a.forEach(x => map.set(key(x), x));
      b.forEach(x => { const k = key(x); const r = map.get(k); if (!r || (x.mt || 0) > (r.mt || 0)) map.set(k, x); });
      let arr = [...map.values()].filter(x => !(x && x.id && deleted[x.id]));
      if (name === 'tx') {
        // Bankumsätze nur einmal (beide Geräte können sie geholt haben)
        const seen = new Set();
        arr = arr.filter(t => { if (!t.bankId) return true; if (seen.has(t.bankId)) return false; seen.add(t.bankId); return true; });
        arr.sort((x, y) => (x.date || '').localeCompare(y.date || ''));
      }
      out[name] = arr;
    });
    // Regeln: Die Reihenfolge zählt, deshalb gilt die Liste des neueren Stands. Aus „Einsortieren“ (mit id) kommt dazu, was nur im älteren steht.
    const rules = newer.rules || [], da = new Set(rules.map(r => r.id).filter(Boolean)), alt = newer === local ? remote : local;
    out.rules = [...rules, ...(alt.rules || []).filter(r => r.id && !da.has(r.id))].filter(r => !(r.id && deleted[r.id]));
    const ls=normalizeSmartHomeSetup(local.smartHomeSetup),rs=normalizeSmartHomeSetup(remote.smartHomeSetup);
    if(ls||rs)out.smartHomeSetup=!ls?rs:!rs?ls:ls.mt>rs.mt?ls:rs.mt>ls.mt?rs:!ls.enabled?ls:!rs.enabled?rs:rs;else delete out.smartHomeSetup;
    out.mt = Math.max(local.mt || 0, remote.mt || 0);
    return out;
  }

  // ---------- Spracheingabe: "12 Euro Mittagessen", "Gehalt 2000 Euro", "4,50 bei Rewe" ----------
  const NUMW = { null: 0, ein: 1, eins: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, fünfzehn: 15, zwanzig: 20, dreißig: 30, vierzig: 40, fünfzig: 50, hundert: 100, tausend: 1000 };
  const INCOME_WORDS = /(^|\s)(gehalt|lohn|einnahmen?|bekommen|erhalten|zurück(?:bekommen)?|erstattung|gutschrift|kindergeld|bonus|prämie|rente|zinsen|trinkgeld)(?=\s)/i;
  const EXPENSE_WORDS = /(^|\s)(ausgegeben|bezahlt|gezahlt|gekauft|ausgabe)(?=\s)/i;
  function parseSpoken(text) {
    let t = ' ' + String(text || '').toLowerCase().replace(/€/g, ' euro ').replace(/\s+/g, ' ') + ' ';
    Object.keys(NUMW).sort((a, b) => b.length - a.length).forEach(w => { t = t.replace(new RegExp(`(^|\\s)${w}(?=\\s)`, 'g'), `$1${NUMW[w]}`); });
    let amount = null, m;
    // "12 euro 50" / "12,50" / "12.50" / "12 euro und 50 cent"
    if ((m = t.match(/(\d+(?:[.,]\d{3})*)\s*euro\s*(?:und\s*)?(\d{1,2})(?:\s*cent)?(?=\s)/))) amount = parseFloat(m[1].replace(/[.,](?=\d{3}\b)/g, '')) + parseInt(m[2], 10) / 100;
    else if ((m = t.match(/(\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?)/))) { let n = m[1]; if (/[.,]\d{1,2}$/.test(n)) n = n.replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'); else n = n.replace(/[.,]/g, ''); amount = parseFloat(n); }
    const income = INCOME_WORDS.test(t);
    const explicit = income ? 1 : EXPENSE_WORDS.test(t) ? -1 : 0;
    let rest = t.replace(m ? m[0] : '', ' ').replace(/\b(euro|cent|und|für|bei|im|in|beim|vom|von|ausgegeben|bezahlt|gezahlt|gekauft|habe|hab|ich|heute|einnahme|einnahmen|ausgabe)\b/g, ' ').replace(/[.,!?]/g, ' ').replace(/\s+/g, ' ').trim();
    const payee = rest.split(' ').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
    return { amount: amount && Number.isFinite(amount) ? round2(amount) : null, sign: income ? 1 : -1, explicit, payee };
  }

  // ---------- Ende-zu-Ende-Verschlüsselung für den Gerätesync ----------
  // AES-256-GCM, Schlüssel per PBKDF2-SHA-256 (600.000 Runden) aus dem Sync-Passwort und einem zufälligen Salz.
  // Der Server speichert nur {enc:'cp1', s, iv, ct} und kann den Inhalt ohne Passwort nicht lesen.
  const CRYPTO_V = 'cp1', KDF_ROUNDS = 600000;
  const keyCache = new Map();
  const b64 = u8 => { let s = ''; u8.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function deriveKey(pass, salt) {
    const id = pass.length + ':' + b64(salt);
    if (keyCache.has(id) && keyCache.get(id).pass === pass) return keyCache.get(id).key;
    const c = globalThis.crypto.subtle;
    const base = await c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
    const key = await c.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: KDF_ROUNDS }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    keyCache.set(id, { pass, key });
    return key;
  }
  let sealSalt = null;
  const isSealed = d => !!(d && d.enc === CRYPTO_V && d.ct);
  async function seal(obj, pass) {
    if (!pass) throw new Error('Kein Sync-Passwort');
    sealSalt = sealSalt || globalThis.crypto.getRandomValues(new Uint8Array(16)); // pro Gerät und Sitzung, Schlüssel wird so nur einmal berechnet
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(pass, sealSalt);
    const ct = await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { enc: CRYPTO_V, s: b64(sealSalt), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
  }
  // Stufe 2b: Anmelde-Code für den Server. Wird getrennt vom Schlüssel aus dem Sync-Passwort abgeleitet (eigenes festes Salz,
  // PBKDF2-SHA-256, 600.000 Runden). Der Server bekommt nur diesen Code, nie das Passwort. Aus dem Code lässt sich der
  // Schlüssel zum Entschlüsseln nicht berechnen (anderes Salz, Einwegfunktion).
  const authCache = new Map();
  async function authCode(pass) {
    if (!pass) throw new Error('Kein Sync-Passwort');
    if (authCache.has(pass)) return authCache.get(pass);
    const c = globalThis.crypto.subtle;
    const base = await c.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await c.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode('centpilot-auth-v1'), iterations: KDF_ROUNDS }, base, 256);
    const code = b64(new Uint8Array(bits)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    authCache.set(pass, code);
    return code;
  }
  async function unseal(data, pass) {
    if (!isSealed(data)) return data; // ältere, unverschlüsselte Stände weiter lesen
    const key = await deriveKey(pass, unb64(data.s));
    try {
      const pt = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(data.iv) }, key, unb64(data.ct));
      return JSON.parse(new TextDecoder().decode(pt));
    } catch (e) { throw new Error('Daten lassen sich nicht entschlüsseln. Stimmt das Sync-Passwort?'); }
  }

  // ---------- Proaktive Hinweise (Pilot meldet sich von selbst) ----------
  // Nur aus vorhandenen Daten: Umsätze, Töpfe, Sparziele, Ausblick. Keine erfundenen Werte.
  // art: 'Prognose' (Hochrechnung, kann sich ändern) oder 'Auffällig' (Berechnung aus deinen Umsätzen).
  // seen: Set mit IDs, die du schon als „gesehen“ markiert hast (je Gerät).
  function insights(state, c, seen) {
    c = c || compute(state); seen = seen || new Set();
    const out = [], now = c.now, [ny, nm, nd] = parts(now), dim = daysInMonth(ny, nm);
    const eur = x => Math.round(x).toLocaleString('de-DE') + ' €';
    const dS = d => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
    const add = h => { if (!seen.has(h.id)) out.push(h); };
    const M = c.M || {};
    // 1) Tempo: use the same conservative salary horizon as today's budget.
    // Preserve the monthly forecast when no reliable salary pattern is available.
    const elapsed = c.payday ? c.budgetElapsed + 1 : nd;
    const spent = c.payday ? c.budgetVariable : M.variable;
    const horizon = c.payday ? elapsed + Math.max(0,c.daysLeft-1) : dim;
    if (elapsed >= 5 && elapsed < horizon && c.rest >= 0 && spent > 0) {
      const free = Math.max(0, c.rest) + spent, proj = spent / elapsed * horizon, over = proj - free;
      const label = c.payday ? 'Gehaltsbudget' : 'Monatsbudget';
      if (over >= Math.max(20, 0.05 * free)) add({ id: 'tempo:' + (c.payday ? c.payday.last : c.cur), lvl: 'warn', art: 'Prognose', t: `${label}: bei diesem Tempo fehlen ca. ${eur(over)}`,
        s: `Bisher ${eur(spent)} in ${elapsed} Tagen ausgegeben. Hochgerechnet ${eur(proj)}, frei sind ${eur(free)}. Ab heute ${eur(c.daily)} pro Tag passt.`, href: '#heute' });
    }
    // 2) Töpfe: wird ein Limit voraussichtlich gerissen? (ab dem 7. Tag, nur noch nicht überzogene)
    if (nd >= 7 && nd < dim) (c.pots || []).forEach(p => {
      if (p.share >= 1 || !(p.spent > 0)) return;
      const proj = p.spent / nd * dim, over = proj - p.limit;
      if (over >= Math.max(10, 0.1 * p.limit)) add({ id: 'topf:' + c.cur + ':' + p.name, lvl: 'warn', art: 'Prognose', t: `Topf ${p.name}: wird voraussichtlich um ${eur(over)} überschritten`,
        s: `${eur(p.spent)} von ${eur(p.limit)} nach ${nd} Tagen. Noch ${eur(p.limit - p.spent)} übrig.`, href: '#umsaetze' });
    });
    // 3) Ungewöhnliche Ausgabe: letzte 14 Tage, deutlich mehr als sonst beim Händler bzw. in der Kategorie (letzte 180 Tage)
    const med = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    const from = addDays(now, -14), hist = addDays(now, -180);
    const exp = (c.tx || []).filter(t => !t.transfer && !t.ref && t.amount < 0 && t.date <= now && t.date >= hist);
    const odd = [];
    exp.filter(t => t.date >= from && -t.amount >= 50).forEach(t => {
      const amt = -t.amount, k = payeeKey(t), before = exp.filter(x => x !== t && x.date < t.date);
      const same = k ? before.filter(x => payeeKey(x) === k).map(x => -x.amount) : [];
      if (same.length >= 3) { const m = med(same); if (amt > 2.5 * m && amt - m >= 30) odd.push({ t, why: `sonst bei ${t.payee || 'diesem Händler'} ca. ${eur(m)}` }); return; }
      if (t.cat && t.cat !== 'Unkategorisiert') {
        const cat = before.filter(x => x.cat === t.cat).map(x => -x.amount);
        if (cat.length >= 5) { const m = med(cat); if (amt > 3 * m && amt >= 100) odd.push({ t, why: `sonst in ${t.cat} ca. ${eur(m)} pro Einkauf` }); }
      }
    });
    odd.sort((a, b) => a.t.date < b.t.date ? 1 : -1).slice(0, 3).forEach(({ t, why }) => add({ id: 'ug:' + (t.id || dupKey(t)), lvl: 'warn', art: 'Auffällig',
      t: `Ungewöhnliche Ausgabe: ${t.payee || t.cat || 'Umsatz'} ${eur(-t.amount)}`, s: `Am ${dS(t.date)}, ${why}. Stimmt das so?`, href: '#umsaetze', ack: true }));
    // 4) Engpass in den nächsten 30 Tagen (aus dem Ausblick)
    const f = c.forecast;
    if (f && f.low && f.low.date > now && f.low.bal < c.buffer) add({ id: 'eng:' + f.low.date, lvl: f.low.bal < 0 ? 'bad' : 'warn', art: 'Prognose',
      t: f.low.bal < 0 ? `Engpass: am ${dS(f.low.date)} voraussichtlich ${eur(f.low.bal)}` : `Es wird knapp: am ${dS(f.low.date)} nur ca. ${eur(f.low.bal)}`,
      s: `Aus Ausblick: geplante Abbuchungen, Einnahmen und ${eur(f.perDay)} Alltag pro Tag.`, href: '#ausblick' });
    // 5) Sparziele: reicht das, was zuletzt übrig blieb? (Schnitt der letzten bis zu 3 abgeschlossenen Monate)
    const done = (c.months || []).slice(0, -1).slice(-3);
    if (done.length) {
      const avg = done.reduce((a, m) => a + m.inc - m.exp, 0) / done.length;
      (state.goals || []).forEach(g => {
        const left = Math.max(0, (+g.target || 0) - (+g.saved || 0));
        if (!g.name || !(left > 0) || !g.due) return;
        if (g.due < now) { add({ id: 'ziel:' + g.name + ':' + g.due, lvl: 'warn', art: 'Auffällig', t: `Sparziel ${g.name}: Termin vorbei`, s: `Noch ${eur(left)} offen. Neuen Termin oder Betrag festlegen?`, href: '#mehr/goals' }); return; }
        const months = Math.max(1, (+g.due.slice(0, 4) - ny) * 12 + (+g.due.slice(5, 7) - nm)), per = left / months;
        if (avg < per) add({ id: 'ziel:' + g.name + ':' + c.cur, lvl: 'warn', art: 'Prognose', t: `Sparziel ${g.name}: in Gefahr`,
          s: `Nötig ca. ${eur(per)} pro Monat bis ${dS(g.due)}${g.due.slice(0, 4)}. Zuletzt blieben im Schnitt ${eur(avg)} übrig.`, href: '#mehr/goals' });
      });
    }
    return out;
  }

  // ---- Finanz-Planer (Dev): Tilgungsplan Schneeball/Lawine, Sparziele verteilen. Rechnet nur, ändert keine Daten. ----
  // schneeball = kleinste Restschuld zuerst (schnelle Erfolge), lawine = höchster Zins zuerst (optional d.zins in % p. a.).
  // Frei werdende Raten wandern auf die nächste Schuld. Vergleich: ohne Änderung (jede Schuld nur mit ihrer Rate).
  function debtPlan(debts, extra, method, maxMonths) {
    extra = Math.max(0, +extra || 0); method = method === 'lawine' ? 'lawine' : 'schneeball'; maxMonths = maxMonths || 600;
    const items = (debts || []).map((d, i) => ({ name: d.name || 'Schuld ' + (i + 1), rest: +(d.rest ?? d.principal) || 0, rate: +d.rate || 0, zins: +d.zins || 0 })).filter(d => d.rest > 0.005);
    if (!items.length) return { months: 0, base: 0, order: [], interest: 0, baseInterest: 0, done: {} };
    const sim = (ex, roll) => {
      const rest = {}; items.forEach(d => { rest[d.name] = d.rest; });
      const budget = items.reduce((a, d) => a + d.rate, 0) + ex, done = {};
      let m = 0, interest = 0;
      while (items.some(d => rest[d.name] > 0.005)) {
        if (m >= maxMonths) return { months: null, interest, done };
        items.forEach(d => { if (rest[d.name] > 0) { const z = rest[d.name] * d.zins / 1200; rest[d.name] += z; interest += z; } });
        let left = budget;
        items.forEach(d => { const r = rest[d.name]; if (r <= 0) return; const p = Math.min(d.rate, r); rest[d.name] -= p; left -= p; });
        if (roll && left > 0) {
          const order = items.filter(d => rest[d.name] > 0.005).sort(method === 'schneeball' ? (a, b) => rest[a.name] - rest[b.name] : (a, b) => (b.zins - a.zins) || (rest[a.name] - rest[b.name]));
          for (const d of order) { const p = Math.min(left, rest[d.name]); rest[d.name] -= p; left -= p; if (left <= 0) break; }
        }
        m++;
        items.forEach(d => { if (!(d.name in done) && rest[d.name] <= 0.005) done[d.name] = m; });
      }
      return { months: m, interest, done };
    };
    const b = sim(0, false), p = sim(extra, true);
    return { months: p.months, base: b.months, interest: round2(p.interest), baseInterest: round2(b.interest), done: p.done,
      order: Object.keys(p.done).sort((x, y) => p.done[x] - p.done[y]), method, extra };
  }
  // Monatsbetrag auf Sparziele verteilen: Ziele mit Termin zuerst (nötiger Betrag pro Monat, frühester Termin vorn), Rest gleichmäßig auf Ziele ohne Termin.
  function goalPlan(goals, monthly, now) {
    monthly = Math.max(0, +monthly || 0);
    const open = (goals || []).map(g => ({ name: g.name, left: Math.max(0, (+g.target || 0) - (+g.saved || 0)), due: g.due || '' })).filter(g => g.left > 0.005);
    const months = d => Math.max(1, (+d.slice(0, 4) - +now.slice(0, 4)) * 12 + (+d.slice(5, 7) - +now.slice(5, 7)));
    let left = monthly; const out = open.map(g => ({ ...g, need: g.due ? round2(g.left / months(g.due)) : 0, give: 0 }));
    out.filter(g => g.due).sort((a, b) => a.due < b.due ? -1 : 1).forEach(g => { const x = Math.min(left, g.need); g.give = round2(x); left -= x; });
    const openRest = out.filter(g => g.left - g.give > 0.005), noDue = openRest.filter(g => !g.due);
    const free = noDue.length ? noDue : openRest; // Rest zuerst an Ziele ohne Termin (die sonst leer ausgehen)
    if (left > 0.005 && free.length) { const per = left / free.length; free.forEach(g => { const x = Math.min(per, g.left - g.give); g.give = round2(g.give + x); left -= x; }); }
    out.forEach(g => { g.ok = !g.due || g.give >= g.need - 0.005; g.months = g.give > 0 ? Math.ceil(g.left / g.give) : null; });
    const need = round2(out.reduce((a, g) => a + g.need, 0));
    return { goals: out, rest: round2(Math.max(0, left)), need, enough: monthly >= need - 0.005 };
  }
  // Pure, local prioritization: navigation suggestions, never automatic actions.
  function tagesKompass(state,{now,time,events=[],tasks=[],forecast=[],radar={}}={}) {
    if(!radarDate(now))return [];
    const hh=x=>typeof x==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x);
    const mins=x=>+x.slice(0,2)*60 + +x.slice(3,5);
    const clock=hh(time)?mins(time):-1,rows=[],seen=new Set(),titles=new Set();
    function add(row){if(!row.title||!row.key||seen.has(row.key))return;seen.add(row.key);rows.push(row);}
    for(const e of events){
      if(!e||!e.t||!e.key||e.q==='a')continue;
      const from=hh(e.von)?mins(e.von):-1,to=hh(e.bis)?mins(e.bis):-1,sig=radarName(e.t)+'|'+from+'|'+to;
      if(titles.has(sig))continue; titles.add(sig);
      if(from<0&&!e.von)add({key:e.key,kind:'plan',rank:50,title:e.t,reason:'Ganztägiger Termin',href:'#planen',heading:'Heute im Kalender'});
      else if(clock>=0&&from>=0&&to>from&&from<=clock&&clock<to)add({key:e.key,kind:'plan',rank:0,title:e.t,reason:'Läuft gerade · bis '+e.bis,href:'#planen',heading:'Läuft gerade',order:from});
      else if(clock>=0&&from>=clock&&from-clock<=180){
        const d=from-clock, until=d===0?'Jetzt':d<60?'In '+d+' Min':'In '+Math.floor(d/60)+' Std'+(d%60?' '+d%60+' Min':'');
        add({key:e.key,kind:'plan',rank:10,title:e.t,reason:until+' · '+e.von,href:'#planen',heading:'Als Nächstes',order:from});
      }
    }
    for(const t of tasks){
      if(!t||t.done||!t.title||!t.id||!radarDate(t.due)||t.due>now)continue;
      const overdue=t.due<now;
      add({key:'task:'+t.id,kind:'task',rank:overdue?20:40,title:t.title,reason:overdue?'Überfällige Aufgabe':(hh(t.time)?'Heute fällig · '+t.time:'Heute fällig'),href:'#planen/aufgaben',heading:'Dein nächster Schritt',date:t.due,order:hh(t.time)?mins(t.time):1440});
    }
    // Forecast excludes already matched payments. No overdue projections, no claim of unpaid debt.
    const dated=(state.tx||[]).filter(t=>radarDate(t.date)&&t.date<=now&&Number.isFinite(+t.amount));
    const last=dated.map(t=>t.date).sort().at(-1)||'';
    for(const f of forecast){
      if(!f||f.date!==now||f.late||!Number.isFinite(f.amount)||f.amount>=0||!f.name)continue;
      const owners=radarOwners(state,f.name);
      if(owners.length!==1||owners[0].active===false)continue;
      const owner=owners[0];
      if(!(state.recurring||[]).includes(owner)&&!(state.debts||[]).includes(owner))continue;
      if(owner.cancelled&&(!radarDate(owner.cancelled)||owner.cancelled<now))continue;
      const first=owner.first||owner.firstRate;
      if(!radarDate(first)||first>now||!owner.id)continue;
      if(dated.some(t=>t.amount<0&&t.date>=addDays(now,-7)&&(radarName(t.ownRef||t.ref||'')===radarName(f.name)||radarName(t.payee||'')===radarName(f.name))&&Math.abs(+t.amount-f.amount)<0.005))continue;
      add({key:'pay:'+owner.id,kind:'money',rank:30,title:f.name,reason:'Heute geplant · '+(last===now?'Abbuchung prüfen':'Umsatzstand prüfen'),amount:-f.amount,href:'#ausblick',heading:'Geplante Zahlung'});
    }
    if(last&&dayNum(now)-dayNum(last)<=30){
      for(const a of radar.alerts||[]){
        if(!a||!['nachEnde','doppelt'].includes(a.kind)||!a.name)continue;
        if(rows.some(r=>r.kind==='money'&&radarName(r.title)===radarName(a.name)))continue;
        add({key:'radar:'+a.id+':'+a.kind,kind:'radar',rank:45,title:a.name,reason:a.kind==='nachEnde'?'Abbuchung nach erfasstem Vertragsende prüfen':'Mögliche Doppelzahlung prüfen',href:'#mehr/recurring',heading:'Finanzradar'});
      }
    }
    return rows.sort((a,b)=>a.rank-b.rank||(a.date||'').localeCompare(b.date||'')||(a.order??0)-(b.order??0)||a.key.localeCompare(b.key)).slice(0,3);
  }
  return { salaryForecast, tagesKompass, finanzRadar, radarBlocked, normalizeSmartHomeSetup, contractAlerts, stats, debtPlan, goalPlan, insights, kiCandidates, kiToSuggestion, detectRecurring, acceptDetection, undoDetection, applyDetections, vertragsWissen, ablehnen, abgelehnt, neinAbgleichen, payeeKey, ohneKategorie, offenGruende, offenSeit, kiGruppen, kiVorschlaege, gruppenWort, gruppeEinsortieren, gruppeZurueck, IV_TXT, seal, unseal, authCode, isSealed, INCOME_TYPES, incomeCatFor, parseSpoken, sharedPart, mergeState, LOCAL_ONLY, iso, addDays, addMonths, monthStart, monthEnd, dayNum, localToday, uid, emptyState, demoState, classify, compute, bankBasis, buyCheck, parseCSV, toTx, detect, parseDate, parseAmount, dupKey, today, round2 };
})();
// ---------- Pilot: lokaler Assistent (ohne Sprachmodell, ohne Server, ohne Internet) ----------
// Versteht Fragen über Muster (Absichten) + unscharfe Suche und rechnet die Antwort aus den Daten der App.
// Liest Umsätze nur zum Rechnen im Speicher des Geräts; speichert und verschickt nichts.
MP.pilot = (() => {
  const UM = { 'ä': 'ae', 'ö': 'oe', 'ü': 'ue', 'ß': 'ss' };
  const fold = s => String(s == null ? '' : s).toLowerCase().replace(/[äöüß]/g, c => UM[c]);
  const words = s => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
  const r2 = MP.round2;
  const E2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  const E0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const fm = x => E2.format(r2(x || 0)), fm0 = x => E0.format(Math.round(x || 0));
  const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const MON = MONTHS.map(fold);
  const MON_SHORT = { jan: 0, feb: 1, mrz: 2, apr: 3, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, okt: 9, nov: 10, dez: 11 };
  const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const dayOfWeek = s => new Date(s + 'T12:00:00Z').getUTCDay();
  const dS = s => s ? `${WD[dayOfWeek(s)]} ${s.slice(8)}.${s.slice(5, 7)}.` : '';
  const when = (d, now) => { const n = MP.dayNum(d) - MP.dayNum(now); return n === 0 ? 'heute' : n === 1 ? 'morgen' : n < 0 ? `seit ${dS(d)}` : `am ${dS(d)} (in ${n} Tagen)`; };
  const mLabel = m => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
  const EVERY = { 1: 'monatlich', 3: 'vierteljährlich', 6: 'halbjährlich', 12: 'jährlich' };

  // ---- unscharfer Vergleich (ein Tippfehler erlaubt) ----
  function near1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return d + (a.length - i) + (b.length - j) <= 1;
  }
  // Wort aus der Frage (tok) passt zu einem Stichwort (stem): Anfang gleich oder ein Tippfehler (ab 5 Buchstaben)
  function wordHit(tok, stem) {
    if (tok.startsWith(stem)) return true;
    if (stem.length < 5 || tok.length < 4) return false;
    const L = stem.length;
    return near1(tok, stem) || near1(tok.slice(0, L), stem) || near1(tok.slice(0, L + 1), stem) || near1(tok.slice(0, L - 1), stem);
  }
  function mkQ(q) {
    const t = words(q);
    return { raw: String(q || ''), f: fold(q), t, str: ' ' + t.join(' ') + ' ' };
  }
  // Enthält die Frage eines der Stichwörter? Mehrwort-Einträge als Wortfolge, sonst Wort für Wort (tippfehlertolerant)
  const has = (Q, list) => list.some(k => { const f = fold(k).trim(); return f.includes(' ') ? Q.str.includes(' ' + f + ' ') || Q.str.includes(' ' + f) : Q.t.some(x => wordHit(x, f)); });
  const hasExact = (Q, list) => list.some(k => Q.t.includes(fold(k)));

  const STOP = new Set(words('wann wie was wer wo wofür warum welche welcher welches welchen ist sind war waren wird werden hab habe hast hat haben hatte ich mein meine meinen meinem meiner meines mir mich du dein deine der die das den dem des ein eine einen einem einer und oder für fuer von vom zu zum zur im in am an auf mit bei noch schon nicht kein keine es er sie wir ihr man so da denn doch mal bitte gibt gib kommt kommen muss soll kann könnte darf viel viele wieviel wieviele kostet zahle zahlen als aus über ueber unter bis seit nach vor sich sag sage zeig zeige mehr weniger insgesamt gesamt alles alle geld euro eur insg ca etwa gerade jetzt'));
  const TIMEW = new Set(words('heute gestern morgen woche wochen monat monats monate jahr jahres diese dieser diesen diesem dieses letzte letzten letzter letztes vorige vorigen vergangene vergangenen nächste nächsten kommende kommenden tage tagen tag bisher aktuell aktuellen vormonat vorjahr').concat(MON, Object.keys(MON_SHORT)));
  const SPENDW = ['ausgegeben', 'ausgaben', 'verbraucht', 'bezahlt', 'gezahlt', 'gekostet', 'verballert', 'verprasst', 'gelassen', 'geblecht', 'gekauft', 'shoppen'];
  const INTENTW = new Set(words('ausgegeben ausgaben ausgabe ausgeben verbraucht bezahlt gezahlt gekostet gekauft kaufen leisten kosten abgebucht abbuchung abbuchungen fällig budget limit übrig'));

  // ---- Betrag aus der Frage: „80“, „80,50“, „80 Euro“, „1.200 €“ ----
  function amountOf(raw) {
    const s = fold(raw);
    const re = /(\d+(?:[.,]\d+)*)\s*(€|euro|eur\b|e\b)?/g;
    let m, first = null, cur = null;
    while ((m = re.exec(s))) {
      const n = m[1], unit = !!m[2], rest = s.slice(m.index + m[0].length);
      if (/^\d{1,2}\.\d{1,2}$/.test(n) && rest[0] === '.') continue; // Datum 15.12.
      if (!unit && /^\s*(tag|tage|tagen|monat|monate|monaten|jahr|jahre|jahren|woche|wochen|%|prozent|uhr|mal|x\b|stunde)/.test(rest)) continue;
      if (!unit && /^(19|20)\d\d$/.test(n)) continue; // Jahreszahl
      let v;
      if (/,\d{1,2}$/.test(n)) v = +n.replace(/\./g, '').replace(',', '.');
      else if (/^\d{1,3}(\.\d{3})+$/.test(n)) v = +n.replace(/\./g, '');
      else if (/\.\d{1,2}$/.test(n)) v = +n.replace(/,/g, '');
      else v = +n.replace(/[.,]/g, '');
      if (!Number.isFinite(v) || v <= 0) continue;
      if (unit && cur == null) cur = v;
      if (first == null) first = v;
    }
    return cur != null ? cur : first;
  }

  // ---- Zeitraum: heute, gestern, diese/letzte/nächste Woche, diesen/letzten Monat, Monatsnamen, Jahr ----
  function range(Q, now, future) {
    const s = Q.str, cur = MP.monthStart(now), A = MP.addDays;
    const mon = A(now, -((dayOfWeek(now) + 6) % 7));
    const R = (from, to, label) => ({ from, to, label });
    let m;
    if ((m = s.match(/ (?:naechsten|kommenden|folgenden) (\d+) tage/))) return R(now, A(now, +m[1] - 1), `in den nächsten ${m[1]} Tagen`);
    if ((m = s.match(/ (?:letzten|vergangenen) (\d+) tage/))) return R(A(now, -(+m[1] - 1)), now, `in den letzten ${m[1]} Tagen`);
    if (s.includes(' heute ')) return R(now, now, 'heute');
    if (s.includes(' gestern ')) { const d = A(now, -1); return R(d, d, 'gestern'); }
    if (s.includes(' morgen ') && future) { const d = A(now, 1); return R(d, d, 'morgen'); }
    if (/ (naechste|naechsten|kommende|kommenden) woche /.test(s)) return R(A(mon, 7), A(mon, 13), 'nächste Woche');
    if (/ (letzte|letzten|vorige|vorigen|vergangene|vergangenen) woche /.test(s)) return R(A(mon, -7), A(mon, -1), 'letzte Woche');
    if (/ (diese|dieser|diesen) woche | woche /.test(s)) return future ? R(now, A(mon, 6), 'diese Woche') : R(mon, now, 'diese Woche');
    if (/ (letzte|letzten|letzter|vorige|vorigen|voriger|vergangene|vergangenen) monat| vormonat/.test(s)) { const p = MP.addMonths(cur, -1); return R(p, MP.monthEnd(p), 'im ' + MONTHS[+p.slice(5, 7) - 1]); }
    if (/ (naechste|naechsten|naechster|kommende|kommenden) monat/.test(s)) { const p = MP.addMonths(cur, 1); return R(p, MP.monthEnd(p), 'im ' + MONTHS[+p.slice(5, 7) - 1]); }
    if (/ (letzte|letzten|letztes|vorige|voriges|vergangene|vergangenen) jahr| vorjahr /.test(s)) { const y = +now.slice(0, 4) - 1; return R(y + '-01-01', y + '-12-31', 'im Jahr ' + y); }
    if (/ (dieses|diesem|im) jahr| seit januar /.test(s)) return R(now.slice(0, 4) + '-01-01', now, 'dieses Jahr');
    // Monatsname (tippfehlertolerant ab 5 Buchstaben), optional mit Jahr
    let mi = -1;
    Q.t.forEach(x => { if (mi >= 0) return; const i = MON.findIndex(n => x === n || (n.length >= 5 && x.length >= 4 && near1(x, n))); if (i >= 0) mi = i; else if (MON_SHORT[x] != null) mi = MON_SHORT[x]; });
    if (mi >= 0) {
      const yq = s.match(/ (20\d\d) /); let y = yq ? +yq[1] : +now.slice(0, 4);
      if (!yq && !future && mi + 1 > +now.slice(5, 7)) y--;
      if (!yq && future && mi + 1 < +now.slice(5, 7)) y++;
      const p = MP.iso(y, mi + 1, 1);
      return R(p, MP.monthEnd(p), 'im ' + MONTHS[mi] + (y !== +now.slice(0, 4) ? ' ' + y : ''));
    }
    if (/ (diesen|dieser|diesem|aktuellen|laufenden|im) monat|bisher | monat /.test(s)) return future ? R(now, MP.monthEnd(now), 'bis Monatsende') : R(cur, now, 'diesen Monat');
    return null;
  }

  // ---- Kategorien (Namen + Alltagswörter) ----
  const SYN = {
    'Lebensmittel': ['lebensmittel', 'einkauf', 'einkaufen', 'einkaeufe', 'supermarkt', 'nahrung', 'essen'],
    'Essen gehen': ['essen gehen', 'restaurant', 'lieferdienst', 'imbiss', 'doener', 'takeaway', 'fastfood', 'pizza', 'auswaerts'],
    'Mobilität': ['mobilitaet', 'tanken', 'sprit', 'benzin', 'diesel', 'auto', 'bahn', 'fahrkarte', 'ticket', 'oepnv', 'bus'],
    'Kleidung': ['kleidung', 'klamotten', 'schuhe', 'mode'],
    'Shopping': ['shopping', 'onlineshopping'],
    'Freizeit': ['freizeit', 'kino', 'hobby', 'ausgehen'],
    'Drogerie': ['drogerie', 'kosmetik'],
    'Gesundheit': ['gesundheit', 'apotheke', 'arzt', 'medikament'],
    'Wohnen': ['wohnen', 'miete', 'wohnung'],
    'Energie': ['energie', 'strom', 'heizung'],
    'Kommunikation': ['kommunikation', 'handy', 'internet', 'telefon', 'mobilfunk'],
    'Streaming & Abos': ['streaming'],
    'Versicherung': ['versicherung', 'versicherungen'],
    'Fitness': ['fitness', 'fitnessstudio', 'gym'],
    'Kredit & Raten': ['kredit', 'raten'],
  };
  function catOf(Q, state) {
    const cats = (state.categories || []).filter(c => c.type === 'out' && c.active !== false).map(c => c.name);
    let best = null, bl = 0;
    cats.forEach(name => {
      const keys = (SYN[name] || []).concat([fold(name)]);
      keys.forEach(k => {
        const hit = k.includes(' ') ? Q.str.includes(' ' + k + ' ') : Q.t.some(x => !STOP.has(x) && !TIMEW.has(x) && (x === k || (k.length >= 5 && x.length >= k.length - (k.length >= 7 ? 1 : 0) && x.length <= k.length + 3 && wordHit(x, k))));
        if (hit && k.length > bl) { best = name; bl = k.length; }
      });
    });
    return best;
  }

  // ---- Einträge der App (Fixkosten/Abos, Einnahmen, Schulden, Ziele) in der Frage erkennen ----
  function entityOf(Q, state) {
    const all = [];
    (state.recurring || []).forEach((r, i) => all.push({ kind: 'rec', i, name: r.name, x: r }));
    (state.incomes || []).forEach((r, i) => all.push({ kind: 'inc', i, name: r.name, x: r }));
    (state.debts || []).forEach((r, i) => all.push({ kind: 'debt', i, name: r.name, x: r }));
    (state.goals || []).forEach((r, i) => all.push({ kind: 'goal', i, name: r.name, x: r }));
    let best = null, bs = 0;
    all.forEach(e => {
      const nt = words(e.name).filter(w => w.length >= 3 && !STOP.has(w));
      if (!nt.length) return;
      const qt = Q.t.filter(x => !STOP.has(x) && !TIMEW.has(x));
      const hits = nt.filter(w => qt.some(x => x === w || (w.length >= 5 && x.length >= w.length - 1 && wordHit(x, w)) || (x.length >= 5 && w.startsWith(x))));
      if (!hits.length) return;
      const sc = hits.length / nt.length + (hits[0] === nt[0] ? 0.5 : 0) + hits.join('').length / 100;
      if (sc > bs) { bs = sc; best = { ...e, full: hits.length === nt.length }; }
    });
    return best;
  }

  // ---- Wissenssuche: Wissensdatenbank + Notizen + Einträge der App ----
  function terms(q) {
    const all = words(q);
    const t = all.filter(x => !STOP.has(x));
    return t.length ? t : all;
  }
  function tHit(hay, hw, term) {
    if (hay.includes(term)) return true;
    if (term.length >= 4 && hw.some(w => wordHit(w, term) || near1(w, term))) return true;
    const stem = term.length >= 5 ? term.replace(/(en|n|s|e)$/, '') : term;
    return stem !== term && hay.includes(stem);
  }
  function knowItems(ctx) {
    const out = [];
    const db = ctx.db !== undefined ? ctx.db : (typeof globalThis !== 'undefined' ? globalThis.CP_WISSEN : null);
    const arts = db && Array.isArray(db.artikel) ? db.artikel : [];
    arts.forEach(a => {
      if (!a || !a.id || !a.titel) return;
      out.push({ src: 'Wissen', icon: '📘', title: a.titel, text: a.kurz || '', art: a, link: { act: 'pArt', arg: a.id, label: a.titel },
        head: fold(a.titel), keys: fold((a.stichwoerter || []).join(' ') + ' ' + (a.fragen || []).join(' ') + ' ' + (a.thema || '')), hay: fold([a.titel, a.thema, a.kurz, a.text].join(' ')) });
    });
    (ctx.notes || []).forEach(n => {
      if (!n || !n.id) return;
      out.push({ src: 'Notiz', icon: '📝', title: n.title || 'Notiz', text: n.text || '', link: { act: 'wEdit', arg: n.id, label: 'Notiz: ' + (n.title || 'öffnen') },
        head: fold(n.title), keys: fold(n.tags), hay: fold(n.text), mt: n.mt || 0 });
    });
    (ctx.extra || []).forEach(it => out.push({ ...it, link: it.link || {}, head: fold(it.title), keys: fold(it.keys || ''), hay: fold((it.text || '') + ' ' + (it.hay || '')) }));
    return out;
  }
  function know(q, ctx, items, strict) {
    const T = terms(q); if (!T.length) return [];
    const fq = words(q).join(' ');
    return (items || knowItems(ctx)).map((it, i) => {
      const hw = { head: words(it.head), keys: words(it.keys), hay: words(it.hay) };
      let n = 0, sc = 0;
      T.forEach(t => {
        if (tHit(it.head, hw.head, t)) { n++; sc += 3; } else if (tHit(it.keys, hw.keys, t)) { n++; sc += 2; } else if (tHit(it.hay, hw.hay, t)) { n++; sc += 1; }
      });
      if (it.art && (it.art.fragen || []).some(f => words(f).join(' ') === fq)) { n += 5; sc += 10; }
      if (it.src === 'Notiz') sc += 0.5; // eigenes Wissen leicht bevorzugen
      if (it.src === 'Regel') sc -= 0.5;
      return { it, n, sc, i };
    }).filter(x => x.n && x.n >= (strict ? Math.min(2, T.length) : Math.min(2, Math.ceil(T.length / 2)))).sort((a, b) => b.n - a.n || b.sc - a.sc || a.i - b.i).map(x => x.it);
  }

  // ---- Hilfen zum Rechnen ----
  const spentIn = (c, from, to, pred) => {
    const l = c.tx.filter(t => t.date >= from && t.date <= to && t.amount < 0 && !t.transfer && (!pred || pred(t)));
    return { sum: r2(-l.reduce((a, t) => a + t.amount, 0)), n: l.length, list: l };
  };
  const txHay = t => fold([t.payee, t.purpose, t.note].join(' '));
  function merchantOf(Q, c, cat) {
    const cand = Q.t.filter(x => x.length >= 3 && !STOP.has(x) && !TIMEW.has(x) && !INTENTW.has(x) && !/^\d/.test(x) && !SPENDW.some(w => wordHit(x, w)));
    const after = Q.t.findIndex(x => x === 'bei' || x === 'an');
    if (after >= 0 && cand.includes(Q.t[after + 1])) { const x = Q.t[after + 1]; cand.splice(cand.indexOf(x), 1); cand.unshift(x); }
    for (const x of cand) {
      if (cat && (SYN[cat] || []).concat([fold(cat)]).some(k => wordHit(x, k))) continue;
      const hit = c.tx.some(t => { const h = txHay(t); return h.includes(x) || (x.length >= 5 && words(h).some(w => near1(w, x) || near1(w.slice(0, x.length), x))); });
      if (hit) return x;
    }
    return '';
  }
  const activeRec = (state, now) => (state.recurring || []).map((r, i) => ({ r, i, m: Math.abs(+r.amount || 0) / (+r.interval || 1) })).filter(x => x.r.name && (!x.r.cancelled || x.r.cancelled >= now));
  const nextOf = (c, name, sign) => c.forecast.list.find(f => f.name === name && Math.sign(f.amount) === sign) || null;

  // ---- Hauptfunktion: Frage → eine klare Antwort + verknüpfte Links ----
  function ask(q, ctx) {
    q = String(q || '').trim();
    if (!q) return null;
    const state = ctx.state, c = ctx.c || MP.compute(state), now = c.now;
    const Q = mkQ(q), items = knowItems(ctx);
    const A = amountOf(q), cat = catOf(Q, state), ent = entityOf(Q, state);
    const R = { q, intent: '', title: '', text: '', big: '', bigLabel: '', tone: 'info', value: null, links: [], more: [] };
    const L = (label, o) => R.links.push({ label, ...o });
    const relate = topic => { // passende Wissensartikel und Notizen dazulegen (verknüpfen)
      const hits = know(topic ? q + ' ' + topic : q, ctx, items);
      const art = hits.find(h => h.src === 'Wissen'), note = (ent && know(ent.name, ctx, items, true).find(h => h.src === 'Notiz')) || know(q, ctx, items, true).find(h => h.src === 'Notiz');
      [art, note].forEach(h => { if (h && !R.links.some(l => l.act === h.link.act && l.arg === h.link.arg)) R.links.push({ ...h.link, icon: h.icon }); });
      R.more = know(q, ctx, items, true).filter(h => !R.links.some(l => l.act === h.link.act && l.arg === h.link.arg && h.link.act) && !(h.link.href && R.links.some(l => l.href === h.link.href && l.label === h.title))).slice(0, 6);
    };
    const done = (topic) => { relate(topic); R.links = R.links.slice(0, 4); return R; };
    const recLinks = e => { L(`${e.name} ansehen`, { act: 'entEdit', arg: 'recurring|' + e.i, icon: '📋' }); if (e.x.type === 'Abo' || /abo|streaming/i.test(e.x.cat || '')) L(`${e.name} kündigen`, { act: 'pKuend', arg: String(e.i), icon: '✉️' }); };

    // 1) Keine Anlage- oder Rechtsberatung
    if (has(Q, ['aktie', 'aktien', 'etf', 'fonds', 'krypto', 'bitcoin', 'investieren', 'investment', 'geld anlegen', 'geldanlage', 'rendite', 'anwalt', 'verklagen', 'klage', 'rechtsberatung', 'rechtlich', 'gericht', 'insolvenz', 'privatinsolvenz', 'pfaendung'])) {
      R.intent = 'beratung'; R.title = 'Dazu gebe ich keine Beratung.';
      R.text = 'Pilot rechnet nur mit deinen Zahlen. Für Geldanlage, Recht oder Insolvenz wende dich bitte an eine unabhängige Stelle: z. B. die Verbraucherzentrale (Geld, Verträge) oder eine kostenlose Schuldnerberatung (Schulden).';
      return done('schulden beratung');
    }

    // 1b) Erklär-Fragen („Was bedeutet …?“, „Wie kann ich sparen?“) beantwortet das Wissen, wenn es etwas hat
    const explain = !A && !ent && has(Q, ['was bedeutet', 'was heisst', 'was ist ein', 'was ist eine', 'was ist der', 'was ist die', 'was ist das', 'erklaer', 'wie funktioniert', 'wie geht', 'wie mache', 'wie kann ich', 'wie lege', 'wo finde', 'tipps', 'tipp', 'hilfe bei', 'was tun']);
    if (explain && know(q, ctx, items).length) return knowledge();

    // 1c) Proaktive Hinweise: „Was sollte ich wissen?“, „Gibt es Warnungen?“
    if (has(Q, ['hinweise', 'hinweis', 'warnung', 'warnungen', 'auffaellig', 'ungewoehnlich', 'prognose', 'was sollte ich wissen', 'worauf achten', 'gibt es probleme', 'engpass'])) {
      R.intent = 'hinweise';
      const hs = MP.insights(state, c, ctx.seen);
      if (!hs.length) { R.title = 'Gerade nichts Auffälliges.'; R.text = 'Budget-Tempo, Töpfe, ungewöhnliche Ausgaben, Ausblick und Sparziele sehen ruhig aus.'; R.tone = 'ok'; return done('budget'); }
      R.big = String(hs.length); R.bigLabel = hs.length === 1 ? 'Hinweis' : 'Hinweise'; R.tone = hs.some(h => h.lvl === 'bad') ? 'bad' : 'warn';
      R.title = hs[0].t + '.'; R.text = hs[0].s + ` (${hs[0].art})`;
      hs.slice(0, 4).forEach(h => L(h.t, { href: h.href, icon: h.art === 'Prognose' ? '📈' : '🔎' }));
      return done('budget');
    }

    // 2) Leistbarkeit: „Kann ich mir 80 € leisten?“
    if (has(Q, ['leisten', 'leistbar', 'bezahlbar', 'kaufen', 'kauf', 'reicht']) || Q.str.includes(' kann ich mir ') || (A && has(Q, ['drin', 'ausgeben']) && !has(Q, SPENDW))) {
      R.intent = 'leisten';
      if (!A) { R.title = 'Wie viel kostet es?'; R.text = 'Nenn mir den Preis, z. B. „Kann ich mir 80 € leisten?“. Dann rechne ich mit deinem Tagesbudget.'; L('Kaufcheck auf Heute', { href: '#heute', icon: '🛒' }); return done('impulskauf'); }
      const v = MP.buyCheck(c, A); R.value = A;
      if (v.verdict === 'nein') { R.title = `Nein, ${fm(A)} passen gerade nicht.`; R.big = 'Nein'; R.bigLabel = `${v.noFix ? 'mindestens ' : ''}${fm0(v.missing)} fehlen dann ${c.budgetLabel}`; R.text = 'Heute lieber nicht. Leg den Wunsch auf die Merkliste und schau nach dem nächsten Geldeingang wieder.'; R.tone = 'bad'; }
      else if (v.verdict === 'knapp') { R.title = `Knapp. ${fm(A)} gehen, aber es wird eng.`; R.big = 'Knapp'; R.bigLabel = v.noFix ? 'Fixkosten fehlen noch' : `danach ${fm0(v.dailyAfter)} pro Tag`; R.text = 'Schlaf eine Nacht drüber (24-Stunden-Regel). ' + (v.noFix ? 'Miete, Handy und Abos sind noch nicht eingerechnet.' : 'Willst du es morgen noch, ist es ein echter Wunsch.'); R.tone = 'warn'; }
      else if (v.verdict === 'offen') { R.title = `Noch unklar, ob ${fm(A)} passen.`; R.big = 'Noch unklar'; R.bigLabel = 'Fixkosten fehlen noch'; R.text = 'Das Geld ist gerade da. Miete, Handy und Abos sind aber noch nicht eingerechnet. Trag sie ein, dann bekommst du ein klares Ja oder Nein.'; R.tone = 'warn'; }
      else { R.title = `Ja, ${fm(A)} passen.`; R.big = 'Ja'; R.bigLabel = `danach ${fm0(v.dailyAfter)} pro Tag`; R.text = `Danach bleiben dir ${c.budgetLabel} etwa ${fm0(v.dailyAfter)} pro Tag.`; R.tone = 'ok'; }
      if (v.noFix) L('Fixkosten eintragen', { act: 'entNew', arg: 'recurring', icon: '📋' });
      L('Kaufcheck auf Heute', { href: '#heute', icon: '🛒' });
      return done('impulskauf kaufen');
    }

    // 3) Kontostand
    if (has(Q, ['kontostand', 'guthaben', 'auf dem konto', 'aufm konto'])) {
      const st = c.konto.stand, vb = c.konto.vonBank;
      R.intent = 'kontostand'; R.value = st; R.big = fm(st); R.bigLabel = vb ? 'Summe deiner Konten' : 'Kontostand laut CentPilot';
      R.title = `Dein Kontostand: ${fm(st)}.`; R.text = vb ? 'Das ist die Summe der Guthaben auf deinen verbundenen Konten, direkt von der Bank.' : 'Gerechnet aus Startkontostand und allen Buchungen. Stimmt er nicht? Unter Einstellungen kannst du ihn korrigieren.';
      R.tone = st < 0 ? 'bad' : 'info';
      if (vb) L('Konten ansehen', { href: '#konten', icon: '🏦' }); else L('Kontostand korrigieren', { href: '#mehr/einstellungen', icon: '⚙️' }); L('Ausblick 30 Tage', { href: '#ausblick', icon: '🔭' });
      return done('kontostand');
    }

    // 4) Topf/Limit einer Kategorie: „Wie viel ist bei Lebensmitteln noch übrig?“
    const catObj = cat && (state.categories || []).find(x => x.name === cat);
    if (cat && catObj && +catObj.limit > 0 && has(Q, ['limit', 'budget', 'uebrig', 'topf', 'noch'])) {
      const s = spentIn(c, c.cur, MP.monthEnd(c.cur), t => t.cat === cat), left = r2(+catObj.limit - s.sum);
      R.intent = 'topf'; R.value = left; R.big = fm0(Math.abs(left)); R.bigLabel = left >= 0 ? `noch übrig von ${fm0(catObj.limit)}` : `über dem Limit von ${fm0(catObj.limit)}`;
      R.title = left >= 0 ? `${cat}: noch ${fm0(left)} übrig.` : `${cat}: ${fm0(-left)} über dem Limit.`;
      R.text = `Diesen Monat ${fm(s.sum)} ausgegeben (${s.n} ${s.n === 1 ? 'Buchung' : 'Buchungen'}).`; R.tone = left < 0 ? 'warn' : 'ok';
      L(`${cat}-Buchungen`, { act: 'pTx', arg: 'cat|' + cat + '|' + c.cur, icon: '🧾' }); L('Kategorien & Limits', { href: '#mehr/categories', icon: '🪣' });
      return done('budget');
    }

    // 5) Tagesbudget / was darf ich heute ausgeben
    if (has(Q, ['pro tag', 'am tag', 'tagesbudget', 'heute ausgeben', 'darf ich', 'noch ausgeben', 'uebrig', 'restbudget', 'bis monatsende', 'spielraum', 'frei verfuegbar', 'kann ich ausgeben', 'kann ich heute'])) {
      R.intent = 'tagesbudget'; R.value = r2(c.daily);
      if (c.rest < 0) { R.big = fm0(-c.rest); R.bigLabel = 'fehlen '+c.budgetLabel; R.title = 'Heute lieber nichts Neues kaufen.'; R.text = `${c.budgetLabel[0].toUpperCase()+c.budgetLabel.slice(1)} fehlen ${fm0(-c.rest)}. Fixkosten, Abos und Raten sind schon eingerechnet.`; R.tone = 'bad'; }
      else { R.big = fm0(c.daily); R.bigLabel = 'pro Tag '+c.budgetLabel; R.title = `Heute kannst du etwa ${fm0(c.daily)} ausgeben.`; R.text = `Noch ${fm0(c.rest)} für ${c.daysLeft} ${c.daysLeft === 1 ? 'Tag' : 'Tage'}. Fixkosten, Abos und Raten sind schon abgezogen.`; R.tone = c.light === 'yellow' ? 'warn' : 'ok'; }
      L('Heute', { href: '#heute', icon: '🧭' }); L('Ausblick 30 Tage', { href: '#ausblick', icon: '🔭' });
      return done('tagesbudget');
    }

    // 6) Vergleich mit dem Vormonat
    if (has(Q, ['vergleich', 'verglichen', 'gegenueber']) || (Q.str.includes(' als ') && hasExact(Q, ['mehr', 'weniger']))) {
      const day = +now.slice(8, 10), pm = MP.addMonths(c.cur, -1), pe = MP.iso(+pm.slice(0, 4), +pm.slice(5, 7), Math.min(day, +MP.monthEnd(pm).slice(8, 10)));
      const pred = cat ? (t => t.cat === cat) : null;
      const a = spentIn(c, c.cur, now, pred), b = spentIn(c, pm, pe, pred), d = r2(a.sum - b.sum);
      const pct = b.sum > 0 ? Math.round(d / b.sum * 100) : null;
      R.intent = 'vergleich'; R.value = d; R.big = (d > 0 ? '+' : d < 0 ? '−' : '±') + fm0(Math.abs(d)); R.bigLabel = `als im ${MONTHS[+pm.slice(5, 7) - 1]} bis zum ${day}.`;
      R.title = d < 0 ? `Du gibst ${cat ? 'für ' + cat + ' ' : ''}weniger aus als im Vormonat.` : d > 0 ? `Du gibst ${cat ? 'für ' + cat + ' ' : ''}mehr aus als im Vormonat.` : 'Genau wie im Vormonat.';
      R.text = `Bis heute ${fm(a.sum)}, im ${MONTHS[+pm.slice(5, 7) - 1]} bis zum ${day}. waren es ${fm(b.sum)}${pct != null && pct ? ` (${pct > 0 ? '+' : ''}${pct} %)` : ''}.`;
      R.tone = d <= 0 ? 'ok' : pct != null && pct > 10 ? 'warn' : 'info';
      L('Umsätze', { href: '#umsaetze', icon: '🧾' });
      return done('budget');
    }

    // 7) Ausgaben je Kategorie/Händler/Zeitraum
    const qWieviel = Q.str.includes(' wie viel ') || Q.str.includes(' wieviel ') || Q.str.includes(' was ');
    const merchant = merchantOf(Q, c, cat);
    if (has(Q, SPENDW) || (hasExact(Q, ['ausgaben']) ) || (qWieviel && (cat || merchant) && (hasExact(Q, ['fuer', 'bei']) || range(Q, now, false)) && !has(Q, ['abgebucht', 'abbuchung', 'kommt', 'faellig']) && !(ent && !merchant && !cat) && !(ent && ent.full && ent.kind === 'rec'))) {
      const rg = range(Q, now, false) || { from: c.cur, to: now, label: 'diesen Monat' };
      const what = cat && !(merchant && Q.t[Q.t.indexOf('bei') + 1] === merchant) ? cat : merchant ? merchant.charAt(0).toUpperCase() + merchant.slice(1) : '';
      const pred = what && what === cat ? (t => t.cat === cat) : merchant ? (t => { const h = txHay(t); return h.includes(merchant) || (merchant.length >= 5 && words(h).some(w => near1(w, merchant) || near1(w.slice(0, merchant.length), merchant))); }) : null;
      const s = spentIn(c, rg.from, rg.to, pred);
      R.intent = 'ausgaben'; R.value = s.sum; R.big = fm(s.sum); R.bigLabel = `${what ? what + ' · ' : 'Ausgaben · '}${rg.label}`;
      const subj = what ? (what === cat ? 'Für ' + what : 'Bei ' + what) : '';
      R.title = s.n ? `${subj ? subj + ' hast du' : 'Du hast'} ${rg.label} ${fm(s.sum)} ausgegeben.` : `${subj ? subj + ' ' + rg.label : rg.label.charAt(0).toUpperCase() + rg.label.slice(1)}: keine Ausgaben gefunden.`;
      const parts = [`${s.n} ${s.n === 1 ? 'Buchung' : 'Buchungen'}`];
      if (what === cat && catObj && +catObj.limit > 0 && rg.from === c.cur) parts.push(`Limit ${fm0(catObj.limit)}: noch ${fm0(Math.max(0, catObj.limit - s.sum))} übrig`);
      if (s.n && !what) { const by = {}; s.list.forEach(t => { by[t.cat] = (by[t.cat] || 0) - t.amount; }); const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0]; if (top) parts.push(`am meisten für ${top[0]} (${fm0(top[1])})`); }
      R.text = parts.join(' · ') + '.';
      if (s.n) L('Diese Buchungen ansehen', { act: 'pTx', arg: (what === cat && cat ? 'cat|' + cat : 'q|' + (merchant || '')) + '|' + MP.monthStart(rg.from), icon: '🧾' });
      if (what === cat && cat) L('Kategorien & Limits', { href: '#mehr/categories', icon: '🪣' });
      if (ent && ent.kind === 'rec') recLinks(ent);
      return done('budget ausgaben');
    }

    // 8) Einnahmen: „Wann kommt mein Gehalt?“
    if ((ent && ent.kind === 'inc') || has(Q, ['gehalt', 'lohn', 'einnahme', 'einnahmen', 'einkommen', 'kindergeld', 'rente', 'geldeingang', 'buergergeld', 'wohngeld', 'bafoeg']) || Q.str.includes(' geld kommt ') || /kommt (mein|das|wieder|endlich) geld/.test(Q.str)) {
      R.intent = 'einnahme';
      const inc = c.incoming || [];
      if(c.payday && has(Q,['gehalt','lohn']) && (!ent || ent.kind==='inc' && (ent.x?.cat==='Gehalt'||/gehalt|lohn/i.test(ent.name)))) {
        const p=c.payday; R.value=p.amount;R.big=dS(p.expected);R.bigLabel=p.overdue?'Noch nicht bestätigt':'Erwarteter Gehaltseingang';
        R.title=p.overdue?'Der erwartete Eingang ist noch nicht bestätigt.':'Dein Gehalt kommt voraussichtlich '+dS(p.expected)+'.';
        R.text='Aus '+p.samples+' bisherigen Gehaltseingängen geschätzt. Budget vorsichtshalber bis '+dS(p.until)+'. Erst ein gebuchter Eingang erhöht das Budget.';
        R.tone=p.overdue?'warn':'info';L('Heute',{href:'#heute',icon:'🧭'});return done('gehalt');
      }
      const e = ent && ent.kind === 'inc' ? inc.find(x => x.name === ent.name) : (inc.find(x => /gehalt|lohn/i.test(x.name + ' ' + x.cat) && has(Q, ['gehalt', 'lohn'])) || c.nextIncome || inc[0]);
      if (!e) { R.title = 'Noch keine regelmäßige Einnahme angelegt.'; R.text = 'Leg dein Gehalt unter „Regelmäßige Einnahmen“ an. Dann sage ich dir, wann es kommt.'; L('Einnahme anlegen', { href: '#mehr/incomes', icon: '💶' }); return done('gehalt'); }
      R.value = e.amount; R.big = e.late ? 'überfällig' : dS(e.date); R.bigLabel = `${e.name} · ca. ${fm0(e.amount)}`;
      const got = inc.some(x => x.name === e.name && x.received);
      R.title = e.late ? `${e.name} ist noch nicht da (erwartet am ${dS(MP.iso(+c.cur.slice(0, 4), +c.cur.slice(5, 7), +e.date.slice(8, 10)))}).` : `${e.name} kommt voraussichtlich ${when(e.date, now)}.`;
      R.text = `${got ? 'Diesen Monat schon eingegangen ✓. ' : ''}Ca. ${fm(e.amount)}. Fürs Budget zählt es erst, wenn das Geld da ist.`;
      R.tone = e.late ? 'warn' : 'info';
      L('Regelmäßige Einnahmen', { href: '#mehr/incomes', icon: '💶' }); L('Ausblick 30 Tage', { href: '#ausblick', icon: '🔭' });
      return done('gehalt');
    }

    // 9) Abbuchungen: „Was wird diese Woche abgebucht?“, „Wann kommt die Miete?“
    const upW = has(Q, ['abgebucht', 'abbuchung', 'abbuchungen', 'faellig', 'lastschrift', 'abgezogen', 'abgehen', 'geht ab', 'naechste rate']);
    if (upW || (ent && (ent.kind === 'rec' || ent.kind === 'debt') && has(Q, ['wann', 'kommt', 'naechste', 'naechsten']))) {
      R.intent = 'abbuchungen';
      if (ent && (ent.kind === 'rec' || ent.kind === 'debt')) {
        const f = nextOf(c, ent.name, -1) || (c.items || []).find(x => x.name === ent.name);
        if (!f) { R.title = `${ent.name}: keine Abbuchung in den nächsten 30 Tagen.`; R.text = ent.x.cancelled ? `Gekündigt zum ${dS(ent.x.cancelled)}.` : 'Prüf das Datum der ersten Abbuchung im Eintrag.'; }
        else { const amt = Math.abs(f.amount); R.value = amt; R.big = fm(amt); R.bigLabel = `${ent.name} · ${dS(f.date)}`; R.title = `${ent.name}: nächste Abbuchung ${when(f.date, now)}.`; R.text = `${fm(amt)}${ent.x.interval ? ' ' + (EVERY[ent.x.interval] || '') : ''}.${f.late ? ' Noch nicht gebucht, obwohl fällig.' : ''}`; R.tone = f.late ? 'warn' : 'info'; }
        if (ent.kind === 'rec') recLinks(ent); else L(`${ent.name} ansehen`, { act: 'entEdit', arg: 'debts|' + ent.i, icon: '🏦' });
        L('Ausblick 30 Tage', { href: '#ausblick', icon: '🔭' });
        return done(ent.kind === 'rec' && ent.x.type === 'Abo' ? 'abo' : ent.kind === 'debt' ? 'schulden' : '');
      }
      const rate = has(Q, ['rate', 'raten']) && !range(Q, now, true) && c.forecast.list.find(f => f.type === 'Rate');
      if (rate) {
        const di = (state.debts || []).findIndex(d => d.name === rate.name);
        R.value = -rate.amount; R.big = fm(-rate.amount); R.bigLabel = `${rate.name} · ${dS(rate.date)}`;
        R.title = `Nächste Rate: ${rate.name} ${when(rate.date, now)}.`; R.text = `${fm(-rate.amount)}.${rate.late ? ' Noch nicht gebucht, obwohl fällig.' : ''}`; R.tone = rate.late ? 'warn' : 'info';
        if (di >= 0) L(`${rate.name} ansehen`, { act: 'entEdit', arg: 'debts|' + di, icon: '🏦' });
        L('Ausblick 30 Tage', { href: '#ausblick', icon: '🔭' });
        return done('schulden');
      }
      const rg = range(Q, now, true) || { from: now, to: MP.addDays(now, 6), label: 'in den nächsten 7 Tagen' };
      const list = c.forecast.list.filter(f => f.amount < 0 && f.date >= rg.from && f.date <= rg.to);
      const sum = r2(-list.reduce((a, f) => a + f.amount, 0));
      R.value = sum; R.big = fm(sum); R.bigLabel = `${list.length} ${list.length === 1 ? 'Abbuchung' : 'Abbuchungen'} · ${rg.label}`;
      R.title = list.length ? `${rg.label.charAt(0).toUpperCase() + rg.label.slice(1)} ${list.length === 1 ? 'wird 1 Posten' : `werden ${list.length} Posten`} abgebucht.` : `${rg.label.charAt(0).toUpperCase() + rg.label.slice(1)} wird nichts Geplantes abgebucht.`;
      R.text = list.slice(0, 3).map(f => `${f.name} ${fm(-f.amount)} (${dS(f.date)})`).join(', ') + (list.length > 3 ? ` und ${list.length - 3} weitere` : '') + (list.length ? '.' : 'Kartenzahlungen kommen natürlich dazu.');
      L('Ausblick 30 Tage', { href: '#ausblick', icon: '🔭' });
      list.slice(0, 2).forEach(f => { const i = (state.recurring || []).findIndex(r => r.name === f.name); if (i >= 0) L(f.name, { act: 'entEdit', arg: 'recurring|' + i, icon: '📋' }); });
      return done('abbuchung');
    }

    // 10) Abos & Fixkosten (Summen, teuerstes, kündigen)
    const aboCore = has(Q, ['abo', 'abos', 'abonnement', 'fixkosten', 'vertraege', 'vertrag', 'streaming']);
    const aboW = aboCore || (has(Q, ['kuendig']) && !know(q, ctx, items, true).some(h => h.src === 'Notiz'));
    if (aboW || (ent && ent.kind === 'rec')) {
      R.intent = 'abos';
      const act = activeRec(state, now), abos = act.filter(x => x.r.type === 'Abo');
      if (ent && ent.kind === 'rec') {
        const r = ent.x, f = nextOf(c, r.name, -1) || (c.items || []).find(x => x.name === r.name), gone = r.cancelled && r.cancelled < now;
        R.value = +r.amount; R.big = fm(+r.amount); R.bigLabel = `${r.name} · ${EVERY[r.interval] || 'monatlich'}`;
        R.title = has(Q, ['kuendig']) ? `${r.name} kündigen: so geht's.` : `${r.name} kostet ${fm(+r.amount)} ${EVERY[r.interval] || ''}.`.replace(' .', '.');
        R.text = has(Q, ['kuendig']) ? 'Tippe auf „Kündigen“. CentPilot schreibt den Text, dein Mail-Programm verschickt ihn. Kein Rechtsrat.' : `${(+r.interval || 1) !== 1 ? `Das sind ${fm(r.amount * 12 / (+r.interval || 1))} im Jahr. ` : `Das sind ${fm(r.amount * 12)} im Jahr. `}${gone ? 'Gekündigt zum ' + dS(r.cancelled) + '.' : r.cancelled ? 'Gekündigt zum ' + dS(r.cancelled) + '.' : f ? 'Nächste Abbuchung ' + when(f.date, now) + '.' : ''}`.trim();
        if (has(Q, ['kuendig'])) { L(`${r.name} kündigen`, { act: 'pKuend', arg: String(ent.i), icon: '✉️' }); L(`${r.name} ansehen`, { act: 'entEdit', arg: 'recurring|' + ent.i, icon: '📋' }); }
        else recLinks(ent);
        return done(r.type === 'Abo' ? 'abo kündigen' : '');
      }
      if (has(Q, ['teuerst', 'teuer', 'meiste', 'groesste'])) {
        const pool = has(Q, ['fixkosten', 'vertraege', 'vertrag']) ? act : (abos.length ? abos : act);
        const top = pool.slice().sort((a, b) => b.m - a.m)[0];
        if (!top) { R.title = 'Du hast noch keine Abos eingetragen.'; R.text = 'Unter Fixkosten & Abos kannst du sie anlegen oder erkennen lassen.'; L('Fixkosten & Abos', { href: '#mehr/recurring', icon: '📋' }); return done('abo'); }
        R.value = r2(top.m); R.big = fm(top.m); R.bigLabel = `${top.r.name} · pro Monat`;
        R.title = `Am teuersten: ${top.r.name}.`; R.text = `${fm(+top.r.amount)} ${EVERY[top.r.interval] || ''}, also ${fm(top.m * 12)} im Jahr.`;
        recLinks({ name: top.r.name, i: top.i, x: top.r });
        return done('abo kündigen');
      }
      if (has(Q, ['kuendig'])) {
        R.intent = 'kuendigen'; R.title = 'Abo kündigen: Abo antippen, dann „Kündigen“.';
        R.text = 'CentPilot schreibt den Kündigungstext, dein Mail-Programm verschickt ihn. Online-Verträge haben außerdem einen Kündigen-Knopf beim Anbieter. Kein Rechtsrat.';
        abos.slice().sort((a, b) => b.m - a.m).slice(0, 2).forEach(x => L(`${x.r.name} kündigen`, { act: 'pKuend', arg: String(x.i), icon: '✉️' }));
        if (!abos.length) L('Fixkosten & Abos', { href: '#mehr/recurring', icon: '📋' });
        return done('abo kündigen');
      }
      const onlyAbo = !has(Q, ['fixkosten', 'vertraege', 'vertrag']);
      if (onlyAbo) {
        const m = r2(abos.reduce((a, x) => a + x.m, 0));
        R.value = m; R.big = fm(m); R.bigLabel = `${abos.length} ${abos.length === 1 ? 'Abo' : 'Abos'} · pro Monat`;
        R.title = abos.length ? `Du hast ${abos.length} ${abos.length === 1 ? 'Abo' : 'Abos'}: ${fm(c.forecast.yearlyAbos)} im Jahr.` : 'Du hast noch keine Abos eingetragen.';
        R.text = abos.slice().sort((a, b) => b.m - a.m).slice(0, 4).map(x => `${x.r.name} ${fm(+x.r.amount)}${(+x.r.interval || 1) !== 1 ? ' ' + EVERY[x.r.interval] : ''}`).join(', ') + (abos.length > 4 ? ` und ${abos.length - 4} weitere.` : abos.length ? '.' : ' Unter Fixkosten & Abos kannst du sie anlegen oder erkennen lassen.');
      } else {
        R.value = c.forecast.monthlyFixed; R.big = fm(c.forecast.monthlyFixed); R.bigLabel = `${act.length} Fixkosten & Abos · pro Monat`;
        R.title = `Deine Fixkosten: ${fm0(c.forecast.monthlyFixed)} pro Monat.`;
        R.text = `Davon Abos: ${fm(c.forecast.yearlyAbos)} im Jahr. Größter Posten: ${(act.slice().sort((a, b) => b.m - a.m)[0] || { r: { name: '–' } }).r.name}.`;
      }
      L('Fixkosten & Abos', { href: '#mehr/recurring', icon: '📋' });
      return done('abo kündigen');
    }

    // 10b) Finanz-Planer (Dev): „Was wäre, wenn ich 50 € mehr tilge?“, „Tilgungsplan“, „Lawine“, „100 € auf Sparziele verteilen“
    const PLANW = ['extra', 'zusaetzlich', 'mehr', 'schneller', 'was waere', 'tilgungsplan', 'reihenfolge', 'zuerst', 'lawine', 'schneeball', 'plan'];
    if (((ent && ent.kind === 'debt') || has(Q, ['schuld', 'schulden', 'kredit', 'darlehen', 'raten', 'tilgung', 'tilgen', 'abzahlen', 'schuldenfrei', 'tilgungsplan'])) && has(Q, PLANW)) {
      R.intent = 'planer';
      const ds = (c.debts || []).filter(d => d.rest > 0).map(d => ({ ...d, zins: (state.debts || []).find(x => x.id === d.id || x.name === d.name)?.zins }));
      if (!ds.length) { R.title = 'Keine offenen Schulden.'; R.text = 'Trag Raten unter Schulden ein, dann rechne ich einen Tilgungsplan.'; L('Schulden', { href: '#mehr/debts', icon: '🏦' }); return done('schulden'); }
      const method = has(Q, ['lawine', 'zins', 'zinsen']) ? 'lawine' : 'schneeball';
      const P = MP.debtPlan(ds, A || 0, method);
      if (P.months == null) { R.title = 'So wirst du nicht schuldenfrei.'; R.text = 'Die Raten decken die Zinsen nicht. Rate erhöhen oder Beratung holen (z. B. kostenlose Schuldnerberatung).'; R.tone = 'bad'; L('Schulden', { href: '#mehr/debts', icon: '🏦' }); return done('schulden'); }
      const end = mLabel(MP.addMonths(c.cur, P.months)), gain = P.base ? P.base - P.months : 0;
      R.value = P.months; R.big = end; R.bigLabel = `schuldenfrei · ${P.months} ${P.months === 1 ? 'Monat' : 'Monate'}`;
      R.title = gain > 0 ? `${gain} ${gain === 1 ? 'Monat' : 'Monate'} früher schuldenfrei.` : `Schuldenfrei im ${end}.`;
      R.text = `${A ? `Mit ${fm(A)} extra pro Monat` : 'Wenn frei werdende Raten weiterlaufen'} (${method === 'lawine' ? 'Lawine: höchster Zins zuerst' : 'Schneeball: kleinste Schuld zuerst'}): fertig im ${end}${P.base ? ` statt ${mLabel(MP.addMonths(c.cur, P.base))}` : ''}.`
        + (P.baseInterest - P.interest >= 0.5 ? ` Spart ca. ${fm0(P.baseInterest - P.interest)} Zinsen.` : '')
        + (P.order.length > 1 ? ` Reihenfolge: ${P.order.join(', ')}.` : '') + ' Nur eine Rechnung, es wird nichts geändert.';
      R.tone = 'ok';
      L('Schulden', { href: '#mehr/debts', icon: '🏦' });
      return done('schulden');
    }
    if (((ent && ent.kind === 'goal') || has(Q, ['sparziel', 'sparziele', 'ziele', 'sparen'])) && A && has(Q, ['verteil', 'verteilen', 'aufteil', 'aufteilen', 'pro monat', 'monatlich', 'jeden monat'])) {
      R.intent = 'planer';
      const G = MP.goalPlan(state.goals || [], A, now);
      if (!G.goals.length) { R.title = 'Kein offenes Sparziel.'; R.text = 'Leg ein Sparziel an, dann verteile ich den Betrag.'; L('Sparziel anlegen', { href: '#mehr/goals', icon: '🎯' }); return done('sparen'); }
      R.value = A; R.big = fm0(A); R.bigLabel = 'pro Monat verteilt';
      R.title = G.enough ? 'Das reicht für alle Termine.' : `Für alle Termine fehlen ca. ${fm0(G.need - A)} pro Monat.`;
      R.text = G.goals.slice(0, 4).map(g => `${g.name}: ${fm0(g.give)}${g.months ? ` (fertig in ca. ${g.months} Mon.)` : ''}${g.due && !g.ok ? ' – Termin wackelt' : ''}`).join(' · ') + (G.rest > 0 ? ` · Übrig: ${fm0(G.rest)}.` : '.');
      R.tone = G.enough ? 'ok' : 'warn';
      L('Sparziele', { href: '#mehr/goals', icon: '🎯' });
      return done('sparen');
    }

    // 11) Schulden
    if ((ent && ent.kind === 'debt') || has(Q, ['schuld', 'schulden', 'kredit', 'darlehen', 'restschuld', 'raten', 'tilgung', 'abbezahlt', 'schuldenfrei', 'abzahlen'])) {
      R.intent = 'schulden';
      const ds = (c.debts || []).filter(d => !ent || ent.kind !== 'debt' || d.id === ent.x.id || d.name === ent.name);
      if (!ds.length) { R.title = 'Keine Schulden eingetragen.'; R.text = 'Wenn du Raten hast, trag sie unter Schulden ein. Dann rechnet CentPilot die Restschuld.'; L('Schulden', { href: '#mehr/debts', icon: '🏦' }); return done('schulden'); }
      const rest = r2(ds.reduce((a, d) => a + d.rest, 0)), rate = r2(ds.filter(d => d.rest > 0).reduce((a, d) => a + (+d.rate || 0), 0)), months = Math.max(0, ...ds.map(d => d.months || 0));
      R.value = rest; R.big = fm(rest); R.bigLabel = ent && ent.kind === 'debt' ? `Rest ${ent.name}` : `Restschuld · ${ds.length} ${ds.length === 1 ? 'Eintrag' : 'Einträge'}`;
      R.title = rest <= 0 ? 'Schuldenfrei 🎉' : `Noch ${fm0(rest)} offen.`;
      if (rest > 0 && months && has(Q, ['wann', 'schuldenfrei', 'abbezahlt'])) { R.big = mLabel(MP.addMonths(c.cur, months)); R.bigLabel = `schuldenfrei, noch ${fm0(rest)} offen`; R.title = `Schuldenfrei voraussichtlich im ${mLabel(MP.addMonths(c.cur, months))}.`; }
      R.text = rest <= 0 ? 'Alle eingetragenen Schulden sind abbezahlt.' : `Raten zusammen ${fm(rate)} pro Monat.${months ? ` Bei gleichen Raten schuldenfrei in ca. ${months} ${months === 1 ? 'Monat' : 'Monaten'} (${mLabel(MP.addMonths(c.cur, months))}).` : ''}`;
      R.tone = rest <= 0 ? 'ok' : 'info';
      if (ent && ent.kind === 'debt') L(`${ent.name} ansehen`, { act: 'entEdit', arg: 'debts|' + ent.i, icon: '🏦' });
      L('Schulden', { href: '#mehr/debts', icon: '🏦' });
      return done('schulden');
    }

    // 12) Sparziele
    if ((ent && ent.kind === 'goal') || has(Q, ['sparziel', 'sparziele', 'ziele', 'gespart', 'ruecklage'])) {
      R.intent = 'sparziele';
      const gs = (state.goals || []).filter(g => !ent || ent.kind !== 'goal' || g.name === ent.name);
      if (!gs.length) { R.title = 'Noch kein Sparziel.'; R.text = 'Ein Ziel, ein Betrag reicht für den Anfang. CentPilot rechnet aus, wie viel pro Monat nötig ist.'; L('Sparziel anlegen', { href: '#mehr/goals', icon: '🎯' }); return done('sparen'); }
      const saved = r2(gs.reduce((a, g) => a + (+g.saved || 0), 0)), target = r2(gs.reduce((a, g) => a + (+g.target || 0), 0));
      const pct = target ? Math.round(saved / target * 100) : 0;
      R.value = saved; R.big = `${pct} %`; R.bigLabel = `${fm0(saved)} von ${fm0(target)}`;
      if (gs.length === 1) {
        const g = gs[0], left = Math.max(0, (+g.target || 0) - (+g.saved || 0));
        let per = ''; if (g.due && left > 0) { const m = Math.max(1, (+g.due.slice(0, 4) - +now.slice(0, 4)) * 12 + (+g.due.slice(5, 7) - +now.slice(5, 7))); per = ` Bis ${g.due.slice(8)}.${g.due.slice(5, 7)}.${g.due.slice(0, 4)} sind das ca. ${fm0(left / m)} pro Monat.`; }
        R.title = left <= 0 ? `${g.name}: geschafft 🎉` : `${g.name}: noch ${fm0(left)}.`; R.text = `${fm0(g.saved)} von ${fm0(g.target)} gespart.${per}`;
        const gi = (state.goals || []).indexOf(g); if (gi >= 0) L(`${g.name} ansehen`, { act: 'entEdit', arg: 'goals|' + gi, icon: '🎯' });
      } else {
        R.title = `${gs.length} Sparziele: ${pct} % geschafft.`;
        R.text = gs.slice(0, 3).map(g => `${g.name} ${fm0(g.saved)}/${fm0(g.target)}`).join(', ') + '.';
      }
      R.tone = pct >= 100 ? 'ok' : 'info';
      L('Sparziele', { href: '#mehr/goals', icon: '🎯' });
      return done('sparen');
    }

    // 13) Wie steht mein Monat?
    if (has(Q, ['wie steht', 'wie laeuft', 'wie siehts', 'wie sieht', 'ampel', 'ueberblick', 'bilanz', 'status', 'monat', 'stand'])) {
      R.intent = 'monat'; R.value = c.rest;
      const word = { green: 'im Plan', yellow: 'wird eng', red: 'im Minus' }[c.light];
      R.big = c.rest >= 0 ? fm0(c.rest) : '−' + fm0(-c.rest); R.bigLabel = (c.rest >= 0 ? 'frei ' : 'fehlen ')+c.budgetLabel;
      R.title = `Dein Monat: ${word}.`;
      R.text = `${fm0(c.M.inc)} rein, ${fm0(c.M.exp)} raus. ${c.rest >= 0 ? `Etwa ${fm0(c.daily)} pro Tag ${c.budgetLabel}.` : 'Heute nichts Neues kaufen. Das reicht für heute.'}`;
      R.tone = c.light === 'red' ? 'bad' : c.light === 'yellow' ? 'warn' : 'ok';
      L('Heute', { href: '#heute', icon: '🧭' }); L('Umsätze', { href: '#umsaetze', icon: '🧾' });
      return done('budget');
    }

    // 14) Sonst: Wissen (Datenbank, Notizen, Einträge der App)
    return knowledge();
  function knowledge() {
    const hits = know(q, ctx, items);
    R.intent = 'wissen';
    if (!hits.length) {
      R.title = 'Dazu weiß ich noch nichts.'; R.text = 'Probier andere Wörter, z. B. „Abos“, „Gehalt“, „diese Woche“. Oder leg eine Notiz an: dann finde ich sie beim nächsten Mal.';
      L('Neue Notiz', { act: 'wNew', arg: '', icon: '📝' });
      return R;
    }
    const b = hits[0];
    R.title = b.title; R.text = b.src === 'Notiz' ? String(b.text).slice(0, 400) : b.text; R.src = b.src;
    if (b.art) { L('Ganzen Artikel lesen', { ...b.link, icon: '📘' }); (b.art.links || []).filter(x => x && /^#/.test(x.ziel || '')).forEach(x => L(x.label, { href: x.ziel, icon: '›' })); }
    else if (b.link && (b.link.href || b.link.act)) L(b.src === 'Notiz' ? 'Notiz öffnen' : 'Öffnen', { ...b.link, icon: b.icon });
    const note = hits.find(h => h.src === 'Notiz' && h !== b); if (note) L('Notiz: ' + note.title, { ...note.link, icon: '📝' });
    const art = hits.find(h => h.art && h !== b); if (art) L(art.title, { ...art.link, icon: '📘' });
    R.links = R.links.slice(0, 4);
    R.more = hits.slice(1).filter(h => !R.links.some(l => l.act && l.act === h.link.act && l.arg === h.link.arg)).slice(0, 6);
    return R;
  }
  }

  return { ask, amountOf, range: (q, now, future) => range(mkQ(q), now, future), know: (q, ctx) => know(q, ctx), catOf: (q, s) => catOf(mkQ(q), s), entityOf: (q, s) => entityOf(mkQ(q), s), fold, near1 };
})();
if (typeof module !== 'undefined') module.exports = MP;
