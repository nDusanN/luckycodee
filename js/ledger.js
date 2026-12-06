/*
 * Dnevna evidencija: rang lista, podeljeni stikeri i ishodi.
 * Isti kod koriste server (server.mjs, čuva na disku) i veliki ekran (bez servera čuva u pretraživaču).
 */
(function () {
  "use strict";

  /* Nagrade: pobednik dobija 1, 2 ili 3 stikera (pre dupliranja). Težine su "koliko često". */
  const LEVELS = [1, 2, 3];

  const DEFAULT_SETTINGS = {
    disabled: [],             // id-jevi stikera kojih nema na stanju
    weights: [60, 30, 10],    // manje / srednje / više → prosek 1,5 stikera po pobedi
    rareChance: 0.12,         // udeo dobitaka koji su retki (Kodee, Supercharged AI)
    eventName: "",            // naziv događaja u gornjoj traci (prazno = ne prikazuje se)
    botLevel: "normal",       // težina kompjutera: easy | normal | hard (LK.config.botLevels)
  };
  const BOT_LEVELS = ["easy", "normal", "hard"];

  const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : def; };
  const text = (v, def, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>"]/g, "").trim().slice(0, max) : def);

  function normalizeSettings(s) {
    const src = s && typeof s === "object" ? s : {};
    const d = DEFAULT_SETTINGS;
    let weights = Array.isArray(src.weights) && src.weights.length === LEVELS.length ? src.weights.map((w) => Math.round(num(w, 0, 100, 0))) : d.weights.slice();
    if (!weights.some((w) => w > 0)) weights = d.weights.slice();
    return {
      disabled: Array.isArray(src.disabled) ? [...new Set(src.disabled.filter((x) => typeof x === "string" && x.length < 40))] : [],
      weights,
      rareChance: num(src.rareChance, 0, 1, d.rareChance),
      eventName: text(src.eventName, d.eventName, 40),
      botLevel: BOT_LEVELS.includes(src.botLevel) ? src.botLevel : d.botLevel,
    };
  }

  /* Očekivani broj stikera po pobedi (pre dupliranja), iz težina. */
  function expected(weights) {
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    return weights.reduce((sum, w, i) => sum + (w / total) * LEVELS[i], 0);
  }

  /* Težine za zadati prosek (1–3): 10% ide na "iznenađenje" (3 stikera), ostatak deli dva susedna nivoa. */
  function weightsFor(avg) {
    const a = num(avg, 1, 3, 1.5);
    if (a <= 1) return [100, 0, 0];
    if (a >= 3) return [0, 0, 100];
    const surprise = a < 1.3 ? 0 : 10;                   // uvek ponekad i 3, osim kad je prosek skoro 1
    const rest = (a - surprise / 100 * 3) / (1 - surprise / 100); // prosek koji preostali deo mora da da
    let w;
    if (rest <= 2) w = [(2 - rest) * (100 - surprise), (rest - 1) * (100 - surprise), surprise];
    else w = [0, (3 - rest) * (100 - surprise), (rest - 2) * (100 - surprise) + surprise];
    if (w.some((x) => x < 0)) w = a <= 2 ? [(2 - a) * 100, (a - 1) * 100, 0] : [0, (3 - a) * 100, (a - 2) * 100];
    return w.map((x) => Math.round(x));
  }

  /* Lokalni datum (ne UTC), da se dan menja u ponoć na štandu. */
  function today(d = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function emptyDay() { return { games: 0, board: [], given: {}, outcomes: {} }; }

  function normalizeDay(day) {
    const d = day && typeof day === "object" ? day : {};
    return {
      games: num(d.games, 0, 1e7, 0),
      board: Array.isArray(d.board) ? d.board.filter((e) => e && typeof e.score === "number").map((e) => ({ name: String(e.name || "").slice(0, 14), score: e.score, ts: e.ts || 0 })) : [],
      given: d.given && typeof d.given === "object" ? { ...d.given } : {},
      outcomes: d.outcomes && typeof d.outcomes === "object" ? { ...d.outcomes } : {},
    };
  }

  /* Mesto na rang listi dana: isti rezultat deli mesto. */
  function rankOf(day, score) {
    return { rank: 1 + day.board.filter((e) => e.score > score).length, of: day.board.length };
  }

  function top(day, n) {
    return day.board.slice().sort((a, b) => b.score - a.score || a.ts - b.ts).slice(0, n);
  }

  /*
   * Upis završene igre.
   * game = { ts, outcome, prizes: { symbolId: qty }, players: [{ name, score, bot }] }
   * Vraća mesta na rang listi za svakog igrača (null za kompjuter).
   */
  function applyGame(day, game) {
    day.games += 1;
    day.outcomes[game.outcome] = (day.outcomes[game.outcome] || 0) + 1;
    if (game.outcome === "kept" || game.outcome === "doubled") {
      Object.entries(game.prizes || {}).forEach(([id, q]) => { day.given[id] = (day.given[id] || 0) + (Number(q) || 0); });
    }
    const humans = (game.players || []).filter((p) => !p.bot);
    humans.forEach((p) => day.board.push({ name: String(p.name || "").slice(0, 14), score: Number(p.score) || 0, ts: game.ts || Date.now() }));
    return (game.players || []).map((p) => (p.bot ? null : rankOf(day, Number(p.score) || 0)));
  }

  /* Zbir za admin: ukupno stikera, prosek po pobedi. */
  function summary(day) {
    const o = day.outcomes;
    const given = Object.values(day.given).reduce((a, b) => a + b, 0);
    const prizeGames = (o.kept || 0) + (o.doubled || 0);
    const wonGames = prizeGames + (o.lost || 0) + (o.none || 0);
    return {
      games: day.games,
      given,
      prizeGames,
      wonGames,
      perGame: day.games ? given / day.games : 0,
      perPrizeGame: prizeGames ? given / prizeGames : 0,
      outcomes: { ...o },
      players: day.board.length,
    };
  }

  const api = { LEVELS, BOT_LEVELS, DEFAULT_SETTINGS, normalizeSettings, expected, weightsFor, today, emptyDay, normalizeDay, rankOf, top, applyGame, summary };
  if (typeof window !== "undefined") { window.LK = window.LK || {}; window.LK.ledger = api; }
  else globalThis.LKLedger = api;
})();
