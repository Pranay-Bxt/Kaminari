// node test_album.mjs : checks that covers give the colour a person would name.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const { coloursIn } = await import(`data:text/javascript,${encodeURIComponent(readFileSync(new URL("web/album.js", import.meta.url), "utf8"))}`);
const cover = (...parts) => parts.flatMap(([much, ...rgb]) => Array.from({ length: much }, () => [...rgb, 255]).flat());
const near = ({ hue }, wanted) => Math.abs(((hue - wanted + 540) % 360) - 180) < 12;

let [main, second] = coloursIn(cover([100, 200, 20, 25]));
assert(near(main, 358) && second === main, "a red cover is red, once");
[main] = coloursIn(cover([90, 5, 5, 5], [10, 220, 30, 30]));
assert(near(main, 0), "a little red on black is red");
[main, second] = coloursIn(cover([60, 20, 60, 220], [40, 240, 140, 20]));
assert(near(main, 228) && near(second, 33), "blue with orange gives both");
[main] = coloursIn(cover([50, 10, 10, 10], [50, 230, 230, 230]));
assert.equal(main.strong, 0, "black and white stays grey");
[main] = coloursIn(cover([50, 230, 20, 30], [50, 230, 30, 20]));
assert(near(main, 0), "reds on both sides of the wheel's seam are one red");
console.log("album ok");
