// Standby: a big clock, a timer and a moving picture, for a tablet or phone that stays on the desk.
// Uses app.js for the page's data and helpers, and scenes.js for the pictures.

const openStandby = (() => {
const box = $("#standby"), canvas = $("canvas", box);
let open = false;

// ---------- Which picture, in which colours ----------

const SCENE_OF = { "Neon Tokyo": "rain", "Ocean Eyes": "ocean", "Northern Lights": "aurora" };
const OWN = { rain: ["#ff2fc4", "#6a2bff"], ocean: ["#2f7bff", "#2f7bff"], aurora: ["#2fd67a", "#a24bff"], drift: ["#c02bff", "#2f4bff"] };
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
  return SCENE_OF[look] ?? "drift";
}
const toLight = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 1.6);
function colourNow(lamp, clock) {
  if (picked !== "lights") return toLight(OWN[picked][LAMPS.indexOf(lamp)]);
  const l = lamps[lamp] ?? {};
  if (l.on === false) return [0.05, 0.05, 0.075];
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
  e.currentTarget.setAttribute("aria-expanded", !pictures.hidden);
};
markPicture();

return start;
})();
