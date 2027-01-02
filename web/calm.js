// Pictures that stay on a desk for hours: half the speed and dots of the screen are enough, and keep it cool.

export const watchers = new Set(); // called right after a picture was drawn, when it can still be read
const drawn = new WeakMap(); // when each picture was last drawn
/** Like requestAnimationFrame, but at most 30 times a second. Cancel it with never(). */
export function soon(draw) {
  const wait = { id: 0 };
  const look = (now) => {
    if (now - (drawn.get(draw) ?? 0) < 31) { wait.id = requestAnimationFrame(look); return; }
    drawn.set(draw, now);
    draw(now);
    for (const watch of watchers) watch();
  };
  wait.id = requestAnimationFrame(look);
  return wait;
}
export const never = (wait) => { if (wait) cancelAnimationFrame(wait.id); };
export const calmRatio = () => Math.min(devicePixelRatio || 1, 1.5);
