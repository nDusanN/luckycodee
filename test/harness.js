/*
 * Test i demo režim velikog ekrana. Učitava ga js/app.js samo uz ?selftest ili ?demo=<ekran>.
 *   index.html?selftest   → logički testovi, rezultat u document.title i #selftest
 *   index.html?demo=lobby|duel|result|slot|bonus|quiz|final → ekran za screenshot (sinhrono)
 */
(function () {
  "use strict";
  const params = new URLSearchParams(location.search);
  const app = LK.app;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const sym = (id) => LK.slotSymbols.find((s) => s.id === id);
  const col = (a, b, c) => [sym(a), sym(b), sym(c)];
  const until = async (fn, ms = 15000) => { const t = Date.now(); while (!fn()) { if (Date.now() - t > ms) return false; await sleep(50); } return true; };

  async function selftest() {
    const out = [];
    const check = (ok, msg) => { out.push(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) throw new Error(msg); };
    // brže animacije za test
    Object.assign(LK.config.slot, { spinBaseMs: 150, reelStaggerMs: 30, teaseMs: 60 });

    try {
      /* ---------- podaci ---------- */
      check(LK.products.length === 8, "8 stikera u duelu (samo oni sa stola)");
      check(LK.products.every((p) => LK.moves[p.move]), "svaki stiker ima kretanje");
      check(new Set(LK.products.map((p) => p.move)).size === 8, "svako kretanje je različito");
      check(new Set(LK.slotSymbols.map((s) => s.tile)).size === LK.slotSymbols.length, "svaki simbol u slotu ima svoju boju pozadine");

      /* ---------- kretanja (analogni ulaz) ---------- */
      const world = () => ({ width: 800, height: 450, time: 0, tokens: [], speed: 270, sound() {} });
      const player = () => ({ x: 400, y: 225, vx: 0, vy: 0, r: 18, baseR: 18, heading: { x: 1, y: 0 }, fx: [], power: { s: {} } });
      const run = (move, input, frames = 30, w = world(), p = player()) => {
        const m = LK.moves[move];
        if (m.start) m.start(p, w);
        let maxStep = 0;
        for (let i = 0; i < frames; i += 1) {
          w.time += 1 / 60;
          const bx = p.x;
          const by = p.y;
          m.update(p, typeof input === "function" ? input(i) : input, 1 / 60, w);
          maxStep = Math.max(maxStep, Math.hypot(p.x - bx, p.y - by));
        }
        return { p, w, maxStep };
      };
      const base = run("none", { x: 1, y: 0 });
      check(run("none", { x: 0.5, y: 0 }).p.x - 400 < (base.p.x - 400) * 0.6, "džojstik je analogan (pola otklona = sporije)");
      check(run("turbo", { x: 1, y: 0 }).p.x - 400 > (base.p.x - 400) * 1.5, "Kotlin: turbo");
      check(run("snake", (i) => (i < 10 ? { x: 1, y: 0 } : { x: -1, y: 0 })).p.heading.x > 0, "PyCharm: zmija ne može nazad");
      check(run("snake", { x: 0, y: 0 }).p.x > 400, "PyCharm: zmija se kreće sama");
      check(run("lion", { x: 1, y: 0 }, 70).maxStep > (270 / 60) * 2.5, "CLion: lav skače");
      check(run("lightning", { x: 1, y: 0 }, 40).maxStep > 80, "WebStorm: munja");
      const mw = world(); mw.tokens = [{ x: 500, y: 225 }];
      run("magnet", { x: 0, y: 0 }, 20, mw);
      check(mw.tokens[0].x < 500, "IDEA: magnet");
      const tp = player(); tp.x = 790;
      check(run("tunnel", { x: 1, y: 0 }, 20, world(), tp).p.x < 100, "GoLand: tunel kroz zid");
      check(run("drift", (i) => (i < 30 ? { x: 1, y: 0 } : { x: 0, y: 0 }), 40).p.vx > 0, "Rider: drift klizi");
      const aw = world(); aw.tokens = [{ x: 600, y: 225 }];
      check(run("autopilot", { x: 0, y: 0 }, 30, aw).p.x > 450, "Junie: autopilot");

      /* ---------- slot: plan i raspodela ---------- */
      const E = LK.slotEngine;
      const S = LK.config.slot;
      void S;
      LK.settings = LK.ledger.normalizeSettings();
      let planOk = true;
      for (let n = 1; n <= 5; n += 1) {
        for (let c = 1; c <= 3; c += 1) {
          const p = E.plan(n, c);
          const hits = p.filter(Boolean).length;
          const want = Math.min(n, c);
          if (hits !== want) planOk = false;
          // ravnomerno: u svakom od `want` jednakih delova tačno jedan pogodak
          for (let s = 0; s < want; s += 1) {
            const from = Math.floor((s * n) / want);
            const to = Math.floor(((s + 1) * n) / want);
            if (p.slice(from, to).filter(Boolean).length !== 1) planOk = false;
          }
        }
      }
      check(planOk, "plan: broj pogodaka i ravnomerna raspodela (1–5 spinova, 1–3 stikera)");
      check(E.plan(1)[0] === true, "1 spin = garantovan stiker");
      // težine iz admina: prosek
      const Lg = LK.ledger;
      check(Math.abs(Lg.expected(Lg.weightsFor(1.5)) - 1.5) < 0.02 && Math.abs(Lg.expected(Lg.weightsFor(2.5)) - 2.5) < 0.02, "admin: prosek 1,5 i 2,5 daju tačne težine");
      let drawn = 0;
      for (let k = 0; k < 4000; k += 1) drawn += E.drawCount();
      out.push(`     prosek izvučenih stikera: ${(drawn / 4000).toFixed(2)} (cilj ${Lg.expected(LK.settings.weights).toFixed(2)})`);
      check(Math.abs(drawn / 4000 - Lg.expected(LK.settings.weights)) < 0.08, "izvučen broj stikera prati prosek iz admina");
      // stikeri van stanja nikad nisu dobitak
      LK.settings = Lg.normalizeSettings({ disabled: LK.slotSymbols.filter((x) => x.id !== "kotlin").map((x) => x.id) });
      let onlyKotlin = true;
      for (let k = 0; k < 200; k += 1) if (E.winSymbol().id !== "kotlin") onlyKotlin = false;
      check(onlyKotlin, "isključeni stikeri se ne dele");
      LK.settings = Lg.normalizeSettings({ disabled: LK.slotSymbols.map((x) => x.id) });
      check(E.plan(5).filter(Boolean).length === 0, "nijedan stiker na stanju → nema dobitka");
      LK.settings = Lg.normalizeSettings();
      // rang lista: isti rezultat deli mesto
      const day = Lg.emptyDay();
      const ranks = Lg.applyGame(day, { ts: 1, outcome: "kept", prizes: { kotlin: 2 }, players: [{ name: "A", score: 9, token: "t1", view: { v: "done" } }, { name: "Kompjuter", score: 12, bot: true }] });
      Lg.applyGame(day, { ts: 2, outcome: "none", prizes: {}, players: [{ name: "B", score: 12, token: "t2" }, { name: "C", score: 9, token: "t3" }] });
      check(ranks[0].rank === 1 && ranks[1] === null && Lg.rankOf(day, 9).rank === 2 && day.board.length === 3, "rang lista: kompjuter se ne upisuje, mesto se računa");
      check(day.given.kotlin === 2 && day.games === 2, "evidencija: podeljeni stikeri i broj igara");
      let sessOk = true;
      let rare = 0;
      let wins = 0;
      for (let k = 0; k < 300; k += 1) {
        const n = 1 + (k % 10);
        const sess = E.session(n);
        for (let i = 0; i < n; i += 1) {
          const r = sess.next();
          const hit = sess.schedule[i];
          if (hit !== !!r.prize) sessOk = false;
          if (r.wins.length !== (hit ? 1 : 0)) sessOk = false;
          if (hit && r.wins[0].symbol.prize !== r.prize) sessOk = false;
          if (r.prize) { wins += 1; if (r.symbol.rare) rare += 1; }
        }
      }
      check(sessOk, "svaki planirani pogodak = tačno jedna linija; promašaj = nijedna");
      out.push(`     retki stikeri: ${((rare / wins) * 100).toFixed(1)}% dobitaka`);
      check(rare / wins < 0.25, "retki stikeri (Kodee, AI) su zaista retki");

      /* ---------- tok bez telefona ---------- */
      app.showResult({ scores: [5, 5], winner: null, diff: 0 });
      check(app.state.screen === "result" && document.querySelector("#result-title").textContent === "Nerešeno", "nerešeno: nema slota");

      app.state.screen = "lobby";
      app.showResult({ scores: [14, 2], winner: 0, diff: 12 });
      check(app.state.spinsTotal === 5, "razlika 12 → najviše 5 spinova");
      app.state.screen = "lobby";
      app.showResult({ scores: [3, 2], winner: 0, diff: 1 });
      check(app.state.spinsTotal === 1, "razlika 1 → 1 spin");
      app.state.screen = "lobby";
      app.showResult({ scores: [9, 4], winner: 0, diff: 5 });
      check(app.state.spinsTotal === 5, "pobeda 9:4 = 5 spinova");
      app.openSlot();
      check(app.state.screen === "slot", "slot ekran");
      const planned = app.state.session.schedule.filter(Boolean).length;
      for (let i = 0; i < 5; i += 1) {
        app.pull();
        app.pull(); // dupli pritisak dok se vrti se ignoriše
        await until(() => !app.slot.spinning, 8000);
        await sleep(30);
      }
      const got = Object.values(app.state.prizes).reduce((a, b) => a + b, 0);
      check(got === planned, `stikera osvojeno = planirano (${got})`);
      check(app.state.spinsLeft === 0, "potrošeno tačno 5 spinova");
      check(await until(() => app.state.screen === "bonus", 4000), "posle spinova → duplo ili ništa");
      app.decide("risk");
      app.decide("keep"); // druga odluka se ignoriše
      check(!document.querySelector("#quiz").hidden, "duplo → pitanje na ekranu");
      const before = { ...app.state.prizes };
      app.answer(app.state.question.a);
      app.answer(!app.state.question.a);
      check(Object.keys(before).every((k) => app.state.prizes[k] === before[k] * 2), "tačan odgovor duplira (samo jednom)");
      check(await until(() => app.state.screen === "final", 5000) && document.body.dataset.outcome === "doubled", "kraj: duplo");
      check(document.querySelectorAll("#final-ranks li").length === 2, "kraj: mesto na rang listi za oba igrača");
      check(app.store.day.games >= 1 && Object.values(app.store.day.given).reduce((a, b) => a + b, 0) === got * 2, "upisano: duplirani stikeri u evidenciji");

      app.state.screen = "lobby";
      app.showResult({ scores: [3, 1], winner: 0, diff: 2 });
      app.state.prizes = { "Kotlin stiker": 1 };
      app.openBonus();
      app.decide("risk");
      app.answer(!app.state.question.a);
      check(await until(() => app.state.screen === "final", 5000) && document.body.dataset.outcome === "lost", "pogrešan odgovor briše");

      app.state.screen = "lobby";
      app.showResult({ scores: [3, 1], winner: 0, diff: 2 });
      app.state.prizes = { "Kotlin stiker": 1 };
      app.openBonus();
      app.decide("keep");
      check(document.body.dataset.outcome === "kept", "uzmi stikere");

      /* ---------- bez telefona: dugmad na ekranu ---------- */
      app.toLobby();
      app.state.screen = "lobby";
      app.showResult({ scores: [3, 1], winner: 0, diff: 2 });
      app.state.prizes = { "Kotlin stiker": 1 };
      app.openBonus();
      check(document.body.classList.contains("is-local") && getComputedStyle(document.querySelector("#offer-btns")).display === "flex", "bez telefona: Uzmi / Duplo su dugmad na ekranu");
      document.querySelector('#offer-btns [data-choice="risk"]').click();
      check(!document.querySelector("#quiz").hidden, "klik na Duplo otvara pitanje");
      document.querySelector(`#quiz .answer[data-answer="${app.state.question.a}"]`).click();
      check(app.state.prizes["Kotlin stiker"] === 2, "klik na tačan odgovor duplira");

      /* ---------- protiv kompjutera ---------- */
      app.toLobby();
      app.soloFromScreen();
      check(app.seats[1].bot && app.state.screen === "duel", "B: igrač 1 protiv kompjutera");
      app.duel.running = false;
      app.duel.step(3.2);
      app.duel.step(0.016);
      const bx = app.duel.players[1].x;
      for (let i = 0; i < 40; i += 1) app.duel.step(0.03);
      check(Math.abs(app.duel.players[1].x - bx) > 20 || Math.abs(app.duel.players[1].y - app.duel.height / 2) > 20, "kompjuter se sam kreće ka stikerima");
      app.duel.stop();
      // ceo duel protiv kompjutera (igrač stoji): kompjuter završi između 12 i 19, nikad više
      const botScores = [];
      const origEnd = app.duel.onEnd;
      for (let k = 0; k < 8; k += 1) {
        app.toLobby();
        app.soloFromScreen();
        app.duel.running = false;
        app.duel.onEnd = () => {};
        app.duel.step(3.2);
        let guard = 0;
        while (app.duel.phase === "running" && guard < 2000) { app.duel.step(0.03); guard += 1; }
        botScores.push(`${app.duel.players[1].score}/${app.duel.players[1].cap}`);
      }
      app.duel.onEnd = origEnd;
      out.push(`     kompjuter (poeni/cilj): ${botScores.join(", ")}`);
      const finals = botScores.map((x) => Number(x.split("/")[0]));
      check(finals.every((x) => x <= 19) && finals.filter((x) => x >= 12).length >= 6, "kompjuter završi oko svog cilja (12–19), nikad preko 19");
      app.showResult({ scores: [2, 6], winner: 1, diff: 4 });
      check(app.state.spinsTotal === 0 && document.querySelector("#result-title").textContent.includes(LK.config.botName), "kompjuter pobedi → nema slota");
      check(await until(() => app.state.screen === "final", 6000) && document.body.dataset.outcome === "botwon", "kraj: kompjuter pobedio, bez stikera");
      check(!app.seats.some((s) => s.bot), "posle kraja mesta su slobodna");

      /* ---------- igra bez telefona: imena ---------- */
      app.toLobby();
      document.querySelector("#duo").click();
      const namesDlg = document.querySelector("#names");
      check(namesDlg.open && !document.querySelector("#name-1-field").hidden, "Space bez telefona: pita imena za dvoje");
      document.querySelector("#name-0").value = "Ana";
      document.querySelector("#name-0").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      check(namesDlg.open && document.activeElement === document.querySelector("#name-1"), "Enter posle prvog imena prelazi na drugo");
      document.querySelector("#name-1").value = "  ";
      document.querySelector("#names-form").requestSubmit();
      check(!namesDlg.open && app.state.screen === "duel" && app.seats[0].name === "Ana" && app.seats[1].name === "Igrač 2", "imena idu u igru (prazno = Igrač 2)");
      check(document.querySelector(".hud__player--p1 [data-name]").textContent === "Ana", "ime se vidi iznad poena");
      app.duel.stop();
      app.toLobby();
      document.querySelector("#solo").click();
      check(namesDlg.open && document.querySelector("#name-1-field").hidden && document.querySelector("#names-title").textContent.includes("kompjutera"), "B bez telefona: pita jedno ime");
      document.querySelector("#names-cancel").click();
      check(!namesDlg.open && app.state.screen === "lobby", "Nazad zatvara bez starta");
      app.askSolo();
      document.querySelector("#name-0").value = "Mila";
      document.querySelector("#names-form").requestSubmit();
      check(app.state.screen === "duel" && app.seats[0].name === "Mila" && app.seats[1].bot, "Mila protiv kompjutera");
      app.duel.stop();

      /* ---------- pitanja se ne ponavljaju ---------- */
      app.state.quizBag = [];
      localStorage.removeItem("lk-quiz-bag");
      const seen = new Set();
      for (let i = 0; i < LK.quiz.length; i += 1) seen.add(app.nextQuestion().q);
      check(seen.size === LK.quiz.length, `svih ${LK.quiz.length} pitanja pre prvog ponavljanja`);
      app.state.quizBag = []; // kao osvežavanje ekrana: špil se nastavlja iz pretraživača
      const left = JSON.parse(localStorage.getItem("lk-quiz-bag")).length;
      check(left === 0 && app.nextQuestion(), "posle punog kruga nov špil");
      app.state.quizBag = [];
      const deck = JSON.parse(localStorage.getItem("lk-quiz-bag"));
      const nq = app.nextQuestion().q;
      check(nq === deck[deck.length - 1], "osvežen ekran nastavlja isti špil");

      /* ---------- podešavanja iz admina ---------- */
      app.onNet({ t: "settings", settings: { ...app.store.settings, botLevel: "hard", eventName: "Hakaton ETF" } });
      check(document.querySelector("#event-name").textContent === "Hakaton ETF" && !document.querySelector("#event-name").hidden, "naziv događaja u gornjoj traci");
      app.toLobby();
      app.soloFromScreen();
      const hardCap = app.duel.players[1].cap;
      check(hardCap >= 17 && hardCap <= 23, `teško: kompjuter cilja 17–23 (${hardCap})`);
      app.duel.stop();
      app.onNet({ t: "settings", settings: { ...app.store.settings, botLevel: "normal", eventName: "" } });
      check(document.querySelector("#event-name").hidden, "prazan naziv događaja se ne prikazuje");

      /* ---------- pobednik ode: igra ne čeka zauvek ---------- */
      const idleWas = { ...LK.config.idle };
      Object.assign(LK.config.idle, { slot: 1, offer: 1, quiz: 1, draw: 1 });
      app.toLobby();
      app.showResult({ scores: [6, 4], winner: 0, diff: 2 });
      app.openSlot();
      const idleEl = document.querySelector('section[data-screen="slot"] [data-idle]');
      check(!idleEl.hidden && idleEl.textContent.includes("sama povlači"), "slot: vidi se odbrojavanje do automatske ručke");
      check(await until(() => app.state.screen === "final" || (app.state.screen === "bonus" && app.state.offerDecided), 12000), "slot se sam odvrti, a ponuda se sama prihvati");
      check(await until(() => app.state.screen === "final", 4000) && ["kept", "none"].includes(document.body.dataset.outcome), "bez odluke: stikeri ostaju pobedniku (Uzmi)");
      app.toLobby();
      app.showResult({ scores: [6, 4], winner: 0, diff: 2 });
      app.openSlot();
      app.state.prizes = { "Kotlin stiker": 1 };
      app.state.spinsLeft = 0;
      app.openBonus();
      app.decide("risk");
      check(await until(() => app.state.answered, 4000) && document.querySelector("#quiz-why").textContent.includes("Vreme je isteklo"), "pitanje bez odgovora: isteklo vreme");
      check(await until(() => app.state.screen === "final", 5000) && document.body.dataset.outcome === "lost", "isteklo vreme = stikeri izgubljeni");
      app.toLobby();
      app.showResult({ scores: [5, 5], winner: null, diff: 0 });
      check(await until(() => app.state.screen === "lobby", 4000), "nerešeno bez revanša: nazad u lobi");
      Object.assign(LK.config.idle, idleWas);

      /* ---------- duel ---------- */
      app.toLobby();
      const duel = app.duel;
      app.startDuel();
      duel.running = false;
      duel.step(3.2);
      check(duel.phase === "running", "odbrojavanje → runda");
      duel.step(0.016);
      check(duel.world.tokens.filter((t) => !t.kodee).length === LK.config.duel.onField, `uvek ${LK.config.duel.onField} stikera na terenu`);
      const p1 = duel.players[0];
      const tok = duel.world.tokens.find((t) => !t.kodee);
      tok.x = p1.x; tok.y = p1.y;
      duel.step(0.016);
      check(p1.score === 1 && p1.power && p1.power.move === tok.product.move, "pokupljen stiker: +1 i njegovo kretanje");
      check(!document.querySelector("#toast-0").hidden, "na ekranu se objasni šta moć radi");
      // moć (npr. Junie autopilot) ume odmah da pokupi još jedan, pa se čeka dok se teren ne popuni
      const full = () => duel.world.tokens.filter((t) => !t.kodee).length === LK.config.duel.onField;
      let n = 0;
      do { duel.step(0.05); n += 1; } while (n < 10 || (!full() && n < 60));
      check(full(), "pokupljen stiker se zameni novim");
      const p2 = duel.players[1];
      duel.world.tokens.push({ x: p2.x, y: p2.y, product: LK.kodee, kodee: true, born: duel.world.time });
      const sc = p2.score;
      duel.step(0.016);
      check(p2.score === sc + 3, "zlatni Kodee = +3");
      let ended = null;
      const orig = duel.onEnd;
      duel.onEnd = (r) => { ended = r; };
      duel.players[0].score = 7; duel.players[1].score = 3;
      duel.world.time = LK.config.duel.roundSeconds - 0.01;
      duel.step(0.05);
      duel.onEnd = orig;
      check(ended && ended.winner === 0 && ended.diff === 4, "kraj runde: pobednik i razlika");

      document.title = "SELFTEST PASS";
    } catch (e) {
      document.title = `SELFTEST FAIL: ${e.message}`;
      out.push(String(e.stack || e));
    }
    const pre = document.createElement("pre");
    pre.id = "selftest";
    pre.textContent = out.join("\n");
    document.body.appendChild(pre);
  }

  /* Sinhrono (pre "load"), da ga headless --screenshot uhvati. */
  function demo(screen) {
    LK.setMuted(true);
    const seats = app.seats;
    seats[0].name = "Ana"; seats[1].name = "Marko";
    const s0 = document.querySelector(".seat[data-seat='0']");
    const s1 = document.querySelector(".seat[data-seat='1']");
    s0.classList.add("is-joined", "is-ready");
    s0.querySelector(".seat__name").textContent = "Ana";
    s0.querySelector(".seat__state").textContent = "Spreman";
    s1.classList.add("is-joined");
    s1.querySelector(".seat__name").textContent = "Marko";
    s1.querySelector(".seat__state").textContent = "Nije spreman";
    document.querySelectorAll("[data-name]").forEach((el, i) => { el.textContent = seats[i].name; });
    const qr = window.qrcode(0, "M"); qr.addData("http://192.168.1.20:8080/pad"); qr.make();
    document.querySelector("#qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    document.querySelector("#join-url").textContent = "192.168.1.20:8080/pad";
    document.querySelector("#join-qr").classList.add("has-qr");
    app.store.day.board = [{ name: "Ana", score: 21, ts: 1 }, { name: "Jovan", score: 18, ts: 2 }, { name: "Mila", score: 15, ts: 3 }];
    if (screen === "lobby") { app.toLobby(); return; }
    if (screen === "names") {
      app.toLobby();
      app.askNames("duo");
      document.querySelector("#name-0").value = "Ana";
      return;
    }
    if (screen === "duel") {
      const duel = app.duel;
      app.startDuel();
      duel.running = false;
      duel.step(3.2);
      for (let i = 0; i < 30; i += 1) duel.step(0.05);
      const [a, b] = duel.players;
      duel.givePower(a, LK.products.find((p) => p.id === "pycharm"));
      duel.givePower(b, LK.products.find((p) => p.id === "clion"));
      seats[0].input = { x: 0.8, y: -0.5 };
      seats[1].input = { x: -1, y: 0.2 };
      for (let i = 0; i < 25; i += 1) duel.step(0.03);
      a.score = 8; b.score = 6;
      duel.world.tokens.push({ x: duel.width * 0.55, y: duel.height * 0.3, product: LK.kodee, kodee: true, born: duel.world.time });
      duel.updateHud(true);
      duel.ui.countdown.hidden = true;
      duel.draw();
      const el = document.querySelector("#toast-0");
      const p = LK.products.find((x) => x.id === "pycharm");
      el.innerHTML = `<span class="toast__tile" style="--tile:${p.tile}"><img src="${p.src}" alt=""></span><div><b>${p.name} · ${p.power}</b><span>${p.rule}</span></div>`;
      el.hidden = false;
      return;
    }
    app.showResult({ scores: [14, 9], winner: 0, diff: 5 });
    if (screen === "result") return;
    app.openSlot();
    const g = [col("kotlin", "pycharm", "rider"), col("webstorm", "pycharm", "goland"), col("idea", "kodee", "junie"), col("jetbrains", "pycharm", "clion"), col("rider", "ai", "kotlin")];
    const res = { grid: g, wins: LK.slotEngine.evaluate(g), prize: "PyCharm stiker", symbol: sym("pycharm") };
    app.state.session.next();
    app.state.spinsLeft = 3;
    app.slot.setResult(res);
    app.afterSpin(res);
    app.setLever(0.35);
    if (screen === "slot") return;
    app.state.prizes = { "PyCharm stiker": 1, "Kodee stiker": 1 };
    app.openBonus();
    if (screen === "bonus") return;
    app.decide("risk");
    if (screen === "quiz") return;
    app.state.prizes = { "PyCharm stiker": 2, "Kodee stiker": 2 };
    app.showFinal("doubled");
  }

  if (params.has("selftest")) selftest();
  else demo(params.get("demo"));
})();
