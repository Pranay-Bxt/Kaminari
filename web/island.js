// In the app on an iPhone's Home Screen, a look's message grows out of the Dynamic Island, like one of Apple's own.
// Everywhere else the normal message stays.

const island = (() => {
const el = $("#island");
let closing;

/** How much the phone keeps free at the top: 59 or more means there is an island, and the page reaches behind it. */
function topOf() {
  const probe = make("div");
  probe.style.cssText = "position:fixed;top:0;height:env(safe-area-inset-top);visibility:hidden";
  document.body.append(probe);
  const high = probe.offsetHeight;
  probe.remove();
  return high;
}
function there() {
  const top = navigator.standalone ? topOf() : 0;
  if (top < 59) return false; // no island, or the phone lies on its side
  el.style.setProperty("--top", `${top - 48}px`);
  return true;
}
function light(lamp, now) {
  const tube = $(`.${lamp}`, el);
  tube.classList.toggle("fx", isEffect(now));
  tube.classList.toggle("dark", now?.on === false);
  const colour = glowOf(now) ?? "#555";
  el.style.setProperty(`--${lamp.toLowerCase()}`, isEffect(now) ? "#b06bff" : colour);
}
const wordsOf = (now) => {
  const [a, b] = LAMPS.map((lamp) => wordOf(now[lamp]));
  return a === b ? `Both lights ${a === "Effect" ? "on an effect" : a.toLowerCase()}` : `${a} and ${b.toLowerCase()}`;
};
/** While a look is on its way: the card with the room in its new light and a turning ring. */
function wait(name) {
  clearTimeout(closing);
  const after = replay([name]);
  LAMPS.forEach((lamp) => light(lamp, after[lamp]));
  $(".shot", el).replaceChildren(room(after));
  $("b", el).textContent = name;
  $("span", el).textContent = wordsOf(after);
  el.dataset.at = "sending";
}
/** The look is on: the ring makes room for the two lights, which come on. */
function show() {
  el.dataset.at = "on";
  closing = setTimeout(shrink, 2300);
}
/** Its last moment: a pill around the island with one light on each side. */
function shrink() {
  el.dataset.at = "small";
  closing = setTimeout(close, 1500);
}
function close() {
  clearTimeout(closing);
  delete el.dataset.at;
}
return { there, wait, show, close };
})();
