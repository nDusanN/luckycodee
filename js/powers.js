/*
 * Kretanja koja stikeri daju igraču u duelu.
 * update(player, input, dt, world) pomera igrača; draw(ctx, player, world) crta efekat.
 * input = { x, y }, analogni džojstik, dužina vektora 0..1.
 */
(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const len = (x, y) => Math.hypot(x, y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dir = (input) => { const l = len(input.x, input.y); return l > 0.001 ? { x: input.x / l, y: input.y / l, l } : { x: 0, y: 0, l: 0 }; };

  function keepInside(p, world) {
    p.x = clamp(p.x, p.r + 2, world.width - p.r - 2);
    p.y = clamp(p.y, p.r + 2, world.height - p.r - 2);
  }

  function walk(p, input, dt, world, mult = 1) {
    p.vx = input.x * world.speed * mult;
    p.vy = input.y * world.speed * mult;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    keepInside(p, world);
  }

  function nearestToken(p, world) {
    let best = null;
    let bestD = Infinity;
    world.tokens.forEach((t) => {
      const d = len(t.x - p.x, t.y - p.y);
      if (d < bestD) { best = t; bestD = d; }
    });
    return best;
  }

  const moves = {
    none: { update(p, input, dt, world) { walk(p, input, dt, world); } },

    /* Kotlin: turbo, 60% brže, sa tragom. */
    turbo: {
      update(p, input, dt, world) {
        walk(p, input, dt, world, 1.6);
        if (len(input.x, input.y) > 0.3) {
          p.fx.push({ kind: "spark", x: p.x - input.x * 18 + (Math.random() - 0.5) * 14, y: p.y - input.y * 18 + (Math.random() - 0.5) * 14, until: world.time + 0.3 });
        }
      },
      draw(ctx, p) {
        ctx.strokeStyle = "rgba(157,59,255,.85)";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r + 6, 0, TAU);
        ctx.stroke();
      },
    },

    /* PyCharm: zmija. Stalno klizi i vijuga, okret za 180° nije dozvoljen. */
    snake: {
      start(p) { p.trail = []; if (!p.heading || (!p.heading.x && !p.heading.y)) p.heading = { x: 1, y: 0 }; },
      update(p, input, dt, world) {
        const d = dir(input);
        if (d.l > 0.3) {
          const dot = d.x * p.heading.x + d.y * p.heading.y;
          if (dot > -0.5) p.heading = { x: d.x, y: d.y };
        }
        const s = p.power.s;
        s.phase = (s.phase || 0) + dt * 11;
        const wiggle = Math.cos(s.phase) * 0.75;
        const speed = world.speed * 1.1;
        p.vx = (p.heading.x - p.heading.y * wiggle) * speed;
        p.vy = (p.heading.y + p.heading.x * wiggle) * speed;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < p.r + 2 || p.x > world.width - p.r - 2) p.heading.x *= -1;
        if (p.y < p.r + 2 || p.y > world.height - p.r - 2) p.heading.y *= -1;
        keepInside(p, world);
        p.trail.unshift({ x: p.x, y: p.y });
        if (p.trail.length > 26) p.trail.length = 26;
      },
      draw(ctx, p) {
        if (!p.trail) return;
        for (let i = p.trail.length - 1; i > 0; i -= 2) {
          const t = p.trail[i];
          const k = 1 - i / p.trail.length;
          ctx.fillStyle = `rgba(33,215,137,${0.15 + k * 0.55})`;
          ctx.beginPath();
          ctx.arc(t.x, t.y, p.r * (0.35 + k * 0.5), 0, TAU);
          ctx.fill();
        }
      },
    },

    /* CLion: lav. Šunja se 0,6 s sporije, pa skoči 0,28 s trostrukom brzinom. */
    lion: {
      start(p) { p.power.s = { mode: "stalk", until: 0 }; },
      update(p, input, dt, world) {
        const s = p.power.s;
        const d = dir(input);
        if (d.l < 0.2) { s.mode = "stalk"; s.until = world.time + 0.6; walk(p, input, dt, world); return; }
        if (world.time >= s.until) {
          if (s.mode === "stalk") {
            s.mode = "pounce";
            s.until = world.time + 0.28;
            p.heading = { x: d.x, y: d.y };
            p.fx.push({ kind: "roar", x: p.x, y: p.y, until: world.time + 0.45, born: world.time });
            world.sound("roar");
          } else {
            s.mode = "stalk";
            s.until = world.time + 0.6;
          }
        }
        if (s.mode === "pounce") {
          p.x += p.heading.x * world.speed * 3 * dt;
          p.y += p.heading.y * world.speed * 3 * dt;
          keepInside(p, world);
        } else {
          walk(p, input, dt, world, 0.75);
        }
      },
      draw(ctx, p) {
        ctx.strokeStyle = "rgba(255,49,140,.85)";
        ctx.lineWidth = 3;
        for (let i = 0; i < 12; i += 1) {
          const a = (i / 12) * TAU;
          ctx.beginPath();
          ctx.moveTo(p.x + Math.cos(a) * (p.r + 2), p.y + Math.sin(a) * (p.r + 2));
          ctx.lineTo(p.x + Math.cos(a) * (p.r + 9), p.y + Math.sin(a) * (p.r + 9));
          ctx.stroke();
        }
      },
    },

    /* WebStorm: munja. Dok se krećeš, na svakih 0,7 s sevneš 110 px napred. */
    lightning: {
      start(p, world) { p.power.s = { next: world.time + 0.3 }; },
      update(p, input, dt, world) {
        const s = p.power.s;
        walk(p, input, dt, world, 1.1);
        const d = dir(input);
        if (d.l > 0.4 && world.time >= s.next) {
          const fx = p.x;
          const fy = p.y;
          p.x += d.x * 110;
          p.y += d.y * 110;
          keepInside(p, world);
          p.fx.push({ kind: "bolt", x: fx, y: fy, tx: p.x, ty: p.y, until: world.time + 0.3 });
          world.sound("zap");
          s.next = world.time + 0.7;
        }
      },
    },

    /* IntelliJ IDEA: magnet. Stikeri u krugu od 170 px lete ka igraču. */
    magnet: {
      update(p, input, dt, world) {
        walk(p, input, dt, world, 1.05);
        world.tokens.forEach((t) => {
          const dx = p.x - t.x;
          const dy = p.y - t.y;
          const d = len(dx, dy);
          if (d < 170 && d > 1) {
            const pull = Math.min(d, 280 * dt);
            t.x += (dx / d) * pull;
            t.y += (dy / d) * pull;
          }
        });
      },
      draw(ctx, p, world) {
        const k = (world.time * 1.6) % 1;
        ctx.strokeStyle = `rgba(254,40,87,${0.55 * (1 - k)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 170 * (1 - k) + p.r, 0, TAU);
        ctx.stroke();
      },
    },

    /* GoLand: tunel. 25% brže i prolaz kroz zid na suprotnu stranu. */
    tunnel: {
      update(p, input, dt, world) {
        p.vx = input.x * world.speed * 1.25;
        p.vy = input.y * world.speed * 1.25;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        let wrapped = false;
        if (p.x < -p.r) { p.x = world.width + p.r; wrapped = true; }
        if (p.x > world.width + p.r) { p.x = -p.r; wrapped = true; }
        if (p.y < -p.r) { p.y = world.height + p.r; wrapped = true; }
        if (p.y > world.height + p.r) { p.y = -p.r; wrapped = true; }
        if (wrapped) world.sound("whoosh");
      },
      draw(ctx, p) {
        ctx.fillStyle = "rgba(61,91,255,.25)";
        ctx.beginPath();
        ctx.ellipse(p.x, p.y + p.r * 0.7, p.r * 1.5, p.r * 0.5, 0, 0, TAU);
        ctx.fill();
      },
    },

    /* Rider: drift. Ubrzanje, inercija, veća krajnja brzina, odbijanje od zida. */
    drift: {
      update(p, input, dt, world) {
        const max = world.speed * 1.6;
        p.vx += input.x * 1600 * dt;
        p.vy += input.y * 1600 * dt;
        const drag = Math.pow(0.25, dt);
        p.vx *= drag;
        p.vy *= drag;
        const v = len(p.vx, p.vy);
        if (v > max) { p.vx *= max / v; p.vy *= max / v; }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < p.r + 2 || p.x > world.width - p.r - 2) p.vx *= -0.6;
        if (p.y < p.r + 2 || p.y > world.height - p.r - 2) p.vy *= -0.6;
        keepInside(p, world);
        if (v > max * 0.6) p.fx.push({ kind: "skid", x: p.x, y: p.y, until: world.time + 0.6 });
      },
    },

    /* Junie: autopilot. Bez pomeranja džojstika vozi do najbližeg stikera. */
    autopilot: {
      update(p, input, dt, world) {
        if (len(input.x, input.y) > 0.2) { walk(p, input, dt, world, 1.1); return; }
        const t = nearestToken(p, world);
        if (!t) { walk(p, input, dt, world); return; }
        const dx = t.x - p.x;
        const dy = t.y - p.y;
        const d = len(dx, dy) || 1;
        walk(p, { x: dx / d, y: dy / d }, dt, world, 1.15);
        p.autoTarget = t;
      },
      draw(ctx, p) {
        if (!p.autoTarget) return;
        ctx.strokeStyle = "rgba(91,194,58,.7)";
        ctx.setLineDash([4, 6]);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.autoTarget.x, p.autoTarget.y);
        ctx.stroke();
        ctx.setLineDash([]);
        p.autoTarget = null;
      },
    },
  };

  LK.moves = moves;
})();
