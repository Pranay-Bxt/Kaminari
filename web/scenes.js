// The moving pictures of background mode. Each one is a small program for the graphics chip that colours every dot.
// uA is the stand's colour and uB the strip's, so a picture always matches the lights.

const SCENE_START = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uTime, uFade;
uniform vec3 uA, uB;
out vec4 dot_;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float clouds(vec2 p) {
  float sum = 0.0, size = 0.5;
  for (int i = 0; i < 4; i++) { sum += noise(p) * size; p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; size *= 0.5; }
  return sum;
}
vec3 scene(vec2 p);

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - uSize) / uSize.y; // 0,0 is the middle and the height runs from -1 to 1
  vec3 c = scene(p);
  c = c / (1.0 + 0.45 * c); // no dot gets fully bright: kinder to the eyes and to the screen
  c *= 1.0 - 0.28 * dot(p, p) / (1.0 + dot(p, p));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 160.0; // hides the steps in dark gradients
  dot_ = vec4(max(c, 0.0) * uFade, 1.0);
}
`;
const SCENES = {};
