/*
 * Slot 5×3: 5 rola, 5 linija isplate, Kodee je džoker.
 *
 * Kako se odlučuje ishod (kao na pravim aparatima, rezultat je odlučen pre animacije):
 *  - na početku slota se napravi plan za svih N spinova: koliko pogodaka (1, 2 ili 3 po
 *    težinama iz admina, ali ne više od broja spinova) i na kojim spinovima, ravnomerno raspoređeno;
 *  - stikeri koje je admin isključio (nema ih na stanju) nikad nisu dobitak;
 *  - spin sa pogotkom dobije tačno jednu liniju jednog stikera (1 dobitak = 1 stiker);
 *  - spin bez pogotka je često "za dlaku" (dva ista + treći odmah pored linije).
 */
(function () {
  "use strict";

  const S = LK.config.slot;
  const REELS = 5;
  const ROWS = 3;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const WILD = () => LK.slotSymbols.find((s) => s.wild);
  const NORMAL = () => LK.slotSymbols.filter((s) => !s.rare);
  const RARE = () => LK.slotSymbols.filter((s) => s.rare);
  const settings = () => LK.settings || LK.ledger.DEFAULT_SETTINGS;
  const inStock = (list) => { const off = new Set(settings().disabled); return list.filter((s) => !off.has(s.id)); };

  /* ---------- engine (bez DOM-a) ---------- */
  function pick(list) {
    const total = list.reduce((s, x) => s + (x.weight || 1), 0);
    let r = Math.random() * total;
    for (const x of list) { r -= x.weight || 1; if (r <= 0) return x; }
    return list[list.length - 1];
  }

  function randomGrid() {
    return Array.from({ length: REELS }, () => Array.from({ length: ROWS }, () => pick(LK.slotSymbols)));
  }

  function evaluate(grid) {
    const wins = [];
    LK.paylines.forEach((rows, line) => {
      const syms = rows.map((row, reel) => grid[reel][row]);
      const target = syms.find((s) => !s.wild) || syms[0];
      let count = 0;
      while (count < REELS && (syms[count].id === target.id || syms[count].wild)) count += 1;
      let wildRun = 0;
      while (wildRun < REELS && syms[wildRun].wild) wildRun += 1;
      if (wildRun >= 3) wins.push({ line, symbol: syms[0], count: wildRun, cells: rows.slice(0, wildRun).map((row, reel) => [reel, row]) });
      else if (count >= 3) wins.push({ line, symbol: target, count, cells: rows.slice(0, count).map((row, reel) => [reel, row]) });
    });
    return wins;
  }

  function loseGrid(nearMiss) {
    for (let tries = 0; tries < 300; tries += 1) {
      const g = randomGrid();
      if (nearMiss) {
        const row = Math.floor(Math.random() * 3); // horizontalna linija
        const sym = pick(inStock(NORMAL()).length ? inStock(NORMAL()) : NORMAL());
        g[0][row] = sym;
        g[1][row] = sym;
        g[2][row === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1] = sym; // treći odmah pored linije
        g[2][row] = pick(NORMAL().filter((s) => s.id !== sym.id));
      }
      if (!evaluate(g).length) return g;
    }
    return Array.from({ length: REELS }, (_, i) => [0, 1, 2].map((r) => NORMAL()[(i * 3 + r) % NORMAL().length]));
  }

  function winGrid(sym) {
    for (let tries = 0; tries < 300; tries += 1) {
      const g = loseGrid(false);
      const line = LK.paylines[Math.floor(Math.random() * LK.paylines.length)];
      const r = Math.random();
      const length = r < 0.7 ? 3 : r < 0.92 ? 4 : 5;
      for (let reel = 0; reel < length; reel += 1) {
        g[reel][line[reel]] = !sym.wild && reel > 0 && Math.random() < 0.1 ? WILD() : sym;
      }
      const wins = evaluate(g);
      if (wins.length === 1 && wins[0].symbol.id === sym.id) return g;
    }
    return null;
  }

  /* Stiker za dobitak, samo od onih koji su na stanju. null = ništa nije na stanju. */
  function winSymbol() {
    const normal = inStock(NORMAL());
    const rare = inStock(RARE());
    if (!normal.length && !rare.length) return null;
    const useRare = rare.length && (!normal.length || Math.random() < settings().rareChance);
    return pick(useRare ? rare : normal);
  }

  /* Koliko stikera pobednik dobija u ovoj igri: 1, 2 ili 3 po težinama (manje / srednje / više). */
  function drawCount() {
    const w = settings().weights;
    const levels = LK.ledger.LEVELS;
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < w.length; i += 1) { r -= w[i]; if (r < 0) return levels[i]; }
    return levels[0];
  }

  /* Plan za N spinova: koliko pogodaka i na kojim spinovima (ravnomerno). */
  function plan(spins, count = drawCount()) {
    if (spins <= 0) return [];
    const nothing = !inStock(LK.slotSymbols).length;
    const hits = nothing ? 0 : Math.min(spins, count);
    const out = Array(spins).fill(false);
    for (let k = 0; k < hits; k += 1) {
      const from = Math.floor((k * spins) / hits);
      const to = Math.floor(((k + 1) * spins) / hits);
      out[from + Math.floor(Math.random() * (to - from))] = true;
    }
    return out;
  }

  function session(spins) {
    const schedule = plan(spins);
    let i = 0;
    return {
      schedule,
      left: () => schedule.length - i,
      next() {
        if (i >= schedule.length) return null;
        const hit = schedule[i];
        i += 1;
        const sym = hit ? winSymbol() : null;
        if (sym) {
          const grid = winGrid(sym);
          if (grid) return { grid, wins: evaluate(grid), prize: sym.prize, symbol: sym };
        }
        return { grid: loseGrid(Math.random() < 0.45), wins: [], prize: null, symbol: null };
      },
    };
  }

  LK.slotEngine = { evaluate, plan, session, randomGrid, loseGrid, winGrid, drawCount, winSymbol };

  /* ---------- prikaz ---------- */
  function cellHtml(sym) {
    return `<div class="slot-cell${sym.wild ? " slot-cell--wild" : ""}" data-symbol="${sym.id}" style="--tile:${sym.tile}"><div class="slot-tile"><img src="${sym.src}" alt="${sym.name}" draggable="false"></div></div>`;
  }

  class SlotMachine {
    constructor({ windowEl, linesEl }) {
      this.windowEl = windowEl;
      this.linesEl = linesEl;
      this.spinning = false;
      this.grid = loseGrid(false);
      this.reels = [];
      for (let i = 0; i < REELS; i += 1) {
        const reel = document.createElement("div");
        reel.className = "slot-reel";
        const strip = document.createElement("div");
        strip.className = "slot-strip";
        reel.appendChild(strip);
        windowEl.insertBefore(reel, linesEl);
        this.reels.push({ reel, strip });
      }
      linesEl.innerHTML = LK.paylines.map((rows, i) => `<polyline data-line="${i}" points="${rows.map((row, reel) => `${reel + 0.5},${row + 0.5}`).join(" ")}" />`).join("");
      this.render();
    }

    render() {
      this.reels.forEach(({ strip }, i) => {
        strip.style.transform = "translateY(0)";
        strip.innerHTML = this.grid[i].map(cellHtml).join("");
      });
    }

    clearHighlights() {
      this.windowEl.classList.remove("has-win", "is-teasing");
      this.windowEl.querySelectorAll(".is-win").forEach((c) => c.classList.remove("is-win"));
      this.linesEl.querySelectorAll(".is-on").forEach((l) => l.classList.remove("is-on"));
    }

    showWins(wins) {
      if (!wins.length) return;
      this.windowEl.classList.add("has-win");
      wins.forEach((w) => {
        this.linesEl.querySelector(`[data-line="${w.line}"]`).classList.add("is-on");
        w.cells.forEach(([reel, row]) => this.reels[reel].strip.children[row].classList.add("is-win"));
      });
    }

    /* Bez animacije (demo/screenshot). */
    setResult(result) {
      this.grid = result.grid;
      this.clearHighlights();
      this.render();
      this.showWins(result.wins);
    }

    teaseFrom(grid) {
      return LK.paylines.some((rows) => {
        const a = grid[0][rows[0]];
        const b = grid[1][rows[1]];
        return a.id === b.id || a.wild || b.wild;
      });
    }

    /* Animira role do unapred odlučenog rezultata. */
    spin(result) {
      if (this.spinning || !result) return Promise.resolve(null);
      this.spinning = true;
      this.clearHighlights();
      const cell = this.reels[0].reel.clientHeight / ROWS || 100;
      const tease = this.teaseFrom(result.grid);
      const tick = setInterval(() => LK.sound("spinTick"), 70);
      if (tease) setTimeout(() => { if (this.spinning) { this.windowEl.classList.add("is-teasing"); LK.sound("tease"); } }, S.spinBaseMs + S.reelStaggerMs);

      const jobs = this.reels.map(({ reel, strip }, i) => {
        let dur = S.spinBaseMs + S.reelStaggerMs * i + (tease && i >= 2 ? S.teaseMs * (i - 1) * 0.6 : 0);
        if (reduceMotion) dur = 250 + i * 80;
        const filler = Math.max(6, Math.round((dur / 1000) * 20));
        const next = result.grid[i];
        // jedno polje iznad, da se pri odskoku ne vidi praznina
        const cells = [pick(LK.slotSymbols), ...next, ...Array.from({ length: filler }, () => pick(LK.slotSymbols)), ...this.grid[i]];
        strip.innerHTML = cells.map(cellHtml).join("");
        const startY = -(cells.length - ROWS) * cell;
        const endY = -cell;
        reel.classList.add("is-spinning");
        setTimeout(() => reel.classList.remove("is-spinning"), dur * 0.82);
        const anim = strip.animate([
          { transform: `translateY(${startY}px)`, easing: "cubic-bezier(.45,.05,.55,.2)" },
          { transform: `translateY(${startY + (endY - startY) * 0.1}px)`, offset: 0.12, easing: "linear" },
          { transform: `translateY(${endY + cell * 0.16}px)`, offset: 0.9, easing: "ease-out" },
          { transform: `translateY(${endY}px)` },
        ], { duration: dur, fill: "forwards" });
        return anim.finished.then(() => {
          anim.cancel();
          strip.style.transform = "translateY(0)";
          strip.innerHTML = next.map(cellHtml).join("");
          LK.sound("reelStop");
        });
      });

      return Promise.all(jobs).then(() => {
        clearInterval(tick);
        this.windowEl.classList.remove("is-teasing");
        this.grid = result.grid;
        this.spinning = false;
        this.showWins(result.wins);
        return result;
      });
    }
  }

  LK.SlotMachine = SlotMachine;
})();
