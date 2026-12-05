#!/usr/bin/env node
/*
 * Lucky Kodee — lokalni server za štand. Bez npm paketa (Node 18+).
 *   node server.mjs            → http://localhost:8080 (veliki ekran)
 *   telefoni skeniraju QR sa ekrana → http://<ip-laptopa>:8080/pad
 *
 * Server samo prosleđuje poruke: telefon → ekran i ekran → telefon.
 * Sva logika igre živi na velikom ekranu (js/app.js).
 */
import http from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8080;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json",
  ".ico": "image/x-icon", ".woff2": "font/woff2",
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
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    res.end(JSON.stringify({ port: PORT, ips, padUrls: ips.map((ip) => `http://${ip}:${PORT}/pad`) }));
    return;
  }
  let path = url.pathname === "/" ? "/index.html" : url.pathname === "/pad" ? "/pad.html" : url.pathname;
  path = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, "");
  if (path.includes("..") || /^\/(archive|\.git|\.idea)/.test(path)) { res.writeHead(404); res.end(); return; }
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

function onMessage(id, raw) {
  const c = clients.get(id);
  if (!c) return;
  let msg;
  try { msg = JSON.parse(raw); } catch { return; }
  if (msg.t === "hello") {
    c.role = msg.role === "screen" ? "screen" : "pad";
    send(c, { t: "welcome", id });
    if (c.role === "screen") {
      // novi ekran: javi mu koji telefoni su već tu i zamoli telefone da se ponovo prijave
      for (const [pid, p] of clients) if (p.role === "pad") send(p, { t: "screen-online" });
    } else {
      screens().forEach((s) => send(s, { t: "pad-open", from: id }));
      if (!screens().length) send(c, { t: "no-screen" });
    }
    return;
  }
  if (c.role === "pad") {
    screens().forEach((s) => send(s, { ...msg, from: id }));
  } else if (c.role === "screen") {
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
}

server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key || new URL(req.url, "http://x").pathname !== "/ws") { socket.destroy(); return; }
  const accept = createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  const id = randomUUID().slice(0, 8);
  clients.set(id, { socket, role: null, alive: true });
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

server.listen(PORT, () => {
  const ips = lanAddresses();
  console.log("\n  Lucky Kodee radi.\n");
  console.log(`  Veliki ekran:  http://localhost:${PORT}`);
  ips.forEach((ip) => console.log(`  Telefoni:      http://${ip}:${PORT}/pad`));
  if (!ips.length) console.log("  Nema mreže: telefoni ne mogu da se povežu (radi samo tastatura).");
  console.log("\n  Telefoni moraju biti na istoj Wi-Fi mreži kao ovaj laptop.\n");
});
