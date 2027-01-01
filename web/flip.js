// Text that changes like Flip Text from Vengeance UI (MIT licence, see vengeance-ui.LICENSE.md):
// every letter is a small cube that rolls the old one away and the new one in, one after the other.

const FLIP = { easing: "ease", fill: "backwards" };
/** Shows the text in this element. All letters roll, or only the ones that changed. */
function flip(element, text, { all = true, duration = 800 } = {}) {
  const old = element.dataset.text ?? "";
  if (old === text) return;
  element.dataset.text = text;
  if (old.length !== text.length) {
    element.replaceChildren(...[...text].map(() => {
      const cube = make("span", "cube");
      cube.append(make("span", "size", { textContent: "0" }), make("b"), make("b"));
      return cube;
    }));
  }
  [...text].forEach((letter, i) => {
    const cube = element.children[i], [front, below] = $$("b", cube), before = old.length === text.length ? old[i] : "";
    front.textContent = before;
    below.textContent = letter;
    $(".size", cube).textContent = letter === ":" ? ":" : "0"; // every number is equally wide, so nothing jumps
    if (still.matches || (!all && before === letter)) return;
    cube.getAnimations().forEach((a) => a.cancel());
    const delay = Math.sin(((i / text.length) * Math.PI) / 2) * duration * 0.7;
    cube.animate({ transform: ["translateZ(-0.6em) rotateX(0deg)", "translateZ(-0.6em) rotateX(90deg)"] }, { ...FLIP, duration, delay });
    front.animate({ opacity: [1, 0] }, { ...FLIP, duration, delay });
    below.animate({ opacity: [0, 1] }, { ...FLIP, duration, delay });
  });
}
