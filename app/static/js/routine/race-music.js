// The race's music (modo-carrera.html, question 9; carrera-divertida.html, 26/11), made by
// the browser itself like the app's other sounds (no files, no licences): three game tunes
// taking turns task by task (it is heard from the bathroom that they moved on), faster in
// the last minute, while late and on the home straight; drums on top when the alien is
// close or ahead; a calm one in a pit stop and the landing; a fanfare at the flag. Notes
// are booked a little ahead on each tick, at the tempo of that moment.
import { playNotes } from "../components/sound.js";

const AHEAD_S = 0.6; // notes booked this far ahead
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// Each tune: a loop of steps; each step, its notes [midi, length in steps, wave, volume].
const TUNES = {
  game: {
    step: 0.2, // seconds per step at the usual tempo
    lead: [72, 76, 79, 76, 74, 77, 81, 77, 76, 79, 84, 79, 77, 74, 71, 74],
    bass: [48, null, 48, null, 53, null, 53, null, 55, null, 55, null, 43, null, 47, null],
    leadWave: "square", leadVolume: 0.12, bassVolume: 0.28,
  },
  game2: {
    step: 0.18,
    lead: [69, null, 72, 74, 76, null, 74, 72, 69, null, 67, 69, 72, null, 69, null],
    bass: [45, null, 45, 52, 45, null, 45, 52, 43, null, 43, 50, 41, null, 43, 47],
    leadWave: "sawtooth", leadVolume: 0.07, bassVolume: 0.26,
  },
  game3: {
    step: 0.21,
    lead: [79, 79, 76, 72, 74, 74, 71, 67, 69, 72, 76, 79, 81, 79, 76, 74],
    bass: [43, null, 50, null, 43, null, 50, null, 45, null, 52, null, 47, null, 50, null],
    leadWave: "triangle", leadVolume: 0.2, bassVolume: 0.28,
  },
  // «¡Super carrera!» (race-lobby-view.js): "choose your player", bouncy, waiting for them.
  lobby: {
    step: 0.17,
    lead: [72, null, 76, 79, 84, null, 79, 76, 74, null, 77, 81, 79, null, 74, 71,
      72, null, 76, 79, 84, null, 88, 86, 84, 81, 79, 77, 76, null, 72, null],
    bass: [48, 55, 48, 55, 53, 60, 53, 60, 55, 62, 55, 62, 43, 50, 47, 50],
    leadWave: "square", leadVolume: 0.1, bassVolume: 0.26,
  },
  calm: {
    step: 0.5,
    lead: [60, 64, 67, 72, 67, 64, 57, 60, 64, 69, 64, 60, 53, 57, 60, 65, 60, 57, 55, 59, 62, 67, 62, 59],
    // An octave above the game tunes' bass and louder: a tablet's speaker barely plays it lower.
    bass: [60, null, null, null, null, null, 57, null, null, null, null, null, 53, null, null, null, null, null, 55],
    leadWave: "triangle", leadVolume: 0.4, bassVolume: 0.4,
  },
};

export const GAME_TUNES = ["game", "game2", "game3"];

// The danger layer: a kick and a snare on each pair of steps.
const DRUMS = [[55, 0.5, "sine", 0.5, 40], null, [180, 0.2, "square", 0.08, 120], null];

// The end, "¡Hemos llegado!": up the chord, a cheer, then down home
// (C · F · G · C), with a bass. [midi, start, length] in seconds.
const FANFARE = [[67, 0, 0.14], [72, 0.15, 0.14], [76, 0.3, 0.14], [79, 0.45, 0.32], [76, 0.8, 0.14], [79, 0.95, 0.6],
  [81, 1.6, 0.14], [79, 1.75, 0.14], [77, 1.9, 0.14], [76, 2.05, 0.14], [74, 2.2, 0.14], [76, 2.35, 0.14], [72, 2.5, 1.1]];
const FANFARE_BASS = [[48, 0, 1.5], [53, 1.6, 0.6], [55, 2.2, 0.3], [48, 2.5, 1.2]];

export function raceMusic() {
  let tune = null;
  let index = 0;
  let next = 0; // when the next step sounds, in the audio engine's time

  // Each tick: which tune (null: silence), how fast (1: its usual tempo) and whether with drums.
  function update(name, rate = 1, danger = false) {
    if (name !== tune) {
      tune = name;
      index = 0;
      next = 0;
    }
    if (!tune) return;
    const { step, lead, bass, leadWave, leadVolume, bassVolume } = TUNES[tune];
    playNotes((note, now) => {
      if (next < now) next = now;
      while (next < now + AHEAD_S) {
        const length = step / rate;
        const i = index % lead.length;
        if (lead[i] != null) note({ at: next, freq: hz(lead[i]), length: length * 0.9, type: leadWave, volume: leadVolume });
        const b = bass[index % bass.length];
        if (b != null) note({ at: next, freq: hz(b), length: length * 1.8, type: "triangle", volume: bassVolume });
        const drum = danger && DRUMS[index % DRUMS.length];
        if (drum) note({ at: next, freq: drum[0], to: drum[4], length: length * drum[1], type: drum[2], volume: drum[3] });
        index += 1;
        next += length;
      }
    });
  }

  function fanfare() {
    update(null);
    playNotes((note, now) => {
      for (const [midi, at, length] of FANFARE) {
        note({ at: now + at, freq: hz(midi), length, type: "square", volume: 0.22 });
        note({ at: now + at, freq: hz(midi + 12), length, type: "sine", volume: 0.12 });
      }
      for (const [midi, at, length] of FANFARE_BASS) note({ at: now + at, freq: hz(midi), length, type: "triangle", volume: 0.45 });
    });
  }

  return { update, fanfare, stop: () => update(null) };
}
