// Pokretanje: node test/run.mjs [shots] [širina,visina]
// Pokreće headless Chrome, izvršava ?selftest i (opciono) snima sve ekrane u test/shots/.
// Bez zavisnosti: koristi Chrome DevTools Protocol preko ugrađenog WebSocket-a (Node 22+).
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = 9300 + Math.floor(Math.random() * 500);
const [w, h] = (process.argv[3] || "1440,900").split(",").map(Number);
const profile = mkdtempSync(join(tmpdir(), "lk-"));
const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`, "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function page(url) {
  let target;
  for (let i = 0; i < 50 && !target; i += 1) {
    try { target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json(); } catch { await sleep(200); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
  });
  const send = (method, params = {}) => new Promise((r) => { id += 1; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true })).result.value;
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
  await send("Page.enable");
  await send("Page.bringToFront");
  await send("Page.navigate", { url });
  await sleep(800);
  return { id: target.id, send, evaluate, close: () => ws.close() };
}

const base = `file://${root}/index.html`;
let failed = false;
try {
  const t = await page(`${base}?selftest`);
  let title = "";
  for (let i = 0; i < 120 && !/SELFTEST/.test(title); i += 1) { await sleep(250); title = await t.evaluate("document.title"); }
  console.log(await t.evaluate("document.querySelector('#selftest')?.textContent || 'nema izlaza'"));
  console.log(`\n${title || "SELFTEST TIMEOUT"}`);
  failed = !/PASS/.test(title);
  t.close();

  if (process.argv[2] === "shots") {
    // CDP snimak u headless režimu na macOS-u ume da bude prazan, pa koristimo CLI --screenshot;
    // demo režim zato postavlja ekran sinhrono, pre "load" događaja.
    const dir = join(root, "test", "shots");
    mkdirSync(dir, { recursive: true });
    const shots = [
      ...["lobby", "names", "duel", "result", "slot", "bonus", "quiz", "final"].map((s) => [`${s}`, `${base}?demo=${s}`, `${w},${h}`]),
      ...["join", "lobby", "stick", "lever", "choice", "answer", "done"].map((s) => [`pad-${s}`, `file://${root}/pad.html?demo=${s}`, "500,900"]),
    ];
    for (const [name, url, size] of shots) {
      const file = join(dir, `${name}.png`);
      execFileSync(CHROME, ["--headless=new", "--no-first-run", `--user-data-dir=${profile}-shot`, "--hide-scrollbars", `--window-size=${size}`, `--screenshot=${file}`, url], { stdio: "ignore" });
      console.log(`shot: ${file}`);
    }
    rmSync(`${profile}-shot`, { recursive: true, force: true });
  }
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
