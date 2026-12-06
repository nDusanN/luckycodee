# Lucky Kodee

Igra za JetBrains štand. Dva igrača igraju na telefonima kao kontrolerima (ili jedan protiv kompjutera), a veliki ekran prikazuje igru:

1. **Duel (30 s):** džojstik na telefonu. Na terenu su uvek 3 stikera sa stola. Svaki donosi +1 i na 5 s menja kretanje. Zlatni Kodee donosi +3.
2. **Slot:** pobednik vrti onoliko puta kolika je razlika u poenima, **najviše 5**. Ručku povlači na telefonu, a role se vrte na velikom ekranu.
3. **Duplo ili ništa:** pobednik na telefonu bira *Uzmi stikere* ili *Duplo*. Pitanje je na ekranu, a *Da* / *Ne* je na telefonu.

Iznad kartica u lobiju piše **„Sakupi ih sve. Svaka ti daje drugu moć.“**: hint da svaka ikonica u duelu menja kako se krećeš, i to na način koji ima veze sa proizvodom.

Kako je igra napravljena u JetBrains Airu (Codex, Junie, Claude), opisano je u [AIR.md](AIR.md).

## Pokretanje na štandu
**Dvoklik na `Lucky Kodee.command`.** Veliki ekran se otvori sam, a PIN za admin se ispiše u prozoru terminala (napravi se jednom i ostaje isti, `data/pin.txt`). Ako konferencijski Wi-Fi ne pušta telefone: dvoklik na `Lucky Kodee (bilo koja mreža).command`.

Ručno: `node server.mjs` (isti PIN iz `data/pin.txt`; drugi PIN: `LK_PIN=4321 node server.mjs`)

1. Veliki ekran je **http://localhost:8080**. Prebaci prozor na veliki ekran (⌃⌘F, ceo ekran). Kad se pokrene dvoklikom na `Lucky Kodee.command`, ekran se otvara u posebnom Chrome prozoru i **zvuk radi odmah**, bez klika. Ako dugme za zvuk gore desno žuto pulsira i piše „Klikni za zvuk“ (npr. strana je otvorena ručno ili nema Chrome-a), **klikni jednom bilo gde na stranu**. Zvuk je uvek uključen kad se strana otvori. Isključivanje dugmetom važi samo do osvežavanja.
2. Igrači skeniraju QR kod sa ekrana, upišu ime i pritisnu **Spreman sam**. Ako je igrač sam: **Igraj protiv kompjutera** (na telefonu ili `B` na laptopu). Kompjuter ne juri sve: u svakoj igri završi sa nasumičnih 12–19 poena (`botScore` u `js/config.js`).
3. Osoblje na svom telefonu otvara admin: u lobiju pritisni **A** na laptopu i skeniraj QR (ili **http://<ip-laptopa>:8080/admin**), pa upiši PIN.
4. **Bez telefona:** `Space` za dvoje na tastaturi, `B` protiv kompjutera. Pre starta igrači upišu imena na ekranu (idu na rang listu).

## Kad pobednik ode
Igra ne čeka zauvek (`idle` u `js/config.js`): ručka slota se sama povuče posle 10 s, „Duplo ili ništa?“ posle 15 s znači *Uzmi*, pitanje bez odgovora 20 s je isteklo vreme, a posle nerešenog bez revanša ekran se za 25 s vraća u lobi. Odbrojavanje se vidi na ekranu.

## Kraj igre
- Telefon pokazuje samo rezultat: osvojene stikere, poene i mesto na rang listi dana. Nema dugmeta za novu igru.
- Igrači su izbačeni iz igre; ko hoće ponovo, ponovo skenira QR i normalno igra.
- Revanš odmah (bez skeniranja) postoji samo posle nerešenog.
- Na laptopu se mesta oslobađaju odmah; posle 8 s (20 s kad se igra samo na tastaturi) ekran se vraća u lobi, a novi igrač koji skenira QR ga vraća odmah.

## Admin (`/admin`)
- **Sada:** šta je na ekranu, ko igra; dugme da se igra prekine i mesta oslobode.
- **Danas:** podeljeno stikera, odigranih igara, prosek po igri i po nagradi, ishodi.
- **Stikeri na stanju:** isključen stiker igra ne daje (na ekranu piše „nema na stanju“). Uz svaki: koliko je podeljeno danas.
- **Dodaj novi stiker:** slika (PNG, JPG, WebP ili SVG, do 1 MB; veće slike telefon sam smanji), ime, boja polja i moć u duelu (jedna od 8 postojećih). *Redak* stiker je samo u slotu, kao Kodee. Novi stiker odmah ulazi u duel i slot, a *Obriši* ga uklanja. Slike se čuvaju u `data/stickers/`.
- **Nagrade po pobedi:** koliko često pobednik dobija 1, 2 ili 3 stikera (manje / srednje / više) i prosek koji iz toga ispada (npr. 1,5). Brza dugmad za prosek 1,2 / 1,5 / 2 / 2,5. Udeo retkih stikera.
- **Događaj:** naziv događaja (gornja traka na ekranu), težina kompjutera (Lako 8–14 / Normalno 12–19 / Teško 17–23 poena).
- **Osveži veliki ekran** sa telefona (rang lista i stikeri ostaju).
- **Kad nešto zapne:** kratka uputstva za osoblje (telefon ne može da uđe, nestalo stikera, nema zvuka…).
- **Rang lista danas** i **po danima**.

## Čuvanje podataka
Server čuva rang listu, podeljene stikere i podešavanja u `data/lucky-kodee.json` (upis je atoman, prethodna verzija ostaje kao `.bak`). Restart servera, laptopa ili osvežavanje ekrana ništa ne briše; ako veza ekrana sa serverom pukne, završene igre čekaju u pretraživaču i šalju se čim se veza vrati. Bez servera (`index.html` kao fajl) isto se čuva u pretraživaču.

Treba samo Node 18+. Nema `npm install`. Fontovi su u projektu (`assets/fonts/`), pa sve izgleda isto i bez interneta.

**Mreža:** bez ičega, telefoni moraju biti na istoj Wi-Fi mreži kao laptop. Konferencijski Wi-Fi često blokira uređaje da vide jedan drugog.

**Telefoni na bilo kojoj mreži (tunel):** laptop treba samo internet, a telefoni mogu biti na bilo kom Wi-Fi-ju ili mobilnim podacima.
```
brew install cloudflared          # jednom
LK_TUNNEL=1 node server.mjs
```
Server dobije javnu adresu `https://….trycloudflare.com` (besplatno, bez naloga) i QR kod na ekranu se sam prebaci na nju za par sekundi. Adresa za admin se ispiše u terminalu. Tunel se ne pokreće sa PIN-om 1234 (admin bi bio dostupan sa interneta); posle 5 pogrešnih PIN-ova ta adresa čeka minut. Adresa je nova pri svakom pokretanju. Džojstik ide preko interneta, pa kasni malo više nego na lokalnom Wi-Fi-ju (obično 30–100 ms).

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
Lucky Kodee.command               dvoklik: pokretanje na štandu (ista Wi-Fi mreža)
Lucky Kodee (bilo koja mreža).command   dvoklik: telefoni preko interneta (tunel)
scripts/start.sh    zajedničko pokretanje (Node provera, PIN, otvaranje ekrana)
AIR.md              kako je igra napravljena u JetBrains Airu
server.mjs          lokalni server: fajlovi + WebSocket za telefone (bez paketa)
index.html          veliki ekran
pad.html            kontroler na telefonu
admin.html          admin za osoblje štanda
css/fonts.css       fontovi lokalno (assets/fonts/)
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
data/               evidencija i stikeri dodati iz admina (data/stickers/), ne ide u git
test/               node test/run.mjs [shots]  ·  node test/e2e.mjs
archive/prototype/  stara verzija (samo za referencu)
```
