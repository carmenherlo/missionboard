// The routine's songs (rutinas-4, section 3), like Scratch's "iniciar sonido": each
// one plays from a card to a card and the routine never waits for it. The voice
// goes over them: while it speaks, the song goes down, and back up after. One song
// at a time (one Música channel, sound.js); each card's songs, one after the other.

import { apiFile } from "../api.js";
import { context, decodeClip, soundLocked, volume } from "../components/sound.js";
import { speaking } from "../components/speech.js";

const UNDER_THE_VOICE = 0.3; // the song's level while the voice speaks
const FADE_S = 2; // a song cut at the end of its card goes down this long
const VOICE_STARTS_S = 6; // after the voice: wait this long first (it may begin a moment late: the ring, the zero)
const LOUD = 1; // "Alta": the loudest it goes, whatever the Música level
const LOW = 0.5; // "Baja": half the Música level
const RETRY_MS = 5000; // a song that could not be downloaded: asked for again after this long

// Where each card's songs play, in minutes of the day: [{ id, songs, total, from, to, loop }]
// (songs: [{ name, url, seconds }], one after the other; total: all of them, in seconds).
// `music` as the server gives it (start/until: "alarm", a part's index or "goal").
// goalFrom: when the goal comes (early, if everyone signed in the last part).
export function musicWindows(music, { wake, parts, goalAt, goalFrom = parts.at(-1).to }) {
  const at = (card, end) => (card === "alarm" ? wake : card === "goal" ? (end ? Math.max(goalAt, goalFrom) : goalFrom)
    : end ? parts[card].to : parts[card].from);
  return music.map((m) => {
    const from = at(m.start, false);
    const loop = m.until !== null;
    const total = m.songs.reduce((sum, song) => sum + song.seconds, 0);
    return {
      id: m.id, songs: m.songs, total, from, to: loop ? at(m.until, true) : from + total / 60, loop,
      afterVoice: Boolean(m.after_voice), volume: m.volume,
    };
  }).filter((w) => w.to > w.from && w.total > 0);
}

// Which song of a window plays at `time`, and how far into it (in seconds).
function songAt(window, time) {
  let offset = (time - window.from) * 60;
  if (window.loop) offset %= window.total; // up to its card: the list again from the start
  for (const [index, song] of window.songs.entries()) {
    if (offset < song.seconds) return { index, song, offset };
    offset -= song.seconds;
  }
  const index = window.songs.length - 1;
  return { index, song: window.songs[index], offset: window.songs[index].seconds };
}

// Each song is downloaded whole and played by the audio engine (sound.js), like the
// voice: once the first tap starts it, it sounds with nobody touching the tablet, also
// inside a Home Assistant panel (10/12: <audio> stopped halfway there and a new one was
// refused until a tap), and a slow network can no longer stop a song halfway.
export function musicPlayer() {
  // { key, id, name, buffer, source, gain, failedAt }: the window, which of its songs, and its sound
  let current = null;
  // "After the voice": how late each window really started (minutes), once the voice was quiet.
  const late = new Map();
  const moved = (w) => {
    const by = late.get(w.id) ?? 0;
    return { ...w, from: w.from + by, to: w.loop ? w.to : w.to + by };
  };

  function stop() {
    if (current?.source) {
      current.source.onended = null;
      current.source.stop();
    }
    current = null;
  }

  function load(song) {
    const loading = { name: song.name, buffer: null, source: null, gain: null, failedAt: null };
    apiFile(song.url).then(({ blob }) => blob.arrayBuffer()).then(decodeClip)
      .then((buffer) => { loading.buffer = buffer; })
      .catch(() => { loading.failedAt = Date.now(); });
    return loading;
  }

  // From `offset` seconds in, through its own volume (changed at each tick).
  function start(offset) {
    const ctx = context();
    current.gain = ctx.createGain();
    current.gain.gain.value = 0;
    current.gain.connect(ctx.destination);
    const source = ctx.createBufferSource();
    source.buffer = current.buffer;
    source.connect(current.gain);
    source.onended = () => { if (current?.source === source) current.source = null; };
    source.start(0, offset);
    current.source = source;
  }

  // At `time`, the window that should sound (if `on`), at its place; the volume follows
  // the Música channel, the voice and the end of its window.
  function update(windows, time, on) {
    // A song still going ("una vez", longer than its card) gives way to the next one.
    let window = on ? windows.map(moved).filter((w) => w.from <= time && time < w.to)
      .sort((a, b) => b.from - a.from)[0] ?? null : null;
    if (window?.afterVoice && !late.has(window.id)) {
      // Not yet: it starts, from its beginning, once the voice has had time to start and finish.
      if ((time - window.from) * 60 < VOICE_STARTS_S || speaking()) {
        stop();
        return;
      }
      late.set(window.id, time - window.from);
      window = moved(windows.find((w) => w.id === window.id));
    }
    if (!window) {
      stop();
      return;
    }
    const { index, song, offset } = songAt(window, time);
    const key = `${window.id}:${index}`;
    if (current?.key !== key || (current.failedAt && Date.now() - current.failedAt > RETRY_MS)) {
      stop(); // a download that failed: asked for again after a while
      current = Object.assign(load(song), { key, id: window.id });
    }
    if (!current.buffer || soundLocked()) return; // still downloading, or no tap yet: the next tick
    // Not sounding (just downloaded, or "una vez" up to its card and ended): from where it would be by now.
    if (!current.source && offset < current.buffer.duration - 0.5) start(offset);
    if (!current.source) return;
    const toEnd = window.loop ? (window.to - time) * 60 : Infinity;
    const fade = Math.min(1, toEnd / FADE_S);
    const level = window.volume === "high" ? LOUD : volume("music") * (window.volume === "low" ? LOW : 1);
    const target = Math.min(1, level * (speaking() ? UNDER_THE_VOICE : 1) * fade);
    current.gain.gain.setTargetAtTime(target, context().currentTime, 0.1);
  }

  return {
    update,
    stop,
    playing: () => (current?.source ? current : null),
  };
}
