const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
const still = matchMedia("(prefers-reduced-motion: reduce)");

// What each colour name looks like as light. Used for glows only.
const COLOURS = {
  red: "#ff3b3b", orange: "#ff8a2b", yellow: "#ffd83b", "light green": "#a6e84a", green: "#2fd65f", "dark green": "#12a06a",
  "light blue": "#46c8ff", blue: "#2f7bff", "dark blue": "#4338ff", purple: "#a24bff", pink: "#ff4fa8",
};
const WHITES = { white: "#f4f6ff", cool: "#cfe2ff", neutral: "#fff0da", warm: "#ffc587", night: "#ff9a57" };
const LIGHT = { ...COLOURS, ...WHITES };
const LAMPS = ["Stand", "Strip"];
// Where the real light in the room differs from the button's own colour.
const IN_ROOM = { "Stand pink": "#ff2fc4", "Strip purple": "#6a2bff" };

// Renamed looks. They stay in data.json so stickers with the old link keep working, but get no card.
const OLD_NAMES = [];

let data = { looks: {}, buttons: [], recent: [], address: location.origin };
let lamps = {};
// data.phone: this page comes from phone.py on the iPhone itself, not from the laptop.
const noAnswer = () => (data.phone ? "Kaminari is still waking up. Try again in a moment." : "The laptop did not answer. Check that it is awake and the app is open.");

const names = () => [...Object.keys(data.looks), ...data.buttons];
const split = (name) => { const [lamp, ...rest] = name.split(" "); return LAMPS.includes(lamp) && rest.length ? [lamp, rest.join(" ")] : [null, name]; };
const isLevel = (name) => { const [lamp, what] = split(name); return lamp && /^(brightness|speed) \d+$/.test(what); };
const say = (what) => what[0].toUpperCase() + what.slice(1);

// ---------- What was last sent to each lamp. The lights cannot report back. ----------

function apply(all, name) {
  if (data.looks[name] && !isLevel(name)) return data.looks[name].forEach((step) => apply(all, step));
  const [lamp, what] = split(name);
  if (!lamp) return;
  const l = (all[lamp] ??= {});
  const level = what.match(/^(brightness|speed) (\d+)$/);
  if (what === "on" || what === "off") l.on = what === "on";
  else if (LIGHT[what]) { l.light = what; l.effect = false; }
  else if (/mode/.test(what)) l.effect = true;
  else if (level) l[level[1]] = what;
  else if (what === "dim" || what === "bright") l.brightness = what;
  else if (what === "brighter" || what === "dimmer") l.brightness = null;
  else if (/^speed/.test(what)) l.speed = null;
}

function replay(list) {
  const all = {};
  list.forEach((name) => apply(all, name));
  return all;
}

const glowOf = (l = {}) => (l.on === false ? null : l.effect ? "var(--accent-glow)" : LIGHT[l.light] ?? null);
const isEffect = (l = {}) => l.on !== false && !!l.effect; // shown as a rainbow
const wordOf = (l = {}) => (l.on === false ? "Off" : l.effect ? "Effect" : l.light ? say(l.light) : l.on ? "On" : "Not sent yet");
