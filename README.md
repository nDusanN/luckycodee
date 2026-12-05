# Lucky Kodee

Igra za JetBrains štand. Dva igrača igraju na telefonima kao kontrolerima (ili jedan protiv kompjutera), a veliki ekran prikazuje igru:

1. **Duel (30 s):** džojstik na telefonu. Na terenu su uvek 3 stikera sa stola. Svaki donosi +1 i na 5 s menja kretanje. Zlatni Kodee donosi +3.
2. **Slot:** pobednik vrti onoliko puta kolika je razlika u poenima, **najviše 5**. Ručku povlači na telefonu, a role se vrte na velikom ekranu.
3. **Duplo ili ništa:** pobednik na telefonu bira *Uzmi stikere* ili *Duplo*. Pitanje je na ekranu, a *Da* / *Ne* je na telefonu.

## Pokretanje na štandu
```
LK_PIN=4321 node server.mjs
```
1. Na laptopu otvori **http://localhost:8080** i prebaci prozor na veliki ekran (F11 / fullscreen). **Klikni jednom bilo gde na stranu** da se uključi zvuk (pretraživač ne pušta zvuk pre prvog klika; dugme za zvuk gore desno žuto pulsira i piše „Klikni za zvuk“ dok se to ne uradi). Uključen/isključen zvuk se pamti.
2. Igrači skeniraju QR kod sa ekrana, upišu ime i pritisnu **Spreman sam**. Ako je igrač sam: **Igraj protiv kompjutera** (na telefonu ili `B` na laptopu). Kompjuter ne juri sve: u svakoj igri završi sa nasumičnih 12–19 poena (`botScore` u `js/config.js`).
3. Osoblje na svom telefonu otvara **http://<ip-laptopa>:8080/admin** (adresa se ispiše u terminalu) i unosi PIN (`LK_PIN`, podrazumevano `1234`).

## Kraj igre
- Telefon pokazuje samo rezultat: osvojene stikere, poene i mesto na rang listi dana. Nema dugmeta za novu igru.
- Igrači su izbačeni iz igre; ko hoće ponovo, ponovo skenira QR i normalno igra.
- Revanš odmah (bez skeniranja) postoji samo posle nerešenog.
- Na laptopu se mesta oslobađaju odmah; posle 8 s (20 s kad se igra samo na tastaturi) ekran se vraća u lobi, a novi igrač koji skenira QR ga vraća odmah.

## Admin (`/admin`)
- **Sada:** šta je na ekranu, ko igra; dugme da se igra prekine i mesta oslobode.
- **Danas:** podeljeno stikera, odigranih igara, prosek po igri i po nagradi, ishodi.
- **Stikeri na stanju:** isključen stiker igra ne daje (na ekranu piše „nema na stanju“). Uz svaki: koliko je podeljeno danas.
- **Nagrade po pobedi:** koliko često pobednik dobija 1, 2 ili 3 stikera (manje / srednje / više) i prosek koji iz toga ispada (npr. 1,5). Brza dugmad za prosek 1,2 / 1,5 / 2 / 2,5. Udeo retkih stikera.
- **Rang lista danas** i **po danima**.

## Čuvanje podataka
Server čuva rang listu, podeljene stikere i podešavanja u `data/lucky-kodee.json` (upis je atoman, prethodna verzija ostaje kao `.bak`). Restart servera, laptopa ili osvežavanje ekrana ništa ne briše; ako veza ekrana sa serverom pukne, završene igre čekaju u pretraživaču i šalju se čim se veza vrati. Bez servera (`index.html` kao fajl) isto se čuva u pretraživaču.

Treba samo Node 18+. Nema `npm install`.

**Mreža:** telefoni moraju biti na istoj Wi-Fi mreži kao laptop. Konferencijski Wi-Fi često blokira uređaje da vide jedan drugog. Najsigurnije je da laptop ili poseban ruter napravi hotspot i da igrači uđu na njega. Ime mreže i lozinku možeš staviti pored QR koda.

**Rezerva bez telefona:** igra radi i sa tastature, čak i kad je `index.html` otvoren kao fajl.
- Igrač 1 igra sa `W A S D`, igrač 2 sa strelicama.
- `Space`: start, ručka slota, nova igra.
- `B`: igrač 1 (WASD) protiv kompjutera.
- `U` / `R`: uzmi stikere / duplo, `D` / `N`: da / ne. Kad pobednik nema telefon, to su i dugmad na ekranu (može mišem).

## Nagrade
- Svaki pogodak na slotu = 1 stiker te ikonice.
- Broj stikera (1, 2 ili 3) se izvlači po težinama iz admina, ali ne više od broja spinova. Pogoci su ravnomerno raspoređeni kroz spinove.
- Kodee i Supercharged AI stikeri su retki (udeo podešava admin). Isključeni stikeri se nikad ne dele.
- Tačan odgovor duplira, pa je maksimum 6 stikera po igri. Kompjuter ne nosi stikere i nije na rang listi.

## Podešavanja (`js/config.js`)
- Trajanje runde, trajanje moći i broj stikera na terenu.
- Maksimum spinova (5), koliko dugo kraj ostaje na ekranu, ponašanje kompjutera.
- Stikeri u igri, Kodee rečenice i pitanja.

## Struktura
```
server.mjs          lokalni server: fajlovi + WebSocket za telefone (bez paketa)
index.html          veliki ekran
pad.html            kontroler na telefonu
admin.html          admin za osoblje štanda
css/tokens.css      brend tokeni (boje, fontovi, mere)
css/base.css        osnova, dugmad, gornja traka, pločice stikera, Kodee
css/screens.css     lobi, duel, rezultat, duplo ili ništa, kraj
css/slot.css        slot kabinet i ručka
css/pad.css         telefon
js/config.js        podešavanja i sadržaj
js/ledger.js        dnevna evidencija (rang lista, stikeri); isti kod na serveru i ekranu
js/admin.js         admin stranica
css/admin.css       admin stranica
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
