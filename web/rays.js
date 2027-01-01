// The moving background of standby: slow rays of light from the top right corner.
// Drawn after Animated Rays from Vengeance UI (MIT licence, see vengeance-ui.LICENSE.md). The original is made of CSS
// gradients that the browser would repaint all day. This draws the same gradients on the graphics chip instead.

import { never, soon } from "/calm.js";

const WHOLE_SCREEN = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
const RAYS = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTime;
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
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)) + fract(uTime)) * 43758.5453); // hides steps in the dark parts
  colour = vec4(c + (grain - 0.5) / 255.0, 1.0);
}`;
