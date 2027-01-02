// On an iPhone with a Dynamic Island, a look's message comes out of the island.
// Only in the app on the Home Screen: there the page reaches up behind the island. Everywhere else the normal message stays.

const island = (() => {
const el = $("#island");
let closing;

/** How much the phone keeps free at the top: 59 or more means there is an island. */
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
/** While a look is on its way: a slim pill with its name and a turning ring. */
function wait(name) {
  clearTimeout(closing);
  const after = replay([name]);
  LAMPS.forEach((lamp) => light(lamp, after[lamp]));
  $(".shot", el).replaceChildren(room(after));
  $("b", el).textContent = name;
  $("span", el).textContent = wordsOf(after);
  el.dataset.at = "small";
}
/** The look is on: the pill opens into a card with the room in its new light. */
function show() {
  el.dataset.at = "big";
  closing = setTimeout(close, 2600);
}
function close() {
  clearTimeout(closing);
  delete el.dataset.at;
}
return { there, wait, show, close };
})();
