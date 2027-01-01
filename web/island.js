// On an iPhone with a Dynamic Island, a look's message grows out of the island.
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
return { there, wait, show, close };
})();
