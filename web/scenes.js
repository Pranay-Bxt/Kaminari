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

// Neon Tokyo: blurred city lights through a window in the rain.
SCENES.rain = `
vec3 city(vec2 p) {
  float wet = step(p.y, -0.34);
  if (wet > 0.5) { p.y = -0.68 - p.y; p.x += 0.03 * (noise(vec2(p.x * 3.0, p.y * 22.0 + uTime * 0.5)) - 0.5); p.y *= 0.62; }
  vec3 c = mix(uA, uB, smoothstep(-1.2, 1.2, p.x + 0.4 * noise(p * 2.0))) * 0.26 * exp(-2.6 * abs(p.y + 0.2));
  // Tall signs, out of focus
  for (int i = -1; i <= 1; i++) {
    float lane = floor(p.x * 2.6) + float(i), k = hash(vec2(lane, 41.0));
    float side = abs(p.x - (lane + 0.2 + 0.6 * k) / 2.6), top = 0.1 + 0.65 * hash(vec2(lane, 43.0));
    c += mix(uB, uA, step(0.5, k)) * exp(-side * side * 900.0 * (0.4 + k)) * smoothstep(top + 0.12, top - 0.12, p.y) * step(0.35, k) * (0.34 + 0.06 * sin(uTime * (0.4 + k) + k * 50.0));
  }
  for (int i = 0; i < 3; i++) {
    float n = float(i), size = 2.0 + n * 1.5;
    vec2 q = p * size + vec2(uTime * 0.012 * (n + 1.0), n * 7.3), cell = floor(q);
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
      vec2 id = cell + vec2(x, y);
      float h = hash(id + n * 31.0);
      if (h < 0.3) continue;
      vec2 at = id + 0.5 + (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.8;
      float r = 0.17 + 0.22 * hash(id + 1.7), d = length(q - at);
      float disc = smoothstep(r, r * 0.84, d) * (0.5 + 0.5 * smoothstep(0.0, r, d));
      float high = (at.y - n * 7.3) / size;
      vec3 c1 = mix(uA, uB, step(0.5, hash(id + 9.0)));
      c1 = mix(c1, vec3(1.0, 0.72, 0.42), step(0.86, hash(id + 5.0)) * 0.7);
      c += c1 * disc * exp(-high * high * 6.5) * (0.72 + 0.28 * sin(uTime * (0.15 + 0.3 * h) + h * 40.0)) * 0.62;
    }
  }
  return c * (1.0 - 0.35 * wet);
}
vec3 scene(vec2 p) {
  vec2 bend = vec2(0.0);
  float shine = 0.0;
  // Drops that sit on the glass and slowly dry
  vec2 g = p * 6.0, id = floor(g);
  float h = hash(id), life = fract(uTime * 0.025 + h * 7.0);
  vec2 d = g - id - 0.5 - (vec2(hash(id + 2.3), hash(id + 4.9)) - 0.5) * 0.55;
  float r = (0.05 + 0.17 * pow(hash(id + 8.1), 2.0)) * step(0.3, h) * smoothstep(0.0, 0.08, life) * smoothstep(1.0, 0.6, life);
  float m = smoothstep(r, r * 0.55, length(d)) * step(0.01, r);
  bend -= d / max(r, 0.01) * m * 0.42;
  shine += m * smoothstep(0.35, 0.0, length(d / max(r, 0.01) - vec2(-0.35, 0.4)));
  // Drops that run down and leave a wet line
  for (int i = 0; i < 2; i++) {
    float n = float(i), wide = 0.3 + n * 0.13, lane = floor(p.x / wide + n * 0.5);
    float k = hash(vec2(lane, n + 1.0)), run = uTime * (0.045 + 0.05 * k) + k * 9.0, go = fract(run);
    float seed = hash(vec2(lane, floor(run) + n * 17.0));
    float x = (lane - n * 0.5 + 0.25 + 0.5 * seed) * wide + 0.012 * sin(p.y * 7.0 + seed * 20.0);
    vec2 e = p - vec2(x, 1.25 - 2.6 * (go + 0.035 * sin(go * 26.0)));
    float size = 0.034 + 0.02 * seed, body = smoothstep(size, size * 0.5, length(e * vec2(1.0, 0.8)));
    float line = smoothstep(size * 0.6, 0.0, abs(e.x)) * step(0.0, e.y) * exp(-e.y * 2.4);
    bend -= e / size * body * 0.42 + vec2(e.x / size, 0.0) * line * 0.22;
    shine += body * smoothstep(0.4, 0.0, length(e / size - vec2(-0.3, 0.4)));
  }
  return city(p + bend) * (1.0 + 0.9 * min(length(bend) * 4.0, 1.0)) + shine * 0.34 * mix(uA, vec3(1.0), 0.6);
}`;

// Ocean Eyes: looking up through deep water.
SCENES.ocean = `
vec3 scene(vec2 p) {
  float t = uTime * 0.11, high = smoothstep(-1.3, 1.15, p.y);
  vec3 sea = mix(uA, uB, 0.5), pale = mix(sea, vec3(0.75, 0.95, 1.0), 0.45);
  vec3 c = sea * mix(0.025, 0.36, high * high);
  // Light falling in from above
  vec2 from = p - vec2(-0.45, 2.3);
  float turn = atan(from.x, -from.y);
  float beams = noise(vec2(turn * 10.0, t * 0.5)) * noise(vec2(turn * 23.0 + 4.0, t * 0.8 + 9.0));
  c += pale * beams * 0.85 * high;
  // The net of light under moving waves
  vec2 q = vec2(p.x, (p.y - 1.5) * 1.9) * 1.7;
  q += 0.55 * vec2(noise(q * 1.1 + t), noise(q * 1.1 - t + 7.0));
  float a = 1.0 - abs(2.0 * noise(q * 1.8 + vec2(t, t * 0.6)) - 1.0), b = 1.0 - abs(2.0 * noise(q * 2.3 - vec2(t * 0.7, t) + 5.0) - 1.0);
  c += pale * pow(a * b, 5.0) * 1.25 * smoothstep(-0.25, 1.0, p.y);
  // Specks floating up
  for (int i = 0; i < 2; i++) {
    float n = float(i);
    vec2 g = p * (3.5 + n * 3.0) + vec2(0.25 * sin(uTime * 0.07 + n), -uTime * (0.05 + 0.03 * n)), id = floor(g);
    float h = hash(id + n * 13.0);
    vec2 at = 0.5 + (vec2(h, hash(id + 6.0)) - 0.5) * 0.7;
    c += pale * smoothstep(0.05 + 0.05 * h, 0.0, length(g - id - at)) * step(0.5, h) * (0.35 + 0.3 * sin(uTime * 0.4 + h * 30.0));
  }
  return c;
}`;

// Northern Lights: curtains of light over dark hills. Both lamps show an effect here, so it has colours of its own.
SCENES.aurora = `
vec3 scene(vec2 p) {
  float t = uTime * 0.045;
  vec3 c = mix(vec3(0.012, 0.03, 0.055), vec3(0.004, 0.006, 0.02), smoothstep(-0.8, 0.9, p.y));
  vec2 g = p * 26.0, id = floor(g);
  float h = hash(id);
  c += step(0.9, h) * smoothstep(0.09, 0.0, length(g - id - 0.3 - 0.4 * hash(id + 2.0))) * (0.5 + 0.4 * sin(uTime * (0.3 + h) + h * 90.0));
  for (int i = 0; i < 3; i++) {
    float n = float(i), x = p.x * (0.8 + 0.15 * n) + n * 3.7;
    float foot = -0.34 + 0.24 * n + 0.75 * (clouds(vec2(x * 0.8 + t * (0.7 + 0.2 * n), t * 0.5 + n * 9.0)) - 0.47);
    float up = p.y - foot;
    float folds = 0.45 + 0.55 * noise(vec2(x * 11.0 + 5.0 * noise(vec2(x * 1.5, t * 2.0)), t * 3.0 + n));
    float come = smoothstep(0.25, 0.75, noise(vec2(x * 0.9 - t * 1.4, n * 5.0 + t)));
    float glow = smoothstep(-0.05, 0.07, up) * exp(-max(up, 0.0) * (2.1 + 0.5 * n)) * folds * come;
    vec3 tint = mix(mix(vec3(0.12, 1.0, 0.5), vec3(0.08, 0.75, 0.95), n * 0.45), vec3(0.62, 0.22, 1.0), smoothstep(0.08, 0.75, up));
    c += tint * glow * (1.05 - 0.22 * n);
  }
  float hills = -0.66 + 0.34 * clouds(vec2(p.x * 1.3, 4.0)) + 0.03 * noise(vec2(p.x * 11.0, 1.0));
  return mix(c, vec3(0.003, 0.007, 0.012), smoothstep(0.012, -0.004, p.y - hills));
}`;
