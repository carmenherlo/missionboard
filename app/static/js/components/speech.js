// Says things aloud. Everything the app says goes through here (and onSay()
// hears it, even with the voice off).
//  · The natural voice (Piper, the woman's voice the family chose in the old
//    app) is made on the server (GET /api/voice) and played here.
//  · Without it (no model on the server, or a sentence that fails), the
//    tablet's own Spanish voice reads instead.
// If neither is there, canSpeak() is false and the screens hide the 🔊.
// Its volume is the "voice" channel of sound.js.
import { api } from "../api.js";
import { decodeClip, isOff, playClip, soundLocked, volume } from "./sound.js";

const PAUSE_MS = 350; // between the sentences of one say()

let tabletVoice = null;
let natural = false; // the server's voice is there
let saying = 0; // which say() is the latest: an older one stops
let playing = null; // the sentence being played by the natural voice
const listeners = new Set(); // who wants to know what is said ("Probar ahora": its transcript)

function pickTabletVoice() {
  const voices = globalThis.speechSynthesis?.getVoices() ?? [];
  tabletVoice = voices.find((v) => v.lang.toLowerCase().startsWith("es-es"))
    ?? voices.find((v) => v.lang.toLowerCase().startsWith("es"))
    ?? null;
}

if (globalThis.speechSynthesis) {
  pickTabletVoice();
  speechSynthesis.addEventListener("voiceschanged", pickTabletVoice);
}
api("GET", "api/voice/status").then((status) => { natural = status.available; }).catch(() => {});

export function canSpeak() {
  return natural || tabletVoice !== null;
}

// A text, or a list of sentences said one after the other. Whatever was being
// said stops. Emojis are left out (some voices would read their names).
// `style` (the alien's voice, race-party.js): `pitch` above 1, higher at the usual pace (the
// server says it that much slower, and it is played that much faster); `ring`, a robot's
// buzz at that many Hz (sound.js). Only with the natural voice; the tablet's, just higher.
export function say(text, style = {}) {
  quiet();
  const parts = [text].flat()
    .map((part) => part.replace(/\p{Extended_Pictographic}|️/gu, "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (parts.length) listeners.forEach((listener) => listener(parts));
  if (!parts.length || isOff("voice")) return;
  const turn = saying;
  if (natural) sayNaturally(parts, turn, style);
  else sayWithTablet(parts, style);
}

// Something being said right now (the songs go down under the voice).
let talking = null; // the turn whose sentences are still being played
export function speaking() {
  return talking === saying || Boolean(globalThis.speechSynthesis?.speaking);
}

async function sayNaturally(parts, turn, style) {
  talking = turn;
  try {
    await playEach(parts, turn, style);
  } finally {
    if (talking === turn) talking = null;
  }
}

// The natural voice's sentence (`pitch`: said slower, to be played faster).
const voiceUrl = (part, pitch = 1) => `api/voice?text=${encodeURIComponent(part)}${pitch > 1 ? `&slow=${pitch}` : ""}`;

async function playEach(parts, turn, style) {
  // With the audio engine running (a tap since the page loaded), through it: it works in a
  // page inside another too (06/11: <audio> was refused in a Home Assistant panel, in silence).
  if (!soundLocked()) return playWithEngine(parts, turn, style);
  // All of them asked for at once: the next one is ready when the last ends.
  const sounds = parts.map((part) => new Audio(voiceUrl(part, style.pitch)));
  for (const [index, sound] of sounds.entries()) {
    if (turn !== saying) return;
    sound.volume = Math.min(1, volume("voice"));
    sound.preservesPitch = false; // faster is higher too
    sound.playbackRate = style.pitch ?? 1;
    playing = sound;
    try {
      await new Promise((resolve, reject) => {
        sound.addEventListener("ended", resolve, { once: true });
        sound.addEventListener("error", reject, { once: true });
        sound.play().catch(reject);
      });
    } catch {
      if (turn === saying) sayWithTablet(parts.slice(index), style); // the rest, with the tablet's voice
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}

async function playWithEngine(parts, turn, style) {
  const url = (part) => voiceUrl(part, style.pitch);
  // All of them asked for at once: the next one is ready when the last ends.
  const clips = parts.map((part) => fetch(url(part)).then((res) => {
    if (!res.ok) throw new Error(`voice: ${res.status}`);
    return res.arrayBuffer();
  }).then(decodeClip));
  clips.forEach((clip) => clip.catch(() => {})); // each failure is dealt with at its turn
  for (const [index, loading] of clips.entries()) {
    try {
      const clip = await loading;
      if (turn !== saying) return;
      const sound = playClip(clip, Math.min(1, volume("voice")), style);
      playing = sound;
      await sound.done;
    } catch {
      if (turn === saying) sayWithTablet(parts.slice(index), style); // the rest, with the tablet's voice
      return;
    }
    if (turn !== saying) return;
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}

function sayWithTablet(parts, { pitch = 1 } = {}) {
  if (!tabletVoice) return;
  for (const part of parts) {
    const utterance = new SpeechSynthesisUtterance(part);
    utterance.voice = tabletVoice;
    utterance.lang = tabletVoice.lang;
    utterance.volume = Math.min(1, volume("voice"));
    utterance.pitch = Math.min(2, pitch * pitch); // 0–2
    speechSynthesis.speak(utterance);
  }
}

// listener(sentences) for everything said from now on; returns how to stop.
export function onSay(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function quiet() {
  saying += 1;
  playing?.pause();
  playing = null;
  globalThis.speechSynthesis?.cancel();
}

// Kept for the steps of a mission (🔊): the same voice.
export const speak = say;
