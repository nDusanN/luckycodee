// Ceo tok preko pravog servera: node test/e2e.mjs
// Pokreće server.mjs, otvara veliki ekran u headless Chrome-u i simulira dva telefona preko WebSocket-a.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 18000 + Math.floor(Math.random() * 1000);
const DBG = PORT + 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
let failed = false;
const check = (ok, msg) => { results.push(`${ok ? "ok  " : "FAIL"} ${msg}`); console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) { failed = true; throw new Error(msg); } };

const server = spawn(process.execPath, [join(root, "server.mjs")], { env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
const profile = mkdtempSync(join(tmpdir(), "lk-e2e-"));
const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", `--user-data-dir=${profile}`, `--remote-debugging-port=${DBG}`, "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });

async function screen() {
  let target;
  for (let i = 0; i < 50 && !target; i += 1) {
    try { target = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find((t) => t.type === "page"); } catch { await sleep(200); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (m) => { const x = JSON.parse(m.data); if (pending.has(x.id)) { pending.get(x.id)(x.result); pending.delete(x.id); } });
  const send = (method, params = {}) => new Promise((r) => { id += 1; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/` });
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }); return r.result ? r.result.value : undefined; };
  return { ev, close: () => ws.close() };
}

function pad(name, token) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  const p = { ws, name, token, msgs: [], view: null, seat: null };
  ws.addEventListener("message", (m) => {
    const msg = JSON.parse(m.data);
    p.msgs.push(msg);
    if (msg.t === "view") p.view = msg;
    if (msg.t === "seat") p.seat = msg.seat;
  });
  p.open = new Promise((r) => ws.addEventListener("open", () => { ws.send(JSON.stringify({ t: "hello", role: "pad" })); r(); }));
  p.send = (msg) => ws.send(JSON.stringify(msg));
  p.join = () => p.send({ t: "join", name, token });
  p.got = (t) => p.msgs.some((m) => m.t === t);
  return p;
}

const waitFor = async (fn, ms = 8000, label = "") => {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); }
  console.log(`  (isteklo čekanje: ${label})`);
  return false;
};

let s;
try {
  await sleep(600);
  const info = await (await fetch(`http://127.0.0.1:${PORT}/info`)).json();
  check(Array.isArray(info.padUrls), "server: /info vraća adrese za telefone");
  const padHtml = await (await fetch(`http://127.0.0.1:${PORT}/pad`)).text();
  check(padHtml.includes("stick-zone"), "server: /pad vraća kontroler");
  check((await fetch(`http://127.0.0.1:${PORT}/archive/prototype/index.html`)).status === 404, "server: arhiva nije dostupna spolja");

  s = await screen();
  check(await waitFor(() => s.ev("!!(window.LK && LK.app && LK.app.net.online)"), 8000, "ekran online"), "veliki ekran se povezao na server");
  check(await s.ev("document.querySelector('#qr svg') !== null"), "lobi prikazuje QR kod");
  await s.ev("LK.setMuted(true); Object.assign(LK.config.slot, { spinBaseMs: 200, reelStaggerMs: 40, teaseMs: 80 }); true");

  const a = pad("Ana", "tok-ana");
  const b = pad("Marko", "tok-marko");
  await Promise.all([a.open, b.open]);
  a.join(); await sleep(150); b.join();
  check(await waitFor(() => a.view && b.view && a.view.v === "lobby" && b.view.v === "lobby", 4000, "lobby"), "oba telefona dobijaju mesto i lobi");
  check(a.seat === 0 && b.seat === 1, "Ana = igrač 1, Marko = igrač 2");
  check(await s.ev("document.querySelector('.seat[data-seat=\"1\"] .seat__name').textContent") === "Marko", "ime sa telefona se vidi na ekranu");

  const c = pad("Treći", "tok-c");
  await c.open; c.join();
  check(await waitFor(() => c.got("full"), 3000, "full"), "treći telefon dobija poruku da su mesta zauzeta");

  a.send({ t: "ready", v: true });
  check(await waitFor(() => b.view.other && b.view.other.ready, 3000, "other ready"), "drugi igrač vidi da je prvi spreman");
  b.send({ t: "ready", v: true });
  check(await waitFor(() => a.view.v === "stick" && b.view.v === "stick", 4000, "stick"), "oba spremna → duel, telefoni prikazuju džojstik");

  await waitFor(() => s.ev("LK.app.duel.phase === 'running'"), 5000, "running");
  const x0 = await s.ev("LK.app.duel.players[0].x");
  for (let i = 0; i < 12; i += 1) { a.send({ t: "stick", x: 1, y: 0 }); await sleep(40); }
  const x1 = await s.ev("LK.app.duel.players[0].x");
  a.send({ t: "stick", x: 0, y: 0 });
  check(x1 > x0 + 40, `džojstik sa telefona pomera igrača (${Math.round(x1 - x0)} px)`);

  // pokupi stiker: postavi ga ispod igrača 2
  await s.ev("(() => { const d = LK.app.duel; const t = d.world.tokens.find((k) => !k.kodee); t.x = d.players[1].x; t.y = d.players[1].y; return true; })()");
  check(await waitFor(() => b.got("hud"), 2000, "hud"), "pokupljen stiker → telefon dobija poene i moć");

  await s.ev("(() => { const d = LK.app.duel; d.players[0].score = 7; d.players[1].score = 3; d.world.time = LK.config.duel.roundSeconds - 0.2; return true; })()");
  check(await waitFor(() => a.view.v === "won" && b.view.v === "wait", 5000, "won"), "kraj: pobednik dobija 'Pobeda', drugi čeka");
  const total = a.view.spins;
  check(total === await s.ev("LK.app.state.spinsTotal") && total >= 3, `spinova = razlika (${total})`);

  check(await waitFor(() => a.view.v === "lever", 7000, "lever"), "pobednikov telefon dobija ručku");
  a.send({ t: "lever", p: 0.5 });
  check(await waitFor(async () => (await s.ev("getComputedStyle(document.querySelector('#lever')).getPropertyValue('--pull')")).trim() === "0.5", 2000, "lever mirror"), "ručka na ekranu prati telefon");
  b.send({ t: "pull" });
  await sleep(300);
  check(await s.ev("LK.app.state.spinsLeft") === total, "gubitnik ne može da povuče ručku");

  for (let i = 0; i < total; i += 1) {
    await waitFor(() => a.view.v === "lever" && !a.view.busy, 8000, "lever ready");
    a.send({ t: "pull" });
    a.send({ t: "pull" }); // dupli
    await waitFor(() => a.view.busy === true || a.view.v !== "lever", 3000, "busy");
    await waitFor(() => !a.view.busy || a.view.spinsLeft === 0, 8000, "spin done");
  }
  check(await waitFor(() => s.ev("LK.app.state.spinsLeft === 0 && !LK.app.slot.spinning"), 8000), "svi spinovi potrošeni, nijedan duplo");
  const prizes = await s.ev("Object.values(LK.app.state.prizes).reduce((x, y) => x + y, 0)");
  check(prizes >= 1 && prizes <= 3, `osvojeno ${prizes} stikera (1–3)`);

  check(await waitFor(() => a.view.v === "choice", 6000, "choice"), "telefon nudi: Uzmi ili Duplo");
  check(await s.ev("LK.app.state.screen") === "bonus", "ekran prikazuje stikere i ponudu");
  a.send({ t: "choice", v: "risk" });
  check(await waitFor(() => a.view.v === "answer", 3000, "answer"), "Duplo → telefon prikazuje Da / Ne");
  check((await s.ev("document.querySelector('#quiz-q').textContent")).length > 10, "pitanje je na velikom ekranu");
  const right = await s.ev("LK.app.state.question.a");
  a.send({ t: "answer", v: right });
  check(await waitFor(() => a.view.v === "done" && a.view.outcome === "doubled", 6000, "done"), "tačan odgovor → telefon: Duplo!");
  check(a.view.won.reduce((x, p) => x + p.qty, 0) === prizes * 2, "stikeri su duplirani");
  check(b.view.v === "done" && b.view.outcome === "spectator", "drugi igrač vidi kraj");

  b.send({ t: "again" });
  check(await waitFor(() => a.got("released") && b.got("released"), 3000, "released"), "Nova igra → mesta se oslobađaju za sledeće");
  check(await s.ev("LK.app.state.screen") === "lobby", "ekran je ponovo u lobiju");
  c.join();
  check(await waitFor(() => c.seat === 0, 3000, "c seat"), "sledeći igrač odmah dobija mesto");

  // telefon izgubi vezu u lobiju → mesto se oslobađa
  c.ws.close();
  check(await waitFor(() => s.ev("!LK.app.seats[0].padId"), 3000, "close"), "zatvoren telefon oslobađa mesto");
  a.join();
  check(await waitFor(() => a.got("seat") && a.view && a.view.v === "lobby", 3000), "isti telefon može ponovo da uđe");

  console.log("\nE2E PASS");
} catch (e) {
  console.log(`\nE2E FAIL: ${e.message}`);
  failed = true;
} finally {
  if (s) s.close();
  chrome.kill();
  server.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
