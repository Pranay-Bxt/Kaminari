// Standby: a big clock, a timer and a moving picture, for a tablet or phone that stays on the desk.
// Uses app.js for the page's data and helpers, scenes.js for the pictures and digits.js for the numbers.

const openStandby = (() => {
const box = $("#standby"), canvas = $("canvas", box);
let open = false;

// ---------- Which picture, in which colours ----------

const SCENE_OF = { "Neon Tokyo": "rain", "Ocean Eyes": "ocean", "Northern Lights": "aurora" };
const OWN = { smoke: ["#ff9a3d", "#ff3d5e"], rain: ["#ff3db8", "#7a4bff"], ocean: ["#9fe3ff", "#3d8bff"], aurora: ["#8dffbe", "#c08bff"] };
let picked = "lights"; // or the name of a picture, which then keeps its own colours
try { picked = localStorage.getItem("picture") ?? picked; } catch {}
if (!SCENES[picked]) picked = "lights";

const shows = (l = {}) => (l.on === false ? "off" : l.effect ? "effect" : l.light);
/** The picked picture, or the one of the look the lights show now, however they got there. */
function sceneNow() {
  if (picked !== "lights") return picked;
  const look = Object.keys(SCENE_OF).find((name) => {
    const after = data.looks[name] && replay([name]);
    return after && LAMPS.every((lamp) => shows(after[lamp]) === shows(lamps[lamp]));
  });
  return SCENE_OF[look] ?? "smoke";
}
const toLight = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.6);
function colourNow(lamp, clock) {
  if (picked !== "lights") return toLight(OWN[picked][LAMPS.indexOf(lamp)]);
  const l = lamps[lamp] ?? {};
  if (l.on === false) return [0.3, 0.28, 0.26]; // an unlit room still shows the time, faintly
  if (l.effect) return [0, 2, 4].map((n) => 0.5 + 0.5 * Math.cos(clock * 0.06 + n + (lamp === "Strip" ? 2 : 0))); // wanders through the rainbow
  return toLight(IN_ROOM[`${lamp} ${l.light}`] ?? LIGHT[l.light] ?? (lamp === "Strip" ? "#5227ff" : "#a24bff"));
}
function markPicture() {
  for (const b of $$("[data-picture]", box)) b.setAttribute("aria-pressed", b.dataset.picture === picked);
}
for (const b of $$("[data-picture]", box)) {
  b.onclick = () => {
    picked = b.dataset.picture;
    try { localStorage.setItem("picture", picked); } catch {}
    markPicture();
  };
}
$("#standby-picture").onclick = (e) => {
  const pictures = $("#pictures");
  pictures.hidden = !pictures.hidden;
  if (!pictures.hidden) previews();
  e.currentTarget.setAttribute("aria-expanded", !pictures.hidden);
};
markPicture();

// ---------- The time as light tubes ----------

const screens = $("#screens");
const TUBE = 4.4; // half as thick as a tube, for numbers 100 high
/** What to write now: the part in the stand's colour, the part in the strip's, and where both go. */
function timeNow() {
  const slide = screens.scrollLeft / (screens.clientWidth || 1), on = slide < 0.5 ? "clock" : "timer", wide = innerWidth / innerHeight;
  const [a, b] = (on === "clock" ? clockText() : timerText()).split(":"), even = on === "timer" ? 58 : 0;
  const upright = on === "clock" && wide < 0.85; // two rows use a tall screen better
  const line = upright ? "00" : `${a}:${b}`, room = wideOf(line, even);
  const high = Math.min((1.6 * wide * 100) / room, upright ? 0.66 : on === "clock" ? 1.06 : 0.86), k = high / 100;
  const middle = on === "clock" ? 0.08 : 0.22, left = (-room * k) / 2;
  let pieces, top = middle + high / 2;
  if (upright) {
    top = 0.1 + high * 1.1;
    pieces = [layTubes(a, (-wideOf(a) * k) / 2, top, high), layTubes(b, (-wideOf(b) * k) / 2, top - high * 1.2, high)];
  } else {
    const first = layTubes(`${a}:`, left, top, high, even);
    pieces = [first, layTubes(b, left + (wideOf(`${a}:`, even) + GAP) * k, top, high, even)];
  }
  const bottom = top - high * (upright ? 2.2 : 1);
  return { on, parts: [a, b], pieces, k, left, bottom, size: `${innerWidth}x${innerHeight}`, swipe: Math.abs(1 - 2 * Math.min(1, Math.max(0, slide))) };
}
const lamp = [{ lit: 0, since: 9 }, { lit: 0, since: 9 }];
let written = null;
/** A tube that is switched on stutters once or twice before it stays. */
function strike(s) {
  if (still.matches || s > 0.9) return 1;
  return s < 0.1 ? s * 6 : s < 0.2 ? 0.12 : s < 0.34 ? 0.75 : s < 0.42 ? 0.3 : 0.3 + (0.7 * (s - 0.42)) / 0.48;
}
function writeTime(dt) {
  const want = timeNow(), moved = !written || written.on !== want.on || written.size !== want.size;
  const fresh = want.parts.map((text, i) => moved || written.parts[i] !== text);
  if (fresh.some(Boolean)) {
    // On the clock the old number goes out before the new one comes on. The timer changes too often for that.
    const wait = !moved && want.on === "clock" && fresh.some((f, i) => f && lamp[i].lit > 0);
    if (wait) lamp.forEach((l, i) => { if (fresh[i]) l.lit = Math.max(0, l.lit - dt / 0.25); });
    else {
      if (want.on === "clock") fresh.forEach((f, i) => { if (f) lamp[i] = { lit: 0, since: 0 }; });
      written = want;
      measure(want);
      placeWords(want);
    }
  } else lamp.forEach((l) => { l.since += dt; l.lit = strike(l.since); });
  written.swipe = want.swipe;
}
/** The words and buttons stand under the numbers, in line with their edges. */
function placeWords({ on, left, bottom }) {
  const at = $(`#${on}`);
  at.style.setProperty("--side", `${((left * innerHeight) / 2 + innerWidth / 2).toFixed(1)}px`);
  at.style.setProperty("--under", `${((1 - bottom) * innerHeight) / 2}px`);
}

// ---------- Drawing ----------

const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false });
const WHOLE_SCREEN = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
const DOTS = 1.1e6; // shortcut: pictures are drawn at about a million dots and stretched, raise it if they look soft
let programs = {}, scene = null, fade = 0, clock = 0, last = 0, colours = null, detail = 1, late = 0, next = 0;

function programOf(name) {
  if (programs[name]) return programs[name];
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, WHOLE_SCREEN], [gl.FRAGMENT_SHADER, SCENE_START + SCENES[name]]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  const at = Object.fromEntries(["uSize", "uTime", "uFade", "uA", "uB"].map((n) => [n, gl.getUniformLocation(program, n)]));
  return (programs[name] = { program, at });
}
function size() {
  const dots = innerWidth * innerHeight * devicePixelRatio ** 2, scale = devicePixelRatio * Math.min(1, Math.sqrt(DOTS / dots)) * detail;
  canvas.width = Math.max(1, Math.round(innerWidth * scale));
  canvas.height = Math.max(1, Math.round(innerHeight * scale));
}
function draw() {
  const { program, at } = programOf(scene);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.useProgram(program);
  gl.uniform2f(at.uSize, canvas.width, canvas.height);
  gl.uniform1f(at.uTime, clock);
  gl.uniform1f(at.uFade, fade);
  gl.uniform3fv(at.uA, colours[0]);
  gl.uniform3fv(at.uB, colours[1]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
function step(now) {
  if (!open || document.hidden || gl.isContextLost()) { last = 0; return; }
  next = requestAnimationFrame(step);
  if (last && now - last < 31) return; // 30 pictures a second are enough for slow movement, and save power
  const dt = last ? Math.min((now - last) / 1000, 0.1) : 0.033;
  last = now;
  if (!still.matches) clock += dt;
  const wanted = sceneNow(), goal = LAMPS.map((lamp) => colourNow(lamp, clock));
  scene ??= wanted;
  // A new look: the old picture goes dark, then the new one comes up. New colours melt in.
  fade = Math.min(1, Math.max(0, fade + (wanted === scene ? dt : -dt) / 0.9));
  if (wanted !== scene && fade === 0) { scene = wanted; colours = goal; }
  colours = colours ? colours.map((c, i) => c.map((v, n) => v + (goal[i][n] - v) * (1 - Math.exp(-dt / 0.8)))) : goal;
  draw();
  // A slow device gets fewer dots rather than a jerky picture.
  late = dt > 0.05 ? late + 1 : Math.max(0, late - 0.5);
  if (late > 20 && detail > 0.4) { detail *= 0.8; late = 0; size(); }
}
function play() {
  if (!gl) return; // the plain dark colour stays
  size();
  last = 0;
  cancelAnimationFrame(next); // never two at once
  next = requestAnimationFrame(step);
}
addEventListener("resize", () => { if (open) size(); });
canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
canvas.addEventListener("webglcontextrestored", () => { programs = {}; if (open) play(); });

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

function tellTime() {
  const now = new Date();
  const text = new Intl.DateTimeFormat([], { hour: "numeric", minute: "2-digit" }).formatToParts(now)
    .filter((part) => part.type !== "dayPeriod").map((part) => part.value).join("").trim(); // no AM or PM: the numbers can be bigger
  const time = $("#clock time");
  if (time.textContent === text) return;
  time.textContent = text;
  $("#clock .date").textContent = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
  // Every minute everything moves a little, so nothing burns into the screen.
  for (const part of $$(".wanders", box)) part.style.transform = `translate(${Math.random() * 28 - 14}px, ${Math.random() * 28 - 14}px)`;
}

// ---------- Timer ----------

const MINUTE = 60000, go_ = $("#timer-go");
let timer = { length: 25 * MINUTE, left: 25 * MINUTE, end: null }, sound = null;
try { timer = { ...timer, ...JSON.parse(localStorage.getItem("timer")) }; } catch {}
if (timer.end && timer.end < Date.now()) timer = { ...timer, left: timer.length, end: null }; // ran out while the page was closed

const leftNow = () => (timer.end ? Math.max(0, timer.end - Date.now()) : timer.left);
function keepTimer(change) {
  Object.assign(timer, change);
  try { localStorage.setItem("timer", JSON.stringify(timer)); } catch {}
  showTimer();
}
function showTimer() {
  const seconds = Math.ceil(leftNow() / 1000), running = !!timer.end;
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  $("#timer time").textContent = text;
  $("#clock .left").textContent = running ? `${text} left` : "";
  $("use", go_).setAttribute("href", running ? "#i-pause" : "#i-play");
  go_.setAttribute("aria-label", `${running ? "Pause" : "Start"} the timer`);
  $("#timer-line i").style.width = `${100 * (1 - leftNow() / timer.length)}%`;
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
    if (!$("#pictures").hidden) return wakeControls(); // still choosing
    box.classList.add("resting");
  }, 6000);
}
for (const t of ["pointermove", "pointerdown", "keydown"]) box.addEventListener(t, wakeControls, { passive: true });

// ---------- Swiping between the clock and the timer ----------

const dots = $$("#standby-dots button");
const markScreen = () => {
  const at = Math.round(screens.scrollLeft / screens.clientWidth);
  dots.forEach((b, i) => (i === at ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
};
dots.forEach((b, i) => { b.onclick = () => screens.scrollTo({ left: i * screens.clientWidth, behavior: smooth() }); });
screens.addEventListener("scroll", markScreen, { passive: true });
markScreen();

// ---------- Opening and closing ----------

function start() {
  if (open) return;
  open = true;
  box.hidden = false;
  $("#root").inert = true;
  document.documentElement.dataset.standby = ""; // the page's own background pauses
  $("#standby-close").focus({ preventScroll: true });
  document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); // iPhones have no full screen for pages
  fade = 0;
  scene = colours = null;
  screens.scrollLeft = 0;
  play();
  tellTime();
  wakeControls();
  stayAwake();
}
function stop() {
  if (!open) return;
  open = false;
  box.hidden = true;
  $("#root").inert = false;
  delete document.documentElement.dataset.standby;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  lock?.release();
  lock = null;
}
$("#standby-close").onclick = stop;
addEventListener("keydown", (e) => { if (e.key === "Escape" && open) stop(); });
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) stop(); }); // the back gesture
document.addEventListener("visibilitychange", () => { if (open && !document.hidden) { play(); stayAwake(); } });
setInterval(() => { tickTimer(); if (open) tellTime(); }, 500);
setInterval(() => { if (open && !document.hidden) refresh(); }, 5000); // the look may be changed by voice or a sticker

return start;
})();
