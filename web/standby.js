// Standby: a quiet clock, a timer and the song over a moving background, for a tablet or phone that stays on the desk.
// Uses app.js for helpers, flip.js for the numbers and glass.js for the boxes. Every background is a file of its own.

const openStandby = (() => {
const box = $("#standby"), screens = $("#screens");
let open = false;
for (const glass of $$(".liquid", box)) liquid(glass);

// ---------- The background ----------

const PICTURES = { // the file that draws it, and its settings
  rays: {},
  "gradient-ascii": {},
  "flux-lines": {},
  "micro-slats": { color: "#557df7" },
  "light-tunnel": { cableColor: "#931818", tunnelColor: "#911a1a", pulseColor: "#b02424" },
  "ghost-fibers": { glowColor: "#62106d", lineColor: "#ffffff", secondaryColor: "#2836c9", sparkle: 1.2, particles: 1.6, depthOfField: 1.7, density: 0.7, thickness: 1.3, focusDepth: -0.45, brightness: 0.75 },
};
const IN_ALBUM = { // the same settings in the colours of the song's cover
  rays: ({ main, second }) => ({ main, second }),
  "gradient-ascii": ({ deep, main, soft, pale }) => ({ colors: [deep, pale, soft, main] }),
  "flux-lines": ({ main, soft, second }) => ({ colors: [main, soft, second] }),
  "micro-slats": ({ main, pale }) => ({ color: main, glintColor: pale }),
  "light-tunnel": ({ main, second }) => ({ cableColor: main, tunnelColor: main, pulseColor: second }),
  "ghost-fibers": ({ main, pale, second }) => ({ glowColor: main, lineColor: pale, secondaryColor: second }),
};
const place = $("#picture"), choices = $("#pictures"), chooser = $("#standby-picture"), album = $("#album");
let picked = "rays", fromAlbum = false, turn = 0;
try {
  picked = localStorage.getItem("picture") ?? picked;
  fromAlbum = localStorage.getItem("album") === "on";
} catch {}
if (!PICTURES[picked]) picked = "rays";

const ends = new WeakMap();
function putAway(layers) {
  for (const layer of layers) {
    const old = $("canvas", layer);
    layer.remove();
    ends.get(layer)?.();
    old?.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext(); // gives the graphics memory back
  }
}
async function paint() {
  for (const b of $$("[data-picture]", choices)) b.setAttribute("aria-pressed", b.dataset.picture === picked);
  album.setAttribute("aria-checked", fromAlbum);
  const mine = ++turn, name = picked;
  let draw, colours;
  try {
    draw = (await import(`/${name}.js`)).default;
    if (fromAlbum) colours = await (await import("/album.js")).albumColours(song.cover);
  } catch { return toast(noAnswer(), true); }
  if (!open || mine !== turn) return; // closed or changed again while it was loading
  const before = [...place.children], layer = place.appendChild(make("div"));
  ends.set(layer, draw(layer, { ...PICTURES[name], ...(colours && IN_ALBUM[name](colours)) }));
  if (still.matches) return putAway(before);
  layer.animate({ opacity: [0, 1] }, 1200).finished.then(() => putAway(before), () => {});
}
album.onclick = () => {
  fromAlbum = !fromAlbum;
  try { localStorage.setItem("album", fromAlbum ? "on" : "off"); } catch {}
  paint();
};
document.addEventListener("cover", () => { if (open && fromAlbum) paint(); });
for (const b of $$("[data-picture]", choices)) {
  b.onclick = () => {
    if (picked === b.dataset.picture) return;
    picked = b.dataset.picture;
    try { localStorage.setItem("picture", picked); } catch {}
    paint();
  };
}
function choose(now) {
  choices.hidden = !now;
  chooser.setAttribute("aria-expanded", now);
}
chooser.onclick = () => choose(choices.hidden);
screens.addEventListener("click", () => choose(false));

// ---------- Keeping the screen on ----------

let lock = null;
async function stayAwake() {
  if (!open || document.hidden) return;
  try {
    const got = await navigator.wakeLock.request("screen");
    if (open) lock = got; else got.release();
  } catch {
    // Browsers only allow this on https addresses and on the device's own.
    if (!navigator.wakeLock) toast("This address can't keep the screen on. Open Kaminari's https address instead.", true);
  }
}

// ---------- Clock ----------

const TIME = new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" });
const clockText = () => {
  const parts = Object.fromEntries(TIME.formatToParts(new Date()).map((part) => [part.type, part.value]));
  return `${+parts.hour}:${parts.minute}`; // no AM or PM: it stays quiet
};
function tellTime() {
  const text = clockText(), time = $("#clock .time");
  if (time.dataset.text === text) return;
  flip(time, text);
  time.setAttribute("aria-label", text);
  $("#clock .date").textContent = new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  // Every minute everything moves a little, so nothing burns into the screen.
  const x = Math.random() * 28 - 14, y = Math.random() * 28 - 14;
  for (const part of $$(".wanders", box)) part.style.transform = `translate(${x}px, ${y}px)`;
}

// ---------- Timer ----------

const MINUTE = 60000, go_ = $("#timer-go");
let timer = { length: 25 * MINUTE, left: 25 * MINUTE, end: null }, sound = null;
try { timer = { ...timer, ...JSON.parse(localStorage.getItem("timer")) }; } catch {}
if (timer.end && timer.end < Date.now()) timer = { ...timer, left: timer.length, end: null }; // ran out while the page was closed

let rush = null;
/** The edges fly past while the timer runs and is on the screen. */
function race() {
  const on = () => open && box.dataset.view === "timer" && !!timer.end && !still.matches;
  if (on()) rush ??= import("/focus.js").then((m) => m.default(place, $("#rush"))).catch(() => { rush = null; });
  rush?.then((go) => go?.(on(), !open));
}
const leftNow = () => (timer.end ? Math.max(0, timer.end - Date.now()) : timer.left);
function keepTimer(change) {
  Object.assign(timer, change);
  try { localStorage.setItem("timer", JSON.stringify(timer)); } catch {}
  showTimer();
}
const timerText = () => {
  const seconds = Math.ceil(leftNow() / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
function showTimer() {
  const running = !!timer.end, text = timerText();
  flip($("#timer .time"), text, { all: false, duration: 500 });
  $("#timer .time").setAttribute("aria-label", text);
  $("#clock .left").textContent = `${text} left`;
  $("#clock .left").hidden = !running;
  $("#timer").classList.toggle("running", running);
  race();
  $("use", go_).setAttribute("href", running ? "#i-pause" : "#i-play");
  go_.setAttribute("aria-label", `${running ? "Pause" : "Start"} the timer`);
  $("#timer-line i").style.width = `${(100 * leftNow()) / timer.length}%`;
  for (const b of $$("[data-minutes]", box)) b.disabled = running;
}
function chime() {
  if (!sound) return; // started before the page was reloaded: browsers stay silent until the next tap
  sound.resume();
  [523.25, 659.25, 783.99].forEach((pitch, i) => {
    const tone = sound.createOscillator(), loud = sound.createGain(), at = sound.currentTime + i * 0.35;
    tone.frequency.value = pitch;
    loud.gain.setValueAtTime(0, at);
    loud.gain.linearRampToValueAtTime(0.16, at + 0.04);
    loud.gain.exponentialRampToValueAtTime(0.0001, at + 2.2);
    tone.connect(loud).connect(sound.destination);
    tone.start(at);
    tone.stop(at + 2.3);
  });
}
function tickTimer() {
  if (!timer.end) return;
  if (leftNow() > 0) return showTimer();
  keepTimer({ left: timer.length, end: null });
  chime();
  toast("Time's up", false, true);
  setTimeout(() => $("#toast").classList.remove("up"), 15000);
}
go_.onclick = () => {
  sound ??= new (window.AudioContext ?? window.webkitAudioContext)(); // only a tap may switch sound on
  if (!timer.end && !still.matches) $("#timer .time").animate({ scale: [1, 0.94, 1.05, 1] }, { duration: 900, easing: "ease-out" }); // ready, steady, go
  timer.end ? keepTimer({ left: leftNow(), end: null }) : keepTimer({ end: Date.now() + timer.left });
};
for (const b of $$("[data-minutes]", box)) {
  b.onclick = () => {
    const length = Math.min(180, Math.max(5, Math.round(timer.length / MINUTE) + +b.dataset.minutes)) * MINUTE;
    keepTimer({ length, left: length });
  };
}
$("#timer-reset").onclick = () => keepTimer({ left: timer.length, end: null });
showTimer();

// ---------- Controls fade away until the screen is touched ----------

let rest = null;
function wakeControls() {
  box.classList.remove("resting");
  clearTimeout(rest);
  rest = setTimeout(() => {
    if (!choices.hidden) return wakeControls(); // still choosing
    box.classList.add("resting");
  }, 6000);
}
for (const t of ["pointermove", "pointerdown", "keydown"]) box.addEventListener(t, wakeControls, { passive: true });

// ---------- The clock or the timer ----------

const opener = $("#standby-timer");
function view(name) {
  box.dataset.view = name;
  opener.setAttribute("aria-pressed", name === "timer");
  $("#standby-close").setAttribute("aria-label", name === "timer" ? "Back to the clock" : "Close standby");
  race();
}
opener.onclick = () => view(box.dataset.view === "timer" ? "clock" : "timer");
$("#clock .left").onclick = () => view("timer");

// ---------- Opening and closing ----------

function start() {
  if (open) return;
  open = true;
  box.hidden = false;
  $("#root").inert = true;
  document.documentElement.dataset.standby = ""; // the page's own background pauses
  $("#standby-close").focus({ preventScroll: true });
  document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); // iPhones have no full screen for pages
  view("clock");
  paint();
  delete $("#clock .time").dataset.text; // the time rolls in when standby opens
  tellTime();
  wakeControls();
  stayAwake();
  song.start();
}
function stop() {
  if (!open) return;
  open = false;
  box.hidden = true;
  $("#root").inert = false;
  delete document.documentElement.dataset.standby;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  choose(false);
  race();
  putAway([...place.children]);
  song.stop();
  lock?.release();
  lock = null;
  refresh();
}
$("#standby-close").onclick = () => (box.dataset.view === "timer" ? view("clock") : stop());
addEventListener("keydown", (e) => { if (e.key === "Escape" && open) stop(); });
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) stop(); }); // the back gesture
document.addEventListener("visibilitychange", () => { stayAwake(); });
setInterval(() => { tickTimer(); if (open) tellTime(); }, 500);

return start;
})();
