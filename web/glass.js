// Liquid glass: a box whose rounded rim bends what is behind it, like a lens.
// The browser moves every dot behind the box by what a small picture, the map, says for that place.
// Only Chromium browsers can do that. Others get a frosted box from app.css.

const liquid = (() => {
const RIM = 30, BEND = 44; // how wide the bent rim is and how far it reaches, in pixels
const able = /Chrome\//.test(navigator.userAgent) && CSS.supports("backdrop-filter", "url(#a)");

function mapOf(w, h, round) {
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), pen = canvas.getContext("2d");
  const map = pen.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const px = x + 0.5 - w / 2, py = y + 0.5 - h / 2, qx = Math.abs(px) - w / 2 + round, qy = Math.abs(py) - h / 2 + round;
      const cx = Math.max(qx, 0), cy = Math.max(qy, 0), corner = Math.hypot(cx, cy);
      const inside = round - corner - Math.min(Math.max(qx, qy), 0); // how far it is to the edge
      const bend = inside > 0 && inside < RIM ? (1 - inside / RIM) ** 2 : 0;
      const [nx, ny] = corner > 0 ? [cx / corner, cy / corner] : qx > qy ? [1, 0] : [0, 1];
      map.data[i] = 128 - 127 * bend * nx * Math.sign(px); // red moves sideways, green up and down, 128 stays
      map.data[i + 1] = 128 - 127 * bend * ny * Math.sign(py);
      map.data[i + 2] = 128;
      map.data[i + 3] = 255;
    }
  }
  pen.putImageData(map, 0, 0);
  return canvas.toDataURL();
}
let made = 0;
return function (box) {
  if (!able) return;
  const id = `liquid-${++made}`;
  document.body.insertAdjacentHTML("beforeend", `<svg width="0" height="0" style="position:fixed" aria-hidden="true">
    <filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feImage x="0" y="0" preserveAspectRatio="none" result="map"/>
      <feGaussianBlur in="SourceGraphic" stdDeviation="5"/>
      <feDisplacementMap in2="map" scale="${2 * BEND}" xChannelSelector="R" yChannelSelector="G"/>
    </filter></svg>`);
  const image = $(`#${id} feImage`);
  new ResizeObserver(() => {
    const w = box.offsetWidth, h = box.offsetHeight;
    if (!w || !h) return;
    image.setAttribute("href", mapOf(w, h, Math.min(h / 2, parseFloat(getComputedStyle(box).borderTopLeftRadius))));
    image.setAttribute("width", w);
    image.setAttribute("height", h);
    box.style.backdropFilter = `url(#${id}) saturate(1.6)`;
  }).observe(box);
};
})();
