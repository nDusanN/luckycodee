/*
 * Lucky Kodee: sva podešavanja i sadržaj na jednom mestu.
 * Osoblje štanda menja samo ovaj fajl. Nagrade, stikere na stanju i težinu kompjutera
 * podešava admin na /admin (čuva se na serveru).
 */
window.LK = window.LK || {};

LK.config = {
  duel: {
    roundSeconds: 30,
    powerSeconds: 5,        // koliko traje moć posle pokupljenog stikera
    baseSpeed: 270,         // px/s pri punom otklonu džojstika
    onField: 3,             // uvek tačno toliko stikera na terenu
    respawnDelay: 0.5,      // s do pojave novog stikera
    kodeeEvery: 9,          // s, otprilike koliko često se pojavi zlatni Kodee (+3)
    kodeeLifetime: 4,
  },
  slot: {
    maxSpins: 5,            // spinova = razlika u poenima, ali najviše 5
    spinBaseMs: 1150,
    reelStaggerMs: 240,
    teaseMs: 900,
  },
  leaderboardSize: 5,
  finalSeconds: 8,          // koliko kraj ostaje na velikom ekranu kad igrači imaju telefone
  finalSecondsLocal: 20,    // ... a koliko kad se igra samo na laptopu (nema telefona da pokaže nagradu)
  botName: "Kompjuter",
  /* Kompjuter ne juri sve: svaka igra dobije nasumičan cilj u ovom opsegu i do njega stiže
     ravnomerno kroz rundu. Kad ga dostigne, više ne kupi stikere. */
  botScore: [12, 19],
  /* Težinu bira osoblje u adminu (Lako / Normalno / Teško). Normalno = botScore. */
  botLevels: { easy: [8, 14], normal: [12, 19], hard: [17, 23] },
  /* Kad pobednik ode (ili mu se ugasi telefon), igra ne čeka zauvek. Sekunde bez akcije: */
  idle: {
    slot: 10,   // ručka se sama povuče
    offer: 15,  // „Duplo ili ništa?“ → stikeri su automatski njegovi (Uzmi)
    quiz: 20,   // nema odgovora → isteklo vreme (kao netačan odgovor)
    draw: 25,   // posle nerešenog niko ne traži revanš → nazad u lobi
  },
};

/* Stikeri sa stola. `move` = kretanje u duelu (js/powers.js), `tile` = pozadina polja u slotu. */
LK.products = [
  { id: "pycharm",  name: "PyCharm",       tile: "#14B86E", move: "snake",     power: "Zmija",     rule: "Ne možeš da staneš. Vijugaš i vučeš rep." },
  { id: "clion",    name: "CLion",         tile: "#FF318C", move: "lion",      power: "Lav",       rule: "Šunjaš se, pa skočiš trostrukom brzinom." },
  { id: "kotlin",   name: "Kotlin",        tile: "#9D3BFF", move: "turbo",     power: "Turbo",     rule: "Juriš 60% brže." },
  { id: "junie",    name: "Junie",         tile: "#5BC23A", move: "autopilot", power: "Autopilot", rule: "Pusti džojstik i Junie te vozi do stikera." },
  { id: "webstorm", name: "WebStorm",      tile: "#07A6E0", move: "lightning", power: "Munja",     rule: "Sevaš skokovima napred." },
  { id: "goland",   name: "GoLand",        tile: "#3D5BFF", move: "tunnel",    power: "Tunel",     rule: "Prolaziš kroz zid na drugu stranu." },
  { id: "rider",    name: "Rider",         tile: "#F2A900", move: "drift",     power: "Drift",     rule: "Ubrzavaš kao auto i proklizavaš." },
  { id: "idea",     name: "IntelliJ IDEA", tile: "#FE2857", move: "magnet",    power: "Magnet",    rule: "Stikeri u blizini lete ka tebi." },
].map((p) => ({ ...p, src: `assets/products/${p.id}.svg`, prize: `${p.name} stiker`, weight: 10 }));

LK.kodee = { id: "kodee", name: "Kodee", tile: "#6B57FF", src: "assets/brand/kodee.svg", prize: "Kodee stiker" };

/* Slot: obični stikeri + JetBrains, a retki su Kodee (džoker) i Supercharged AI. */
LK.slotSymbols = [
  ...LK.products,
  { id: "jetbrains", name: "JetBrains", tile: "#FC801D", src: "assets/products/jetbrains.svg", prize: "JetBrains stiker", weight: 10 },
  { id: "ai", name: "Supercharged AI", tile: "#E9E9EE", src: "assets/products/ai.svg", prize: "Supercharged AI stiker", weight: 3, rare: true },
  { ...LK.kodee, weight: 3, wild: true, rare: true },
];

/* Linije isplate: red (0 gore, 1 sredina, 2 dole) za svaku od 5 rola. */
LK.paylines = [
  [1, 1, 1, 1, 1],
  [0, 0, 0, 0, 0],
  [2, 2, 2, 2, 2],
  [0, 1, 2, 1, 0],
  [2, 1, 0, 1, 2],
];

/* Kodee kao domaćin. Nasumično se bira jedna rečenica. */
LK.kodeeSays = {
  lobby: ["Skeniraj me telefonom!", "Dva igrača, jedan pobednik.", "Stikeri ne čekaju!", "Sakupi ih sve!", "Svaki IDE, druga moć."],
  ready: ["Spremni? Kreće za tren!", "Telefoni u ruke!"],
  win: ["Bravo! Ručka te čeka.", "Šampion! Idemo na slot."],
  draw: ["Nerešeno! Revanš?", "Isti rezultat. Još jednom!"],
  spin: ["Povuci ručku na telefonu!", "Hajde, povuci!"],
  hit: ["Spojeno!", "Jackpot vibracije!", "To je to!"],
  miss: ["Skoro! Probaj opet.", "Sledeći je tvoj."],
  offer: ["Duplo ili ništa?", "Rizikuješ?"],
  quiz: ["Da ili ne?", "Razmisli dobro."],
  doubled: ["Duplo! Svaka čast."],
  lost: ["Ups. Sledeći put!"],
  kept: ["Pametno. Stikeri su tvoji."],
  none: ["Ovaj put ništa. Revanš?"],
};

/* Bonus pitanja: odgovor je DA (true) ili NE (false). */
LK.quiz = [
  { q: "Kotlin je programski jezik koji je napravio JetBrains.", a: true, why: "Kotlin je nastao u JetBrainsu, a prva stabilna verzija izašla je 2016." },
  { q: "Kodee je maskota programskog jezika Kotlin.", a: true, why: "Kodee je zvanična maskota Kotlina." },
  { q: "PyCharm je JetBrainsov IDE prvenstveno namenjen za PHP.", a: false, why: "PyCharm je za Python. Za PHP postoji PhpStorm." },
  { q: "WebStorm je JetBrainsov IDE za JavaScript i TypeScript.", a: true, why: "WebStorm je namenjen JavaScriptu i TypeScriptu." },
  { q: "Rider je JetBrainsov IDE za razvoj u Rustu.", a: false, why: "Rider je za .NET. Za Rust postoji RustRover." },
  { q: "CLion je JetBrainsov IDE za C i C++.", a: true, why: "CLion je IDE za C i C++." },
  { q: "GoLand je JetBrainsov IDE za programski jezik Go.", a: true, why: "GoLand je namenjen Go jeziku." },
  { q: "Junie je programski jezik koji je napravio JetBrains.", a: false, why: "Junie je JetBrainsov AI agent za kodiranje." },
  { q: "IntelliJ IDEA podržava razvoj u Javi i Kotlinu.", a: true, why: "IntelliJ IDEA je JetBrainsov IDE za JVM jezike kao što su Java i Kotlin." },
  { q: "JetBrains je osnovan u Pragu.", a: true, why: "JetBrains je osnovan 2000. godine u Pragu." },
  { q: "TeamCity je JetBrainsov alat za kontinuiranu integraciju (CI/CD).", a: true, why: "TeamCity je JetBrainsov CI/CD server." },
  { q: "PhpStorm je JetBrainsov programski jezik.", a: false, why: "PhpStorm je IDE za PHP, a PHP je jezik." },
  { q: "YouTrack je JetBrainsov alat za praćenje zadataka i projekata.", a: true, why: "YouTrack služi za praćenje zadataka i upravljanje projektima." },
  { q: "DataGrip je JetBrainsov IDE za Ruby.", a: false, why: "DataGrip je za baze podataka i SQL. Za Ruby postoji RubyMine." },
  // Proizvodi
  { q: "RustRover je JetBrainsov IDE za Ruby.", a: false, why: "RustRover je za Rust. Za Ruby postoji RubyMine." },
  { q: "RubyMine je JetBrainsov IDE za Python.", a: false, why: "RubyMine je za Ruby i Rails. Za Python postoji PyCharm." },
  { q: "DataSpell je JetBrainsov IDE za data science i analizu podataka.", a: true, why: "DataSpell je namenjen radu sa podacima, notebook-ovima i Pythonom." },
  { q: "ReSharper je JetBrainsova ekstenzija za Visual Studio.", a: true, why: "ReSharper pomaže .NET developerima unutar Visual Studija." },
  { q: "Qodana je JetBrainsov AI chatbot.", a: false, why: "Qodana je platforma za statičku analizu i kvalitet koda." },
  { q: "JetBrains Toolbox App služi za instaliranje i ažuriranje JetBrains IDE-ova.", a: true, why: "Toolbox App na jednom mestu instalira, ažurira i pokreće sve JetBrains IDE-ove." },
  { q: "Gradle je JetBrainsov alat za build.", a: false, why: "Gradle pravi firma Gradle Inc. JetBrains je doprineo Kotlin DSL za Gradle." },
  { q: "Android Studio je zasnovan na IntelliJ IDEA platformi.", a: true, why: "Google je Android Studio napravio na osnovu IntelliJ IDEA." },
  { q: "Fleet je JetBrainsov editor koji se i danas aktivno razvija.", a: false, why: "Fleet je ugašen u decembru 2025, a njegova platforma živi dalje u Airu." },
  // Kotlin
  { q: "Google je 2019. proglasio Kotlin preporučenim jezikom za Android.", a: true, why: "Na Google I/O 2019 Android je postao „Kotlin-first”." },
  { q: "Kotlin može da se koristi samo za Android aplikacije.", a: false, why: "Kotlin radi i na serveru, webu i desktopu, a Kotlin Multiplatform deli kod između Androida i iOS-a." },
  { q: "Kotlin je dobio ime po ostrvu.", a: true, why: "Ime je po ostrvu Kotlin kod Sankt Peterburga, kao što je Java ostrvo." },
  { q: "Ktor je Kotlin framework za pravljenje veb servera i klijenata.", a: true, why: "Ktor je JetBrainsov asinhroni framework za server i klijent u Kotlinu." },
  { q: "Compose Multiplatform je JetBrainsov framework za baze podataka.", a: false, why: "Compose Multiplatform je za korisnički interfejs na Androidu, iOS-u, desktopu i webu." },
  // AI
  { q: "U Airu mogu da rade i AI agenti drugih firmi, ne samo Junie.", a: true, why: "Air hostuje Junie, Claude, Codex, Gemini i druge agente preko ACP-a." },
  { q: "ACP, protokol za AI agente u editorima, JetBrains je razvio potpuno sam.", a: false, why: "ACP (Agent Client Protocol) zajedno razvijaju JetBrains i Zed." },
  { q: "JetBrains je svoj AI model za kod, Mellum, objavio kao open source.", a: true, why: "Mellum je od 2025. otvoren i dostupan na Hugging Face-u." },
  // Studenti i zajednica
  { q: "Studenti mogu besplatno da koriste JetBrains IDE-ove dok studiraju.", a: true, why: "Studentska licenca je besplatna za nekomercijalnu upotrebu i uključuje sve IDE-ove." },
  { q: "Posle diplome bivši studenti gube svaki popust i plaćaju punu cenu.", a: false, why: "Bivši studenti dobijaju 40% popusta na ličnu pretplatu." },
  { q: "WebStorm se plaća čak i kad ga koristiš za lične projekte.", a: false, why: "WebStorm je od 2024. besplatan za nekomercijalnu upotrebu, kao i Rider." },
  { q: "JetBrains Academy je platforma za učenje programiranja.", a: true, why: "JetBrains Academy nudi kurseve programiranja, i to direktno u IDE-u." },
  { q: "JetBrains nema nijednu kancelariju u Srbiji.", a: false, why: "JetBrains ima kancelariju u Beogradu." },
  { q: "JetBrains nudi studentske prakse i u Srbiji.", a: true, why: "Srbija je među lokacijama za prakse na internship.jetbrains.com." },
  { q: "Campus Ambassador je JetBrainsov program za studente.", a: true, why: "Ambasadori drže meetup-ove i radionice, a dobijaju mentore, swag i prednost za praksu." },
  // Air, Junie i „čekaj, to može?“ funkcije IDE-a
  { q: "U Airu može da radi samo jedan AI agent u isto vreme.", a: false, why: "Air pokreće više agenata jedan pored drugog i prati i pregleda njihov rad na jednom mestu." },
  { q: "Air agentima daje alate IDE-a, pa prave manje grešaka i troše manje tokena.", a: true, why: "Agenti koriste determinističke alate IDE-a (pretraga, refaktorisanje, inspekcije) umesto da pogađaju." },
  { q: "Junie može sam da pokrene testove i proveri da li njegova izmena radi.", a: true, why: "Junie pokreće testove i build i ispravlja kod dok ne prođe." },
  { q: "Junie Lite se plaća čim ga prvi put pokreneš.", a: false, why: "Junie Lite je besplatan, pa svako može da proba AI agenta u IDE-u." },
  { q: "Dvostruki Shift u JetBrains IDE-u pretražuje sve: fajlove, klase, akcije i podešavanja.", a: true, why: "To je Search Everywhere, jedna prečica za sve." },
  { q: "Local History može da vrati obrisan fajl čak i kad projekat nije u Gitu.", a: true, why: "IDE sam pamti istoriju izmena fajlova, nezavisno od Gita." },
  { q: "Kad preimenuješ klasu preko Refactor → Rename, moraš ručno da popraviš sva mesta gde se koristi.", a: false, why: "IDE sam menja svako mesto gde se klasa koristi, bezbedno i u celom projektu." },
  { q: "IntelliJ IDEA ume da prevede Java fajl u Kotlin jednim potezom.", a: true, why: "Akcija Convert Java File to Kotlin File radi baš to." },
  { q: "Alt+Enter u JetBrains IDE-u nudi brze popravke za kod na kom je kursor.", a: true, why: "Alt+Enter (⌥⏎ na Macu) je najpoznatija prečica: popravke, uvoz, refaktorisanje." },
];

/* Stikeri dodati iz admina (slika + ime + boja + moć). Čuva ih server (data/stickers/),
   a ekran ih ovde ubacuje u duel i u slot. Ugrađeni stikeri ostaju u LK.baseProducts / LK.baseSlotSymbols. */
LK.baseProducts = LK.products.slice();
LK.baseSlotSymbols = LK.slotSymbols.slice();
LK.customStickers = [];
LK.customSticker = function customSticker(c) {
  const like = LK.baseProducts.find((p) => p.move === c.move) || LK.baseProducts[0];
  return {
    id: c.id, name: c.name, tile: c.tile, src: c.src, move: like.move, power: like.power, rule: like.rule,
    prize: `${c.name} stiker`, weight: c.rare ? 3 : 10, rare: !!c.rare, custom: true,
  };
};
LK.applyCustomStickers = function applyCustomStickers(list) {
  LK.customStickers = (Array.isArray(list) ? list : []).map(LK.customSticker);
  const normal = LK.customStickers.filter((s) => !s.rare);
  const rare = LK.customStickers.filter((s) => s.rare);
  LK.products = [...LK.baseProducts, ...normal]; // retki su samo u slotu, kao Kodee i AI
  const i = LK.baseSlotSymbols.findIndex((s) => s.rare);
  LK.slotSymbols = [...LK.baseSlotSymbols.slice(0, i), ...normal, ...LK.baseSlotSymbols.slice(i), ...rare];
};
