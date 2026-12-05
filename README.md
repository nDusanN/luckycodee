# Lucky Kodee

Igra za JetBrains štand. Dva igrača igraju na telefonima kao kontrolerima, a veliki ekran prikazuje igru:

1. **Duel (30 s):** džojstik na telefonu. Na terenu su uvek 3 stikera sa stola. Svaki donosi +1 i na 5 s menja kretanje. Zlatni Kodee donosi +3.
2. **Slot:** pobednik vrti onoliko puta kolika je razlika u poenima. Ručku povlači na telefonu, a role se vrte na velikom ekranu.
3. **Duplo ili ništa:** pobednik na telefonu bira *Uzmi stikere* ili *Duplo*. Pitanje je na ekranu, a *Da* / *Ne* je na telefonu.

## Pokretanje na štandu
```
node server.mjs
```
1. Na laptopu otvori **http://localhost:8080** i prebaci prozor na veliki ekran (F11 / fullscreen).
2. Igrači skeniraju QR kod sa ekrana, upišu ime i pritisnu **Spreman sam**.

Treba samo Node 18+. Nema `npm install`.

**Mreža:** telefoni moraju biti na istoj Wi-Fi mreži kao laptop. Konferencijski Wi-Fi često blokira uređaje da vide jedan drugog. Najsigurnije je da laptop ili poseban ruter napravi hotspot i da igrači uđu na njega. Ime mreže i lozinku možeš staviti pored QR koda.

**Rezerva bez telefona:** igra radi i sa tastature, čak i kad je `index.html` otvoren kao fajl.
- Igrač 1 igra sa `W A S D`, igrač 2 sa strelicama.
- `Space`: start, ručka slota, nova igra.
- `U` / `R`: uzmi stikere / duplo.
- `D` / `N`: da / ne.

## Nagrade
- Svaki pogodak na slotu = 1 stiker te ikonice.
- Pogoci su planirani unapred i ravnomerno raspoređeni kroz spinove. Pobednik uvek dobije bar 1, a najviše 3 stikera (`minWins`, `maxWins`).
- Kodee i Supercharged AI stikeri su retki (`rareChance`).
- Tačan odgovor duplira, pa je maksimum 6 stikera po igri.

## Podešavanja (`js/config.js`)
- Trajanje runde, trajanje moći i broj stikera na terenu.
- Šanse slota, minimum i maksimum stikera, maksimum spinova.
- Stikeri u igri, Kodee rečenice i pitanja.

## Struktura
```
server.mjs          lokalni server: fajlovi + WebSocket za telefone (bez paketa)
index.html          veliki ekran
pad.html            kontroler na telefonu
css/tokens.css      brend tokeni (boje, fontovi, mere)
css/base.css        osnova, dugmad, gornja traka, pločice stikera, Kodee
css/screens.css     lobi, duel, rezultat, duplo ili ništa, kraj
css/slot.css        slot kabinet i ručka
css/pad.css         telefon
js/config.js        podešavanja i sadržaj
js/net.js           veza sa serverom (ekran i telefon)
js/powers.js        8 načina kretanja
js/duel.js          duel (canvas)
js/slot.js          slot: plan pogodaka + animacija rola
js/app.js           tok igre na velikom ekranu, mesta za igrače, rekord dana
js/pad.js           kontroler: džojstik, ručka, odluke
js/audio.js         sintetizovani zvuci
js/vendor/qrcode.js QR generator (MIT, Kazuhiko Arase)
assets/             stikeri i brend
test/               node test/run.mjs [shots]  ·  node test/e2e.mjs
archive/prototype/  stara verzija (samo za referencu)
```
