// The race's alien (frases-marcianito.html, 01/12): what it says today when the team beats it,
// and its voice, as the parents chose them in Apariencia → El marcianito.
import { api } from "../api.js";
import { t } from "../texts.js";

const PITCH = { normal: 1, high: 1.5, higher: 1.75 }; // higher at the usual pace (speech.js)
const RING = { none: 0, little: 50, much: 80 }; // a robot's buzz, in Hz (robot-voice.js)

export const alienVoice = ({ pitch, robot }) => ({ pitch: PITCH[pitch] ?? 1, ring: RING[robot] ?? 0 });

// { says, wins, voice }: today's sentences (beaten, winning); without the server, the app's own.
export const alienToday = () => api("GET", "api/home/alien")
  .then((alien) => ({ says: alien.says, wins: alien.wins, voice: alienVoice(alien) }))
  .catch(() => ({ says: t.race.alienFlees, wins: t.race.alienWins, voice: alienVoice({ pitch: "high", robot: "little" }) }));
