/* Kratki sintetizovani zvuci (bez fajlova, radi i offline). Zvuk je dodatak: greške se ignorišu. */
(function () {
  "use strict";
  let ac = null;
  let muted = false;

  function ctx() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return null;
    if (!ac) ac = new A();
    if (ac.state === "suspended") ac.resume();
    return ac;
  }

  function tone(freq, dur, { type = "sine", gain = 0.12, to = null, delay = 0 } = {}) {
    if (muted) return;
    try {
      const c = ctx();
      if (!c) return;
      const t = c.currentTime + delay;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + dur + 0.02);
    } catch (_) { /* bez zvuka */ }
  }

  const sounds = {
    pickup: () => tone(660, 0.12, { to: 990 }),
    power: () => { tone(440, 0.1, { type: "triangle" }); tone(880, 0.16, { type: "triangle", delay: 0.08 }); },
    kodee: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, { type: "triangle", delay: i * 0.06 })),
    clone: () => tone(300, 0.18, { type: "square", gain: 0.05, to: 600 }),
    roar: () => tone(140, 0.25, { type: "sawtooth", gain: 0.07, to: 70 }),
    zap: () => tone(1400, 0.08, { type: "square", gain: 0.04, to: 300 }),
    whoosh: () => tone(500, 0.15, { type: "sine", gain: 0.06, to: 120 }),
    tick: () => tone(1200, 0.025, { type: "square", gain: 0.025 }),
    bounce: () => tone(320, 0.06, { type: "triangle", gain: 0.06 }),
    countdown: () => tone(880, 0.08, { type: "square", gain: 0.04 }),
    end: () => { tone(392, 0.2, { type: "triangle" }); tone(523, 0.35, { type: "triangle", delay: 0.18 }); },
    reelStop: () => tone(180, 0.07, { type: "square", gain: 0.06 }),
    spinTick: () => tone(900 + Math.random() * 300, 0.02, { type: "square", gain: 0.02 }),
    tease: () => tone(600, 0.6, { type: "sawtooth", gain: 0.03, to: 1200 }),
    win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.18, { type: "triangle", delay: i * 0.07 })),
    lose: () => { tone(330, 0.2, { type: "triangle" }); tone(220, 0.4, { type: "triangle", delay: 0.18 }); },
    right: () => [659, 880, 1175].forEach((f, i) => tone(f, 0.2, { type: "triangle", delay: i * 0.08 })),
    join: () => { tone(520, 0.08, { type: "triangle" }); tone(780, 0.12, { type: "triangle", delay: 0.07 }); },
    go: () => tone(1046, 0.3, { type: "square", gain: 0.05 }),
    kodeeAppear: () => [880, 1175, 880, 1175].forEach((f, i) => tone(f, 0.07, { type: "triangle", gain: 0.06, delay: i * 0.06 })),
    fanfare: () => [392, 523, 659, 784, 659, 784].forEach((f, i) => tone(f, i === 5 ? 0.4 : 0.14, { type: "triangle", delay: i * 0.11 })),
    lever: () => { tone(220, 0.12, { type: "sawtooth", gain: 0.05, to: 110 }); tone(140, 0.08, { type: "square", gain: 0.05, delay: 0.12 }); },
    jackpot: () => [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.16, { type: "triangle", delay: i * 0.08 })),
    question: () => { tone(660, 0.12, { type: "sine" }); tone(990, 0.2, { type: "sine", delay: 0.12 }); },
  };

  LK.sound = (name) => { if (sounds[name]) sounds[name](); };
  LK.setMuted = (m) => { muted = m; };
})();
