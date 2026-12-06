/*
 * Duel: dva igrača, 30 sekundi, uvek 3 stikera na terenu.
 * Pokupljen stiker daje +1 i na nekoliko sekundi menja kretanje.
 * Povremeno se pojavi zlatni Kodee (+3) koji brzo nestaje.
 */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const C = LK.config.duel;
  const BASE_R = 18;
  const PICK_R = 16;
  const GRID = 44;
  const COLORS = ["#FF318C", "#2FA8FF"];

  const images = {};
  const imageOf = (p) => {
    if (!images[p.id]) { const img = new Image(); img.src = p.src; images[p.id] = img; }
    return images[p.id];
  };
  [...LK.products, LK.kodee].forEach(imageOf);

  class Duel {
    constructor({ canvas, ui, getInput, onEnd, onPickup }) {
      this.canvas = canvas;
      this.g = canvas.getContext("2d");
      this.ui = ui;
      this.getInput = getInput;
      this.onEnd = onEnd;
      this.onPickup = onPickup || (() => {});
      this.phase = "idle";
      this.width = 0;
      this.height = 0;
      this.players = [0, 1].map((id) => ({ id, color: COLORS[id], r: BASE_R, baseR: BASE_R }));
      this.world = { width: 0, height: 0, time: 0, tokens: [], speed: C.baseSpeed, sound: (n) => LK.sound(n) };
      this.frame = this.frame.bind(this);
      this.resize = this.resize.bind(this);
      window.addEventListener("resize", this.resize);
      if ("ResizeObserver" in window) new ResizeObserver(() => this.resize()).observe(canvas);
      this.reset();
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const ratio = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const oldW = this.width || rect.width;
      const oldH = this.height || rect.height;
      this.width = this.world.width = rect.width;
      this.height = this.world.height = rect.height;
      this.canvas.width = Math.round(rect.width * ratio);
      this.canvas.height = Math.round(rect.height * ratio);
      this.g.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (this.phase === "running" || this.phase === "countdown") {
        // zadrži relativne pozicije
        const sx = rect.width / oldW;
        const sy = rect.height / oldH;
        [...this.players, ...this.world.tokens].forEach((o) => { o.x *= sx; o.y *= sy; });
      } else this.placePlayers();
      this.draw();
    }

    placePlayers() {
      this.players[0].x = this.width * 0.18;
      this.players[1].x = this.width * 0.82;
      this.players.forEach((p) => { p.y = this.height * 0.5; });
    }

    reset() {
      this.world.time = 0;
      this.world.tokens = [];
      this.respawns = [];
      this.popups = [];
      this.bag = [];
      this.nextKodeeAt = C.kodeeEvery * (0.6 + Math.random() * 0.6);
      this.lastSecond = null;
      this.players.forEach((p) => Object.assign(p, {
        score: 0, power: null, r: BASE_R, vx: 0, vy: 0, fx: [], trail: null, picks: 0,
        heading: { x: p.id ? -1 : 1, y: 0 },
      }));
      this.placePlayers();
      this.updateHud(true);
    }

    start() {
      this.reset();
      this.resize();
      this.phase = "countdown";
      this.countdown = 3;
      this.ui.countdown.hidden = false;
      this.ui.countdown.textContent = "3";
      LK.sound("countdown");
      this.prev = performance.now();
      if (!this.running) { this.running = true; requestAnimationFrame(this.frame); }
    }

    stop() { this.phase = "idle"; this.running = false; }

    /* ---------- stikeri ---------- */
    nextProduct() {
      if (!this.bag.length) this.bag = LK.products.slice().sort(() => Math.random() - 0.5);
      const onField = new Set(this.world.tokens.map((t) => t.product.id));
      const i = this.bag.findIndex((p) => !onField.has(p.id));
      return this.bag.splice(i < 0 ? 0 : i, 1)[0];
    }

    spot() {
      const m = 54;
      let best = null;
      let bestScore = -1;
      for (let i = 0; i < 24; i += 1) {
        const pt = { x: m + Math.random() * Math.max(1, this.width - m * 2), y: m + Math.random() * Math.max(1, this.height - m * 2) };
        const others = [...this.world.tokens, ...this.players];
        const score = Math.min(...others.map((o) => Math.hypot(pt.x - o.x, pt.y - o.y)));
        if (score > bestScore) { best = pt; bestScore = score; }
        if (score > 160) break;
      }
      return best;
    }

    spawn(kodee = false) {
      const product = kodee ? LK.kodee : this.nextProduct();
      this.world.tokens.push({ ...this.spot(), product, kodee, born: this.world.time });
    }

    fillField() {
      const t = this.world.time;
      this.respawns = this.respawns.filter((at) => {
        if (t >= at) { this.spawn(); return false; }
        return true;
      });
      const normal = this.world.tokens.filter((k) => !k.kodee).length;
      for (let i = normal + this.respawns.length; i < C.onField; i += 1) this.spawn();
      if (t >= this.nextKodeeAt) {
        this.spawn(true);
        LK.sound("kodeeAppear");
        this.nextKodeeAt = t + C.kodeeEvery * (0.7 + Math.random() * 0.6);
      }
      this.world.tokens = this.world.tokens.filter((k) => !k.kodee || t - k.born < C.kodeeLifetime);
    }

    givePower(p, product) {
      p.r = p.baseR;
      p.trail = null;
      p.power = { id: product.id, product, move: product.move, until: this.world.time + C.powerSeconds, s: {} };
      const m = LK.moves[product.move];
      if (m.start) m.start(p, this.world);
    }

    clearExpiredPower(p) {
      if (p.power && this.world.time >= p.power.until) {
        p.power = null;
        p.trail = null;
        p.r = p.baseR;
        p.x = Math.max(p.r + 2, Math.min(this.width - p.r - 2, p.x));
        p.y = Math.max(p.r + 2, Math.min(this.height - p.r - 2, p.y));
      }
    }

    collect() {
      const t = this.world.time;
      this.world.tokens = this.world.tokens.filter((tok) => {
        const cands = this.players
          .map((p) => ({ p, d: Math.hypot(tok.x - p.x, tok.y - p.y) }))
          .filter((c) => c.d <= c.p.r + PICK_R)
          // kompjuter ne prelazi svoj cilj za ovu igru
          .filter((c) => c.p.cap == null || c.p.score + (tok.kodee ? 3 : 1) <= c.p.cap)
          .sort((a, b) => a.d - b.d || Math.random() - 0.5);
        if (!cands.length) return true;
        const { p } = cands[0];
        if (tok.kodee) {
          p.score += 3;
          LK.sound("kodee");
          this.popup(tok.x, tok.y, "+3", "#B89BFF", true);
        } else {
          p.score += 1;
          p.picks += 1;
          this.givePower(p, tok.product);
          this.respawns.push(t + C.respawnDelay);
          LK.sound("pickup");
          LK.sound("power");
          this.popup(tok.x, tok.y, "+1", p.color);
        }
        this.onPickup(p.id, { kodee: tok.kodee, product: tok.product, score: p.score });
        return false;
      });
    }

    popup(x, y, text, color, big = false) {
      this.popups.push({ x, y, text, color, big, until: this.world.time + 0.9 });
    }

    /* ---------- petlja ---------- */
    step(dt) {
      const w = this.world;
      if (this.phase === "countdown") {
        this.countdown -= dt;
        const shown = Math.ceil(this.countdown);
        if (shown <= 0) {
          this.phase = "running";
          this.ui.countdown.textContent = "Kreni!";
          setTimeout(() => { if (this.phase === "running") this.ui.countdown.hidden = true; }, 500);
          LK.sound("go");
          this.fillField();
        } else if (String(shown) !== this.ui.countdown.textContent) {
          this.ui.countdown.textContent = String(shown);
          LK.sound("countdown");
        }
        return;
      }
      if (this.phase !== "running") return;
      w.time += dt;
      if (w.time >= C.roundSeconds) { w.time = C.roundSeconds; this.finish(); return; }
      this.fillField();
      this.players.forEach((p) => {
        this.clearExpiredPower(p);
        const input = this.getInput(p.id) || { x: 0, y: 0 };
        const move = LK.moves[p.power ? p.power.move : "none"];
        const steered = p.power && p.power.move === "snake";
        if ((input.x || input.y) && !steered && !(p.power && p.power.move === "lion")) {
          const l = Math.hypot(input.x, input.y);
          p.heading = { x: input.x / l, y: input.y / l };
        }
        move.update(p, input, dt, w);
        p.fx = p.fx.filter((f) => w.time < f.until);
      });
      this.collect();
      this.popups = this.popups.filter((pp) => w.time < pp.until);
      this.updateHud();
    }

    finish() {
      this.phase = "finished";
      this.ui.countdown.hidden = true;
      this.updateHud(true);
      LK.sound("end");
      const [a, b] = this.players.map((p) => p.score);
      this.onEnd({ scores: [a, b], winner: a === b ? null : a > b ? 0 : 1, diff: Math.abs(a - b) });
    }

    frame(now) {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0, (now - this.prev) / 1000));
      this.prev = now;
      this.step(dt);
      this.draw();
      if (this.phase === "finished" || this.phase === "idle") { this.running = false; return; }
      requestAnimationFrame(this.frame);
    }

    /* ---------- HUD ---------- */
    updateHud(force) {
      const left = Math.max(0, C.roundSeconds - this.world.time);
      const sec = Math.ceil(left);
      if (force || sec !== this.lastSecond) {
        if (!force && this.phase === "running" && sec <= 5 && sec > 0) LK.sound("tick");
        this.lastSecond = sec;
        this.ui.timer.textContent = `0:${String(sec).padStart(2, "0")}`;
        this.ui.timer.classList.toggle("is-urgent", left <= 5 && this.phase === "running");
        this.ui.timerBar.style.transform = `scaleX(${left / C.roundSeconds})`;
      }
      this.players.forEach((p, i) => {
        const hud = this.ui.players[i];
        if (hud.score.textContent !== String(p.score)) {
          hud.score.textContent = String(p.score);
          hud.score.classList.remove("is-bump");
          void hud.score.offsetWidth;
          hud.score.classList.add("is-bump");
        }
        const pw = p.power;
        hud.power.hidden = !pw;
        if (pw) {
          const key = pw.id + pw.until;
          if (hud.power.dataset.key !== key) {
            hud.power.dataset.key = key;
            hud.powerIcon.src = pw.product.src;
            hud.powerName.textContent = pw.product.power;
          }
          hud.powerBar.style.transform = `scaleX(${Math.max(0, (pw.until - this.world.time) / C.powerSeconds)})`;
        }
      });
    }

    /* ---------- crtanje ---------- */
    draw() {
      const g = this.g;
      const W = this.width;
      const H = this.height;
      if (!W || !H) return;
      g.clearRect(0, 0, W, H);
      g.fillStyle = "#0E0E10";
      g.fillRect(0, 0, W, H);
      g.strokeStyle = "rgba(255,255,255,.045)";
      g.lineWidth = 1;
      g.beginPath();
      for (let x = GRID; x < W; x += GRID) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
      for (let y = GRID; y < H; y += GRID) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
      g.stroke();
      // polovine terena u bojama igrača, jedva vidljivo
      const grad = g.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, "rgba(255,49,140,.06)");
      grad.addColorStop(0.5, "rgba(0,0,0,0)");
      grad.addColorStop(1, "rgba(47,168,255,.06)");
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);

      this.world.tokens.forEach((t) => this.drawToken(t));
      this.players.forEach((p) => this.drawFx(p));
      this.players.forEach((p) => this.drawPlayer(p));
      this.drawPopups();
    }

    drawToken(tok) {
      const g = this.g;
      const t = this.world.time;
      const age = t - tok.born;
      if (tok.kodee && C.kodeeLifetime - age < 1.4 && Math.floor(t * 8) % 2 === 0) return;
      const pop = Math.min(1, age / 0.2);
      const bob = Math.sin(t * 3 + tok.x) * 2;
      const s = tok.kodee ? 56 : 50;
      g.save();
      g.translate(tok.x, tok.y + bob);
      g.scale(pop, pop);
      if (tok.kodee) {
        g.rotate(Math.sin(t * 6) * 0.12);
        g.shadowColor = "#9B7BFF";
        g.shadowBlur = 30;
      }
      // stiker: beli okvir kao pravi stiker sa stola
      g.fillStyle = "#fff";
      g.beginPath();
      g.roundRect(-s / 2, -s / 2, s, s, 12);
      g.fill();
      g.shadowBlur = 0;
      g.fillStyle = tok.kodee ? "#2A1F66" : "#141416";
      g.beginPath();
      g.roundRect(-s / 2 + 3, -s / 2 + 3, s - 6, s - 6, 9);
      g.fill();
      const img = imageOf(tok.product);
      const isz = s * 0.66;
      if (img && img.complete && img.naturalWidth) g.drawImage(img, -isz / 2, -isz / 2, isz, isz);
      g.restore();
    }

    drawFx(p) {
      const g = this.g;
      const t = this.world.time;
      g.save();
      if (p.power) { const m = LK.moves[p.power.move]; if (m.draw) m.draw(g, p, this.world); }
      p.fx.forEach((f) => {
        const k = Math.max(0, (f.until - t) / 0.4);
        if (f.kind === "spark") {
          g.fillStyle = `rgba(199,17,225,${k * 0.8})`;
          g.beginPath();
          g.arc(f.x, f.y, 3, 0, TAU);
          g.fill();
        } else if (f.kind === "roar") {
          g.strokeStyle = `rgba(255,49,140,${k})`;
          g.lineWidth = 3;
          g.beginPath();
          g.arc(f.x, f.y, (t - f.born) * 160 + p.r, 0, TAU);
          g.stroke();
        } else if (f.kind === "bolt") {
          g.strokeStyle = `rgba(120,210,255,${Math.min(1, k * 1.4)})`;
          g.lineWidth = 3;
          g.beginPath();
          g.moveTo(f.x, f.y);
          for (let i = 1; i < 6; i += 1) {
            const q = i / 6;
            g.lineTo(f.x + (f.tx - f.x) * q + (Math.random() - 0.5) * 16, f.y + (f.ty - f.y) * q + (Math.random() - 0.5) * 16);
          }
          g.lineTo(f.tx, f.ty);
          g.stroke();
        } else if (f.kind === "skid") {
          g.fillStyle = `rgba(242,169,0,${k * 0.25})`;
          g.beginPath();
          g.arc(f.x, f.y, 4, 0, TAU);
          g.fill();
        }
      });
      g.restore();
    }

    drawPlayer(p) {
      const g = this.g;
      g.save();
      g.translate(p.x, p.y);
      g.shadowColor = p.color;
      g.shadowBlur = 20;
      g.fillStyle = p.color;
      g.beginPath();
      if (p.id === 0) g.arc(0, 0, p.r, 0, TAU);
      else { g.rotate(Math.PI / 4); g.roundRect(-p.r * 0.84, -p.r * 0.84, p.r * 1.68, p.r * 1.68, 5); g.rotate(-Math.PI / 4); }
      g.fill();
      g.shadowBlur = 0;
      g.fillStyle = "#000";
      g.font = `800 ${Math.round(p.r)}px "JetBrains Mono", ui-monospace, monospace`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(p.id + 1), 0, 1);
      g.restore();
      if (!p.power) return;
      // ikonica moći sa prstenom preostalog vremena
      const img = imageOf(p.power.product);
      const k = Math.max(0, (p.power.until - this.world.time) / C.powerSeconds);
      const bx = p.x;
      const by = p.y - p.r - 22;
      g.save();
      g.fillStyle = "#19191C";
      g.beginPath();
      g.arc(bx, by, 14, 0, TAU);
      g.fill();
      g.strokeStyle = p.color;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(bx, by, 14, -Math.PI / 2, -Math.PI / 2 + TAU * k);
      g.stroke();
      if (img && img.complete && img.naturalWidth) g.drawImage(img, bx - 9, by - 9, 18, 18);
      g.restore();
    }

    drawPopups() {
      const g = this.g;
      this.popups.forEach((pp) => {
        const k = Math.max(0, (pp.until - this.world.time) / 0.9);
        g.save();
        g.globalAlpha = Math.min(1, k * 1.5);
        g.font = `800 ${pp.big ? 34 : 22}px "JetBrains Mono", ui-monospace, monospace`;
        g.textAlign = "center";
        g.fillStyle = pp.color;
        g.fillText(pp.text, pp.x, Math.max(24, pp.y - 30 - (1 - k) * 24));
        g.restore();
      });
    }
  }

  LK.Duel = Duel;
})();
