/*
  The background: "Scanner" by React Bits (https://reactbits.dev/c/backgrounds/scanner), adapted to run without React.
  Copyright (c) 2026 David Haz. MIT + Commons Clause, see scanner.LICENSE.md: it comes with this app,
  and may not be sold or passed on by itself.
*/
const MAX_PINGS = 6;
const SCAN_LOOK = {
  uSweepWidth: 1.6, uTrail: 0.5, uScale: 1.5, uFrequency: 2, uRipple: 0.22, uDensity: 11, uGlow: 0.6, uDirection: 0, uSpread: 0.7,
  uBrightness: 1, uVignette: 0.3, uScanline: 0.5, uGrain: 0.04, uMouseRadius: 0.5, uMouseStrength: 0.7, uAttract: 0,
};
const SCAN_COLOURS = { dark: ["#5227ff", "#ff9ffc", "#ffffff"], light: ["#5227ff", "#d64bd0", "#3a14d8"] }; // white lines would vanish on light paper
const SCAN_VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
const SCAN_FRAGMENT = `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uWave, uSweep, uSweepWidth, uTrail, uScale, uFrequency, uRipple, uDensity, uLineWidth, uGlow, uDirection, uSpread;
uniform float uBrightness, uVignette, uOpacity, uScanline, uRatio, uGrain, uTime, uPresence, uMouseRadius, uMouseStrength, uAttract, uIntro, uLightMode;
uniform vec2 uMouse;
uniform vec3 uPings[${MAX_PINGS}];
uniform vec3 uColor1, uColor2, uColor3;

out vec4 fragColor;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float signal(vec2 p, float t) {
  float w = sin(p.x * 1.3 + t * 0.7);
  w += sin(p.y * 1.7 - t * 0.52) * 0.8;
  w += sin((p.x + p.y) * 0.9 + t * 0.91) * 0.6;
  w += sin((p.x - p.y) * 1.53 - t * 0.63) * 0.42;
  return w * 0.35;
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

vec2 axes(vec2 p) {
  if (uDirection < 0.5) return vec2(p.y, p.x);
  if (uDirection < 1.5) return vec2(p.x, -p.y);
  return vec2((p.x + p.y) * 0.70710678, (p.x - p.y) * 0.70710678);
}

float coverage(float lc, float width) {
  float fw = max(fwidth(lc), 1e-5);
  float dist = abs(fract(lc + 0.5) - 0.5) / fw;
  float crowd = smoothstep(0.2, 0.55, fw);
  float cover = clamp(width * 0.5 + 0.5 - dist, 0.0, 1.0) * min(width, 1.0);
  return mix(cover, min(width * fw, 1.0), crowd);
}

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - uResolution) / uResolution.y;
  vec2 p = uv / max(uScale, 0.001);
  vec2 ax = axes(p);

  float sig = signal(p * uFrequency, uWave);
  float coord = ax.x + sig * uRipple;

  vec2 mp = uMouse / max(uScale, 0.001);
  vec2 md = p - mp;
  float radius = max(uMouseRadius / max(uScale, 0.001), 0.01);
  float lens = exp(-dot(md, md) / (radius * radius)) * uPresence;
  float mouseAxis = axes(mp).x + signal(mp * uFrequency, uWave) * uRipple;
  coord -= (coord - mouseAxis) * lens * uMouseStrength * mix(0.55, -0.9, uAttract);

  float pingLight = 0.0;
  for (int i = 0; i < ${MAX_PINGS}; i++) {
    vec3 ping = uPings[i];
    if (ping.z < 0.0) continue;
    float d = length(uv - ping.xy);
    float age = ping.z;
    float r = age * 1.1;
    float w = 0.12 + age * 0.1;
    float band = exp(-((d - r) * (d - r)) / (w * w));
    float fade = exp(-age * 0.9) * smoothstep(0.0, 0.12, age);
    coord += band * fade * 0.018 / max(uScale, 0.001);
    pingLight += band * fade;
  }

  float u = fract(uSweep - coord / max(uSweepWidth, 0.05));
  float tail = mix(11.0, 1.8, clamp(uTrail, 0.0, 1.0));
  float lead = smoothstep(0.84, 1.0, u);
  lead *= lead;
  float sweep = max(exp(-u * tail), lead);
  float head = max(exp(-u * 26.0), lead * lead * lead);

  float introFront = mix(-1.6, 1.6, smoother(uIntro)) / max(uScale, 0.001);
  float reveal = 1.0 - smoothstep(introFront - 0.05, introFront + 0.3, coord);
  float introHead = exp(-abs(coord - introFront) * 14.0) * (1.0 - uIntro) * step(0.0001, 1.0 - uIntro);
  reveal = mix(reveal, 1.0, step(0.9999, uIntro));

  float lit = clamp(sweep * 0.86 + lens * uMouseStrength * 0.7 + pingLight * 0.9 + introHead, 0.0, 1.6);
  float hot = clamp(head + introHead + pingLight * 0.35, 0.0, 1.0);

  float lc = coord * uDensity;
  float width = uLineWidth * (1.0 + lit * 1.4 + hot * 0.9);
  float thread = 0.62 + 0.38 * hash(vec2(floor(lc + 0.5), 3.7));
  float split = uSpread * (0.5 + lit * 1.3) * max(fwidth(lc), 1e-5);
  float cg = coverage(lc, width);
  float cr = coverage(lc + split, width);
  float cb = coverage(lc - split, width);

  float fw = max(fwidth(lc), 1e-5);
  float dist = abs(fract(lc + 0.5) - 0.5) / fw;
  float crowd = smoothstep(0.2, 0.55, fw);
  float halo = exp(-dist / (3.0 + uGlow * 9.0)) * (1.0 - crowd) * uGlow * lit * 1.15;

  float base = 0.11 * reveal;
  float level = (base + lit * (1.0 - base)) * thread * uBrightness;

  vec3 tone = mix(uColor1, uColor2, smoothstep(0.05, 0.75, lit));
  tone = mix(tone, uColor3, hot);
  vec3 haloTone = mix(uColor1, uColor2, 0.65);

  float vx = smoother((1.0 - abs(uv.x / (uResolution.x / uResolution.y))) / 0.6);
  float vy = smoother((1.0 - abs(uv.y)) / 0.6);
  float vignette = mix(1.0, vx * vy, uVignette);

  vec3 cover3 = vec3(cr, cg, cb);
  float alphaLine = max(max(cr, cg), cb) * level;
  vec3 colLine = tone * cover3 * level;

  float grain = (hash(gl_FragCoord.xy + fract(uTime) * 91.7) - 0.5) * uGrain;
  float scan = 1.0 - uScanline * 0.55 * (0.5 + 0.5 * cos(gl_FragCoord.y * 6.2831853 / (3.0 * uRatio)));

  if (uLightMode > 0.5) {
    float ink = clamp(alphaLine * vignette * scan, 0.0, 1.0);
    float wash = clamp(halo * 0.28 * vignette, 0.0, 1.0);
    float alpha = clamp(ink + wash * (1.0 - ink) + grain * 0.5 * ink, 0.0, 1.0) * uOpacity;
    vec3 col = (tone * ink + haloTone * wash * (1.0 - ink)) / max(ink + wash * (1.0 - ink), 1e-4);
    fragColor = vec4(col * alpha, alpha);
    return;
  }

  vec3 col = (colLine + haloTone * halo) * vignette * scan;
  float alpha = clamp(max(alphaLine, halo) * vignette * scan + grain * max(alphaLine, 0.04), 0.0, 1.0);
  col = clamp(col + grain * 0.6 * alpha, 0.0, 1.0);
  col = min(col, vec3(alpha));
  fragColor = vec4(col * uOpacity, alpha * uOpacity);
}`;

(function scanner() {
  const canvas = $("#scanner");
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return; // the plain paper colour stays
  const pings = new Float32Array(MAX_PINGS * 3).map((_, i) => (i % 3 === 2 ? -1 : 0));
  const pointer = [0, 0], mouse = [0, 0];
  let at, ratio = 1, inside = false, met = false, presence = 0, nextPing = 0, wave = 0, sweep = -0.39, clock = 0, intro = still.matches ? 1 : 0, raf = 0, last = 0;

  function build() {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, SCAN_VERTEX], [gl.FRAGMENT_SHADER, SCAN_FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    at = null;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindVertexArray(gl.createVertexArray());
    at = (name) => gl.getUniformLocation(program, name);
    for (const [name, value] of Object.entries(SCAN_LOOK)) gl.uniform1f(at(name), value);
    const live = Object.fromEntries(["uWave", "uSweep", "uTime", "uPresence", "uIntro", "uMouse", "uPings"].map((n) => [n, at(n)]));
    at.live = live;
  }
  function size() {
    if (!at) return;
    ratio = Math.min(devicePixelRatio || 1, 1.5); // shortcut: capped at 1.5x to spare the battery, raise it if the lines look soft
    canvas.width = Math.max(1, Math.round(innerWidth * ratio));
    canvas.height = Math.max(1, Math.round(innerHeight * ratio));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at("uResolution"), canvas.width, canvas.height);
    gl.uniform1f(at("uRatio"), ratio);
    gl.uniform1f(at("uLineWidth"), 1.2 * ratio);
    paper();
  }
  function paper() {
    if (!at) return;
    const theme = document.documentElement.dataset.theme;
    gl.uniform1f(at("uLightMode"), theme === "light" ? 1 : 0);
    gl.uniform1f(at("uOpacity"), theme === "light" ? 0.6 : 0.9); // below 1 so text on the bare background stays readable
    SCAN_COLOURS[theme].forEach((hex, i) => gl.uniform3fv(at(`uColor${i + 1}`), [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16) / 255)));
    draw();
    wake();
  }
  function draw() {
    const u = at.live;
    gl.uniform1f(u.uWave, wave);
    gl.uniform1f(u.uSweep, sweep);
    gl.uniform1f(u.uTime, clock);
    gl.uniform1f(u.uPresence, presence);
    gl.uniform1f(u.uIntro, intro);
    gl.uniform2fv(u.uMouse, mouse);
    gl.uniform3fv(u.uPings, pings);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function step(now) {
    raf = 0;
    if (!at || document.hidden || still.matches || document.documentElement.dataset.standby !== undefined) return;
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    clock += dt;
    wave += dt * 0.5;
    sweep += dt * 0.25;
    intro = Math.min(1, intro + dt / 2);
    const follow = 1 - Math.exp(-dt / 0.09);
    mouse.forEach((m, i) => { mouse[i] += (pointer[i] - m) * follow; });
    presence += ((inside ? 1 : 0) - presence) * (1 - Math.exp(-dt / 0.3));
    for (let i = 2; i < pings.length; i += 3) if (pings[i] >= 0 && (pings[i] += dt) > 4) pings[i] = -1;
    draw();
    raf = requestAnimationFrame(step);
  }
  function wake() {
    if (raf || still.matches) return;
    last = 0;
    raf = requestAnimationFrame(step);
  }
  const place = (e) => [(e.clientX * 2 - innerWidth) / innerHeight, (innerHeight - e.clientY * 2) / innerHeight];

  addEventListener("pointermove", (e) => {
    pointer.splice(0, 2, ...place(e));
    if (!inside && !met) mouse.splice(0, 2, ...pointer);
    inside = met = true;
  }, { passive: true });
  addEventListener("pointerdown", (e) => {
    if (still.matches) return;
    pings.set([...place(e), 0], nextPing * 3);
    nextPing = (nextPing + 1) % MAX_PINGS;
  }, { passive: true });
  const leave = () => { inside = met = false; };
  for (const t of ["pointerup", "pointercancel"]) addEventListener(t, (e) => { if (e.pointerType !== "mouse") leave(); });
  document.documentElement.addEventListener("pointerleave", leave);
  document.addEventListener("visibilitychange", wake);
  still.addEventListener("change", () => { intro = 1; paper(); });
  addEventListener("resize", size);
  new MutationObserver(paper).observe(document.documentElement, { attributeFilter: ["data-theme", "data-standby"] });
  // iPhones drop the drawing while the app sleeps in the background.
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); at = null; });
  canvas.addEventListener("webglcontextrestored", () => { build(); size(); });
  build();
  size();
})();
