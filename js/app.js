/*
 * Lucky Kodee: veliki ekran.
 * Tok: lobi → duel → rezultat → slot → duplo ili ništa → kraj → lobi.
 * Igrači koriste telefone (pad.html preko server.mjs). Tastatura je rezerva:
 * WASD / strelice, Space (start, ručka), U / R (uzmi / duplo), D / N (da / ne).
 */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const pickLine = (key) => { const l = LK.kodeeSays[key] || [""]; return l[Math.floor(Math.random() * l.length)]; };
  const announce = (text) => { const a = $("#announcer"); a.textContent = ""; requestAnimationFrame(() => { a.textContent = text; }); };
  const COLORS = ["#FF318C", "#2FA8FF"];

  const state = {
    screen: "lobby",
    result: null,
    spinsTotal: 0,
    spinsLeft: 0,
    session: null,
    prizes: {},
    quizBag: [],
    question: null,
    answered: false,
    offerDecided: false,
    outcome: null,
    timers: [],
  };

  /* ================= MESTA ZA IGRAČE ================= */
  const seats = [0, 1].map((i) => ({ i, padId: null, token: null, name: `Igrač ${i + 1}`, ready: false, input: { x: 0, y: 0 } }));
  const keys = new Set();
  const seatOfPad = (id) => seats.find((s) => s.padId === id);
  const winnerSeat = () => (state.result && state.result.winner !== null ? seats[state.result.winner] : null);

  function keyboardInput(i) {
    const k = i === 0 ? ["KeyW", "KeyS", "KeyA", "KeyD"] : ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    let x = Number(keys.has(k[3])) - Number(keys.has(k[2]));
    let y = Number(keys.has(k[1])) - Number(keys.has(k[0]));
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x, y };
  }

  function inputFor(i) {
    const kb = keyboardInput(i);
    if (kb.x || kb.y) return kb;
    return seats[i].padId ? seats[i].input : kb;
  }

  /* ================= MREŽA ================= */
  const net = LK.connect("screen", onNet, (status) => {
    const el = $("#net");
    el.dataset.state = status;
    el.textContent = status === "online" ? "Telefoni povezani" : status === "connecting" ? "Povezivanje…" : "Bez telefona";
    document.body.classList.toggle("is-online", status === "online");
    if (status === "online") loadQr();
  });

  function toPad(seat, msg) { if (seat && seat.padId) net.send({ ...msg, to: seat.padId }); }

  function onNet(msg) {
    const seat = msg.from ? seatOfPad(msg.from) : null;
    switch (msg.t) {
      case "join": return join(msg);
      case "pad-close":
        if (seat) {
          seat.padId = null;
          seat.input = { x: 0, y: 0 };
          if (state.screen === "lobby") seat.ready = false;
          renderSeats();
        }
        return;
      case "leave":
        if (seat) releaseSeat(seat);
        return;
      case "ready":
        if (!seat) return;
        if (state.screen === "lobby" || (state.screen === "result" && state.result && state.result.winner === null)) {
          seat.ready = !!msg.v;
          renderSeats();
          sync();
          maybeStart();
        }
        return;
      case "stick":
        if (seat) {
          const x = Math.max(-1, Math.min(1, Number(msg.x) || 0));
          const y = Math.max(-1, Math.min(1, Number(msg.y) || 0));
          const l = Math.hypot(x, y);
          seat.input = l > 1 ? { x: x / l, y: y / l } : { x, y };
        }
        return;
      case "lever":
        if (seat && seat === winnerSeat() && state.screen === "slot") setLever(Number(msg.p) || 0);
        return;
      case "pull":
        if (seat && seat === winnerSeat() && state.screen === "slot") pull();
        return;
      case "choice":
        if (seat && seat === winnerSeat()) decide(msg.v === "risk" ? "risk" : "keep");
        return;
      case "answer":
        if (seat && seat === winnerSeat()) answer(msg.v === true);
        return;
      case "again":
        if (seat && state.screen === "final") toLobby();
        return;
      default:
    }
  }

  function join(msg) {
    const name = String(msg.name || "").trim().slice(0, 14);
    // povratak istog telefona (npr. posle gašenja ekrana telefona)
    let seat = seats.find((s) => msg.token && s.token === msg.token);
    if (!seat && state.screen === "lobby") seat = seats.find((s) => !s.padId && !s.token) || seats.find((s) => !s.padId);
    if (!seat) { net.send({ t: "full", to: msg.from }); return; }
    if (seat.padId && seat.padId !== msg.from) net.send({ t: "released", to: seat.padId });
    seat.padId = msg.from;
    seat.token = msg.token || null;
    if (name) seat.name = name;
    if (state.screen === "lobby") seat.ready = false;
    net.send({ t: "seat", to: msg.from, seat: seat.i, color: COLORS[seat.i], name: seat.name });
    LK.sound("join");
    renderSeats();
    sync();
  }

  function releaseSeat(seat) {
    if (seat.padId) net.send({ t: "released", to: seat.padId });
    Object.assign(seat, { padId: null, token: null, ready: false, name: `Igrač ${seat.i + 1}`, input: { x: 0, y: 0 } });
    renderSeats();
  }

  /* Šta koji telefon treba da prikaže. */
  function viewFor(seat) {
    const other = seats[1 - seat.i];
    const base = { t: "view", seat: seat.i, color: COLORS[seat.i], name: seat.name };
    const w = winnerSeat();
    switch (state.screen) {
      case "lobby":
        return { ...base, v: "lobby", ready: seat.ready, other: { name: other.name, joined: !!other.padId, ready: other.ready } };
      case "duel":
        return { ...base, v: "stick" };
      case "result":
        if (!state.result || state.result.winner === null) return { ...base, v: "rematch", ready: seat.ready, scores: state.result ? state.result.scores : [0, 0] };
        return seat === w
          ? { ...base, v: "won", spins: state.spinsTotal, scores: state.result.scores }
          : { ...base, v: "wait", title: "Dobra borba!", text: `${w.name} sada vrti slot.` };
      case "slot":
        return seat === w
          ? { ...base, v: "lever", spinsLeft: state.spinsLeft, busy: slot.spinning || state.spinsLeft <= 0, won: prizeArray() }
          : { ...base, v: "wait", title: "Gledaj veliki ekran", text: `${w.name} vrti slot.` };
      case "bonus":
        if (seat !== w) return { ...base, v: "wait", title: "Duplo ili ništa", text: `${w.name} odlučuje.` };
        if (!$("#quiz").hidden) return { ...base, v: "answer", answered: state.answered };
        return { ...base, v: "choice", won: prizeArray(), decided: state.offerDecided };
      case "final":
        return { ...base, v: "done", outcome: seat === w ? state.outcome : "spectator", won: seat === w && !["lost", "none"].includes(state.outcome) ? prizeArray() : [] };
      default:
        return { ...base, v: "wait", title: "Lucky Kodee", text: "" };
    }
  }

  function sync() { seats.forEach((s) => toPad(s, viewFor(s))); }

  /* ================= LOBI ================= */
  $("#legend").innerHTML = LK.products.map((p) => `
    <li style="--tile:${p.tile}"><img src="${p.src}" alt=""><span><b>${p.name}</b> ${p.power}</span></li>`).join("");

  function renderSeats() {
    seats.forEach((s) => {
      const el = $(`.seat[data-seat="${s.i}"]`);
      el.classList.toggle("is-joined", !!s.padId);
      el.classList.toggle("is-ready", s.ready);
      $(".seat__name", el).textContent = s.name;
      $(".seat__state", el).textContent = !s.padId ? "Čeka igrača" : s.ready ? "Spreman" : "Nije spreman";
    });
    $$(".hud__player").forEach((el, i) => { $("[data-name]", el).textContent = seats[i].name; });
  }

  function loadQr() {
    fetch("/info").then((r) => r.json()).then((info) => {
      const url = info.padUrls[0];
      if (!url) { $("#join-url").textContent = "Laptop nije na mreži. Telefoni ne mogu da se povežu."; return; }
      const qr = window.qrcode(0, "M");
      qr.addData(url);
      qr.make();
      $("#qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      $("#join-url").textContent = url.replace(/^http:\/\//, "");
      $("#join-qr").classList.add("has-qr");
    }).catch(() => {});
  }

  function maybeStart() {
    if (state.screen === "lobby" && seats.every((s) => s.padId && s.ready)) {
      say("ready");
      later(() => startDuel(), 700);
    }
    if (state.screen === "result" && state.result && state.result.winner === null && seats.every((s) => !s.padId || s.ready) && seats.some((s) => s.ready)) {
      later(() => startDuel(), 500);
    }
  }

  /* ================= REKORD DANA ================= */
  const boardKey = () => `lk-board-${new Date().toISOString().slice(0, 10)}`;
  function readBoard() { try { return JSON.parse(localStorage.getItem(boardKey())) || []; } catch { return []; } }
  function addToBoard(entries) {
    const before = readBoard();
    const best = before.length ? before[0].score : -1;
    const list = [...before, ...entries].sort((a, b) => b.score - a.score).slice(0, LK.config.leaderboardSize);
    try { localStorage.setItem(boardKey(), JSON.stringify(list)); } catch { /* bez trajnog skladišta */ }
    renderBoard();
    return entries.some((e) => e.score > best && e.score > 0);
  }
  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function renderBoard() {
    const list = readBoard();
    $("#board").innerHTML = list.length
      ? list.map((e) => `<li><span>${escapeHtml(e.name)}</span><b>${e.score}</b></li>`).join("")
      : `<li class="board__empty">Još niko danas. Budi prvi.</li>`;
  }

  /* ================= EKRANI ================= */
  const STEP_OF = { lobby: null, duel: "duel", result: "duel", slot: "slot", bonus: "bonus", final: "bonus" };

  function later(fn, ms) { const id = setTimeout(fn, ms); state.timers.push(id); return id; }
  function clearTimers() { state.timers.forEach(clearTimeout); state.timers = []; clearInterval(state.finalTick); }

  function say(key, text) {
    const sec = $(`section[data-screen="${state.screen}"]`);
    $$("[data-say]", sec).forEach((b) => {
      b.textContent = text || pickLine(key);
      b.classList.remove("is-pop");
      void b.offsetWidth;
      b.classList.add("is-pop");
    });
  }

  function show(name, focusSel) {
    state.screen = name;
    $$("section[data-screen]").forEach((s) => { s.hidden = s.dataset.screen !== name; });
    document.body.dataset.view = name;
    const order = ["duel", "slot", "bonus"];
    const ci = order.indexOf(STEP_OF[name]);
    $$(".steps li").forEach((li) => {
      const i = order.indexOf(li.dataset.step);
      li.classList.toggle("is-done", ci > i);
      if (i === ci) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
    if (focusSel) { const el = $(focusSel); if (el) el.focus({ preventScroll: true }); }
    sync();
  }

  function toLobby() {
    const wasFinal = state.screen === "final";
    clearTimers();
    duel.stop();
    // posle završene igre mesta se oslobađaju za sledeće igrače
    if (wasFinal) seats.forEach(releaseSeat);
    seats.forEach((s) => { s.ready = false; });
    state.result = null;
    state.prizes = {};
    show("lobby");
    say("lobby");
    renderSeats();
    renderBoard();
  }

  /* ================= DUEL ================= */
  const hud = $$(".hud__player").map((el) => ({
    score: $("[data-score]", el),
    power: $("[data-power]", el),
    powerIcon: $("[data-power-icon]", el),
    powerName: $("[data-power-name]", el),
    powerBar: $("[data-power-bar]", el),
  }));

  const toastTimers = [];
  function toast(i, product, title, text) {
    const el = $(`#toast-${i}`);
    el.innerHTML = `<span class="toast__tile" style="--tile:${product.tile}"><img src="${product.src}" alt=""></span><div><b>${product.name} · ${title}</b><span>${text}</span></div>`;
    el.hidden = false;
    el.classList.remove("is-in");
    void el.offsetWidth;
    el.classList.add("is-in");
    clearTimeout(toastTimers[i]);
    toastTimers[i] = setTimeout(() => { el.hidden = true; }, 2200);
  }

  const duel = new LK.Duel({
    canvas: $("#arena"),
    ui: { timer: $("#timer"), timerBar: $("#timebar"), countdown: $("#countdown"), players: hud },
    getInput: inputFor,
    onEnd: (r) => later(() => showResult(r), 900),
    onPickup: (i, info) => {
      const seat = seats[i];
      if (info.kodee) {
        toast(i, LK.kodee, "+3 poena", "Zlatni Kodee!");
        toPad(seat, { t: "hud", score: info.score, kodee: true });
      } else {
        toast(i, info.product, info.product.power, info.product.rule);
        toPad(seat, { t: "hud", score: info.score, power: { id: info.product.id, name: info.product.name, power: info.product.power, rule: info.product.rule, src: info.product.src, tile: info.product.tile, seconds: LK.config.duel.powerSeconds } });
      }
      announce(`${seat.name}: ${info.kodee ? "zlatni Kodee, plus 3" : `${info.product.name}, ${info.product.power}`}.`);
    },
  });

  function startDuel() {
    if (state.screen === "duel") return;
    clearTimers();
    seats.forEach((s) => { s.ready = false; s.input = { x: 0, y: 0 }; });
    state.result = null;
    state.prizes = {};
    $$(".toast").forEach((t) => { t.hidden = true; });
    renderSeats();
    show("duel");
    duel.start();
    announce("Duel počinje za 3 sekunde.");
  }

  /* ================= REZULTAT ================= */
  function plural(n, one, few, many) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  const spinsWord = (n) => plural(n, "spin", "spina", "spinova");

  function showResult(r) {
    state.result = r;
    const [a, b] = r.scores;
    $("#result-score").textContent = `${a} : ${b}`;
    const record = addToBoard([{ name: seats[0].name, score: a }, { name: seats[1].name, score: b }]);
    $("#result-record").hidden = !record;
    if (r.winner === null) {
      $("#result-title").textContent = "Nerešeno";
      $("#result-spins").textContent = "0 spinova";
      $("#result-copy").textContent = "Slot vrti samo pobednik. Pritisnite „Revanš“ na telefonima.";
      document.body.dataset.winner = "";
      show("result", "#result-title");
      say("draw");
    } else {
      let spins = r.diff;
      if (LK.config.slot.maxSpins) spins = Math.min(spins, LK.config.slot.maxSpins);
      state.spinsTotal = state.spinsLeft = spins;
      const w = seats[r.winner];
      $("#result-title").textContent = `${w.name} pobeđuje`;
      $("#result-spins").textContent = `${spins} ${spinsWord(spins)}`;
      $("#result-copy").textContent = `Razlika u poenima je ${r.diff}, pa slot vrtiš ${spins} ${spins === 1 ? "put" : "puta"}.`;
      document.body.dataset.winner = String(r.winner + 1);
      show("result", "#result-title");
      say("win");
      LK.sound("fanfare");
      toPad(w, { t: "buzz", ms: [80, 60, 160] });
      later(openSlot, 4200);
    }
    announce(`${$("#result-title").textContent}. ${a} : ${b}. ${$("#result-copy").textContent}`);
  }

  /* ================= SLOT ================= */
  $("#sticker-grid").innerHTML = LK.slotSymbols.map((s) => `
    <li class="${s.rare ? "is-rare" : ""}"><span class="tile" style="--tile:${s.tile}"><img src="${s.src}" alt=""></span><span>${s.name}${s.rare ? "<small>retko</small>" : ""}</span></li>`).join("");

  const slot = new LK.SlotMachine({ windowEl: $("#slot-window"), linesEl: $("#slot-lines") });
  const lever = $("#lever");

  function prizeArray() {
    return Object.entries(state.prizes).filter(([, q]) => q > 0).map(([name, qty]) => {
      const s = LK.slotSymbols.find((x) => x.prize === name) || LK.kodee;
      return { name, qty, src: s.src, tile: s.tile };
    });
  }

  function renderPrizes(list, emptyText) {
    const items = prizeArray();
    list.innerHTML = items.length
      ? items.map((p) => `<li><span class="tile" style="--tile:${p.tile}"><img src="${p.src}" alt=""></span><span class="prize-list__name">${p.name}</span><span class="prize-list__qty">× ${p.qty}</span></li>`).join("")
      : `<li class="prize-list__empty">${emptyText}</li>`;
  }

  function setStatus(html, kind = "") {
    const el = $("#slot-status");
    el.innerHTML = html;
    el.className = `slot-status${kind ? ` is-${kind}` : ""}`;
  }

  function updateSpinUi() {
    $("#spins-left").textContent = String(state.spinsLeft);
    $("#spins-word").textContent = `${spinsWord(state.spinsLeft)} ${state.spinsLeft === 1 ? "preostao" : "preostalo"}`;
    renderPrizes($("#won-list"), "Još ništa. Povuci ručku.");
  }

  function setLever(p) { lever.style.setProperty("--pull", String(Math.max(0, Math.min(1, p)))); }

  function openSlot() {
    if (state.screen !== "result" || !winnerSeat()) return;
    const w = winnerSeat();
    state.session = LK.slotEngine.session(state.spinsTotal);
    $("#slot-title").textContent = `${w.name} vrti`;
    slot.clearHighlights();
    setLever(0);
    show("slot");
    updateSpinUi();
    setStatus(w.padId ? "Povuci ručku na telefonu" : "Pritisni <kbd>Space</kbd> za ručku");
    announce(`Slot. ${state.spinsLeft} ${spinsWord(state.spinsLeft)}.`);
  }

  function pull() {
    if (state.screen !== "slot" || slot.spinning || state.spinsLeft <= 0) return;
    const result = state.session.next();
    if (!result) return;
    state.spinsLeft -= 1;
    LK.sound("lever");
    lever.classList.remove("is-pulled");
    void lever.offsetWidth;
    lever.classList.add("is-pulled");
    setLever(0);
    updateSpinUi();
    setStatus("Vrti se…", "spin");
    $('section[data-screen="slot"]').classList.add("is-spinning");
    const job = slot.spin(result);
    sync();
    job.then((res) => { if (res) afterSpin(res); });
  }

  function afterSpin(res) {
    const w = winnerSeat();
    $('section[data-screen="slot"]').classList.remove("is-spinning");
    if (res.prize) {
      state.prizes[res.prize] = (state.prizes[res.prize] || 0) + 1;
      setStatus(`<span class="tile tile--sm" style="--tile:${res.symbol.tile}"><img src="${res.symbol.src}" alt=""></span><b>${res.prize}!</b>`, "win");
      LK.sound(res.symbol.rare ? "jackpot" : "win");
      toPad(w, { t: "buzz", ms: [60, 40, 60, 40, 200] });
      announce(`Spojeno! ${res.prize}.`);
    } else {
      setStatus(state.spinsLeft > 0 ? "Skoro! Povuci ponovo." : "Nije spojilo.", "miss");
      announce("Nije spojilo.");
    }
    updateSpinUi();
    sync();
    if (state.spinsLeft <= 0) later(openBonus, res.prize ? 2400 : 1600);
  }

  /* ================= DUPLO ILI NIŠTA ================= */
  const hasPrizes = () => Object.values(state.prizes).some((q) => q > 0);

  function openBonus() {
    if (!hasPrizes()) { showFinal("none"); return; }
    state.offerDecided = false;
    state.answered = false;
    $("#bonus-offer").hidden = false;
    $("#quiz").hidden = true;
    renderPrizes($("#bonus-prizes"), "");
    show("bonus", "#bonus-title");
    say("offer");
  }

  function nextQuestion() {
    if (!state.quizBag.length) state.quizBag = LK.quiz.slice().sort(() => Math.random() - 0.5);
    return state.quizBag.pop();
  }

  function decide(choice) {
    if (state.screen !== "bonus" || state.offerDecided) return;
    state.offerDecided = true;
    if (choice === "keep") { showFinal("kept"); return; }
    state.question = nextQuestion();
    state.answered = false;
    $("#bonus-offer").hidden = true;
    const quiz = $("#quiz");
    quiz.hidden = false;
    $(".quiz", quiz).className = "quiz";
    $("#quiz-q").textContent = state.question.q;
    $("#quiz-why").textContent = "";
    $("#quiz-hint").hidden = false;
    $$(".answer", quiz).forEach((b) => b.classList.remove("is-picked", "is-correct"));
    $("#quiz-q").focus({ preventScroll: true });
    LK.sound("question");
    sync();
  }

  function answer(value) {
    if (state.screen !== "bonus" || $("#quiz").hidden || state.answered) return;
    state.answered = true;
    const right = value === state.question.a;
    const quiz = $("#quiz");
    $$(".answer", quiz).forEach((b) => {
      const v = b.dataset.answer === "true";
      if (v === value) b.classList.add("is-picked");
      if (v === state.question.a) b.classList.add("is-correct");
    });
    $(".quiz", quiz).classList.add(right ? "is-right" : "is-wrong");
    $("#quiz-why").innerHTML = `<b>${right ? "Tačno." : "Netačno."}</b> ${state.question.why}`;
    $("#quiz-hint").hidden = true;
    LK.sound(right ? "right" : "lose");
    if (right) Object.keys(state.prizes).forEach((k) => { state.prizes[k] *= 2; });
    sync();
    toPad(winnerSeat(), { t: "buzz", ms: right ? [60, 40, 60, 40, 300] : [400] });
    later(() => showFinal(right ? "doubled" : "lost"), 3200);
  }

  /* ================= KRAJ ================= */
  function showFinal(outcome) {
    state.outcome = outcome;
    const w = winnerSeat();
    const name = w ? w.name : "";
    const copy = {
      none: ["Ovaj put bez stikera", "Slot nije spojio. Revanš je uvek otvoren."],
      kept: [`${name}, stikeri su tvoji`, "Pokaži ovaj ekran osoblju štanda i uzmi stikere sa stola."],
      doubled: ["Duplo!", "Tačan odgovor. Pokaži ovaj ekran osoblju štanda i uzmi duple stikere."],
      lost: ["Stikeri su izgubljeni", "Pogrešan odgovor briše stikere. Probaj ponovo u novoj igri."],
    }[outcome];
    $("#final-title").textContent = copy[0];
    $("#final-copy").textContent = copy[1];
    document.body.dataset.outcome = outcome;
    if (outcome === "lost" || outcome === "none") $("#final-prizes").innerHTML = "";
    else renderPrizes($("#final-prizes"), "");
    show("final", "#final-title");
    say(outcome);
    if (outcome === "doubled") LK.sound("jackpot");
    announce(`${copy[0]}. ${copy[1]}`);
    let left = 45;
    $("#final-timer").textContent = String(left);
    clearInterval(state.finalTick);
    state.finalTick = setInterval(() => {
      left -= 1;
      $("#final-timer").textContent = String(left);
      if (left <= 0) toLobby();
    }, 1000);
  }

  /* ================= TASTATURA ================= */
  const MOVE_KEYS = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
  window.addEventListener("keydown", (e) => {
    if (MOVE_KEYS.includes(e.code)) { keys.add(e.code); if (state.screen === "duel") e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement || e.target instanceof HTMLInputElement) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (state.screen === "lobby") startDuel();
      else if (state.screen === "result") { if (state.result && state.result.winner === null) startDuel(); else openSlot(); }
      else if (state.screen === "slot") pull();
      else if (state.screen === "final") toLobby();
      return;
    }
    if (state.screen === "bonus") {
      if (e.code === "KeyU") decide("keep");
      if (e.code === "KeyR") decide("risk");
      if (e.code === "KeyD") answer(true);
      if (e.code === "KeyN") answer(false);
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());

  /* ================= ZVUK ================= */
  $("#mute").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    const muted = btn.getAttribute("aria-pressed") !== "true";
    btn.setAttribute("aria-pressed", String(muted));
    btn.setAttribute("aria-label", muted ? "Uključi zvuk" : "Isključi zvuk");
    LK.setMuted(muted);
  });

  renderSeats();
  renderBoard();
  show("lobby");
  say("lobby");
  // Kodee povremeno kaže nešto novo u lobiju
  setInterval(() => { if (state.screen === "lobby") say("lobby"); }, 7000);

  LK.app = { state, seats, duel, slot, net, show, startDuel, showResult, openSlot, pull, afterSpin, openBonus, decide, answer, showFinal, toLobby, join, onNet, setLever };

  /* test/demo režim: ?selftest ili ?demo=<ekran> */
  if (/[?&](selftest|demo)/.test(location.search)) {
    const s = document.createElement("script");
    s.src = "test/harness.js";
    document.body.appendChild(s);
  }
})();
