// The colours of an album cover, for a background that matches the song.

const SMALL = 48; // the cover is looked at this small: enough for its colours

/** Two colours from a picture's dots (red, green, blue, see-through, ...): the strongest, and the next one that is clearly different. */
export function coloursIn(dots) {
  const bins = Array.from({ length: 24 }, () => ({ much: 0, x: 0, y: 0, strong: 0 })); // the colour wheel in 24 slices
  let vivid = 0;
  for (let i = 0; i < dots.length; i += 4) {
    const [r, g, b] = [dots[i] / 255, dots[i + 1] / 255, dots[i + 2] / 255], top = Math.max(r, g, b), span = top - Math.min(r, g, b);
    if (span < 0.12) continue; // grey, black and white have no colour to give
    const turn = (top === r ? (g - b) / span + 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4) % 6, much = span * span;
    const bin = bins[Math.floor(turn * 4) % 24];
    bin.much += much;
    bin.strong += (span / top) * much;
    bin.x += Math.cos((turn * Math.PI) / 3) * much;
    bin.y += Math.sin((turn * Math.PI) / 3) * much;
    vivid += much;
  }
  if (vivid / (dots.length / 4) < 0.004) return [{ hue: 0, strong: 0 }, { hue: 0, strong: 0 }]; // a black and white cover
  const around = bins.map((_, i) => [-1, 0, 1].map((n) => bins[(i + n + 24) % 24]).reduce((a, b) => ({ much: a.much + b.much, x: a.x + b.x, y: a.y + b.y, strong: a.strong + b.strong })));
  const colour = ({ much, x, y, strong }) => ({ hue: ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360, strong: Math.min(1, Math.max(0.55, strong / much)) });
  const first = around.reduce((a, b) => (b.much > a.much ? b : a)), main = colour(first);
  const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const others = around.filter((a) => a.much > first.much * 0.25 && apart(colour(a).hue, main.hue) > 45);
  return [main, others.length ? colour(others.reduce((a, b) => (b.much > a.much ? b : a))) : main];
}

const hex = ({ hue, strong }, light) => {
  const part = (n) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (light - strong * Math.min(light, 1 - light) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
  };
  return `#${part(0)}${part(8)}${part(4)}`;
};
/** The album's colours from dark to light, or nothing when the cover cannot be read. */
export async function albumColours(cover) {
  if (!cover) return null;
  const picture = Object.assign(new Image(), { crossOrigin: "anonymous", src: cover });
  try {
    await picture.decode();
    const pen = Object.assign(document.createElement("canvas"), { width: SMALL, height: SMALL }).getContext("2d");
    pen.drawImage(picture, 0, 0, SMALL, SMALL);
    const [main, second] = coloursIn(pen.getImageData(0, 0, SMALL, SMALL).data);
    return { deep: hex(main, 0.3), main: hex(main, 0.5), soft: hex(main, 0.72), pale: hex(main, 0.93), second: hex(second, second === main ? 0.62 : 0.5) };
  } catch {
    return null;
  }
}
