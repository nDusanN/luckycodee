/*
 * Lucky Kodee: admin za osoblje štanda (otvara se na telefonu: http://<ip-laptopa>:8080/admin).
 * Statistika dana, stikeri na stanju, raspodela nagrada, događaj (naziv, velika nagrada,
 * težina kompjutera), rang lista i pomoć za osoblje.
 * Sve izmene idu na server (server.mjs), koji ih čuva na disku i šalje velikom ekranu.
 */
(function () {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const L = LK.ledger;
  const fmt = (n, d = 1) => Number(n).toLocaleString("sr-Latn", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* privatni režim */ } },
  };

  let SYMBOLS = [...LK.slotSymbols];
  const LEVEL_NAMES = ["Manje", "Srednje", "Više"];
  const SCREEN_NAMES = { lobby: "Lobi", duel: "Duel", result: "Rezultat", slot: "Slot", bonus: "Duplo ili ništa", final: "Kraj igre" };
  const OUTCOME_NAMES = { kept: "uzeli stikere", doubled: "duplirali", lost: "izgubili na pitanju", none: "slot nije spojio", botwon: "kompjuter pobedio" };

  let pin = store.get("lk-admin-pin") || "";
  let st = null;          // poslednje stanje sa servera
  let settings = null;    // lokalna kopija (menja se odmah, šalje sa malim zakašnjenjem)
  let sendTimer = null;

  /* ---------- veza ---------- */
  const net = LK.connect("admin", onMsg, (status) => {
    const el = $("#conn");
    el.dataset.state = status;
    el.textContent = status === "online" ? "Povezan" : status === "connecting" ? "Povezivanje…" : "Bez veze";
    if (status === "offline") { $("#login-hint").textContent = "Admin radi samo preko servera: http://<ip-laptopa>:8080/admin"; }
  }, () => ({ pin }));

  function onMsg(msg) {
    if (msg.t === "denied") {
      $("#pin-error").textContent = msg.wait ? "Previše pogrešnih pokušaja. Sačekaj minut." : "Pogrešan PIN.";
      $("#pin-error").hidden = !pin && !msg.wait;
      pin = "";
      showLogin();
      return;
    }
    if (msg.t === "sticker-error") { addDone(msg.error); return; }
    if (msg.t === "sticker-added") { addDone(null); return; }
    if (msg.t === "admin-state") {
      st = msg;
      LK.applyCustomStickers(msg.stickers);
      SYMBOLS = [...LK.slotSymbols];
      if (!sendTimer) settings = { ...msg.settings, weights: msg.settings.weights.slice(), disabled: msg.settings.disabled.slice() };
      store.set("lk-admin-pin", pin);
      document.body.dataset.v = "panel";
      $("#login").hidden = true;
      $("#panel").hidden = false;
      render();
    }
  }

  function showLogin() {
    document.body.dataset.v = "login";
    $("#login").hidden = false;
    $("#panel").hidden = true;
    $("#pin").focus();
  }

  $("#login-form").addEventListener("submit", (e) => {
    e.preventDefault();
    pin = $("#pin").value.trim();
    $("#pin-error").hidden = true;
    net.reconnect();
  });

  /* ---------- slanje ---------- */
  function pushSettings(now) {
    clearTimeout(sendTimer);
    const go = () => { sendTimer = null; net.send({ t: "admin:settings", settings }); };
    if (now) go(); else sendTimer = setTimeout(go, 350);
    render();
  }

  /* ---------- prikaz ---------- */
  function render() {
    if (!st || !settings) return;
    const sum = st.summary;

    // sada
    const live = st.live;
    $("#live-screen").textContent = !st.screenOnline ? "Ekran nije otvoren" : live ? SCREEN_NAMES[live.screen] || live.screen : "–";
    $("#live-screen").dataset.state = st.screenOnline ? "on" : "off";
    const players = live && live.players ? live.players.filter((p) => p.joined || p.bot) : [];
    $("#live-players").innerHTML = players.length
      ? players.map((p, i) => `<li><span>${esc(p.name)}</span><small>${p.bot ? "kompjuter" : p.ready ? "spreman" : "telefon"}${live.scores ? ` · ${live.scores[i]} poena` : ""}</small></li>`).join("")
      : `<li class="is-empty">Nema igrača.</li>`;

    // danas
    $("#today-date").textContent = new Date(`${st.date}T12:00`).toLocaleDateString("sr-Latn", { weekday: "short", day: "numeric", month: "short" });
    $("#st-given").textContent = fmt(sum.given, 0);
    $("#st-games").textContent = fmt(sum.games, 0);
    $("#st-avg").textContent = fmt(sum.perGame, 2);
    $("#st-avg-prize").textContent = fmt(sum.perPrizeGame, 2);
    const outs = Object.entries(sum.outcomes).filter(([, n]) => n).map(([k, n]) => `${n} ${OUTCOME_NAMES[k] || k}`);
    $("#st-outcomes").textContent = outs.length ? `Ishodi: ${outs.join(", ")}.` : "Danas još nema odigranih igara.";

    // stikeri
    const off = new Set(settings.disabled);
    $("#stock").innerHTML = SYMBOLS.map((s) => `
      <li class="${off.has(s.id) ? "is-out" : ""}">
        <span class="tile" style="--tile:${s.tile}"><img src="${s.src}" alt=""></span>
        <span class="stock__name">${esc(s.name)}${s.rare ? "<small>retko</small>" : ""}${s.custom ? `<button class="plink" type="button" data-remove="${s.id}" aria-label="Obriši stiker ${esc(s.name)}">Obriši</button>` : ""}</span>
        <b class="stock__given" aria-label="podeljeno danas">${st.given[s.id] || 0}</b>
        <button class="switch" type="button" role="switch" data-stock="${s.id}" aria-checked="${!off.has(s.id)}" aria-label="${esc(s.name)} na stanju"></button>
      </li>`).join("");
    const allOff = SYMBOLS.every((s) => off.has(s.id));
    $("#stock").classList.toggle("is-empty", allOff);

    // nagrade
    const total = settings.weights.reduce((a, b) => a + b, 0) || 1;
    $("#avg").textContent = fmt(L.expected(settings.weights), 2);
    $("#levels").innerHTML = settings.weights.map((w, i) => `
      <li>
        <span class="levels__name"><b>${LEVEL_NAMES[i]}</b><small>${L.LEVELS[i]} ${L.LEVELS[i] === 1 ? "stiker" : "stikera"}</small></span>
        <span class="levels__bar"><i style="width:${(w / total) * 100}%"></i></span>
        <div class="stepper">
          <button type="button" data-level="${i}" data-step="-5" aria-label="${LEVEL_NAMES[i]}: ređe">−</button>
          <output>${Math.round((w / total) * 100)}%</output>
          <button type="button" data-level="${i}" data-step="5" aria-label="${LEVEL_NAMES[i]}: češće">+</button>
        </div>
      </li>`).join("");
    $$("[data-avg]").forEach((b) => b.setAttribute("aria-pressed", String(Math.abs(L.expected(settings.weights) - Number(b.dataset.avg)) < 0.01)));
    $("#rare").textContent = `${Math.round(settings.rareChance * 100)}%`;

    // događaj (polje koje se upravo kuca se ne prepisuje)
    if (document.activeElement !== $("#set-event")) $("#set-event").value = settings.eventName;
    $$("[data-bot]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.bot === settings.botLevel)));
    const [lo, hi] = LK.config.botLevels[settings.botLevel];
    $("#bot-range").textContent = `Završi sa ${lo}–${hi} poena`;

    // rang lista
    $("#board-count").textContent = `${st.board.length} ${st.board.length === 1 ? "igrač" : "igrača"}`;
    $("#aboard").innerHTML = st.board.length
      ? st.board.map((e) => `<li><span>${esc(e.name)}</span><b>${e.score}</b></li>`).join("")
      : `<li class="is-empty">Još niko danas.</li>`;

    // istorija
    $("#hist").innerHTML = st.history.length
      ? st.history.map((d) => `<tr><td>${d.date}</td><td>${d.games}</td><td>${d.given}</td></tr>`).join("")
      : `<tr><td colspan="3">Nema podataka.</td></tr>`;
  }

  /* ---------- akcije ---------- */
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !settings) return;
    if (b.dataset.stock) {
      const id = b.dataset.stock;
      settings.disabled = settings.disabled.includes(id) ? settings.disabled.filter((x) => x !== id) : [...settings.disabled, id];
      pushSettings(true);
    } else if (b.dataset.level) {
      const i = Number(b.dataset.level);
      const w = settings.weights.slice();
      const total = w.reduce((a, x) => a + x, 0) || 1;
      // korak od 5 procentnih poena, ostali nivoi se srazmerno prilagode
      const pct = w.map((x) => (x / total) * 100);
      const next = Math.max(0, Math.min(100, Math.round(pct[i] + Number(b.dataset.step))));
      const restBefore = 100 - pct[i];
      const restAfter = 100 - next;
      const out = pct.map((x, k) => (k === i ? next : restBefore > 0 ? (x / restBefore) * restAfter : restAfter / (pct.length - 1)));
      if (!out.some((x) => x > 0)) return;
      settings.weights = out.map((x) => Math.round(x));
      pushSettings();
    } else if (b.dataset.avg) {
      settings.weights = L.weightsFor(Number(b.dataset.avg));
      pushSettings(true);
    } else if (b.dataset.rare) {
      settings.rareChance = Math.max(0, Math.min(0.5, Math.round(settings.rareChance * 100 + Number(b.dataset.rare) * 2) / 100));
      pushSettings();
    } else if (b.dataset.remove) {
      const s = SYMBOLS.find((x) => x.id === b.dataset.remove);
      if (s && confirm(`Obrisati stiker ${s.name}? Nestaje iz igre i sa liste.`)) net.send({ t: "admin:sticker-remove", id: s.id });
    } else if (b.id === "add-rare") {
      const on = b.getAttribute("aria-checked") !== "true";
      b.setAttribute("aria-checked", String(on));
      $("#add-move").disabled = on; // retki stikeri nisu u duelu
    } else if (b.dataset.bot) {
      settings.botLevel = b.dataset.bot;
      pushSettings(true);
    } else if (b.id === "reload") {
      if (confirm("Osvežiti veliki ekran? Igra u toku se prekida, rang lista i stikeri ostaju.")) net.send({ t: "admin:do", do: "reload" });
    } else if (b.id === "stop") {
      if (confirm("Prekinuti igru u toku? Igrači ne dobijaju stikere.")) net.send({ t: "admin:do", do: "stop" });
    } else if (b.id === "clear-board") {
      if (confirm("Obrisati današnju rang listu? Broj podeljenih stikera ostaje.")) net.send({ t: "admin:do", do: "clear-board" });
    }
  });

  /* ---------- događaj: tekst se šalje dok se kuca (sa malim zakašnjenjem) ---------- */
  [["#set-event", "eventName"]].forEach(([sel, key]) => {
    $(sel).addEventListener("input", (e) => {
      if (!settings) return;
      settings[key] = e.target.value;
      pushSettings();
    });
  });

  /* ---------- novi stiker ---------- */
  const MAX_SIDE = 512;          // veće slike se smanje pre slanja
  const MAX_BYTES = 1024 * 1024; // isto ograničenje kao na serveru
  let image = null;              // data URL spreman za slanje

  $("#add-move").innerHTML = LK.baseProducts.map((p) => `<option value="${p.move}">${esc(p.power)} (kao ${esc(p.name)})</option>`).join("");

  const readAs = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
  const loadImg = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  async function prepare(file) {
    const url = await readAs(file);
    const img = await loadImg(url); // proverava da je slika ispravna
    if (file.type === "image/svg+xml") return url;
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  }

  function addError(text) { $("#add-error").textContent = text || ""; $("#add-error").hidden = !text; }

  $("#add-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    const prev = $("#add-preview img");
    image = null;
    prev.hidden = true;
    addError("");
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) { addError("Slika mora biti PNG, JPG, WebP ili SVG."); return; }
    try { image = await prepare(file); } catch { addError("Ova slika ne može da se otvori."); return; }
    if (image.length * 0.75 > MAX_BYTES) { image = null; addError("Slika je veća od 1 MB."); return; }
    prev.src = image;
    prev.hidden = false;
    if (!$("#add-name").value.trim()) $("#add-name").value = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 22);
  });

  $("#add-tile").addEventListener("input", (e) => $("#add-preview").style.setProperty("--tile", e.target.value));

  $("#add-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("#add-name").value.trim();
    if (!image) { addError("Izaberi sliku."); $("#add-file").focus(); return; }
    if (!name) { addError("Upiši ime stikera."); $("#add-name").focus(); return; }
    addError("");
    $("#add-submit").disabled = true;
    $("#add-submit").textContent = "Dodajem…";
    clearTimeout(addTimer); // ako veza pukne, dugme se ne zaglavi
    addTimer = setTimeout(() => addDone("Server nije odgovorio. Proveri vezu i pokušaj ponovo."), 15000);
    net.send({ t: "admin:sticker-add", image, sticker: { name, tile: $("#add-tile").value, move: $("#add-move").value, rare: $("#add-rare").getAttribute("aria-checked") === "true" } });
  });

  let addTimer = null;
  function addDone(error) {
    clearTimeout(addTimer);
    $("#add-submit").disabled = false;
    $("#add-submit").textContent = "Dodaj stiker";
    if (error) { addError(error); return; }
    image = null;
    $("#add-form").reset();
    $("#add-rare").setAttribute("aria-checked", "false");
    $("#add-move").disabled = false;
    $("#add-preview").style.setProperty("--tile", $("#add-tile").value);
    $("#add-preview img").hidden = true;
  }

  if (pin) $("#pin").value = pin;
  else showLogin();
})();
