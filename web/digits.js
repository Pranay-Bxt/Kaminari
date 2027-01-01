// The numbers of standby, drawn as one bent tube each, like a neon sign. Every number is 100 high.
const DIGITS = {
  0: [56, "M28 0A28 28 0 0 1 56 28V72A28 28 0 0 1 0 72V28A28 28 0 0 1 28 0"],
  1: [26, "M0 17L24 0V100"],
  2: [56, "M1 27A27 27 0 0 1 55 28C55 50 28 66 1 100H56"],
  3: [56, "M4 0H51L25 39C43 37 56 51 56 69A28 31 0 0 1 0 74"],
  4: [60, "M44 100V0L0 72H60"],
  5: [56, "M51 0H9L5 46C11 39 19 36 28 36A28 32 0 1 1 0 77"],
  6: [56, "M43 0C18 24 0 46 0 71A28 29 0 1 0 7 53"],
  7: [54, "M0 0H54L19 100"],
  8: [56, "M28 45A22.5 22.5 0 0 1 28 0A22.5 22.5 0 0 1 28 45A27.5 27.5 0 0 1 28 100A27.5 27.5 0 0 1 28 45"],
  9: [56, "M13 100C38 76 56 54 56 29A28 29 0 1 0 49 47"],
  ":": [0, "M0 31L0 31.5M0 69L0 69.5"],
};
const GAP = 24; // between two numbers
const bent = {};
/** The tube of one number as short straight pieces: [x1, y1, x2, y2, ...]. */
function piecesOf(digit) {
  if (bent[digit]) return bent[digit];
  const pieces = [];
  for (const part of DIGITS[digit][1].split(/(?=M)/)) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", part);
    const length = path.getTotalLength(), count = Math.ceil(length / 2);
    let from = path.getPointAtLength(0), before = from, way = null;
    for (let i = 1; i <= count; i++) {
      const at = path.getPointAtLength((length * i) / count), turn = Math.atan2(at.y - before.y, at.x - before.x);
      if (way !== null && Math.abs(Math.atan2(Math.sin(turn - way), Math.cos(turn - way))) > 0.17) {
        pieces.push(from.x, from.y, before.x, before.y);
        from = before;
        way = turn;
      }
      way ??= turn;
      before = at;
    }
    pieces.push(from.x, from.y, before.x, before.y);
  }
  return (bent[digit] = pieces);
}
/** even gives every number the same room, so a counting timer does not jump about. */
const roomOf = (d, even) => (d === ":" ? 0 : even || DIGITS[d][0]);
const wideOf = (text, even) => [...text].reduce((sum, d) => sum + roomOf(d, even) + GAP, -GAP);
/** Puts text on the screen: its left top corner and its height, in the picture's measure (-1 to 1, up is more). */
function layTubes(text, left, top, high, even) {
  const out = [], k = high / 100;
  let x = 0;
  for (const d of text) {
    const aside = (roomOf(d, even) - DIGITS[d][0]) / 2;
    piecesOf(d).forEach((v, i) => out.push(i % 2 ? top - v * k : left + (x + aside + v) * k));
    x += roomOf(d, even) + GAP;
  }
  return out;
}
