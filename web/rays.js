// The moving background of standby: slow rays of light from the top right corner.
// Drawn after Animated Rays from Vengeance UI (MIT licence, see vengeance-ui.LICENSE.md). The original is made of CSS
// gradients that the browser would repaint all day. This draws the same gradients on the graphics chip instead.

import { never, soon } from "/calm.js";

const WHOLE_SCREEN = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
const RAYS = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTime, uAlbum;
uniform vec3 uMain, uSecond;
out vec4 colour;
const vec2 ALONG = vec2(0.9848, 0.1736); // 100 degrees, as CSS counts them
/** How far along a CSS gradient a place is, when the gradient is this many screens wide. */
float along(vec2 p, float wide) { return dot(p, ALONG) / dot(vec2(wide * uSize.x, uSize.y), ALONG) + 0.5; }
vec3 rainbow(float t) {
  t = fract((t - 0.1) / 0.2) * 4.0;
  vec3 blue = vec3(0.376, 0.647, 0.98), pink = vec3(0.91, 0.475, 0.976), teal = vec3(0.369, 0.918, 0.831);
  return mix(blue, t < 2.0 ? pink : teal, 1.0 - abs(fract(t / 2.0) * 2.0 - 1.0));
}
float gap(float t) { // between two dark stripes
  t = mod(t, 0.16);
  return smoothstep(0.07, 0.1, t) - smoothstep(0.12, 0.16, t);
}
void main() {
  vec2 at = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y), p = at - uSize * 0.5;
  float moved = uTime * 0.05 * uSize.x * ALONG.x / dot(vec2(2.0 * uSize.x, uSize.y), ALONG);
  vec3 c = abs(rainbow(along(p, 2.0)) * gap(along(p, 3.0)) - rainbow(along(p, 1.0)) * gap(along(p, 2.0) + moved));
  c = clamp(mix(vec3(dot(c, vec3(0.213, 0.715, 0.072))), c, 2.0), 0.0, 1.0) * 0.5;
  c *= 1.0 - smoothstep(0.4, 0.7, length(vec2(uSize.x - at.x, at.y) / uSize) / 1.4142);
  float bright = max(c.r, max(c.g, c.b)), other = clamp(0.5 + (c.g - c.r) * 3.0, 0.0, 1.0);
  c = mix(c, mix(uMain, uSecond, other) * bright * 1.7, uAlbum); // the same rays in the album's colours
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + fract(uTime)) * 43758.5453); // hides steps in the dark parts
  colour = vec4(c + (grain - 0.5) / 255.0, 1.0);
}`;

const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export default (place, { main, second } = {}) => {
  const canvas = place.appendChild(document.createElement("canvas")), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) return () => {}; // then the background is simply dark
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, WHOLE_SCREEN], [gl.FRAGMENT_SHADER, RAYS]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const size = gl.getUniformLocation(program, "uSize"), at = gl.getUniformLocation(program, "uTime");
  gl.uniform1f(gl.getUniformLocation(program, "uAlbum"), main ? 1 : 0);
  if (main) {
    gl.uniform3fv(gl.getUniformLocation(program, "uMain"), parts(main));
    gl.uniform3fv(gl.getUniformLocation(program, "uSecond"), parts(second));
  }
  let time = 0, last = 0, next = null;
  function draw() {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(size, canvas.width, canvas.height);
    gl.uniform1f(at, time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function step(now) {
    time += last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    draw();
    next = soon(step);
  }
  const fit = new ResizeObserver(() => {
    Object.assign(canvas, { width: place.clientWidth, height: place.clientHeight }); // soft light needs no finer dots
    draw();
  });
  fit.observe(place);
  if (!still) next = soon(step);
  return () => { never(next); fit.disconnect(); };
};
