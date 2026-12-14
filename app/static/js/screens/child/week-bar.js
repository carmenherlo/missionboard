// Rachas (rachas.html, taller.html): the week as fuel tanks and a rocket. A tank per
// day that counts, its letter on it; full when the day is done. The server says the
// states (app/today/week.py); garage-scene.js draws the workshop; this module plays it:
// - weekMini: the week, small (the parents' screens);
// - playDay: on their route, the workshop comes in and today's tank fills; when the
//   week is won, "your rocket is ready: go to the workshop";
// - openWorkshop: the workshop in their place, where the child does things: a tap on a
//   full tank loads it into the rocket (its light comes on), and the lever starts the
//   rocket. It only takes off when the week was won (the parents' prize or the smaller
//   one); otherwise it coughs and stays.
// The moves are in effects.css and their lengths in tokens.css (--week-*, --garage-*):
// here only the scene, the sounds at their moment and the waits. "Reduce motion": no film.
import { api } from "../../api.js";
import { say } from "../../components/speech.js";
import { sounds } from "../../components/sound.js";
import { h } from "../../dom.js";
import { reducedMotion, tokenMs } from "../../effects/motion.js";
import { t } from "../../texts.js";
import { garageScene } from "./garage-scene.js";
import { spaceTrip } from "./space-trip.js";

const FLUENT = "static/libraries/fluent";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// The week, small: a tank per day with its letter (lit when full).
export function weekMini(week, { onTap = null } = {}) {
  const tanks = week.tanks.map((tank) => h("span", { class: `week-mini__tank week-mini__tank--${tank.state}` }, tank.letter));
  return onTap
    ? h("button", { type: "button", class: "week-mini", "aria-label": t.week.miniLabel(week.full, week.counted), onclick: onTap }, tanks)
    : h("span", { class: "week-mini", role: "img", "aria-label": t.week.miniLabel(week.full, week.counted) }, tanks);
}

// Is the rocket ready to take off? A week won, not launched yet.
export const rocketReady = (week) => !!(week?.on && week.result && week.result.tier !== "none");

// A day let off is not in the workshop: neither its tank nor its hole on the rocket (19/11).
const inWorkshop = (tanks) => tanks.filter((tank) => tank.state !== "free");

// The workshop's scene in a layer over everything. No captions over the drawing (20/11: they
// covered it; the voice says it all): only a button, at the end of a day the week is won.
// fillDay: the day whose tank is drawn empty, to fill it now (playDay).
function workshop(all, { fillDay = null } = {}) {
  const tanks = inWorkshop(all);
  const scene = garageScene(tanks.map((tank) => (tank.day === fillDay ? { ...tank, state: "now", loaded: false } : tank)));
  const caption = h("p", { class: "garage-layer__line" });
  const layer = h("div", { class: "garage-layer", role: "status" }, scene.root, caption);
  return { ...scene, layer, caption, index: tanks.findIndex((tank) => tank.day === fillDay) };
}

async function enter(host, scene) {
  host.append(scene.layer);
  sounds.whoosh();
  await wait(tokenMs("--garage-in", 500));
}

async function leave(scene) {
  scene.layer.classList.add("garage-layer--out");
  await wait(tokenMs("--garage-in", 500));
  scene.layer.remove();
}

// A tap anywhere ends it at once.
function skippable(scene, film) {
  return Promise.race([film, new Promise((done) => scene.layer.addEventListener("click", done, { once: true }))])
    .finally(() => scene.layer.remove());
}

// Today's tank fills: the hose runs, the tank fills (the rocket waits for the child).
export function playDay(host, week, { day, name, onGarage }) {
  const scene = workshop(week.tanks, { fillDay: day });
  const ready = rocketReady(week);
  const sentence = t.week.daySay(name, week.full, week.counted);
  const readyNow = () => {
    // The week is won: off to the workshop, where the rocket waits for them.
    scene.caption.replaceChildren(
      h("button", {
        type: "button", class: "btn btn--primary btn--big",
        onclick: (e) => { e.stopPropagation(); scene.layer.remove(); onGarage(); },
      }, h("img", { class: "place-back__picture", src: `${FLUENT}/rocket.svg`, alt: "" }), t.week.goToGarage));
    scene.caption.classList.add("garage-layer__line--ended");
    scene.hangar.classList.add("garage--ready");
    say(t.week.readySay(name));
  };
  if (reducedMotion()) {
    scene.tanks[scene.index]?.classList.replace("garage__tank--now", "garage__tank--full");
    host.append(scene.layer);
    if (ready) readyNow();
    else say(sentence);
    return wait(ready ? 8000 : 3000).then(() => scene.layer.remove());
  }
  return skippable(scene, (async () => {
    await enter(host, scene);
    const i = scene.index;
    if (i >= 0) {
      scene.hoses[i].classList.add("garage__hose--full", "garage__hose--flow");
      sounds.fill();
      await wait(400);
      scene.tanks[i].classList.replace("garage__tank--now", "garage__tank--full");
      await wait(tokenMs("--week-fill", 1100));
      scene.hoses[i].classList.remove("garage__hose--flow");
    }
    if (ready) {
      readyNow();
      await wait(tokenMs("--week-ready", 9000));
    } else {
      say(sentence);
      await wait(tokenMs("--week-stay", 3500));
    }
    await leave(scene);
  })());
}

// A day off (the weekend), or a week over: when the next tank starts, said kindly.
function restLine(week) {
  if (!week.next_day) return t.week.noDays;
  const day = new Date(`${week.next_day}T12:00`);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const when = day.toDateString() === tomorrow.toDateString()
    ? t.week.restTomorrow
    : t.week.restOn(day.toLocaleDateString("es-ES", { weekday: "long" }));
  return t.week.rest(when);
}

// In their place: the workshop, to load the fuel and start the rocket. The server says which
// week: this one, or the one just closed until the next one starts (streaks/week.py).
export function openWorkshop(host, first, { childId, name, backLabel, onClose }) {
  let week = first;
  const shown = () => inWorkshop(week.tanks);
  const tanks = shown();
  const scene = workshop(tanks);
  scene.layer.classList.add("garage-layer--visit");
  scene.layer.removeAttribute("role");
  scene.hangar.classList.add("garage--visit");
  let busy = false;
  const close = () => { scene.layer.remove(); onClose?.(); };
  scene.layer.prepend(h("button", { type: "button", class: "btn btn--primary btn--big garage-layer__back", onclick: close },
    h("img", { src: `${FLUENT}/rocket.svg`, alt: "", class: "place-back__picture" }), backLabel));
  const toLoad = () => shown().filter((tank) => tank.state === "full" && !tank.loaded).length;
  // This week's rocket took off already (20/11): no rocket on the platform till the next week.
  const gone = () => week.took_off && !rocketReady(week);
  if (gone()) scene.hangar.classList.add("garage--gone");
  const status = () => {
    if (gone()) return t.week.tookOff;
    if (rocketReady(week)) return toLoad() ? t.week.loadFirst : t.week.pullLever;
    const closed = week.tanks.length > 0 && week.tanks.every((tank) => ["full", "free", "missed"].includes(tank.state));
    if (!week.shown || closed) return restLine(week);
    if (!tanks.length) return t.week.noDays;
    return toLoad() ? t.week.tapToLoad : t.week.miniLabel(week.full, week.counted);
  };
  const sputter = () => {
    scene.hangar.classList.remove("garage--sputter");
    void scene.hangar.getBoundingClientRect(); // to play it again
    scene.hangar.classList.add("garage--sputter");
    sounds.sputter();
  };
  const greet = () => {
    if (week.result?.tier === "none") {
      // A week closed without a prize (20/11): the first time in, the rocket coughs and
      // the voice cheers them up, once; then it is this week's workshop again.
      const { end, full, counted } = week.result;
      api("POST", `api/children/${childId}/week/${end}/seen`).catch(() => {});
      week = { ...week, result: null };
      sputter();
      say(t.week.noneSay(name, full, counted));
      return;
    }
    if (rocketReady(week)) scene.hangar.classList.add("garage--ready");
    say(status());
  };

  // A tap on a tank: a full one goes into the rocket; the others say what they are.
  scene.tanks.forEach((el, i) => el.addEventListener("click", async () => {
    const tank = shown()[i];
    if (busy) return;
    if (tank.state !== "full") return say(t.week.tankSay[tank.state]);
    if (tank.loaded) return say(t.week.tankLoaded);
    busy = true;
    try {
      week = await api("POST", `api/children/${childId}/week/fuel/${tank.day}`);
    } catch {
      busy = false;
      return;
    }
    scene.hoses[i].classList.add("garage__hose--flow");
    sounds.fill();
    el.classList.add("garage__tank--loaded");
    // The tank empties as the rocket's next hole fills, from the bottom: the level goes up.
    scene.lights.find((light) => !light.classList.contains("garage__light--on"))?.classList.add("garage__light--on");
    await wait(tokenMs("--week-fill", 1100));
    scene.hoses[i].classList.remove("garage__hose--flow");
    sounds.ding();
    busy = false;
    say(toLoad() ? t.week.loadedSay : rocketReady(week) ? t.week.allLoadedReady : t.week.allLoadedSay);
  }));

  // The lever: it only takes off with a week won and all its fuel in.
  scene.lever.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    scene.hangar.classList.add("garage--pull");
    await wait(400);
    scene.hangar.classList.remove("garage--pull");
    if (rocketReady(week) && !toLoad()) await launch();
    else if (rocketReady(week)) {
      say(t.week.loadFirst);
    } else if (gone()) {
      say(t.week.tookOff);
    } else {
      sputter();
      say(t.week.notReady);
    }
    busy = false;
  });

  // Off it goes: the roof opens, "tres, dos, uno…", and the trip to the moon of its prize.
  async function launch() {
    // A parent may have changed a day since the workshop opened: fly with the week as it is now.
    week = await api("GET", `api/children/${childId}/week`).catch(() => week);
    if (!rocketReady(week) || toLoad()) return greet();
    const { result } = week;
    api("POST", `api/children/${childId}/week/${result.end}/seen`).catch(() => {});
    say(t.week.launchSay(result.tier, name, result.full));
    const { hangar } = scene;
    if (!reducedMotion()) {
      hangar.classList.add("garage--open", "garage--shake");
      await wait(tokenMs("--week-countdown", 2600));
      hangar.classList.remove("garage--shake");
      hangar.classList.add("garage--go");
      sounds.liftoff();
      await wait(tokenMs("--week-liftoff", 2200));
    }
    await spaceTrip(scene.layer, result);
    week = { ...week, result: null, took_off: result.tier !== "none" };
  }

  host.append(scene.layer);
  greet();
}
