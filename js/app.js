/*
 * Lucky Kodee: veliki ekran.
 * Tok: lobi → duel → rezultat → slot → duplo ili ništa → kraj → lobi.
 * Igrači koriste telefone (pad.html preko server.mjs). Tastatura je rezerva:
 * WASD / strelice, Space (start, ručka), B (protiv kompjutera), U / R (uzmi / duplo), D / N (da / ne).
 * Posle kraja mesta se odmah oslobađaju; telefon pokazuje samo rezultat (bez dugmeta za novu
 * igru). Revanš odmah je moguć samo posle nerešenog; inače se ponovo skenira QR. Rang lista i podeljeni stikeri se čuvaju na serveru.
 */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const pickLine = (key) => { const l = LK.kodeeSays[key] || [""]; return l[Math.floor(Math.random() * l.length)]; };
  const announce = (text) => { const a = $("#announcer"); a.textContent = ""; requestAnimationFrame(() => { a.textContent = text; }); };
  const COLORS = ["#FF318C", "#2FA8FF"];
  const L = LK.ledger;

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
  const seats = [0, 1].map((i) => ({ i, padId: null, token: null, bot: false, name: `Igrač ${i + 1}`, ready: false, input: { x: 0, y: 0 } }));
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

  /* Kompjuter: ima cilj za ovu igru (nasumično 12–19, config botScore) i do njega stiže
     ravnomerno: kad zaostaje za planom vozi punom brzinom, kad je ispred plana usporava,
     a kad stigne do cilja samo luta i ne kupi stikere (duel.js). */
  const brain = { target: null, spot: null, next: 0, wobble: 0, skill: 0.7 };
  const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  function botInput(i) {
    const p = duel.players[i];
    const w = duel.world;
    const cap = p.cap == null ? Infinity : p.cap;
    const room = cap - p.score;
    if (w.time >= brain.next || (brain.target && !w.tokens.includes(brain.target))) {
      brain.next = w.time + 0.18 + Math.random() * 0.2;
      // plan: cilj dostignut na ~85% runde
      const planned = cap * Math.min(1, w.time / (LK.config.duel.roundSeconds * 0.85));
      const behind = planned - p.score;
      brain.skill = behind > 2 ? 1 : behind > 0.5 ? 0.88 : behind > -1 ? 0.62 : 0.42;
      let best = null;
      let bestCost = Infinity;
      if (room >= 1) {
        w.tokens.forEach((t) => {
          if (t.kodee && room < 3) return;
          const cost = Math.hypot(t.x - p.x, t.y - p.y) / (t.kodee ? 2.5 : 1);
          if (cost < bestCost) { best = t; bestCost = cost; }
        });
      }
      brain.target = best;
      if (!best && (!brain.spot || Math.hypot(brain.spot.x - p.x, brain.spot.y - p.y) < 30)) {
        brain.spot = { x: 40 + Math.random() * (duel.width - 80), y: 40 + Math.random() * (duel.height - 80) };
      }
      brain.wobble = (Math.random() - 0.5) * 0.3;
    }
    const goal = brain.target || brain.spot;
    if (!goal) return { x: 0, y: 0 };
    const skill = brain.target ? brain.skill : 0.45;
    const a = Math.atan2(goal.y - p.y, goal.x - p.x) + brain.wobble;
    return { x: Math.cos(a) * skill, y: Math.sin(a) * skill };
  }

  function inputFor(i) {
    if (seats[i].bot) return botInput(i);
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
    if (status === "online") { loadQr(); flushPending(); sendLive(); }
  });

  function toPad(seat, msg) { if (seat && seat.padId) net.send({ ...msg, to: seat.padId }); }

  function onNet(msg) {
    const seat = msg.from ? seatOfPad(msg.from) : null;
    switch (msg.t) {
      case "store":
        store.date = msg.date;
        store.day = L.normalizeDay(msg.day);
        LK.applyCustomStickers(msg.stickers);
        applySettings(msg.settings);
        renderBoard();
        return;
      case "settings":
        applySettings(msg.settings);
        return;
      case "admin":
        if (msg.do === "stop") stopAll();
        if (msg.do === "reload") location.reload(); // osoblje osvežava ekran sa telefona; evidencija je na serveru
        return;
      case "solo":
        if (seat) startSolo(seat);
        return;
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
      default:
    }
  }

  function join(msg) {
    const name = String(msg.name || "").trim().slice(0, 14);
    // povratak istog telefona (npr. posle gašenja ekrana telefona)
    let seat = seats.find((s) => msg.token && s.token === msg.token);
    // novi igrači tokom kraja prethodne igre: odmah u lobi
    if (!seat && state.screen === "final") toLobby();
    if (!seat && state.screen === "lobby") seat = seats.find((s) => !s.padId && !s.token && !s.bot) || seats.find((s) => !s.padId && !s.bot);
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
    Object.assign(seat, { padId: null, token: null, bot: false, ready: false, name: `Igrač ${seat.i + 1}`, input: { x: 0, y: 0 } });
    renderSeats();
  }

  /* Igra protiv kompjutera: drugo (prazno) mesto zauzima kompjuter i duel odmah kreće. */
  function startSolo(human) {
    if (state.screen !== "lobby") return;
    const other = seats[1 - human.i];
    if (other.padId) return;
    Object.assign(other, { bot: true, token: null, name: LK.config.botName, ready: true, input: { x: 0, y: 0 } });
    human.ready = true;
    renderSeats();
    sync();
    maybeStart();
  }

  /* Šta koji telefon treba da prikaže. */
  function viewFor(seat) {
    const other = seats[1 - seat.i];
    const base = { t: "view", seat: seat.i, color: COLORS[seat.i], name: seat.name };
    const w = winnerSeat();
    switch (state.screen) {
      case "lobby":
        return { ...base, v: "lobby", ready: seat.ready, other: { name: other.name, joined: !!other.padId || other.bot, ready: other.ready } };
      case "duel":
        return { ...base, v: "stick" };
      case "result":
        if (!state.result || state.result.winner === null) return { ...base, v: "rematch", ready: seat.ready, scores: state.result ? state.result.scores : [0, 0] };
        if (w.bot) return { ...base, v: "wait", title: `${w.name} pobeđuje`, text: "Kompjuter ne nosi stikere." };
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
        return { ...base, ...(state.doneViews[seat.i] || { v: "done", outcome: "spectator", won: [] }) };
      default:
        return { ...base, v: "wait", title: "Lucky Kodee", text: "" };
    }
  }

  function sync() { seats.forEach((s) => toPad(s, viewFor(s))); sendLive(); }

  /* Admin vidi šta se trenutno dešava na ekranu. */
  let liveTimer = null;
  function sendLive() {
    if (liveTimer) return;
    liveTimer = setTimeout(() => {
      liveTimer = null;
      net.send({ t: "store:live", live: { screen: state.screen, players: seats.map((s) => ({ name: s.name, joined: !!s.padId, bot: s.bot, ready: s.ready })), scores: state.result ? state.result.scores : null } });
    }, 100);
  }

  /* Admin: prekini igru, oslobodi mesta, nazad u lobi. */
  function stopAll() {
    clearTimers();
    duel.stop();
    seats.forEach(releaseSeat);
    toLobby();
  }

  /* ================= LOBI ================= */
  $("#legend").innerHTML = LK.baseProducts.map((p, i) => `
    <li class="legend__card" style="--tile:${p.tile}; --i:${i}" data-move="${p.move}">
      <span class="legend__icon"><img src="${p.src}" alt=""></span>
      <span class="legend__demo" aria-hidden="true"><i class="legend__dot"></i><i class="legend__fx"></i><i class="legend__goal"></i></span>
      <span class="legend__text"><b>${p.name}</b><strong>${p.power}</strong><small>${p.rule}</small></span>
    </li>`).join("");

  function renderSeats() {
    seats.forEach((s) => {
      const el = $(`.seat[data-seat="${s.i}"]`);
      el.classList.toggle("is-joined", !!s.padId || s.bot);
      el.classList.toggle("is-ready", s.ready);
      $(".seat__name", el).textContent = s.name;
      $(".seat__state", el).textContent = s.bot ? "Kompjuter" : !s.padId ? "Čeka igrača" : s.ready ? "Spreman" : "Nije spreman";
    });
    $("#solo").disabled = seats.every((s) => s.padId) || state.screen !== "lobby";
    // dvoje na laptopu samo kad niko nije ušao telefonom (inače telefoni biraju „Spreman“)
    $("#duo").disabled = seats.some((s) => s.padId) || state.screen !== "lobby";
    $$(".hud__player").forEach((el, i) => { $("[data-name]", el).textContent = seats[i].name; });
  }

  let qrRetry = null;
  // adresa tunela može da se promeni (ponovo pokrenut tunel): lobi povremeno osveži QR
  setInterval(() => { if (state.screen === "lobby" && net.online) loadQr(); }, 15000);
  function loadQr() {
    clearTimeout(qrRetry);
    fetch("/info").then((r) => r.json()).then((info) => {
      if (info.tunnel === "starting") qrRetry = setTimeout(loadQr, 2000); // javna adresa stiže za par sekundi
      const url = info.padUrls[0];
      if (!url) { $("#join-url").textContent = "Laptop nije na mreži. Telefoni ne mogu da se povežu."; return; }
      const qr = window.qrcode(0, "M");
      qr.addData(url);
      qr.make();
      $("#qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      $("#join-url").textContent = url.replace(/^https?:\/\//, "");
      $("#join-qr").classList.add("has-qr");
    }).catch(() => {});
  }

  function maybeStart() {
    if (state.screen === "lobby" && seats.every((s) => (s.padId || s.bot) && s.ready)) {
      say("ready");
      later(() => startDuel(), 700);
    }
    if (state.screen === "result" && state.result && state.result.winner === null && seats.every((s) => !s.padId || s.ready) && seats.some((s) => s.ready && !s.bot)) {
      later(() => startDuel(), 500);
    }
  }

  /* ================= EVIDENCIJA: REKORD DANA, STIKERI, PODEŠAVANJA =================
   * Preko servera: server je izvor istine (data/lucky-kodee.json) i šalje "store".
   * Bez servera (index.html kao fajl): isto, ali u localStorage ovog pretraživača. */
  const LOCAL_KEY = "lk-ledger";
  const store = { date: L.today(), day: L.emptyDay(), settings: L.normalizeSettings() };
  const offline = !/^https?:$/.test(location.protocol);
  function loadLocal() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_KEY)) || {};
      store.settings = L.normalizeSettings(raw.settings);
      store.day = L.normalizeDay((raw.days || {})[store.date]);
      store.days = raw.days || {};
    } catch { /* prazno */ }
  }
  function saveLocal() {
    try {
      const days = { ...(store.days || {}), [store.date]: store.day };
      localStorage.setItem(LOCAL_KEY, JSON.stringify({ settings: store.settings, days }));
    } catch { /* bez trajnog skladišta */ }
  }
  /* Igre koje nisu stigle do servera (veza pukla) čekaju ovde i šalju se čim se veza vrati. */
  const PENDING_KEY = "lk-pending";
  const readPending = () => { try { return JSON.parse(localStorage.getItem(PENDING_KEY)) || []; } catch { return []; } };
  function flushPending() {
    const list = readPending();
    if (!list.length || !net.online) return;
    list.forEach((game) => net.send({ t: "store:game", game }));
    try { localStorage.removeItem(PENDING_KEY); } catch { /* */ }
  }
  function recordGame(game) {
    if (L.today() !== store.date) { store.date = L.today(); store.day = L.emptyDay(); }
    const ranks = L.applyGame(store.day, game);
    if (offline) saveLocal();
    else if (net.online) net.send({ t: "store:game", game });
    else { try { localStorage.setItem(PENDING_KEY, JSON.stringify([...readPending(), game])); } catch { /* */ } }
    renderBoard();
    return ranks;
  }
  function applySettings(s) {
    store.settings = L.normalizeSettings(s);
    LK.settings = store.settings;
    if (offline) saveLocal();
    renderStickerGrid();
    renderEvent();
  }
  /* Naziv događaja (gornja traka): podešava osoblje u adminu. */
  function renderEvent() {
    const { eventName } = store.settings;
    $("#event-name").textContent = eventName;
    $("#event-name").hidden = !eventName;
  }
  const bestToday = () => store.day.board.reduce((m, e) => Math.max(m, e.score), -1);

  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  function renderBoard() {
    const list = L.top(store.day, LK.config.leaderboardSize);
    $("#board").innerHTML = list.length
      ? list.map((e) => `<li><span>${escapeHtml(e.name)}</span><b>${e.score}</b></li>`).join("")
      : `<li class="board__empty">Još niko danas. Budi prvi.</li>`;
  }

  /* ================= EKRANI ================= */
  const STEP_OF = { lobby: null, duel: "duel", result: "duel", slot: "slot", bonus: "bonus", final: "bonus" };

  function later(fn, ms) { const id = setTimeout(fn, ms); state.timers.push(id); return id; }
  function clearTimers() { state.timers.forEach(clearTimeout); state.timers = []; clearInterval(state.finalTick); clearIdle(); }

  /* ================= KAD IGRAČ ODE =================
   * Pobednik ode, telefon mu se ugasi ili samo stoji: igra ne čeka zauvek (LK.config.idle).
   * Odbrojavanje se vidi na ekranu ([data-idle] u trenutnom ekranu). */
  const IDLE_TEXT = {
    slot: (n) => `Ručka se sama povlači za ${n} s`,
    offer: (n) => `Za ${n} s stikeri su automatski tvoji`,
    quiz: (n) => `Još ${n} s za odgovor`,
    draw: (n) => `Bez revanša, nazad u lobi za ${n} s`,
  };
  function armIdle(kind, onTimeout) {
    clearIdle();
    let left = LK.config.idle[kind];
    const paint = () => $$(`section[data-screen="${state.screen}"] [data-idle]`).forEach((el) => { el.textContent = IDLE_TEXT[kind](left); el.hidden = false; });
    paint();
    state.idleKind = kind;
    state.idleTick = setInterval(() => {
      left -= 1;
      if (left <= 0) { clearIdle(); onTimeout(); return; }
      paint();
    }, 1000);
  }
  function clearIdle() {
    clearInterval(state.idleTick);
    state.idleTick = null;
    state.idleKind = null;
    $$("[data-idle]").forEach((el) => { el.hidden = true; });
  }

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
    clearTimers();
    duel.stop();
    // kompjuter ne ostaje u lobiju
    seats.forEach((s) => { if (s.bot) releaseSeat(s); });
    seats.forEach((s) => { s.ready = false; });
    state.doneViews = [];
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
    seats.forEach((s) => { s.ready = !!s.bot; s.input = { x: 0, y: 0 }; });
    Object.assign(brain, { target: null, spot: null, next: 0 });
    state.result = null;
    state.prizes = {};
    $$(".toast").forEach((t) => { t.hidden = true; });
    renderSeats();
    show("duel");
    duel.start();
    const [lo, hi] = LK.config.botLevels[store.settings.botLevel] || LK.config.botScore;
    duel.players.forEach((p, i) => { p.cap = seats[i].bot ? randInt(lo, hi) : null; });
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
    const best = bestToday();
    const record = seats.some((s, i) => !s.bot && r.scores[i] > best && r.scores[i] > 0) && r.winner !== null;
    $("#result-record").hidden = !record;
    if (r.winner === null) {
      $("#result-title").textContent = "Nerešeno";
      $("#result-spins").textContent = "0 spinova";
      $("#result-copy").textContent = seats.some((s) => s.padId)
        ? "Slot vrti samo pobednik. Pritisnite „Revanš“ na telefonima."
        : "Slot vrti samo pobednik. Revanš: Space.";
      document.body.dataset.winner = "";
      show("result", "#result-title");
      say("draw");
      armIdle("draw", () => { seats.forEach(releaseSeat); toLobby(); });
    } else if (seats[r.winner].bot) {
      // kompjuter ne vrti slot i ne nosi stikere
      state.spinsTotal = state.spinsLeft = 0;
      $("#result-title").textContent = `${seats[r.winner].name} pobeđuje`;
      $("#result-spins").textContent = "Bez slota";
      $("#result-copy").textContent = "Kompjuter ne nosi stikere. Probaj ponovo sledeći put.";
      document.body.dataset.winner = String(r.winner + 1);
      show("result", "#result-title");
      say("lost");
      LK.sound("lose");
      later(() => showFinal("botwon"), 3600);
    } else {
      const spins = Math.min(r.diff, LK.config.slot.maxSpins || r.diff);
      state.spinsTotal = state.spinsLeft = spins;
      const w = seats[r.winner];
      $("#result-title").textContent = `${w.name} pobeđuje`;
      $("#result-spins").textContent = `${spins} ${spinsWord(spins)}`;
      $("#result-copy").textContent = spins < r.diff
        ? `Razlika u poenima je ${r.diff}, a slot se vrti najviše ${spins} puta.`
        : `Razlika u poenima je ${r.diff}, pa slot vrtiš ${spins} ${spins === 1 ? "put" : "puta"}.`;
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
  function renderStickerGrid() {
    const off = new Set(store.settings.disabled);
    $("#sticker-grid").innerHTML = LK.slotSymbols.map((s) => `
    <li class="${s.rare ? "is-rare" : ""}${off.has(s.id) ? " is-out" : ""}"><span class="tile" style="--tile:${s.tile}"><img src="${s.src}" alt=""></span><span>${s.name}${off.has(s.id) ? "<small>nema na stanju</small>" : s.rare ? "<small>retko</small>" : ""}</span></li>`).join("");
  }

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
    if (w.bot) return;
    document.body.classList.toggle("is-local", !w.padId);
    state.session = LK.slotEngine.session(state.spinsTotal);
    $("#slot-title").textContent = `${w.name} vrti`;
    slot.clearHighlights();
    setLever(0);
    show("slot");
    updateSpinUi();
    setStatus(w.padId ? "Povuci ručku na telefonu" : "Pritisni <kbd>Space</kbd> za ručku");
    announce(`Slot. ${state.spinsLeft} ${spinsWord(state.spinsLeft)}.`);
    armIdle("slot", pull);
  }

  function pull() {
    if (state.screen !== "slot" || slot.spinning || state.spinsLeft <= 0) return;
    const result = state.session.next();
    if (!result) return;
    clearIdle();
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
    else armIdle("slot", pull);
  }

  /* ================= DUPLO ILI NIŠTA ================= */
  const hasPrizes = () => Object.values(state.prizes).some((q) => q > 0);

  function openBonus() {
    if (!hasPrizes()) { showFinal("none"); return; }
    state.offerDecided = false;
    state.answered = false;
    document.body.classList.toggle("is-local", !winnerSeat().padId);
    $$("#offer-btns button, #quiz .answer").forEach((b) => { b.disabled = false; });
    $("#bonus-offer").hidden = false;
    $("#quiz").hidden = true;
    renderPrizes($("#bonus-prizes"), "");
    show("bonus", "#bonus-title");
    say("offer");
    armIdle("offer", () => decide("keep"));
  }

  /* Pitanja kao promešan špil: nijedno se ne ponavlja dok se ne izvuku sva. Špil se pamti u
     pretraživaču, pa ni osvežavanje ekrana ni restart ne vraćaju već postavljena pitanja. */
  const QUIZ_KEY = "lk-quiz-bag";
  function nextQuestion() {
    const all = LK.quiz.map((q) => q.q);
    let bag = state.quizBag;
    if (!bag.length) { try { bag = JSON.parse(localStorage.getItem(QUIZ_KEY)) || []; } catch { bag = []; } }
    bag = bag.filter((q) => all.includes(q)); // pitanja izbačena iz config.js ispadaju
    if (!bag.length) {
      bag = all.slice();
      for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
      // novi špil ne počinje poslednjim pitanjem starog
      if (bag.length > 1 && state.question && bag[bag.length - 1] === state.question.q) bag.unshift(bag.pop());
    }
    const q = bag.pop();
    state.quizBag = bag;
    try { localStorage.setItem(QUIZ_KEY, JSON.stringify(bag)); } catch { /* bez trajnog skladišta */ }
    return LK.quiz.find((x) => x.q === q);
  }

  function decide(choice) {
    if (state.screen !== "bonus" || state.offerDecided) return;
    state.offerDecided = true;
    clearIdle();
    $$("#offer-btns button").forEach((b) => { b.disabled = true; });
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
    armIdle("quiz", () => answer(null));
  }

  /* value: true / false, ili null kad istekne vreme (računa se kao netačno) */
  function answer(value) {
    if (state.screen !== "bonus" || $("#quiz").hidden || state.answered) return;
    state.answered = true;
    clearIdle();
    $$("#quiz .answer").forEach((b) => { b.disabled = true; });
    const timedOut = value !== true && value !== false;
    const right = !timedOut && value === state.question.a;
    const quiz = $("#quiz");
    $$(".answer", quiz).forEach((b) => {
      const v = b.dataset.answer === "true";
      if (v === value) b.classList.add("is-picked");
      if (v === state.question.a) b.classList.add("is-correct");
    });
    $(".quiz", quiz).classList.add(right ? "is-right" : "is-wrong");
    const verdict = right ? "Tačno." : timedOut ? `Vreme je isteklo. Tačno je „${state.question.a ? "Da" : "Ne"}“.` : "Netačno.";
    $("#quiz-why").innerHTML = `<b>${verdict}</b> ${state.question.why}`;
    $("#quiz-hint").hidden = true;
    LK.sound(right ? "right" : "lose");
    if (right) Object.keys(state.prizes).forEach((k) => { state.prizes[k] *= 2; });
    sync();
    toPad(winnerSeat(), { t: "buzz", ms: right ? [60, 40, 60, 40, 300] : [400] });
    later(() => showFinal(right ? "doubled" : "lost"), 3200);
  }

  /* ================= KRAJ =================
   * Igra se upisuje (rang lista, podeljeni stikeri), telefoni dobijaju samo rezultat,
   * a mesta se odmah oslobađaju za sledeće igrače. */
  const placeText = (r) => (r ? `${r.rank}. mesto danas od ${r.of}` : "");

  function prizesById() {
    const out = {};
    Object.entries(state.prizes).forEach(([name, q]) => {
      if (!q) return;
      const s = LK.slotSymbols.find((x) => x.prize === name) || LK.kodee;
      out[s.id] = (out[s.id] || 0) + q;
    });
    return out;
  }

  function showFinal(outcome) {
    state.outcome = outcome;
    const w = winnerSeat();
    const name = w ? w.name : "";
    const local = !seats.some((s) => s.padId);
    const copy = {
      none: ["Ovaj put bez stikera", "Slot nije spojio. Hvala na igri!"],
      kept: [`${name}, stikeri su tvoji`, local ? "Pokaži ovaj ekran osoblju štanda i uzmi stikere sa stola." : "Pokaži telefon osoblju štanda i uzmi stikere sa stola."],
      doubled: ["Duplo!", local ? "Tačan odgovor. Pokaži ovaj ekran osoblju štanda i uzmi duple stikere." : "Tačan odgovor. Pokaži telefon osoblju štanda i uzmi duple stikere."],
      lost: ["Stikeri su izgubljeni", "Pogrešan odgovor briše stikere. Hvala na igri!"],
      botwon: [`${name} pobeđuje`, "Kompjuter ne nosi stikere. Hvala na igri!"],
    }[outcome];
    const gotPrizes = outcome === "kept" || outcome === "doubled";
    const won = gotPrizes ? prizeArray() : [];

    // upis igre i mesta na rang listi
    const scores = state.result ? state.result.scores : [0, 0];
    const views = seats.map((s, i) => {
      if (s.bot) return null;
      const mine = s === w;
      return {
        v: "done",
        seat: s.i,
        color: COLORS[s.i],
        name: s.name,
        outcome: mine ? outcome : w && w.bot ? "botwon" : "spectator",
        won: mine ? won : [],
        score: scores[i],
        scores,
      };
    });
    const ranks = recordGame({
      ts: Date.now(),
      outcome,
      prizes: gotPrizes ? prizesById() : {},
      players: seats.map((s, i) => ({ name: s.name, score: scores[i], bot: s.bot })),
    });
    views.forEach((v, i) => { if (v) { v.rank = ranks[i] ? ranks[i].rank : null; v.of = ranks[i] ? ranks[i].of : null; } });
    state.doneViews = views;

    $("#final-title").textContent = copy[0];
    $("#final-copy").textContent = copy[1];
    $("#final-ranks").innerHTML = seats.map((s, i) => (ranks[i]
      ? `<li style="--who:${COLORS[i]}"><span>${escapeHtml(s.name)}</span><b>${scores[i]}</b><small>${placeText(ranks[i])}</small></li>` : "")).join("");
    document.body.dataset.outcome = outcome;
    if (!gotPrizes) $("#final-prizes").innerHTML = "";
    else renderPrizes($("#final-prizes"), "");
    show("final", "#final-title");
    say(outcome === "botwon" ? "lost" : outcome);
    if (outcome === "doubled") LK.sound("jackpot");
    announce(`${copy[0]}. ${copy[1]}`);

    // telefoni zadržavaju rezultat; mesta su slobodna za sledeće igrače
    seats.forEach((s) => Object.assign(s, { padId: null, token: null, bot: false, ready: false, name: `Igrač ${s.i + 1}`, input: { x: 0, y: 0 } }));
    renderSeats();
    sendLive();

    let left = local ? LK.config.finalSecondsLocal : LK.config.finalSeconds;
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
    if (namesDlg.open || staffDlg.open) return; // dijalog ima svoje tastere (Enter, Esc)
    if (MOVE_KEYS.includes(e.code)) { keys.add(e.code); if (state.screen === "duel") e.preventDefault(); return; }
    if (e.repeat) return;
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement || e.target instanceof HTMLInputElement) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (state.screen === "lobby") startFromScreen();
      else if (state.screen === "result") { if (state.result && state.result.winner === null) startDuel(); else openSlot(); }
      else if (state.screen === "slot") pull();
      else if (state.screen === "final") toLobby();
      return;
    }
    if (e.code === "KeyB" && state.screen === "lobby") { askSolo(); return; }
    if (e.code === "KeyA" && state.screen === "lobby") { showStaff(); return; }
    if (state.screen === "bonus") {
      if (e.code === "KeyU") decide("keep");
      if (e.code === "KeyR") decide("risk");
      if (e.code === "KeyD") answer(true);
      if (e.code === "KeyN") answer(false);
    }
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());

  /* ================= DUGMAD NA EKRANU (igra samo na laptopu) ================= */
  function soloFromScreen() {
    if (state.screen !== "lobby") return;
    // telefon koji je već tu igra protiv kompjutera; inače igrač 1 na tastaturi (WASD)
    const human = seats.find((s) => s.padId) || seats[0];
    startSolo(human);
    if (!human.padId && state.screen === "lobby") startDuel();
  }

  /* Igra bez telefona: pre starta igrači upišu imena (idu na rang listu dana). */
  const namesDlg = $("#names");
  let namesMode = "duo";
  function askNames(mode) {
    if (state.screen !== "lobby" || namesDlg.open) return;
    namesMode = mode;
    const solo = mode === "solo";
    $("#names-title").textContent = solo ? "Ti protiv kompjutera" : "Dvoje na jednoj tastaturi";
    $("#names-bubble").textContent = solo ? "Kako se zoveš?" : "Kako se zovete?";
    $("#name-1-field").hidden = solo;
    $("#name-0").value = "";
    $("#name-1").value = "";
    namesDlg.showModal();
    $("#name-0").focus();
  }
  // telefon za laptopom (već upisao ime) ide odmah; inače imena
  function askSolo() { if (seats.some((s) => s.padId)) soloFromScreen(); else askNames("solo"); }
  function startFromScreen() { if (seats.some((s) => s.padId)) startDuel(); else askNames("duo"); }
  $("#names-form").addEventListener("submit", (e) => {
    e.preventDefault();
    namesDlg.close();
    const clean = (v, i) => v.trim().slice(0, 14) || `Igrač ${i + 1}`;
    seats[0].name = clean($("#name-0").value, 0);
    if (namesMode === "solo") { soloFromScreen(); return; }
    seats[1].name = clean($("#name-1").value, 1);
    renderSeats();
    startDuel();
  });
  $("#names-cancel").addEventListener("click", () => namesDlg.close());
  // dvoje: Enter u prvom polju prelazi na drugo, Enter u drugom kreće
  $("#name-0").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && namesMode === "duo") { e.preventDefault(); $("#name-1").focus(); }
  });
  $("#duo").addEventListener("click", startFromScreen);

  /* Osoblje: A u lobiju pokaže QR za admin (telefon osoblja), bez PIN-a na ekranu. */
  const staffDlg = $("#staff");
  let staffTimer = null;
  function showStaff() {
    if (staffDlg.open || offline) return;
    fetch("/info").then((r) => r.json()).then((info) => {
      const url = (info.padUrls[0] || "").replace(/\/pad$/, "/admin");
      if (!url) return;
      const qr = window.qrcode(0, "M");
      qr.addData(url);
      qr.make();
      $("#staff-qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
      $("#staff-url").textContent = url.replace(/^https?:\/\//, "");
      staffDlg.showModal();
      clearTimeout(staffTimer);
      staffTimer = setTimeout(() => { if (staffDlg.open) staffDlg.close(); }, 30000);
    }).catch(() => {});
  }
  $("#staff-close").addEventListener("click", () => staffDlg.close());

  $("#solo").addEventListener("click", askSolo);
  $$("#offer-btns [data-choice]").forEach((b) => b.addEventListener("click", () => decide(b.dataset.choice)));
  $$("#quiz .answer").forEach((b) => b.addEventListener("click", () => answer(b.dataset.answer === "true")));
  $("#lever").addEventListener("click", () => { const w = winnerSeat(); if (w && !w.padId) pull(); });

  /* ================= ZVUK ================= */
  // dugme: isključi / uključi; dok pretraživač ne pusti zvuk, piše "Klikni za zvuk" (klik ga otključa)
  // stanje se pamti u trenutku pritiska: otključavanje (audio.js) je asinhrono i završi pre "click"
  let soundAtPress = LK.audioState();
  ["pointerdown", "keydown"].forEach((ev) => $("#mute").addEventListener(ev, () => { soundAtPress = LK.audioState(); }));
  $("#mute").addEventListener("click", () => {
    if (soundAtPress === "locked") return; // ovaj klik je samo otključao zvuk
    LK.setMuted(LK.audioState() !== "muted");
  });
  LK.onAudio((st) => {
    const btn = $("#mute");
    btn.dataset.sound = st;
    btn.setAttribute("aria-pressed", String(st === "muted"));
    btn.setAttribute("aria-label", st === "muted" ? "Uključi zvuk" : st === "locked" ? "Klikni za zvuk" : "Isključi zvuk");
  });

  state.doneViews = [];
  if (offline) loadLocal();
  applySettings(store.settings);
  renderSeats();
  renderBoard();
  show("lobby");
  say("lobby");
  // Kodee povremeno kaže nešto novo u lobiju
  setInterval(() => { if (state.screen === "lobby") say("lobby"); }, 7000);

  LK.app = { state, seats, duel, slot, net, store, show, nextQuestion, startDuel, startSolo, soloFromScreen, askSolo, askNames, startFromScreen, showStaff, showResult, openSlot, pull, afterSpin, openBonus, decide, answer, showFinal, toLobby, stopAll, join, onNet, setLever, botInput };

  /* test/demo režim: ?selftest ili ?demo=<ekran> */
  if (/[?&](selftest|demo)/.test(location.search)) {
    const s = document.createElement("script");
    s.src = "test/harness.js";
    document.body.appendChild(s);
  }
})();
