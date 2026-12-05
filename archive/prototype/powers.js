var LuckyPowers = (function () {
  "use strict";

  const BASE_SPEED = 250;
  const AIR_SPEED = 350;
  const CLION_CHARGE_SPEED = 650;
  const CLION_CHARGE_SECONDS = 0.45;
  const PYCHARM_SWAY = 0.16;
  const PYCHARM_SWAY_RATE = 12;
  const clionCharges = new WeakMap();

  function step(player, dx, dy, elapsed, delta) {
    const result = { dx, dy, speed: BASE_SPEED };
    if (!player || typeof player !== "object") return result;

    const active = Number.isFinite(player.powerUntil) && elapsed < player.powerUntil;
    if (player.power !== "CLion" || !active) clionCharges.delete(player);

    if (!active || (dx === 0 && dy === 0)) return result;

    if (player.power === "Air") {
      result.speed = AIR_SPEED;
    } else if (player.power === "PyCharm") {
      const directionLength = Math.hypot(dx, dy);
      if (directionLength > 0) {
        const sway = PYCHARM_SWAY * Math.sin((elapsed - Math.max(0, delta) / 2) * PYCHARM_SWAY_RATE);
        result.dx += (-dy / directionLength) * sway;
        result.dy += (dx / directionLength) * sway;
      }
    } else if (player.power === "CLion") {
      let charge = clionCharges.get(player);
      if (!charge || charge.powerUntil !== player.powerUntil) {
        charge = {
          powerUntil: player.powerUntil,
          endsAt: Math.min(player.powerUntil, elapsed - Math.max(0, delta) + CLION_CHARGE_SECONDS),
        };
        clionCharges.set(player, charge);
      }
      if (elapsed < charge.endsAt) result.speed = CLION_CHARGE_SPEED;
    }

    return result;
  }

  function kind(name) {
    switch (name) {
      case "Air":
        return "Ubrzanje";
      case "PyCharm":
        return "Zmijasto kretanje";
      case "CLion":
        return "Kratak juriš";
      default:
        return "Osnovno kretanje";
    }
  }

  return Object.freeze({ step, kind });
})();