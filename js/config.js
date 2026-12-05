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
  lobby: ["Skeniraj me telefonom!", "Dva igrača, jedan pobednik.", "Stikeri ne čekaju!"],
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
];
