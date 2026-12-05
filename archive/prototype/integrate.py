from pathlib import Path
from base64 import b64encode
from html import escape
import json,re

root = Path(__file__).parent
page = (root / "index.html").read_text()

def put(old, new):
    global page
    assert page.count(old) == 1, old
    page = page.replace(old, new)

def asset(name):
    return 'data:image/svg+xml;base64,' + b64encode((root / "assets" / (name + ".svg")).read_bytes()).decode()

# Movement presets keep the controls unchanged. None moves an idle player.
moves = {
    "Air": ("Turbo", "Brži korak dok se krećeš."),
    "PyCharm": ("Zmijica", "Blago vijugaš dok se krećeš."),
    "CLion": ("Lavlji juriš", "Prvi sledeći pokret je kratak juriš."),
    "WebStorm": ("Oluja", "Krećeš se u naizmeničnim brzim naletima."),
    "IntelliJ IDEA": ("Navigacija", "Brže se krećeš dijagonalno."),
    "DataGrip": ("Mreža", "Ubrzavaš duž jedne ose."),
    "GoLand": ("Samo napred", "Ubrzanje raste dok se krećeš."),
    "PhpStorm": ("Server sprint", "Brži vodoravni korak."),
    "Rider": ("Vožnja", "Brži uspravni korak."),
    "RubyMine": ("Rudarski zalet", "Kratko ubrzaš čim pokupiš ikonu."),
    "RustRover": ("Rover", "Ujednačen brži korak i širi domet skupljanja."),
    "Junie": ("Pomoćnik", "Brži korak i kraće čekanje na sledećeg klona."),
}
move_css = (root / "home.css").read_text()
# Scope the lobby styling to the lobby even though the title element stays in the DOM.
move_css = move_css.replace(":has(.lucky-home)", ":has(.lucky-home:not([hidden]))")
mascot = asset("kodee")
catalog = json.loads((root / "products.json").read_text())
for p in catalog:
    if p["slug"] == "air":
        p["name"] = "Air"
    slug = "idea" if p["slug"] == "intellij-idea" else p["slug"]
    p.update(src=asset(slug),label=p["name"][:2],ability=moves[p["name"]][0],rules=moves[p["name"]][1])
order = ["Air", "PyCharm", "CLion", "WebStorm", "Junie"]
catalog.sort(key=lambda p: order.index(p["name"]) if p["name"] in order else len(order))
put("<title>TASTER NA TASTER — arkadni duel</title>", "<title>Lucky Kodee · Taster na taster</title>")
put('<p class="brandline">KLONIRAJ SE. POKUPI OBA.</p>', '<p class="brandline">LUCKY KODEE</p>')
put('<h2 class="phase-title" id="phase-title">KLONIRAJ SE.<br>POKUPI OBA.</h2>', '''<section class="lucky-home" id="lucky-home">
              <img class="lucky-mascot" alt="Kodee" src="''' + mascot + '''">
              <h2 class="lucky-wordmark">Lucky Kodee</h2>
              <p class="lucky-subtitle">Kloniraj se. Pokupi moć.</p>
              <a class="lucky-attribution" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">Kodee by JetBrains s.r.o. · CC BY 4.0</a>
            </section>
            <h2 class="phase-title" id="phase-title" hidden></h2>''')
put('<button class="start-button" id="start-button" type="button">IGRAJ · SPACE</button>', '''<button class="start-button" id="start-button" type="button">IGRAJ · SPACE</button>
            <button class="start-button" id="final-button" type="button" hidden>OTVORI FINALE</button>''')
put('      <div class="below" id="controls-note">', '''      <div class="power-board" aria-label="Moći igrača">
        <p id="power-left">Igrač 1 · Pokupi ikonu</p><p id="power-right">Igrač 2 · Pokupi ikonu</p>
      </div>
      <section id="lucky-final" class="lucky-final" aria-labelledby="lucky-final-title" hidden>
        <h2 id="lucky-final-title" tabindex="-1">Kodee finale</h2>
        <p id="sticker-count" role="status"></p>
        <div id="puzzle-root"></div>
        <section class="lucky-quiz" aria-labelledby="quiz-title">
          <h3 id="quiz-title">Jedno pitanje za bonus stiker</h3>
          <p id="quiz-question"></p>
          <button id="quiz-yes" type="button">DA</button>
          <button id="quiz-no" type="button">NE</button>
          <p id="quiz-result" role="status"></p>
        </section>
        <button id="redeem" type="button">Potvrdi predaju stikera</button>
      </section>
      <div class="below" id="controls-note">''')

guide = ''.join('<li><a href="' + escape(p["url"]) + '" target="_blank" rel="noopener"><img alt="" src="' + p["src"] + '">' + escape(p["name"]) + '</a><div><strong>' + escape(p["ability"]) + '.</strong> ' + escape(p["rules"]) + ' <span>' + escape(p["fact"]) + '</span></div></li>' for p in catalog)
put('      <p class="sr-only" id="announcer"', '<details class="product-guide"><summary>Moći i JetBrains proizvodi</summary><ul>'+guide+'</ul></details>\n      <p class="sr-only" id="announcer"')
put('    </style>', move_css + '''
      [hidden] { display:none !important; }
      .phase-card:has(.lucky-home:not([hidden])) {overflow:visible}
      .phase-card:has(.lucky-home:not([hidden])) .phase-copy {margin:.7em 0;color:#111;background:#fff8e7;padding:.35em;border-radius:5px}
      #final-button {background:#f6ce46;color:#151415;margin-left:.4em}
      .power-board {display:grid;grid-template-columns:1fr 1fr;gap:.5em;margin:.7em 0 0}
      .power-board p {margin:0;padding:.55em;border:2px solid currentColor;border-radius:5px;font-size:clamp(12px,1.35vw,18px);font-weight:750}
      #power-right {text-align:right}
      .lucky-final {margin:1.4em 0;padding:clamp(12px,3vw,24px);border:3px solid #161618;background:#fff8e7;border-radius:8px}
      .lucky-final h2 {margin-top:0}
      #sticker-count {font-size:clamp(18px,3vw,32px);font-weight:850}
      .lucky-quiz {margin:1em 0}
      .lucky-quiz button, #redeem {padding:.65em 1em;border:2px solid #151515;border-radius:5px;background:#fff;color:#151515;font-weight:850;min-height:44px}
      .lucky-quiz button:disabled,#redeem:disabled {opacity:.55}
      .product-guide {margin-top:1em}
      .product-guide li {display:grid;grid-template-columns:minmax(120px,1fr) 3fr;gap:10px;padding:.45em 0}
      .product-guide img {width:24px;height:24px;vertical-align:middle;margin-right:6px}
      .product-guide a {color:inherit}
      @media(max-width:540px) {
        #final-button {margin:.4em 0 0}
        .product-guide ul {padding:0}
        .product-guide li {grid-template-columns:1fr;gap:.35em}
      }
    </style>''')

puzzle = (root / "puzzle.js").read_text()
translations = {
 "Find the Kodee wildcard trio":"Složi Kodee trojku",
 "Select three tiles in one horizontal row. Kodee can stand in for any JetBrains product.":"Izaberi tri susedna polja u istom redu. Kodee može da zameni bilo koji proizvod.",
 "Puzzle board, 3 rows by 5 columns":"Slagalica, 3 reda i 5 kolona",
 "Look for a matching product on either side of Kodee.":"Potraži isti proizvod sa obe strane Kodeeja.",
 "Kodee · Wildcard":"Kodee · Džoker",
 "Row ${row}, column ${column}":"Red ${row}, kolona ${column}",
 "Kodee wildcard":"Kodee džoker",
 "of 3 tiles selected.":"od 3 polja izabrano.",
 "Deselect one tile before choosing another.":"Prvo poništi jedno polje.",
 "Not quite. Deselect a tile and try another trio.":"Još malo. Poništi izbor polja pa probaj ponovo.",
 "Solved — nice work! This optional puzzle is complete.":"Bravo! Kodee trojka je složena.",
}
for a,b in translations.items(): puzzle=puzzle.replace(a,b)

powers = (root / "powers.js").read_text()
powers = powers.replace("CLION_CHARGE_SPEED = 650", "CLION_CHARGE_SPEED = 510")
powers = powers.replace("    return result;\n  }", '''    const age = elapsed - player.powerSince;
    const others = {
      WebStorm: Math.sin(age * 11) > 0 ? 360 : 244,
      "IntelliJ IDEA": dx && dy ? 340 : 250,
      DataGrip: dx && dy ? 250 : 342,
      GoLand: 255 + Math.min(95, age * 60),
      PhpStorm: Math.abs(dx) > Math.abs(dy) ? 344 : 250,
      Rider: Math.abs(dy) > Math.abs(dx) ? 344 : 250,
      RubyMine: age < .8 ? 415 : 267,
      RustRover: 280,
      Junie: 295,
    };
    if (Object.hasOwn(others, player.power)) result.speed = others[player.power];
    return result;
  }''')

quiz = json.loads((root/"quiz.json").read_text())
quiz[2]["question"] = "All Products Pack obuhvata deset JetBrains IDE-ova."
quiz[2]["explanation"] = "All Products Pack obuhvata deset IDE-ova, među njima IntelliJ IDEA, PyCharm i WebStorm."
put("    <script>\n      (() => {", "    <script>\n"+powers+"\n"+puzzle+"\n      (() => {")
page, n = re.subn(r"const products = \[.*?\]\.map\(", lambda _: "const products = "+json.dumps(catalog,ensure_ascii=False)+".map(",page,count=1,flags=re.S)
assert n==1
put('        const ROUND_SECONDS = 30;', '        const questions = '+json.dumps(quiz,ensure_ascii=False)+';\n        const mascot = '+json.dumps(mascot)+';\n        const ROUND_SECONDS = 30;')
put('        const keys = new Set();', '''        const keys = new Set();
        const home = document.getElementById("lucky-home");
        const finalButton = document.getElementById("final-button");
        const final = document.getElementById("lucky-final");
        const puzzleRoot = document.getElementById("puzzle-root");
        const stickerCount = document.getElementById("sticker-count");
        const quizQuestion = document.getElementById("quiz-question");
        const quizResult = document.getElementById("quiz-result");
        const yes = document.getElementById("quiz-yes");
        const no = document.getElementById("quiz-no");
        const redeem = document.getElementById("redeem");
        const powerLabels = [document.getElementById("power-left"), document.getElementById("power-right")];
        let clearPuzzle;
        let roundWinner = null;
        let stickers = 0;
        let claimed = false;
        let answered = false;
        let questionIndex = 0;
        let question;
        let tiePriority = 0;

        function showStickers() {
          stickerCount.textContent = `Igrač ${roundWinner + 1} · ${stickers} ${stickers === 1 ? "stiker" : "stikera"}${claimed ? " · preuzeto" : ""}`;
        }

        function resetFinal() {
          clearPuzzle?.();
          clearPuzzle = null;
          roundWinner = null;
          stickers = 0;
          claimed = false;
          answered = false;
          final.hidden = true;
          finalButton.hidden = true;
          quizResult.textContent = "";
        }

        function openFinal() {
          if (roundWinner === null || !final.hidden) return;
          final.hidden = false;
          finalButton.hidden = true;
          showStickers();
          question = questions[questionIndex++ % questions.length];
          quizQuestion.textContent = question.question;
          yes.disabled = no.disabled = redeem.disabled = false;
          clearPuzzle = LuckyPuzzle.mount(puzzleRoot, products, mascot, () => yes.focus());
          document.getElementById("lucky-final-title").focus();
        }

        function answerQuiz(value) {
          if (final.hidden || answered || claimed) return;
          answered = true;
          yes.disabled = no.disabled = true;
          const correct = value === question.answer;
          if (correct) stickers += 1;
          quizResult.textContent = `${correct ? "Tačno. Dobijaš bonus stiker!" : "Ovog puta bez bonusa. Osvojeni stiker je tvoj."} ${question.explanation}`;
          showStickers();
          redeem.focus();
        }

        finalButton.addEventListener("click", openFinal);
        yes.addEventListener("click", () => answerQuiz(true));
        no.addEventListener("click", () => answerQuiz(false));
        redeem.addEventListener("click", () => {
          if (claimed || final.hidden) return;
          claimed = true;
          yes.disabled = no.disabled = redeem.disabled = true;
          showStickers();
        });''')
put('            scores[index].textContent = String(player.score);', '''            scores[index].textContent = String(player.score);
            const power = elapsed < player.powerUntil ? player.powerProduct : null;
            const status = power
              ? `Igrač ${index+1} · ${power.name} · ${power.ability} (${Math.ceil(player.powerUntil-elapsed)} s)`
              : `Igrač ${index+1} · Pokupi ikonu`;
            if (status !== powerLabels[index].textContent) powerLabels[index].textContent = status;''')
put('          keys.clear();\n          elapsed = 0;', '          resetFinal();\n          home.hidden = true;\n          keys.clear();\n          elapsed = 0;')
put('            player.cloneScore = 0;', '''            player.cloneScore = 0;
            player.power = null;
            player.powerProduct = null;
            player.powerSince = 0;
            player.powerUntil = 0;''')
put('          phaseTitle.textContent = result;', '''          phaseTitle.hidden = false;
          phaseTitle.textContent = result;
          roundWinner = left === right ? null : left > right ? 0 : 1;
          stickers = roundWinner === null ? 0 : 1;
          finalButton.hidden = roundWinner === null;''')
put(' · Poeni klonova ${players[0].cloneScore} : ${players[1].cloneScore}`;',
    ' · Poeni klonova ${players[0].cloneScore} : ${players[1].cloneScore}${roundWinner === null ? "" : " · Pobednik osvaja stiker"}`;')
put('          const speed = 250;\n          players.forEach', '          players.forEach')
put('            player.x = clamp(player.x + dx * speed * delta, PLAYER_RADIUS + 2, width - PLAYER_RADIUS - 2);\n            player.y = clamp(player.y + dy * speed * delta, PLAYER_RADIUS + 2, height - PLAYER_RADIUS - 2);', '''            const motion = LuckyPowers.step(player, dx, dy, elapsed, delta);
            player.x = clamp(player.x + motion.dx * motion.speed * delta, PLAYER_RADIUS + 2, width - PLAYER_RADIUS - 2);
            player.y = clamp(player.y + motion.dy * motion.speed * delta, PLAYER_RADIUS + 2, height - PLAYER_RADIUS - 2);''')
put('            if (elapsed - token.bornAt > TOKEN_LIFETIME) return false;', '            if (elapsed - token.bornAt >= TOKEN_LIFETIME) return false;')
put('              if (playerDistance <= PLAYER_RADIUS + 13)', '''              const reach = player.power === "RustRover" && elapsed < player.powerUntil ? 40 : PLAYER_RADIUS + 13;
              if (playerDistance <= reach)''')
put('            candidates.sort((a, b) => a.distance - b.distance);\n            const { player: winner, clone } = candidates[0];', '''            candidates.sort((a, b) => a.distance - b.distance ||
              Number(b.player.id === tiePriority) - Number(a.player.id === tiePriority));
            const { player: winner, clone } = candidates[0];
            if (candidates.some(candidate => candidate.player !== winner && candidate.distance === candidates[0].distance)) {
              tiePriority = 1 - tiePriority;
            }
            winner.powerProduct = token.product;
            winner.power = token.product.name;
            winner.powerSince = elapsed;
            winner.powerUntil = elapsed + 4;
            if (winner.power === "Junie") winner.cooldownUntil = Math.max(elapsed, winner.cooldownUntil - 2);''')
put('            announcer.textContent = `${token.product.name}, +1 za igrača', '            announcer.textContent = `${token.product.name} · ${token.product.ability}, +1 za igrača')
put('          players.forEach((player) => drawPlayerShape(player, player.x, player.y));', '''          players.forEach((player) => {
            drawPlayerShape(player, player.x, player.y);
            if (phase !== "running" || elapsed >= player.powerUntil) return;
            context.save();
            context.textAlign = "center";
            context.font = "800 20px system-ui";
            context.fillStyle = colors.ink;
            const marker = player.power === "CLion" ? "🦁" : player.power === "PyCharm" ? "🐍" : player.power === "Air" ? "⚡" : player.powerProduct.label;
            context.fillText(marker, player.x, Math.max(18, player.y - 23));
            context.restore();
          });''')
put('if (event.target instanceof Element && event.target.closest("a[href]")) return;', 'if (event.target instanceof Element && event.target.closest("button, a, summary")) return;')
put('            if (phase !== "running" && !event.repeat) startRound();', '''            if (phase === "ready" && !event.repeat) startRound();
            else if (phase === "finished" && !event.repeat) {
              if (roundWinner !== null && final.hidden) openFinal();
              else if (roundWinner === null || claimed || answered) startRound();
            }''')
put('          if (phase !== "running" && event.target !== startButton) startRound();', '          if (phase === "ready" && event.target === arena) startRound();')
put('          startButton.textContent = "REVANŠ · SPACE";', '          startButton.textContent = roundWinner === null ? "REVANŠ · SPACE" : "REVANŠ";')
(root / "lucky-kodee.html").write_text(page)
