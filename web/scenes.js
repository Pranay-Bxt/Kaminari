// The moving pictures of standby. Each one is a small program for the graphics chip that colours every dot.
// uA is the stand's colour and uB the strip's. The time is part of the picture: numbers made of light tubes.

const SCENE_START = `#version 300 es
precision highp float;
uniform vec2 uSize, uLit, uMove;
uniform float uTime, uFade, uTube;
uniform vec3 uA, uB;
uniform sampler2D uField; // how far every place is from the nearest tube: red for the stand's, green for the strip's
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
vec2 away(vec2 p) { return texture(uField, ((p - uMove) * uSize.y / uSize + 1.0) * 0.5).rg; }

vec3 tube(float d, vec3 colour, float lit, float air) {
  float strong = max(colour.r, max(colour.g, colour.b)), x = d / uTube;
  vec3 hue = colour / max(strong, 0.001);
  float glass = smoothstep(1.0, 0.8, x), hot = smoothstep(0.95, 0.15, x);
  vec3 c = mix(hue * 0.9, mix(hue, vec3(1.0), 0.8) * 2.1, hot) * glass;
  c += hue * (1.0 - glass) * (0.85 / (1.0 + x * x * 0.9) + 0.1 * exp(-d * 5.0)); // the glow right around it
  c += hue * air * (0.5 * exp(-d * 3.4) + 0.16 * exp(-d * 1.1)); // and its light on the air
  return c * strong * lit;
}
/** Both parts of the time. air is how much smoke or mist hangs at this place. */
vec3 tubes(vec2 p, float air) {
  vec2 d = away(p);
  return tube(d.r, uA, uLit.x, air) + tube(d.g, uB, uLit.y, air);
}
vec3 scene(vec2 p);

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - uSize) / uSize.y; // 0,0 is the middle and the height runs from -1 to 1
  vec3 c = scene(p);
  c = c / (1.0 + 0.42 * c); // no dot gets fully bright: kinder to the eyes and to the screen
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 110.0; // hides the steps in dark gradients
  dot_ = vec4(pow(max(c, 0.0), vec3(0.94)) * uFade, 1.0);
}
`;
const SCENES = {};

// Smoke in a dark room, lit only by the time.
SCENES.smoke = `
vec3 scene(vec2 p) {
  float t = uTime * 0.035;
  vec2 q = p * vec2(0.85, 1.15) + vec2(0.0, -t * 0.9);
  vec2 bend = vec2(clouds(q + vec2(t, 0.0)), clouds(q * 1.1 + vec2(4.3, 1.7 - t)));
  float f = clouds(q * 1.3 + 2.6 * bend + vec2(t * 0.5, 0.0));
  float smoke = smoothstep(0.28, 0.74, f) * (0.5 + bend.x);
  vec3 wall = mix(uA, uB, smoothstep(-1.1, 1.1, p.x)) * 0.02 * (0.4 + smoke);
  return wall + tubes(p, 0.03 + 0.95 * smoke * smoke + 0.12 * smoke);
}`;

// Neon Tokyo: the time on the far side of a wet window at night.
SCENES.rain = `
vec3 street(vec2 p) {
  vec3 c = mix(uA, uB, smoothstep(-0.9, 0.9, p.x + 0.5 * noise(p * 1.3))) * 0.05 * exp(-1.5 * abs(p.y + 0.55));
  for (int i = 0; i < 9; i++) { // far lights, completely out of focus
    float n = float(i), h = hash(vec2(n, 3.0)), k = hash(vec2(n, 8.0));
    vec2 at = vec2((n / 8.0 * 2.0 - 1.0) * 1.9 + 0.2 * h, -0.75 + 0.85 * k * k);
    vec2 d = (p - at) / vec2(0.16 + 0.2 * h, 0.16 + 0.3 * k);
    vec3 tint = h < 0.4 ? uA : h < 0.8 ? uB : vec3(1.0, 0.55, 0.25);
    c += tint * exp(-dot(d, d)) * (0.15 + 0.03 * sin(uTime * (0.2 + k) + n * 2.0));
  }
  return c;
}
/** Where a drop bends the view to. The third part is its bright edge. */
vec3 drops(vec2 p) {
  vec3 b = vec3(0.0);
  for (int i = 0; i < 2; i++) { // small ones that sit and dry
    float n = float(i), size = 9.0 + n * 9.0;
    vec2 g = p * size + n * 5.3, id = floor(g);
    float h = hash(id + n * 17.0), life = fract(uTime * 0.02 + h * 9.0);
    vec2 d = g - id - 0.5 - (vec2(hash(id + 2.3), hash(id + 4.9)) - 0.5) * 0.6;
    float r = (0.06 + 0.13 * hash(id + 8.1)) * step(0.55, h) * smoothstep(0.0, 0.06, life) * smoothstep(1.0, 0.5, life);
    if (r > 0.01) { float m = smoothstep(r, r * 0.7, length(d)); b += vec3(-d / r * m * 0.16, m * smoothstep(0.45, 0.0, length(d / r - vec2(-0.3, 0.45)))); }
  }
  for (int i = 0; i < 3; i++) { // heavy ones that run down in jerks and leave a wet line
    float n = float(i), wide = 0.34 + n * 0.11, lane = floor(p.x / wide + n * 0.37);
    float k = hash(vec2(lane, n + 1.0)), run = uTime * (0.02 + 0.035 * k) + k * 9.0, go = fract(run), seed = hash(vec2(lane, floor(run) + n * 17.0));
    float y = 1.2 - 2.5 * (go + 0.022 * sin(go * 34.0) + 0.012 * sin(go * 71.0));
    float x = (lane - n * 0.37 + 0.2 + 0.6 * seed) * wide + 0.016 * sin(p.y * 6.0 + seed * 20.0) + 0.006 * sin(p.y * 23.0 + seed * 9.0);
    vec2 e = p - vec2(x, y);
    float size = 0.017 + 0.014 * seed;
    vec2 s = e / (size * vec2(1.0, e.y > 0.0 ? 1.7 : 1.0));
    float body = smoothstep(1.0, 0.7, length(s)), line = smoothstep(0.75, 0.1, abs(e.x) / size) * step(0.0, e.y) * exp(-e.y * 1.5) * (1.0 - body);
    b += vec3(-s * body * 0.2, body * smoothstep(0.5, 0.0, length(s - vec2(-0.3, 0.4))));
    b.x -= e.x / size * line * 0.045;
  }
  return b;
}
vec3 scene(vec2 p) {
  vec3 b = drops(p);
  float mist = 0.55 + 0.5 * clouds(p * 2.0 + uTime * 0.01);
  float wet = min(length(b.xy) * 9.0, 1.0);
  vec3 c = street(p + b.xy) + tubes(p + b.xy, mist * 0.75);
  return c * (1.0 + 0.35 * wet) + b.z * 0.3 * mix(uA, vec3(1.0), 0.5);
}`;

// Ocean Eyes: the time hanging in deep water.
SCENES.ocean = `
vec3 scene(vec2 p) {
  float t = uTime * 0.1, high = smoothstep(-1.3, 1.15, p.y);
  vec3 sea = mix(uA, uB, 0.5), pale = mix(sea, vec3(0.7, 0.95, 1.0), 0.5);
  vec3 c = sea * mix(0.01, 0.2, high * high);
  vec2 from = p - vec2(-0.45, 2.3); // light falling in from above
  float turn = atan(from.x, -from.y);
  float beams = smoothstep(0.15, 0.9, noise(vec2(turn * 9.0, t * 0.5))) * noise(vec2(turn * 21.0 + 4.0, t * 0.8 + 9.0));
  c += pale * beams * 0.5 * high * high;
  vec2 q = vec2(p.x, (p.y - 1.6) * 2.3) * 1.5; // the net of light under moving waves
  q += 0.6 * vec2(noise(q * 1.1 + t), noise(q * 1.1 - t + 7.0));
  float a = 1.0 - abs(2.0 * noise(q * 1.8 + vec2(t, t * 0.6)) - 1.0), b = 1.0 - abs(2.0 * noise(q * 2.3 - vec2(t * 0.7, t) + 5.0) - 1.0);
  c += pale * pow(a * b, 6.0) * 1.1 * smoothstep(0.25, 1.0, p.y);
  for (int i = 0; i < 2; i++) { // specks floating up
    float n = float(i);
    vec2 g = p * (2.6 + n * 2.4) + vec2(0.3 * sin(uTime * 0.05 + n * 2.0), -uTime * (0.03 + 0.02 * n)), id = floor(g);
    float h = hash(id + n * 13.0), far = length(g - id - 0.5 - (vec2(h, hash(id + 6.0)) - 0.5) * 0.9);
    c += pale * exp(-far * far * (900.0 - 500.0 * h)) * step(0.62, h) * (0.3 + 0.25 * sin(uTime * 0.4 + h * 30.0));
  }
  vec2 sway = 0.005 * vec2(sin(p.y * 7.0 + uTime * 0.7), cos(p.x * 6.0 + uTime * 0.6));
  return c + tubes(p + sway, 0.35 + 0.7 * clouds(p * 1.6 + t * 0.6));
}`;

// Northern Lights: curtains of light over a lake. Both lamps show an effect here, so it has colours of its own.
SCENES.aurora = `
vec3 sky(vec2 p) {
  float t = uTime * 0.04;
  vec3 c = mix(vec3(0.006, 0.02, 0.035), vec3(0.002, 0.003, 0.012), smoothstep(-0.6, 0.9, p.y));
  for (int i = 0; i < 3; i++) {
    float n = float(i), x = p.x * (0.7 + 0.15 * n) + n * 3.7;
    float foot = -0.3 + 0.27 * n + 0.8 * (clouds(vec2(x * 0.75 + t * (0.7 + 0.2 * n), t * 0.5 + n * 9.0)) - 0.47), up = p.y - foot;
    float folds = 0.35 + 0.65 * noise(vec2(x * 13.0 + 6.0 * noise(vec2(x * 1.5, t * 2.0)), t * 3.0 + n));
    float come = smoothstep(0.25, 0.8, noise(vec2(x * 0.9 - t * 1.4, n * 5.0 + t)));
    float glow = smoothstep(-0.06, 0.09, up) * exp(-max(up, 0.0) * (2.0 + 0.5 * n)) * folds * come;
    vec3 tint = mix(mix(vec3(0.1, 0.95, 0.5), vec3(0.06, 0.65, 0.9), n * 0.45), vec3(0.6, 0.2, 1.0), smoothstep(0.08, 0.75, up));
    c += tint * glow * (0.55 - 0.12 * n);
  }
  return c;
}
vec3 scene(vec2 p) {
  float shore = uSize.x < uSize.y ? -0.8 : -0.62, hills = shore + 0.02 + 0.3 * pow(clouds(vec2(p.x * 1.2, 4.0)), 2.0) + 0.02 * noise(vec2(p.x * 13.0, 1.0));
  if (p.y < shore) { // the lake holds the sky and the time upside down
    float deep = shore - p.y;
    vec2 m = vec2(p.x + (0.012 + 0.07 * deep) * (noise(vec2(p.x * 2.5 + uTime * 0.1, p.y * 26.0 + uTime * 0.45)) - 0.5), shore + deep * 1.25);
    return (sky(m) * 0.55 + tubes(m, 0.25) * 0.28) * exp(-deep * 1.2);
  }
  vec2 g = p * 24.0, id = floor(g);
  float h = hash(id), far = length(g - id - 0.3 - 0.4 * vec2(hash(id + 2.0), hash(id + 5.0)));
  vec3 c = sky(p) + step(0.9, h) * exp(-far * far * 220.0) * (0.3 + 0.25 * sin(uTime * (0.3 + h) + h * 90.0));
  c = mix(c, vec3(0.001, 0.003, 0.006), smoothstep(0.01, -0.003, p.y - hills));
  return c + tubes(p, 0.3);
}`;
