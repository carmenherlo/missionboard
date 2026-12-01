// Apariencia → El marcianito (frases-marcianito.html, 01/12): what the race's alien says when
// the team beats it, one sentence a day in turns, and its voice, each tried here aloud.
// The sentences there are, and the voice, saved on the spot; a new one, with its button.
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

export async function viewAppearanceAlien() {
  const [{ settings }, now] = await Promise.all([loadSettings(), api("GET", "api/home/alien")]);
  const status = saveStatus();
  const alien = { ...settings.alien, says: [...settings.alien.says] };
  let today = now.today;
  const rows = h("ul", { class: "rows" });
  const voice = h("div", { class: "stack stack--tight" });
  const speak = (text) => say(text || t.race.alienFlees, alienVoice(alien));

  // Saved, then which one is today's again (the turns follow how many there are).
  const save = () => saveSettings(status, { alien: { ...alien } })
    .then(() => api("GET", "api/home/alien"))
    .then((got) => { today = got.today; drawSays(); })
    .catch(() => {});

  function drawSays() {
    rows.replaceChildren(...(alien.says.length ? alien.says.map((text, index) => h("li", { class: "row row--compact" },
      h("span", { class: "row__name" }, text, " ", index === today && h("span", { class: "pill" }, t.alienLook.today)),
      h("button", { type: "button", class: "icon-button icon-button--ghost", "aria-label": t.alienLook.listen,
        onclick: () => speak(text) }, icon("speaker")),
      h("button", { type: "button", class: "icon-button icon-button--ghost", "aria-label": t.alienLook.remove,
        onclick: () => { alien.says.splice(index, 1); drawSays(); save(); } }, icon("trash"))))
      : [h("li", { class: "row row--compact hint" }, t.alienLook.none)]));
  }

  const input = h("input", { type: "text", maxlength: MAX_LENGTH, placeholder: t.alienLook.newSays, "aria-label": t.alienLook.newSays });
  const add = () => {
    const text = input.value.trim();
    if (!text) return;
    alien.says.push(text);
    input.value = "";
    drawSays();
    save();
  };
  input.addEventListener("keydown", (e) => e.key === "Enter" && add());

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
      h("div", {}, h("button", { type: "button", class: "btn", onclick: () => speak(alien.says[today ?? 0]) },
        icon("speaker"), t.alienLook.test)));
  }

  drawSays();
  drawVoice();
  render(
    appearanceHeader(t.appearance.alien, status),
    h("main", { class: "page" },
      h("div", { class: "stack" },
        panel(t.alienLook.saysTitle, h("div", { class: "stack stack--tight" },
          h("p", { class: "hint" }, t.alienLook.saysHint),
          rows,
          h("div", { class: "form-actions form-actions--start" }, input,
            h("button", { type: "button", class: "btn btn--primary", onclick: add }, icon("plus"), t.alienLook.add)))),
        panel(t.alienLook.voiceTitle, voice))));
}
