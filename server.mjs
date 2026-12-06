#!/usr/bin/env node
/*
 * Lucky Kodee — lokalni server za štand. Bez npm paketa (Node 18+).
 *   node server.mjs            → http://localhost:8080 (veliki ekran)
 *   telefoni skeniraju QR sa ekrana → http://<ip-laptopa>:8080/pad
 *
 * Server prosleđuje poruke (telefon → ekran, ekran → telefon) i čuva dnevnu evidenciju na disku:
 * rang listu, podeljene stikere i podešavanja (data/lucky-kodee.json, uz rezervnu kopiju .bak).
 * Logika igre živi na velikom ekranu (js/app.js). Admin (osoblje štanda): /admin, uz PIN.
 *   LK_PIN=4321 node server.mjs    → drugi PIN za admin (inače iz data/pin.txt, napravi se sam)
 *   LK_TUNNEL=1 LK_PIN=4321 node server.mjs
 *                                  → javna https adresa preko Cloudflare tunela (treba `cloudflared`),
 *                                    pa telefoni mogu biti na bilo kojoj mreži ili mobilnim podacima
 */
import http from "node:http";
import https from "node:https";
import { Resolver } from "node:dns";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { readFileSync, writeFileSync, renameSync, copyFileSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const DATA_DIR = process.env.LK_DATA || join(ROOT, "data");
/* PIN za admin: LK_PIN, inače data/pin.txt (napravi se jednom, nasumično, i ostaje isti). */
const PIN = (() => {
  if (process.env.LK_PIN) return String(process.env.LK_PIN);
  const file = join(DATA_DIR, "pin.txt");
  try { const p = readFileSync(file, "utf8").replace(/\D/g, ""); if (p) return p; } catch { /* nema još */ }
  const p = String(1000 + Math.floor(Math.random() * 9000));
  try { mkdirSync(DATA_DIR, { recursive: true }); writeFileSync(file, `${p}\n`); } catch { /* ostaje samo za ovo pokretanje */ }
  return p;
})();
const DATA_FILE = join(DATA_DIR, "lucky-kodee.json");
const STICKER_DIR = join(DATA_DIR, "stickers");
const TUNNEL = /^(1|true|da|yes)$/i.test(process.env.LK_TUNNEL || "");
let publicUrl = null; // https://….trycloudflare.com kad tunel proradi
let tunnelState = TUNNEL ? "starting" : "off"; // off | starting | on

await import("./js/ledger.js");
const L = globalThis.LKLedger;
// imena ugrađenih stikera (iz js/config.js), da se iz admina ne doda isto ime
const BUILTIN_NAMES = (() => {
  const ctx = {};
  ctx.window = ctx; // config.js piše u window.LK i čita globalni LK
  runInNewContext(readFileSync(join(ROOT, "js/config.js"), "utf8"), ctx);
  return ctx.LK.baseSlotSymbols.map((x) => x.name);
})();
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json",
  ".ico": "image/x-icon", ".woff2": "font/woff2", ".webp": "image/webp",
};

function lanAddresses() {
  return Object.values(networkInterfaces()).flat()
    .filter((a) => a && a.family === "IPv4" && !a.internal)
    .map((a) => a.address)
    .sort((a, b) => Number(b.startsWith("192.168.")) - Number(a.startsWith("192.168.")));
}

/* ---------------- HTTP ---------------- */
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname === "/info") {
    const ips = lanAddresses();
    const padUrls = [...(publicUrl ? [`${publicUrl}/pad`] : []), ...ips.map((ip) => `http://${ip}:${PORT}/pad`)];
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ port: PORT, ips, padUrls, tunnel: tunnelState }));
    return;
  }
  // stikeri dodati iz admina; SVG ne sme da pokreće skripte
  const sm = /^\/stickers\/([a-z0-9-]+\.(png|jpg|webp|svg))$/.exec(url.pathname);
  if (sm) {
    try {
      const body = await readFile(join(STICKER_DIR, sm[1]));
      res.writeHead(200, { "content-type": TYPES[`.${sm[2]}`], "cache-control": "no-cache", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", "x-content-type-options": "nosniff" });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
    return;
  }
  const alias = { "/": "/index.html", "/pad": "/pad.html", "/admin": "/admin.html" };
  let path = alias[url.pathname] || url.pathname;
  path = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, "");
  if (path.includes("..") || /^\/(archive|data|\.git|\.idea)/.test(path)) { res.writeHead(404); res.end(); return; }
  try {
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { "content-type": TYPES[extname(path)] || "application/octet-stream", "cache-control": "no-cache" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Nema stranice");
  }
});

/* ---------------- minimalni WebSocket (RFC 6455) ---------------- */
const clients = new Map(); // id → { socket, role, alive }

function frame(text) {
  const data = Buffer.from(text);
  const len = data.length;
  const head = len < 126 ? Buffer.from([0x81, len])
    : len < 65536 ? Buffer.from([0x81, 126, len >> 8, len & 255])
      : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(len), 2); return b; })();
  return Buffer.concat([head, data]);
}

function send(client, msg) {
  if (client && !client.socket.destroyed) client.socket.write(frame(JSON.stringify(msg)));
}

function screens() { return [...clients.values()].filter((c) => c.role === "screen"); }
function admins() { return [...clients.values()].filter((c) => c.role === "admin"); }

/* ---------------- evidencija na disku ---------------- */
const MOVES = ["snake", "lion", "turbo", "autopilot", "lightning", "tunnel", "drift", "magnet"];
const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };
const MAX_IMAGE = 1024 * 1024; // 1 MB
const cleanName = (v) => String(v || "").replace(/[\u0000-\u001f<>"]/g, "").trim().slice(0, 22);
function normalizeStickers(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((c) => c && /^c-[a-z0-9]{6,12}$/.test(c.id) && /^stickers\/[a-z0-9-]+\.(png|jpg|webp|svg)$/.test(c.src) && cleanName(c.name))
    .map((c) => ({ id: c.id, name: cleanName(c.name), tile: /^#[0-9a-f]{6}$/i.test(c.tile) ? c.tile : "#6B57FF", move: MOVES.includes(c.move) ? c.move : "turbo", rare: !!c.rare, src: c.src }));
}

function loadDb() {
  for (const file of [DATA_FILE, `${DATA_FILE}.bak`]) {
    try {
      const raw = JSON.parse(readFileSync(file, "utf8"));
      const days = {};
      Object.entries(raw.days || {}).forEach(([k, d]) => { if (/^\d{4}-\d{2}-\d{2}$/.test(k)) days[k] = L.normalizeDay(d); });
      if (file !== DATA_FILE) console.log(`  Glavni fajl sa podacima je oštećen, učitana rezervna kopija (${file}).`);
      return { version: 1, settings: L.normalizeSettings(raw.settings), days, stickers: normalizeStickers(raw.stickers) };
    } catch (e) {
      if (existsSync(file)) console.log(`  Ne mogu da pročitam ${file}: ${e.message}`);
    }
  }
  return { version: 1, settings: L.normalizeSettings(), days: {}, stickers: [] };
}
const db = loadDb();
let saveTimer = null;

/* Upis je atoman: prvo privremeni fajl, pa preimenovanje; prethodna verzija ostaje kao .bak. */
function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DATA_FILE}.tmp`;
    writeFileSync(tmp, JSON.stringify(db));
    if (existsSync(DATA_FILE)) copyFileSync(DATA_FILE, `${DATA_FILE}.bak`);
    renameSync(tmp, DATA_FILE);
  } catch (e) { console.log(`  Upis podataka nije uspeo: ${e.message}`); }
}
function save() { if (!saveTimer) saveTimer = setTimeout(saveNow, 150); }

function today() {
  const k = L.today();
  if (!db.days[k]) db.days[k] = L.emptyDay();
  return db.days[k];
}

let live = null; // šta se trenutno dešava na velikom ekranu (za admin)

function storeMsg() { return { t: "store", date: L.today(), day: today(), settings: db.settings, stickers: db.stickers }; }
function pushStore() { screens().forEach((s) => send(s, storeMsg())); pushAdmin(); }

function adminState() {
  const day = today();
  const history = Object.keys(db.days).sort().reverse().map((date) => ({ date, ...L.summary(db.days[date]), givenBy: db.days[date].given }));
  return {
    t: "admin-state",
    date: L.today(),
    settings: db.settings,
    stickers: db.stickers,
    summary: L.summary(day),
    given: day.given,
    board: L.top(day, 500),
    history,
    live,
    screenOnline: screens().length > 0,
  };
}
function pushAdmin() { const st = adminState(); admins().forEach((a) => send(a, st)); }

function onAdmin(c, msg) {
  if (msg.t === "admin:settings") {
    db.settings = L.normalizeSettings({ ...db.settings, ...(msg.settings || {}) });
    save();
    screens().forEach((s) => send(s, { t: "settings", settings: db.settings }));
    pushAdmin();
    return;
  }
  if (msg.t === "admin:sticker-add") { addSticker(c, msg); return; }
  if (msg.t === "admin:sticker-remove") {
    const s = db.stickers.find((x) => x.id === msg.id);
    if (!s) return;
    db.stickers = db.stickers.filter((x) => x !== s);
    db.settings.disabled = db.settings.disabled.filter((x) => x !== s.id);
    try { unlinkSync(join(STICKER_DIR, s.src.slice("stickers/".length))); } catch { /* već obrisan */ }
    save();
    pushStore();
    return;
  }
  if (msg.t === "admin:do") {
    const day = today();
    if (msg.do === "stop") screens().forEach((s) => send(s, { t: "admin", do: "stop" }));
    if (msg.do === "reload") { screens().forEach((s) => send(s, { t: "admin", do: "reload" })); return; }
    if (msg.do === "clear-board") { day.board = []; save(); }
    pushStore();
    return;
  }
  if (msg.t === "admin:refresh") send(c, adminState());
}

function addSticker(c, msg) {
  const fail = (error) => send(c, { t: "sticker-error", error });
  const s = msg.sticker || {};
  const name = cleanName(s.name);
  if (!name) return fail("Upiši ime stikera.");
  const taken = [...db.stickers.map((x) => x.name), ...BUILTIN_NAMES].some((n) => n.toLowerCase() === name.toLowerCase());
  if (taken) return fail("Stiker sa tim imenom već postoji.");
  const m = /^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(String(msg.image || ""));
  if (!m) return fail("Slika mora biti PNG, JPG, WebP ili SVG.");
  const bytes = Buffer.from(m[2], "base64");
  if (!bytes.length || bytes.length > MAX_IMAGE) return fail("Slika je veća od 1 MB.");
  const id = `c-${randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const file = `${id}.${IMAGE_TYPES[m[1]]}`;
  try {
    mkdirSync(STICKER_DIR, { recursive: true });
    writeFileSync(join(STICKER_DIR, file), bytes);
  } catch (e) { return fail(`Slika nije sačuvana: ${e.message}`); }
  db.stickers.push(normalizeStickers([{ id, name, tile: s.tile, move: s.move, rare: s.rare, src: `stickers/${file}` }])[0]);
  saveNow();
  send(c, { t: "sticker-added", id });
  pushStore();
}

/* PIN preko interneta (tunel): posle 5 pogrešnih pokušaja ta adresa čeka minut. */
const pinFails = new Map(); // adresa → { n, until }
function pinBlocked(key) { const f = pinFails.get(key); return !!f && f.until > Date.now(); }
function pinFailed(key) {
  const f = pinFails.get(key) || { n: 0, until: 0 };
  f.n += 1;
  if (f.n >= 5) { f.n = 0; f.until = Date.now() + 60000; }
  pinFails.set(key, f);
}

function onMessage(id, raw) {
  const c = clients.get(id);
  if (!c) return;
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }
  if (msg.t === "hello") {
    if (msg.role === "admin") {
      if (pinBlocked(c.addr)) { send(c, { t: "denied", wait: true }); return; }
      if (String(msg.pin || "") !== PIN) { pinFailed(c.addr); send(c, { t: "denied" }); return; }
      pinFails.delete(c.addr);
      c.role = "admin";
      send(c, { t: "welcome", id });
      send(c, adminState());
      return;
    }
    c.role = msg.role === "screen" ? "screen" : "pad";
    send(c, { t: "welcome", id });
    if (c.role === "screen") {
      send(c, storeMsg());
      // novi ekran: zamoli telefone da se ponovo prijave
      for (const p of clients.values()) if (p.role === "pad") send(p, { t: "screen-online" });
      pushAdmin();
    } else {
      screens().forEach((s) => send(s, { t: "pad-open", from: id }));
      if (!screens().length) send(c, { t: "no-screen" });
    }
    return;
  }
  if (c.role === "admin") { onAdmin(c, msg); return; }
  if (c.role === "pad") {
    screens().forEach((s) => send(s, { ...msg, from: id }));
  } else if (c.role === "screen") {
    if (msg.t === "store:game" && msg.game) {
      L.applyGame(today(), msg.game);
      save();
      pushStore();
      return;
    }
    if (msg.t === "store:live") { live = msg.live || null; pushAdmin(); return; }
    const { to, ...rest } = msg;
    if (to === "all") { for (const p of clients.values()) if (p.role === "pad") send(p, rest); }
    else send(clients.get(to), rest);
  }
}

function drop(id) {
  const c = clients.get(id);
  if (!c) return;
  clients.delete(id);
  if (!c.socket.destroyed) c.socket.destroy();
  if (c.role === "pad") screens().forEach((s) => send(s, { t: "pad-close", from: id }));
  if (c.role === "screen") { live = null; pushAdmin(); }
}

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key || new URL(req.url, "http://x").pathname !== "/ws") { socket.destroy(); return; }
  const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const id = randomUUID().slice(0, 8);
  const addr = String(req.headers["cf-connecting-ip"] || socket.remoteAddress || "");
  clients.set(id, { socket, role: null, alive: true, addr });
  let buf = Buffer.alloc(0);
  let fragments = [];

  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 2) {
      const fin = (buf[0] & 0x80) !== 0;
      const op = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
      const maskLen = masked ? 4 : 0;
      if (buf.length < off + maskLen + len) return;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      const payload = Buffer.from(buf.subarray(off + maskLen, off + maskLen + len));
      if (mask) for (let i = 0; i < payload.length; i += 1) payload[i] ^= mask[i & 3];
      buf = buf.subarray(off + maskLen + len);
      const c = clients.get(id);
      if (c) c.alive = true;
      if (op === 0x8) { drop(id); return; }
      if (op === 0x9) { socket.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); continue; }
      if (op === 0xa) continue;
      if (op === 0x1 || op === 0x0) {
        fragments.push(payload);
        if (fin) { onMessage(id, Buffer.concat(fragments).toString("utf8")); fragments = []; }
      }
    }
  });
  socket.on("close", () => drop(id));
  socket.on("error", () => drop(id));
});

// ping svakih 10 s; ko ne odgovori 2 puta zaredom, ispada
setInterval(() => {
  for (const [id, c] of clients) {
    if (!c.alive) { drop(id); continue; }
    c.alive = false;
    if (!c.socket.destroyed) c.socket.write(Buffer.from([0x89, 0]));
  }
}, 10000);

/* Cloudflare tunel (LK_TUNNEL=1): javna https adresa bez naloga. Ekran je dobija preko /info i menja QR. */
let tunnelProc = null;
function startTunnel() {
  if (PIN === "1234") {
    console.log("  Tunel NIJE pokrenut: admin bi bio dostupan sa interneta sa PIN-om 1234.");
    console.log("  Pokreni ponovo sa svojim PIN-om: LK_TUNNEL=1 LK_PIN=<tvoj-pin> node server.mjs\n");
    tunnelState = "off";
    return;
  }
  tunnelProc = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://localhost:${PORT}`], { stdio: ["ignore", "pipe", "pipe"] });
  let found = null;
  const proc = tunnelProc;
  const read = (chunk) => {
    const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(chunk));
    if (!m || found) return;
    found = m[0];
    // QR dobija javnu adresu tek kad ona stvarno radi: ko je pita prerano, njegov DNS
    // (npr. ruter na Wi-Fi-ju) zapamti „ne postoji“ i telefon dobije „can't reach this page“.
    (async () => {
      for (let i = 0; i < 60 && tunnelProc === proc; i += 1) {
        if (await tunnelAlive(found)) {
          await new Promise((r) => setTimeout(r, 2000));
          if (tunnelProc !== proc) return;
          publicUrl = found;
          tunnelState = "on";
          console.log(`  Tunel radi. Telefoni (bilo koja mreža): ${publicUrl}/pad`);
          console.log(`  Admin (bilo koja mreža):            ${publicUrl}/admin\n`);
          return;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
      if (tunnelProc === proc) { console.log("  Javna adresa se nije pojavila. Pokrećem tunel ponovo…"); proc.kill(); }
    })();
  };
  tunnelProc.stdout.on("data", read);
  tunnelProc.stderr.on("data", read);
  tunnelProc.on("error", () => {
    console.log("  Tunel nije pokrenut: nema programa cloudflared. Instaliraj ga sa: brew install cloudflared\n");
    tunnelProc = null;
    tunnelState = "off";
  });
  tunnelProc.on("exit", (code) => {
    const crashed = !!tunnelProc;
    publicUrl = null;
    tunnelProc = null;
    tunnelState = "off";
    if (crashed && !stopping) {
      console.log(`  Tunel se ugasio (kod ${code}). Pokrećem ga ponovo… (QR na ekranu se sam promeni)`);
      tunnelState = "starting";
      setTimeout(startTunnel, 3000);
    }
  });
}

/* Cloudflare ume da ugasi besplatnu adresu dok cloudflared i dalje radi. Zato se adresa proverava
   na 30 s; posle 2 neuspeha zaredom tunel se ponovo pokreće (nova adresa, ekran menja QR). */
let stopping = false;
let tunnelMisses = 0;
/* Provera javne adrese preko javnog DNS-a (1.1.1.1), ne preko DNS-a ovog laptopa/rutera,
   koji ume da zapamti staro „ne postoji“. */
const publicDns = new Resolver();
publicDns.setServers(["1.1.1.1", "8.8.8.8"]);
function tunnelAlive(base) {
  return new Promise((done) => {
    const lookup = (host, opts, cb) => publicDns.resolve4(host, (err, list) => {
      if (err || !list || !list.length) { cb(err || new Error("nema adrese")); return; }
      if (opts && opts.all) cb(null, list.map((address) => ({ address, family: 4 })));
      else cb(null, list[0], 4);
    });
    const req = https.get(`${base}/info`, { lookup, timeout: 8000 }, (res) => { res.resume(); done(res.statusCode === 200); });
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(false));
  });
}
setInterval(async () => {
  if (!TUNNEL || !publicUrl || !tunnelProc) return;
  tunnelMisses = (await tunnelAlive(publicUrl)) ? 0 : tunnelMisses + 1;
  if (tunnelMisses >= 2) {
    tunnelMisses = 0;
    console.log(`  Javna adresa ${publicUrl} više ne radi.`);
    tunnelProc.kill(); // exit → ponovo pokretanje
  }
}, 30000);

server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.log(`\n  Lucky Kodee već radi na ovom laptopu (port ${PORT}). Otvori http://localhost:${PORT}`);
    console.log("  Ako hoćeš ponovo da ga pokreneš, prvo zatvori stari prozor terminala.\n");
    process.exit(1);
  }
  throw e;
});

server.listen(PORT, () => {
  const ips = lanAddresses();
  console.log("\n  Lucky Kodee radi.\n");
  console.log(`  Veliki ekran:  http://localhost:${PORT}`);
  ips.forEach((ip) => console.log(`  Telefoni:      http://${ip}:${PORT}/pad`));
  ips.slice(0, 1).forEach((ip) => console.log(`  Admin:         http://${ip}:${PORT}/admin   (ili A na velikom ekranu)`));
  console.log(`  PIN za admin:  ${PIN}${PIN === "1234" ? "   (podrazumevani; promeni sa LK_PIN=...)" : ""}`);
  console.log(`  Podaci:        ${DATA_FILE}`);
  if (!ips.length) console.log("  Nema mreže: telefoni ne mogu da se povežu (radi samo tastatura).");
  if (TUNNEL) { console.log("\n  Pokrećem tunel…\n"); startTunnel(); }
  else console.log("\n  Telefoni moraju biti na istoj Wi-Fi mreži kao ovaj laptop (ili pokreni sa LK_TUNNEL=1).\n");
});

// podaci se ne gube ni kad se server ugasi ili padne
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { stopping = true; saveNow(); if (tunnelProc) tunnelProc.kill(); process.exit(0); });
process.on("uncaughtException", (e) => { console.log(`  Greška (server nastavlja): ${e.stack || e}`); saveNow(); });
