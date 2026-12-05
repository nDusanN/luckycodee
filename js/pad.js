/*
 * Lucky Kodee: kontroler na telefonu.
 * Telefon ne zna pravila igre. Prikazuje ono što mu veliki ekran pošalje ("view")
 * i šalje nazad samo ulaz: džojstik, ručku i odluke.
 */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* privatni režim */ } },
  };
  let token = store.get("lk-token");
  if (!token) { token = Math.random().toString(36).slice(2, 10); store.set("lk-token", token); }
  $("#name").value = store.get("lk-name") || "";

  let joined = false;      // imamo mesto u igri
  let wantSeat = false;    // korisnik je pritisnuo "Uđi"
  let view = null;
  const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* bez vibracije */ } };

  function setView(v) {
    document.body.dataset.v = v;
    document.querySelectorAll(".pv").forEach((s) => { s.hidden = !s.dataset.v.split(" ").includes(v); });
  }

  function message(v, title, text, btn) {
    $("#msg-title").textContent = title;
    $("#msg-text").textContent = text || "";
    const b = $("#msg-btn");
    b.hidden = !btn;
    if (btn) b.textContent = btn;
    setView(v);
  }

  /* ---------- veza ---------- */
  const net = LK.connect("pad", onMsg, (status) => {
    if (status === "connecting" && !joined) message("connecting", "Povezivanje…", "Telefon i laptop moraju biti na istoj Wi-Fi mreži.");
    if (status === "offline") message("noscreen", "Otvori preko servera", "Ova strana radi samo kad je otvorena preko QR koda sa velikog ekrana.");
    if (status === "online") {
      if (wantSeat || joined) sendJoin();
      else setView("join");
    }
  });

  function sendJoin() {
    const name = $("#name").value.trim();
    store.set("lk-name", name);
    wantSeat = true;
    net.send({ t: "join", name, token });
  }

  function onMsg(msg) {
    switch (msg.t) {
      case "no-screen":
        message("noscreen", "Veliki ekran nije otvoren", "Zamoli osoblje da otvori igru na laptopu.", "Probaj ponovo");
        return;
      case "screen-online":
        if (wantSeat || joined) sendJoin();
        return;
      case "seat":
        joined = true;
        $("#me").textContent = msg.name;
        document.documentElement.style.setProperty("--me", msg.color);
        document.body.dataset.seat = String(msg.seat);
        return;
      case "full":
        joined = false;
        message("full", "Oba mesta su zauzeta", "Sačekaj da se završi ova igra, pa uđi.", "Probaj ponovo");
        return;
      case "released":
        // kraj igre ostaje na telefonu: bez nove igre
        if (view && view.v === "done") return;
        joined = false;
        wantSeat = false;
        $("#me").textContent = "";
        message("released", "Hvala na igri!", "Mesto je slobodno za sledeće igrače.", "Igraj ponovo");
        return;
      case "buzz":
        buzz(msg.ms);
        return;
      case "hud":
        $("#my-score").textContent = String(msg.score);
        if (msg.power) {
          $("#my-power").hidden = false;
          $("#my-power-icon").src = msg.power.src;
          $("#my-power-tile").style.setProperty("--tile", msg.power.tile);
          $("#my-power-name").textContent = `${msg.power.name}: ${msg.power.power}`;
          $("#my-power-rule").textContent = msg.power.rule;
          clearTimeout(onMsg.powerTimer);
          onMsg.powerTimer = setTimeout(() => { $("#my-power").hidden = true; }, msg.power.seconds * 1000);
          buzz(40);
        } else if (msg.kodee) buzz([30, 30, 30]);
        return;
      case "view":
        render(msg);
        return;
      default:
    }
  }

  /* ---------- prikazi ---------- */
  const spinsWord = (n) => (n % 10 === 1 && n % 100 !== 11 ? "spin" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "spina" : "spinova");
  const wonHtml = (list) => list.map((p) => `<li><span class="tile" style="--tile:${p.tile}"><img src="${p.src}" alt=""></span><span>${p.name}</span><b>× ${p.qty}</b></li>`).join("");

  function render(m) {
    const prev = view;
    view = m;
    joined = true;
    $("#me").textContent = m.name;
    document.documentElement.style.setProperty("--me", m.color);
    document.body.dataset.seat = String(m.seat);
    switch (m.v) {
      case "lobby": {
        $("#lobby-seat").textContent = `Igrač ${m.seat + 1} · ${m.name}`;
        const r = $("#ready");
        r.setAttribute("aria-pressed", String(m.ready));
        r.textContent = m.ready ? "Spreman ✓" : "Spreman sam";
        $("#lobby-other").textContent = !m.other.joined ? "Čeka se drugi igrač… ili igraj sam." : m.other.ready ? `${m.other.name} je spreman.` : `${m.other.name} je tu, ali nije spreman.`;
        $("#solo").hidden = m.other.joined;
        break;
      }
      case "stick":
        if (!prev || prev.v !== "stick") { $("#my-score").textContent = "0"; $("#my-power").hidden = true; }
        break;
      case "rematch": {
        $("#rematch-score").textContent = `${m.scores[0]} : ${m.scores[1]}`;
        const r = $("#rematch");
        r.setAttribute("aria-pressed", String(m.ready));
        r.textContent = m.ready ? "Čeka se drugi…" : "Revanš";
        break;
      }
      case "won":
        message("won", "Pobeda!", `Osvojio si ${m.spins} ${spinsWord(m.spins)}. Ručka stiže za trenutak.`);
        buzz([60, 40, 120]);
        return;
      case "wait":
        message("wait", m.title, m.text);
        return;
      case "lever":
        $("#lever-left").textContent = String(m.spinsLeft);
        $("#lever-word").textContent = `${spinsWord(m.spinsLeft)} ${m.spinsLeft === 1 ? "preostao" : "preostalo"}`;
        $("#lever-won").innerHTML = wonHtml(m.won);
        $("#ptrack").classList.toggle("is-busy", m.busy);
        $("#ptrack-label").textContent = m.busy ? (m.spinsLeft > 0 ? "Vrti se…" : "Gotovo!") : "Povuci dole";
        break;
      case "choice":
        $("#choice-won").innerHTML = wonHtml(m.won);
        $("#keep").disabled = $("#risk").disabled = !!m.decided;
        break;
      case "answer":
        $("#yes").disabled = $("#no").disabled = !!m.answered;
        $("#answer-sent").hidden = !m.answered;
        break;
      case "done": {
        const t = {
          kept: ["Stikeri su tvoji!", "Pokaži ovaj ekran osoblju štanda i uzmi stikere."],
          doubled: ["Duplo!", "Pokaži ovaj ekran osoblju štanda i uzmi duple stikere."],
          lost: ["Ovaj put bez stikera", "Pogrešan odgovor je obrisao stikere. Hvala na igri!"],
          none: ["Ovaj put bez stikera", "Slot nije spojio. Hvala na igri!"],
          botwon: ["Kompjuter je pobedio", "Ovaj put bez stikera. Hvala na igri!"],
          spectator: ["Hvala na igri!", "Pobednik nosi stikere. Dobra borba!"],
        }[m.outcome] || ["Kraj", "Hvala na igri!"];
        const count = (m.won || []).reduce((a, p) => a + p.qty, 0);
        // igra je gotova: telefon više nije u igri (za novu igru se ponovo skenira QR)
        joined = false;
        wantSeat = false;
        $("#done-title").textContent = t[0];
        $("#done-text").textContent = t[1];
        $("#done-won").innerHTML = wonHtml(m.won || []);
        $("#done-count").textContent = String(count);
        $("#done-score").textContent = m.score === undefined ? "–" : String(m.score);
        $("#done-rank").innerHTML = m.rank ? `${m.rank}.<small>od ${m.of}</small>` : "–";
        document.body.dataset.outcome = count ? "win" : "none";
        if (count && (!prev || prev.v !== "done")) buzz([60, 40, 60, 40, 200]);
        break;
      }
      default:
    }
    setView(m.v);
  }

  /* ---------- dugmad ---------- */
  const tap = (sel, fn) => $(sel).addEventListener("click", () => { buzz(12); fn(); });
  tap("#join", sendJoin);
  $("#name").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); sendJoin(); } });
  tap("#msg-btn", () => { if (document.body.dataset.v === "noscreen") location.reload(); else sendJoin(); });
  tap("#ready", () => net.send({ t: "ready", v: !(view && view.ready) }));
  tap("#rematch", () => net.send({ t: "ready", v: !(view && view.ready) }));
  tap("#leave", () => { net.send({ t: "leave" }); });
  tap("#keep", () => { $("#keep").disabled = $("#risk").disabled = true; net.send({ t: "choice", v: "keep" }); });
  tap("#risk", () => { $("#keep").disabled = $("#risk").disabled = true; net.send({ t: "choice", v: "risk" }); });
  tap("#yes", () => { $("#yes").disabled = $("#no").disabled = true; net.send({ t: "answer", v: true }); });
  tap("#no", () => { $("#yes").disabled = $("#no").disabled = true; net.send({ t: "answer", v: false }); });
  tap("#solo", () => { $("#solo").hidden = true; net.send({ t: "solo" }); });

  /* ---------- džojstik: prst bilo gde u zoni, baza se pojavi ispod prsta ---------- */
  const zone = $("#stick-zone");
  const base = $("#stick-base");
  const knob = $("#stick-knob");
  const R = 70;
  let stickId = null;
  let origin = null;
  let last = { x: 0, y: 0 };
  let lastSent = 0;

  function sendStick(x, y, force) {
    const now = performance.now();
    if (!force && now - lastSent < 33 && Math.hypot(x - last.x, y - last.y) < 0.25) return;
    lastSent = now;
    last = { x, y };
    net.send({ t: "stick", x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  }

  zone.addEventListener("pointerdown", (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    const r = zone.getBoundingClientRect();
    origin = { x: e.clientX, y: e.clientY };
    base.style.left = `${e.clientX - r.left}px`;
    base.style.top = `${e.clientY - r.top}px`;
    base.classList.add("is-on");
    knob.style.transform = "translate(0,0)";
    buzz(8);
  });
  zone.addEventListener("pointermove", (e) => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    let x = dx / R;
    let y = dy / R;
    if (Math.hypot(x, y) < 0.12) { x = 0; y = 0; }
    sendStick(x, y);
  });
  const endStick = (e) => {
    if (e.pointerId !== stickId) return;
    stickId = null;
    base.classList.remove("is-on");
    sendStick(0, 0, true);
  };
  zone.addEventListener("pointerup", endStick);
  zone.addEventListener("pointercancel", endStick);
  // osiguranje: ako se poruka izgubi, ekran svakih 250 ms dobije trenutni položaj
  setInterval(() => { if (document.body.dataset.v === "stick" && stickId !== null) sendStick(last.x, last.y, true); }, 250);

  /* ---------- ručka slota ---------- */
  const track = $("#ptrack");
  const pknob = $("#pknob");
  let leverId = null;
  let leverStart = 0;
  let pull = 0;
  let lastLever = 0;

  track.addEventListener("pointerdown", (e) => {
    if (track.classList.contains("is-busy") || leverId !== null) return;
    leverId = e.pointerId;
    track.setPointerCapture(e.pointerId);
    leverStart = e.clientY;
    pknob.style.transition = "none";
    track.classList.add("is-dragging");
    buzz(10);
  });
  track.addEventListener("pointermove", (e) => {
    if (e.pointerId !== leverId) return;
    const span = track.clientHeight - pknob.offsetHeight - 16;
    const before = pull;
    pull = Math.max(0, Math.min(1, (e.clientY - leverStart) / span));
    pknob.style.transform = `translateY(${pull * span}px)`;
    if (pull >= 0.85 && before < 0.85) buzz(25);
    const now = performance.now();
    if (now - lastLever > 50) { lastLever = now; net.send({ t: "lever", p: Math.round(pull * 100) / 100 }); }
  });
  const endLever = (e) => {
    if (e.pointerId !== leverId) return;
    leverId = null;
    track.classList.remove("is-dragging");
    pknob.style.transition = "";
    pknob.style.transform = "translateY(0)";
    if (pull >= 0.85) {
      net.send({ t: "pull" });
      buzz([30, 30, 80]);
      track.classList.add("is-busy");
      $("#ptrack-label").textContent = "Vrti se…";
    } else {
      net.send({ t: "lever", p: 0 });
    }
    pull = 0;
  };
  track.addEventListener("pointerup", endLever);
  track.addEventListener("pointercancel", endLever);

  /* Ponovo skeniran QR često samo vrati staru karticu (bez osvežavanja). Ako je igra gotova
     i telefon se vrati na stranu posle bar 5 s, prikaži ulazak u igru (ime je već upisano). */
  let hiddenAt = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (view && view.v === "done" && hiddenAt && Date.now() - hiddenAt > 5000) { view = null; setView("join"); }
  });
  window.addEventListener("pageshow", (e) => { if (e.persisted && view && view.v === "done") { view = null; setView("join"); } });

  // spreči zumiranje dvostrukim dodirom i "pull to refresh"
  document.addEventListener("dblclick", (e) => e.preventDefault());
  document.addEventListener("touchmove", (e) => { if (e.target.closest(".stick-zone, .ptrack")) e.preventDefault(); }, { passive: false });

  setView("connecting");

  /* demo za screenshot: pad.html?demo=join|lobby|stick|lever|choice|answer|done */
  const demo = new URLSearchParams(location.search).get("demo");
  if (demo) {
    const won = [{ name: "PyCharm stiker", qty: 1, src: "assets/products/pycharm.svg", tile: "#14B86E" }, { name: "Kodee stiker", qty: 1, src: "assets/brand/kodee.svg", tile: "#6B57FF" }];
    const base = { t: "view", seat: 0, color: "#FF318C", name: "Ana" };
    if (demo === "join") { $("#name").value = "Ana"; setView("join"); return; }
    const views = {
      lobby: { v: "lobby", ready: false, other: { name: "Marko", joined: true, ready: true } },
      stick: { v: "stick" },
      lever: { v: "lever", spinsLeft: 4, busy: false, won: won.slice(0, 1) },
      choice: { v: "choice", won, decided: false },
      answer: { v: "answer", answered: false },
      done: { v: "done", outcome: "doubled", won: won.map((w) => ({ ...w, qty: 2 })), score: 14, rank: 3, of: 27 },
    };
    render({ ...base, ...views[demo] });
    if (demo === "stick") {
      onMsg({ t: "hud", score: 7, power: { id: "pycharm", name: "PyCharm", power: "Zmija", rule: "Ne možeš da staneš. Vijugaš i vučeš rep.", src: "assets/products/pycharm.svg", tile: "#14B86E", seconds: 99 } });
      base.style = "";
      const zone = $("#stick-zone");
      requestAnimationFrame(() => {
        $("#stick-base").classList.add("is-on");
        $("#stick-knob").style.transform = "translate(38px, -30px)";
        void zone;
      });
    }
  }
})();
