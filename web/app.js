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

// ---------- Building the views ----------

function make(tag, className = "", props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  if (className) el.className = className;
  el.append(...children);
  return el;
}
function icon(id) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.innerHTML = `<use href="#i-${id}"/>`;
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
/** The room, lit the way a look leaves the lamps. */
function room(after) {
  const svg = icon("");
  svg.setAttribute("class", "room");
  svg.setAttribute("viewBox", "0 14 320 200");
  svg.innerHTML = '<use href="#room"/>';
  for (const lamp of LAMPS) {
    const glow = glowOf(after[lamp]), key = `--${lamp.toLowerCase()}`;
    svg.style.setProperty(key, isEffect(after[lamp]) ? `url(#g-fx${key}) #b06bff` : IN_ROOM[`${lamp} ${after[lamp]?.light}`] ?? glow ?? "#000");
    svg.style.setProperty(`${key}-on`, glow ? 1 : 0);
  }
  return svg;
}
/** A button that sends one name. Every name on the page goes through here. */
function sender(name, className, ...inside) {
  const b = make("button", className, { type: "button" }, ...inside);
  b.dataset.name = name;
  b.setAttribute("aria-label", name);
  return b;
}

const disc = (name, what) => {
  const round = make("span", "disc glass-card glass-badge");
  round.style.setProperty("--glow", LIGHT[what]);
  return sender(name, "colour", round, make("span", "caption", { textContent: say(what) }));
};
const nudge = (name, sign) => sender(name, "icon-button edge", icon(sign));

function tile(title, ...content) {
  return make("section", "tile group", {}, make("div", "group-head", {}, make("h2", "", { textContent: title })), ...content);
}
function rowOf(title, minus, plus, steps = []) {
  const row = make("div", "control", {}, make("div", "control-head", {}, make("h3", "", { textContent: title }),
    make("div", "nudges", {}, ...[minus && nudge(minus, "minus"), plus && nudge(plus, "plus")].filter(Boolean))));
  if (steps.length) row.append(make("div", "steps", {}, ...steps));
  return row;
}

function lampView(lamp) {
  const left = new Set(names().filter((n) => split(n)[0] === lamp && (data.buttons.includes(n) || isLevel(n))));
  const take = (what) => (left.delete(`${lamp} ${what}`) ? `${lamp} ${what}` : null);
  const page = $(`#${lamp}`), parts = [];

  const power = ["on", "off"].map((w) => [w, take(w)]).filter(([, n]) => n)
    .map(([w, n]) => sender(n, "btn-glass power", icon("power"), make("span", "", { textContent: say(w) })));
  const swap = take("fix on-off");
  const head = make("section", `lamp-card glass-card ${lamp}`, {},
    make("span", `light ${lamp}`), make("div", "lamp-words", {}, make("h1", "", { textContent: `LED ${lamp.toLowerCase()}` }), make("p", "word")),
    make("div", "powers", {}, ...power));
  head.dataset.lamp = lamp;
  parts.push(head);

  const discs = (list) => Object.keys(list).map((w) => [w, take(w)]).filter(([, n]) => n).map(([w, n]) => disc(n, w));
  const colours = discs(COLOURS), whites = discs(WHITES);
  if (colours.length) parts.push(tile("Colours", make("div", "colours", {}, ...colours)));
  if (whites.length) parts.push(tile("White light", make("div", "colours", {}, ...whites)));

  const step = (what, label) => { const n = take(what); return n && sender(n, "step", label); };
  const numbered = (kind) => [...left].map((n) => split(n)[1].match(`^${kind} (\\d+)$`)).filter(Boolean)
    .sort((a, b) => a[1] - b[1]).map((m) => step(m[0], m[1] > 9 ? `${m[1]}%` : m[1]));
  const levels = [step("dim", "Dim"), ...numbered("brightness"), step("bright", "Full")].filter(Boolean);
  const dimmer = take("dimmer"), brighter = take("brighter");
  if (levels.length || dimmer || brighter) parts.push(make("section", "tile group", {}, rowOf("Brightness", dimmer, brighter, levels)));

  const speeds = numbered("speed");
  const effects = [["Mode", "mode-", "mode+", []], ["Speed", "speed-", "speed+", speeds], ["Music mode", "sound mode-", "sound mode+", []]]
    .map(([title, a, b, steps]) => [title, take(a), take(b), steps]).filter(([, a, b, steps]) => a || b || steps.length).map((r) => rowOf(...r));
  const tall = effects.length && tile("Effects", ...effects);
  if (tall) parts.push(tall);

  const timers = [["timer 1H", "1 hour"], ["timer 2H", "2 hours"]].map(([w, label]) => step(w, label)).filter(Boolean);
  if (timers.length && tall) tall.classList.add("tall"); // Brightness and Timer stack beside it
  if (timers.length) parts.push(tile("Timer", make("div", "steps", {}, ...timers)));
  if (left.size) parts.push(tile("More buttons", make("div", "pills", {}, ...[...left].map((n) => sender(n, "btn-glass", say(split(n)[1]))))));
  if (swap) parts.push(make("p", "swap", {}, "On and off the wrong way round?", sender(swap, "btn-quiet", "Swap them")));
  page.replaceChildren(...parts);
}

function looksView() {
  const scene = make("section", "scene glass-card", {},
    ...LAMPS.map((lamp) => make("span", `light ${lamp}`)),
    make("button", "btn-glass to-standby", { type: "button", onclick: () => openStandby() }, icon("standby"), make("span", "", { textContent: "Standby" })),
    make("div", "scene-words", {}, ...LAMPS.map((lamp) => {
      const block = make("div", "", {}, make("span", "scene-name", { textContent: lamp }), make("span", "word"));
      block.dataset.lamp = lamp;
      return block;
    })));
  const looks = Object.keys(data.looks).filter((n) => !isLevel(n) && !OLD_NAMES.includes(n)).map((name) => {
    const after = replay([name]), used = LAMPS.filter((l) => after[l]);
    const card = sender(name, "look glass-card", make("span", "dots", {}, ...used.map((l) => {
      const dot = make("span", "dot");
      const glow = glowOf(after[l]);
      if (glow) dot.style.setProperty("--glow", glow); else dot.classList.add("out");
      dot.classList.toggle("fx", isEffect(after[l]));
      return dot;
    })), make("span", "look-name", { textContent: name }), room(after));
    card.setAttribute("aria-label", `${name}: ${used.map((l) => `${l} ${wordOf(after[l]).toLowerCase()}`).join(", ")}`);
    const glow = used.map((l) => glowOf(after[l])).filter(Boolean).pop();
    if (glow) card.style.setProperty("--glow", glow);
    return card;
  });
  const others = data.buttons.filter((n) => !split(n)[0]);
  const right = make("div", "looks-side", {}, make("h1", "", { textContent: "Looks" }),
    looks.length ? make("div", "looks", {}, ...looks) : make("p", "empty", { textContent: data.buttons.length
      ? "No looks yet. On the laptop, open the mapping window and click Combine buttons into one look." : "Nothing mapped yet. Map your remote on the laptop first." }));
  if (others.length) right.append(tile("Other buttons", make("div", "pills", {}, ...others.map((n) => sender(n, "btn-glass", n)))));
  if (names().length) right.append(make("p", "hint", { textContent: "For an NFC sticker, press and hold any button to get its link." }));
  $("#looks").replaceChildren(scene, right);
}

/** Shows the last thing sent on the lamps, and marks it on the buttons. */
function show() {
  for (const lamp of LAMPS) {
    const l = lamps[lamp] ?? {}, glow = glowOf(l);
    for (const el of $$(`.light.${lamp}`)) { el.classList.toggle("out", !glow); el.classList.toggle("fx", isEffect(l)); if (glow) el.style.setProperty("--c", glow); }
    for (const el of $$(`[data-lamp="${lamp}"]`)) {
      $(".word", el).textContent = wordOf(l);
      if (el.matches(".glass-card")) glow ? el.style.setProperty("--glow", glow) : el.style.removeProperty("--glow");
    }
    for (const b of $$(`#${lamp} [data-name]`)) {
      const what = split(b.dataset.name)[1];
      const on = what === (l.on ? "on" : l.on === false ? "off" : "") || (what === l.light && !l.effect) || what === l.brightness || what === l.speed;
      b.classList.toggle("now", on);
      if (b.matches(".step")) b.classList.toggle("pill-on", on);
    }
  }
}

let drawn = "";
let version;
async function refresh() {
  try {
    data = await (await fetch("/state")).json();
  } catch {
    if (!drawn) $("#looks").replaceChildren(make("p", "empty", { textContent: noAnswer() }),
      make("button", "btn-gen", { textContent: "Try again", onclick: refresh }));
    return;
  }
  if (version && data.version !== version && $("#standby").hidden) return location.reload(); // Kaminari was updated while this page was open
  version ??= data.version;
  $("#setup").hidden = !local || !!data.phone;
  const now = JSON.stringify([data.looks, data.buttons]);
  if (now !== drawn) { drawn = now; looksView(); LAMPS.forEach(lampView); }
  lamps = replay(data.recent);
  if (typeof data.strip_on === "boolean") (lamps.Strip ??= {}).on = data.strip_on;
  show();
}

// ---------- Sending ----------

let toastTimer;
function toast(text, bad = false, stay = false) {
  const t = $("#toast");
  clearTimeout(toastTimer);
  t.textContent = text;
  t.classList.toggle("bad", bad);
  t.classList.add("up");
  if (!stay) toastTimer = setTimeout(() => t.classList.remove("up"), bad ? 7000 : 2600);
}

let line = Promise.resolve();
function send(button) {
  const name = button.dataset.name;
  button.classList.add("sending");
  line = line.then(async () => {
    const grows = data.looks[name] && island.there();
    grows ? island.wait(name) : toast(`Sending ${name}`, false, true);
    try {
      const r = await fetch(`/press/${encodeURIComponent(name)}`, { method: "POST" });
      if (!r.ok) { island.close(); return toast(await r.text(), true); }
      apply(lamps, name);
      show();
      const [lamp, what] = split(name);
      const ignored = lamp === "Strip" && lamps.Strip?.on === false && !["off", "fix on-off"].includes(what);
      ignored ? toast("The strip is off, so it ignored that. Tap On first.", true) : grows ? island.show() : toast(`${name} sent`);
    } catch {
      island.close();
      toast(noAnswer(), true);
    } finally {
      button.classList.remove("sending");
    }
  });
}

/** The signature moment: a look's colours bloom from the finger and settle into the lamps. */
function bloom(name, x, y) {
  if (still.matches) return;
  const after = replay([name]);
  LAMPS.forEach((lamp, i) => {
    const glow = glowOf(after[lamp]), target = $(`#looks .light.${lamp}`)?.getBoundingClientRect();
    if (!glow || !target) return;
    const el = make("span", isEffect(after[lamp]) ? "bloom fx" : "bloom");
    el.style.setProperty("--c", glow);
    $("#sky").append(el);
    const at = (px, py, s) => `translate(${px}px, ${py}px) scale(${s})`;
    const side = i ? 60 : -60, tx = target.x + target.width / 2, ty = target.y + target.height / 2;
    el.animate([
      { transform: at(x, y, 0.05), opacity: 0 },
      { transform: at(x + side, y - 40, 1), opacity: 0.75, offset: 0.45 },
      { transform: at(tx, ty, 0.25), opacity: 0 },
    ], { duration: 1100, easing: "cubic-bezier(.2,.8,.2,1)" }).finished.finally(() => el.remove());
  });
}

// ---------- Sticker links: press and hold, right-click, or the button in the bar ----------

const local = ["localhost", "127.0.0.1"].includes(location.hostname); // the laptop itself; a phone cannot open these
const sheet = $("#sheet"), linkMode = $("#link-mode");
function setLinking(on) {
  linkMode.setAttribute("aria-pressed", on);
  document.body.classList.toggle("linking", on);
  if (on) toast("Tap a button to get its sticker link", false, true); else $("#toast").classList.remove("up");
}
function openLink(name) {
  setLinking(false);
  $("#sheet-title").textContent = name;
  if (data.phone) $("#sheet-how").innerHTML = "In Shortcuts, make an NFC automation, add a-Shell's <b>Execute Command</b> and paste this.";
  $("#sheet-link").value = data.phone ? `python3 kaminari.py ${name}` : `${local ? data.address : location.origin}/press/${encodeURIComponent(name)}`;
  $("#sheet-copy").textContent = data.phone ? "Copy command" : "Copy link";
  sheet.showModal();
}
$("#sheet-copy").onclick = async (e) => {
  const field = $("#sheet-link");
  field.focus();
  field.setSelectionRange(0, field.value.length);
  // The modern clipboard needs https, which a laptop on the home Wi-Fi does not have.
  let ok = document.execCommand("copy");
  if (!ok) try { await navigator.clipboard.writeText(field.value); ok = true; } catch {}
  e.target.textContent = ok ? "Copied" : "Press and hold the link to copy it";
};
$("#sheet-close").onclick = () => sheet.close();
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
{
  let from = null;
  const drop = (e) => { if (from === null) return; if (e.clientY - from > 90) sheet.close(); from = null; sheet.style.transform = ""; };
  for (const el of [$(".grip"), $(".sheet-head")]) {
    el.addEventListener("pointerdown", (e) => { if (!e.target.closest("button")) { from = e.clientY; el.setPointerCapture(e.pointerId); } });
    el.addEventListener("pointermove", (e) => { if (from !== null) sheet.style.transform = `translateY(${Math.max(0, e.clientY - from)}px)`; });
    el.addEventListener("pointerup", drop);
    el.addEventListener("pointercancel", drop);
  }
}
linkMode.onclick = () => setLinking(linkMode.getAttribute("aria-pressed") !== "true");

let hold = null, held = false, startAt = null;
const views = $("#views"), letGo = () => clearTimeout(hold);
views.addEventListener("pointerdown", (e) => {
  const b = e.target.closest("[data-name]");
  held = false;
  if (!b || e.button) return;
  startAt = [e.clientX, e.clientY];
  hold = setTimeout(() => { held = true; openLink(b.dataset.name); }, 550);
});
for (const t of ["pointerup", "pointercancel", "pointerleave"]) views.addEventListener(t, letGo);
views.addEventListener("pointermove", (e) => { if (startAt && Math.hypot(e.clientX - startAt[0], e.clientY - startAt[1]) > 10) letGo(); });
views.addEventListener("contextmenu", (e) => {
  const b = e.target.closest("[data-name]");
  if (!b) return;
  e.preventDefault();
  letGo();
  if (!sheet.open) openLink(b.dataset.name);
});
views.addEventListener("click", (e) => {
  const b = e.target.closest("[data-name]");
  if (!b || held) { held = false; return; }
  if (document.body.classList.contains("linking")) return openLink(b.dataset.name);
  if (b.matches(".look")) {
    const r = b.getBoundingClientRect(); // a keyboard press has no pointer position
    bloom(b.dataset.name, e.clientX || r.x + r.width / 2, e.clientY || r.y + r.height / 2);
  }
  send(b);
});

// ---------- Mapping happens in the laptop's own window ----------

$("#setup").hidden = !local;
$("#setup").onclick = async () => {
  const r = await fetch("/show", { method: "POST" }).catch(() => null);
  if (!r?.ok) toast("That window did not open. Close the app and open it again from the desktop.", true);
};
addEventListener("focus", () => refresh()); // something may have been mapped there

// ---------- Moving between views ----------

const HASHES = ["#looks", "#stand", "#strip"];
let active = -1;
function setActive(i) {
  if (i === active) return;
  active = i;
  for (const b of $$("[data-go]:not(.logo-button)")) +b.dataset.go === i ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  $$(".panel").forEach((p, n) => { p.inert = n !== i; });
  history.replaceState(null, "", HASHES[i]);
  beam();
}
function beam() {
  const on = $(".views [aria-current]");
  if (on) Object.assign($(".beam").style, { left: `${on.offsetLeft + 14}px`, width: `${on.offsetWidth - 28}px` });
}
const smooth = () => (still.matches ? "auto" : "smooth");
const go = (i, behavior = smooth()) => views.scrollTo({ left: i * views.clientWidth, behavior });
for (const b of $$("[data-go]")) b.onclick = () => (+b.dataset.go === active ? $$(".panel")[active].scrollTo({ top: 0, behavior: smooth() }) : go(+b.dataset.go));
views.addEventListener("scroll", () => setActive(Math.round(views.scrollLeft / views.clientWidth)), { passive: true });
addEventListener("hashchange", () => go(Math.max(0, HASHES.indexOf(location.hash))));

// The bar is one piece of glass that dips around its buttons (the kit's NotchNavbar).
function notch() {
  const n = $("#notch"), w = innerWidth, x0 = n.offsetLeft, x1 = x0 + n.offsetWidth, top = n.offsetTop, h = 25;
  const lower = (inset) => {
    const bar = top + 40 - inset, dip = top + 64 - inset;
    return `H${x0} C${x0 + h} ${bar} ${x0 + h} ${dip} ${x0 + 50} ${dip} H${x1 - 50} C${x1 - h} ${dip} ${x1 - h} ${bar} ${x1} ${bar} H${w}`;
  };
  Object.assign($("#nav-shape").style, { height: `${top + 64}px`, clipPath: `path('M0 0 V${top + 40} ${lower(0)} V0 Z')` });
  $$("#nav-lines path").forEach((p, i) => p.setAttribute("d", `M0 ${top + 40 - (i ? 3.5 : 0.5)} ${lower(i ? 3.5 : 0.5)}`));
  beam();
}
new ResizeObserver(() => { notch(); if (active >= 0) go(active, "instant"); }).observe($("#root"));

// Browsers can leave the keyboard outline on a button that was only clicked.
addEventListener("click", (e) => { if (e.detail) e.target.closest?.("button")?.blur(); });

// ---------- Theme ----------

function setTheme(t) {
  document.documentElement.dataset.theme = t;
  $('meta[name="theme-color"]').content = t === "dark" ? "#0e0e11" : "#ececee";
  $("#theme use").setAttribute("href", t === "dark" ? "#i-sun" : "#i-moon");
  $("#theme").setAttribute("aria-label", `Switch to ${t === "dark" ? "light" : "dark"} mode`);
}
$("#theme").onclick = () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try { localStorage.setItem("theme", t); } catch {}
  setTheme(t);
};
setTheme(document.documentElement.dataset.theme);

// ---------- The light that follows the pointer (the kit's spotlight.ts) ----------

const SPOT = ".glass-card:not(.glass-badge)", REACH = 220;
function paint(el, px, py) {
  const r = el.getBoundingClientRect(), x = px - r.left, y = py - r.top;
  if (!(x > -REACH && y > -REACH && x < r.width + REACH && y < r.height + REACH)) return el.style.removeProperty("--spot");
  el.style.setProperty("--mx", `${x}px`);
  el.style.setProperty("--my", `${y}px`);
  el.style.setProperty("--spot", "1");
}
let frame = 0;
addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse" || frame) return;
  frame = requestAnimationFrame(() => { frame = 0; $$(SPOT).forEach((el) => paint(el, e.clientX, e.clientY)); });
}, { passive: true });
document.addEventListener("pointerleave", () => $$(SPOT).forEach((el) => el.style.removeProperty("--spot")));
addEventListener("pointerdown", (e) => {
  const el = e.pointerType !== "mouse" && e.target.closest?.(SPOT);
  if (!el) return;
  paint(el, e.clientX, e.clientY);
  el.classList.add("lit");
  const off = () => { setTimeout(() => el.classList.remove("lit"), 350); for (const t of ["pointerup", "pointercancel"]) removeEventListener(t, off); };
  for (const t of ["pointerup", "pointercancel"]) addEventListener(t, off);
}, { passive: true });

// ---------- Start ----------

const first = Math.max(0, HASHES.indexOf(location.hash));
setActive(first);
go(first, "instant");
refresh();
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); }); // a sticker may have changed the lights
