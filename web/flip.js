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
}
