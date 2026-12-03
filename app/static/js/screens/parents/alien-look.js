// Apariencia → El marcianito (frases-marcianito.html, 01/12): what the race's alien says when
// the team beats it and when it wins (carrera-videojuego.html, 03/12), one sentence a day of
// each in turns, and its voice, each tried here aloud. The sentences there are, and the voice,
// saved on the spot; a new one, with its button.
import { api } from "../../api.js";
import { panel } from "../../components/panel.js";
import { saveStatus } from "../../components/save-status.js";
import { say } from "../../components/speech.js";
import { h, render } from "../../dom.js";
import { icon } from "../../icons.js";
import { alienVoice } from "../../routine/race-alien.js";
import { t } from "../../texts.js";
import { appearanceHeader } from "./settings.js";
import { loadSettings, lookChoice, saveSettings } from "./settings-parts.js";

const MAX_LENGTH = 60; // as the server (AlienLook)
// Each list: its key in the settings, its key for today's in api/home/alien, its texts.
const LISTS = [
  { key: "says", todayKey: "today", title: "saysTitle", hint: "saysHint", none: "none" },
  { key: "wins", todayKey: "wins_today", title: "winsTitle", hint: "winsHint", none: "winsNone" },
];

export async function viewAppearanceAlien() {
  const [{ settings }, now] = await Promise.all([loadSettings(), api("GET", "api/home/alien")]);
  const status = saveStatus();
  const alien = { ...settings.alien, says: [...settings.alien.says], wins: [...settings.alien.wins] };
  let today = now;
  const voice = h("div", { class: "stack stack--tight" });
  const speak = (text) => say(text || t.race.alienFlees, alienVoice(alien));

  // Saved, then which ones are today's again (the turns follow how many there are).
  const save = () => saveSettings(status, { alien: { ...alien } })
    .then(() => api("GET", "api/home/alien"))
    .then((got) => { today = got; lists.forEach((list) => list.draw()); })
    .catch(() => {});

  const lists = LISTS.map((list) => sayings(list));
  function sayings({ key, todayKey, title, hint, none }) {
    const rows = h("ul", { class: "rows" });
    const draw = () => rows.replaceChildren(...(alien[key].length ? alien[key].map((text, index) => h("li", { class: "row row--compact" },
      h("span", { class: "row__name" }, text, " ", index === today[todayKey] && h("span", { class: "pill" }, t.alienLook.today)),
      h("button", { type: "button", class: "icon-button icon-button--ghost", "aria-label": t.alienLook.listen,
        onclick: () => speak(text) }, icon("speaker")),
      h("button", { type: "button", class: "icon-button icon-button--ghost", "aria-label": t.alienLook.remove,
        onclick: () => { alien[key].splice(index, 1); draw(); save(); } }, icon("trash"))))
      : [h("li", { class: "row row--compact hint" }, t.alienLook[none])]));
    const input = h("input", { type: "text", maxlength: MAX_LENGTH, placeholder: t.alienLook.newSays, "aria-label": t.alienLook.newSays });
    const add = () => {
      const text = input.value.trim();
      if (!text) return;
      alien[key].push(text);
      input.value = "";
      draw();
      save();
    };
    input.addEventListener("keydown", (e) => e.key === "Enter" && add());
    draw();
    return {
      draw,
      panel: panel(t.alienLook[title], h("div", { class: "stack stack--tight" },
        h("p", { class: "hint" }, t.alienLook[hint]),
        rows,
        h("div", { class: "form-actions form-actions--start" }, input,
          h("button", { type: "button", class: "btn btn--primary", onclick: add }, icon("plus"), t.alienLook.add)))),
    };
  }

  const change = (changes) => {
    Object.assign(alien, changes);
    drawVoice();
    save();
  };
  const choice = lookChoice(alien, change);
  function drawVoice() {
    voice.replaceChildren(
      choice(t.alienLook.pitch, "pitch", t.alienLook.pitches),
      choice(t.alienLook.robot, "robot", t.alienLook.robots),
      h("div", {}, h("button", { type: "button", class: "btn", onclick: () => speak(alien.says[today.today ?? 0]) },
        icon("speaker"), t.alienLook.test)));
  }

  drawVoice();
  render(
    appearanceHeader(t.appearance.alien, status),
    h("main", { class: "page" },
      h("div", { class: "stack" }, ...lists.map((list) => list.panel), panel(t.alienLook.voiceTitle, voice))));
}
