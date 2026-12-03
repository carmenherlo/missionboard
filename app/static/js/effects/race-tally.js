// The race's result card counted like a game's (carrera-videojuego.html, 03/12): once the
// party is over, the time runs up from 0:00 with a tick, then the stars drop in one by one,
// each a «¡pling!» a little higher. Pure decoration: without it (or with "reduce motion"),
// the card shows it all at once. Its moves: race-effects.css.
import { countdownText } from "../routine/words.js";
import { raceSounds } from "../routine/race-sounds.js";
import { reducedMotion, tokenMs } from "./motion.js";

const TICKS = 20; // the time's steps up

// `root`: where the card is. Call it before the party (the card waits, counted at nought);
// `run()` once the party is over.
export function raceTally(root) {
  const time = root.querySelector(".race__took-time");
  const stars = [...root.querySelectorAll(".race__star")];
  if (reducedMotion() || (!time && !stars.length)) return { run() {} };
  const seconds = Number(time?.dataset.seconds ?? 0);
  if (time) time.textContent = countdownText(0);
  stars.forEach((star) => star.classList.add("race__star--waiting"));

  function run() {
    if (!root.isConnected) return;
    const count = tokenMs("--race-tally-count", 1200);
    const every = tokenMs("--race-tally-star", 400);
    for (let i = 1; time && i <= TICKS; i += 1) {
      setTimeout(() => {
        time.textContent = countdownText(Math.round((seconds * i) / TICKS));
        raceSounds.tally(i === TICKS);
      }, (count * i) / TICKS);
    }
    const after = time ? count + every : 0;
    stars.forEach((star, i) => setTimeout(() => {
      star.classList.remove("race__star--waiting");
      raceSounds.join(i + 1);
    }, after + every * i));
  }
  return { run };
}
