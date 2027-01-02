// The rush of a race: while the timer runs, the edges of the screen fly past and the middle stays sharp.
// It takes the background as it is being drawn, drags it outwards (radial) and sideways (linear), and adds streaks of light.

import { watchers } from "/calm.js";

const WHOLE_SCREEN = `#version 300 es
uniform sampler2D uNow;
flat out vec3 tint;
void main() {
  gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
  vec3 all = vec3(0.0); // the streaks get the background's own colour: its bright and colourful places count most
  for (int i = 0; i < 144; i++) {
    vec3 c = textureLod(uNow, (vec2(i % 16, i / 16) + 0.5) / vec2(16.0, 9.0), 0.0).rgb;
    float top = max(c.r, max(c.g, c.b));
    all += c * (top - min(c.r, min(c.g, c.b)) + 0.05 * top);
  }
  tint = mix(all / max(max(all.r, max(all.g, all.b)), 1e-4), vec3(1.0), 0.3);
}`;
const RUSH = `#version 300 es
precision highp float;
uniform sampler2D uNow, uBefore;
uniform vec2 uSize;
uniform float uPower, uWay, uFresh;
flat in vec3 tint;
out vec4 colour;
float chance(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 behind(vec2 at) {
  at = clamp(at, 0.003, 0.997);
  return mix(texture(uBefore, at).rgb, texture(uNow, at).rgb, uFresh);
}
/** Light that comes out of the middle and gets longer towards the edge. */
float streaks(vec2 p, float many, float speed) {
  float turn = (atan(p.y, p.x) / 6.2831853 + 0.5) * many, lane = floor(turn), luck = chance(vec2(lane, many));
  float along = fract(0.55 / (length(p) + 0.08) + uWay * speed * (0.6 + luck) + luck * 7.0);
  float thin = 1.0 - smoothstep(0.0, 0.5, abs(fract(turn) - 0.5));
  return step(0.62, luck) * thin * smoothstep(0.0, 0.08, along) * (1.0 - smoothstep(0.08, 0.5, along));
}
void main() {
  vec2 uv = gl_FragCoord.xy / uSize, p = uv - 0.5;
  float far = length(p * 2.0), edge = smoothstep(0.42, 1.15, far), power = min(uPower, 1.0);
  vec2 drag = p * 0.62 * edge * uPower + vec2(sign(p.x) * 0.16 * uPower * smoothstep(0.55, 1.0, abs(p.x) * 2.0), 0.0);
  float shake = chance(gl_FragCoord.xy), all = 0.0;
  vec3 light = vec3(0.0);
  for (int i = 0; i < 22; i++) {
    float t = (float(i) + shake) / 22.0, much = 1.0 - t * 0.6;
    light += behind(uv - drag * t) * much;
    all += much;
  }
  light /= all;
  vec2 round = p * vec2(uSize.x / uSize.y, 1.0);
  float fast = streaks(round, 190.0, 1.0) * 0.5 + streaks(round, 83.0, 1.5) * 0.35;
  light = light * (1.0 + 0.5 * edge * uPower) + tint * fast * edge * edge * uPower;
  float cover = edge * power;
  colour = vec4(light * cover, cover + (1.0 - cover) * 0.3 * power); // the middle only gets a little darker, for the numbers
}`;
