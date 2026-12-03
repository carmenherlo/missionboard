// What is heard of a race from the bathroom (carrera-divertida.html, 26/11), made by the
// browser like the app's other sounds: the alien's own call, always the same, so it is
// known without looking (more often and louder the closer it is), its giggle when it goes
// ahead, its "¡aaay!" when it trips, its snoring in a pit stop; a child's «¡Hecho!», everyone's
// fanfare; the turbo; the party's bangs.
import { playEffect } from "../components/sound.js";

const note = (n, at, freq, length, type = "sine", volume = 0.3, to = null) =>
  n({ at, freq, to, length, type, volume });

export const raceSounds = {
  // "bip-bip-blup": two high bleeps and a wobbly one going down. loud: it is close.
  alien(loud = false) {
    const v = loud ? 0.35 : 0.15;
    playEffect((n, now) => {
      note(n, now, 1480, 0.08, "square", v * 0.6);
      note(n, now + 0.13, 1480, 0.08, "square", v * 0.6);
      note(n, now + 0.28, 900, 0.3, "sine", v, 300);
    });
  },

  // "ji-ji-ji": it went ahead.
  giggle() {
    playEffect((n, now) => {
      for (let i = 0; i < 4; i += 1) note(n, now + i * 0.12, 1200 - i * 60, 0.08, "triangle", 0.3, 1500 - i * 60);
    });
  },

  // "¡aaay!": a turbo or a cheer made it trip.
  ouch() {
    playEffect((n, now) => {
      note(n, now, 1100, 0.6, "sawtooth", 0.12, 260);
      note(n, now, 1650, 0.5, "sine", 0.1, 400);
    });
  },

  // "zzz": in a pit stop it stands still too, asleep.
  snore() {
    playEffect((n, now) => {
      note(n, now, 90, 1.1, "sawtooth", 0.08, 130);
      note(n, now + 1.4, 160, 0.7, "sine", 0.06, 90);
    });
  },

  // The rocket's turbo: a roar going up, and a spark.
  turbo() {
    playEffect((n, now) => {
      note(n, now, 120, 0.7, "sawtooth", 0.18, 900);
      note(n, now + 0.1, 600, 0.6, "triangle", 0.12, 2400);
      note(n, now + 0.65, 2093, 0.25, "sine", 0.2);
    });
  },

  // A child's «¡Hecho!»: "¡ding-ding!", two bright notes going up, the same every time.
  ding() {
    playEffect((n, now) => {
      note(n, now, 1319, 0.15, "triangle", 0.3);
      note(n, now + 0.1, 1976, 0.35, "sine", 0.3);
    });
  },

  // Everyone did the part: "¡ta-ta-ta-táaa!", a fanfare, before the rocket goes.
  fanfare() {
    playEffect((n, now) => {
      [523, 659, 784].forEach((freq, i) => note(n, now + i * 0.12, freq, 0.12, "square", 0.12));
      [1047, 1319, 1568].forEach((freq) => note(n, now + 0.36, freq, 0.7, "triangle", 0.18));
    });
  },

  // A task over: "¡fiuuu!", the rocket off to the next planet.
  whoosh() {
    playEffect((n, now) => {
      note(n, now, 300, 0.5, "sine", 0.3, 1400);
      note(n, now + 0.05, 450, 0.45, "triangle", 0.12, 2000);
    });
  },

  // The party (effects/race-party.js): a firework, a banger of the traca, the boom.
  pop(loud = 1) {
    playEffect((n, now, noise) => {
      noise({ at: now, length: 0.3, volume: 0.3 * loud });
      note(n, now + 0.05, 1500 + Math.random() * 900, 0.25, "sine", 0.25 * loud);
    });
  },

  crack() {
    playEffect((n, now, noise) => noise({ at: now, length: 0.05, volume: 0.7 }));
  },

  boom() {
    playEffect((n, now, noise) => {
      noise({ at: now, length: 0.9, volume: 0.8 });
      note(n, now, 95, 1, "sine", 1, 35);
    });
  },

  // «¡Super carrera!» (race-lobby-view.js): a child joins, "¡pling!", higher with each one in;
  // a child leaves, "bloop", down; everyone in, up a chord.
  join(count = 1) {
    const up = 2 ** (Math.min(count - 1, 7) * 2 / 12);
    playEffect((n, now) => {
      note(n, now, 988 * up, 0.12, "square", 0.12);
      note(n, now + 0.08, 1480 * up, 0.3, "sine", 0.3);
    });
  },

  leave() {
    playEffect((n, now) => note(n, now, 700, 0.3, "sine", 0.3, 220));
  },

  allReady() {
    playEffect((n, now) => {
      [523, 659, 784, 1047].forEach((freq, i) => note(n, now + 0.35 + i * 0.09, freq, 0.14, "square", 0.12));
      [1047, 1319, 1568, 2093].forEach((freq) => note(n, now + 0.75, freq, 0.8, "triangle", 0.14));
    });
  },

  // The result's time running up (effects/race-tally.js): a tick each step; a "tock" at the end.
  tally(last = false) {
    playEffect((n, now) => note(n, now, last ? 1568 : 2400, last ? 0.25 : 0.03, last ? "triangle" : "square", last ? 0.3 : 0.06));
  },
};
