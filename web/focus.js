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

/** Gives back a switch: rush(true) races off, rush(false) slows down, rush(false, true) is over at once. */
export default (place, canvas) => {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
  if (!gl) return () => {};
  const program = gl.createProgram();
  for (const [type, text] of [[gl.VERTEX_SHADER, WHOLE_SCREEN], [gl.FRAGMENT_SHADER, RUSH]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const at = Object.fromEntries(["uNow", "uBefore", "uSize", "uPower", "uWay", "uFresh"].map((name) => [name, gl.getUniformLocation(program, name)]));
  const pictures = [0, 1].map((unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [what, value] of [["MIN_FILTER", gl.LINEAR], ["MAG_FILTER", gl.LINEAR], ["WRAP_S", gl.CLAMP_TO_EDGE], ["WRAP_T", gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${what}`], value);
    return unit;
  });
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  let on = false, power = 0, kick = 0, way = 0, last = 0, live = 0, fresh = 1, source = null;
  function frame() {
    const now = performance.now(), dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    power += ((on ? 1 : 0) - power) * (1 - Math.exp(-dt / (on ? 0.35 : 0.6)));
    kick *= Math.exp(-dt / 1.3);
    way += dt * power * (0.32 + 1.5 * kick);
    if (!on && power < 0.01) return rest();
    // While one background fades into the next, the old one stays in the blur. Then the new one melts in.
    if (place.children.length === 1) {
      const picture = place.firstElementChild.querySelector("canvas");
      if (picture !== source) {
        if (source) [live, fresh] = [1 - live, 0];
        source = picture;
      }
      gl.activeTexture(gl.TEXTURE0 + live);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    }
    if (!source) return;
    fresh = Math.min(1, fresh + dt / 0.8);
    const w = Math.round(place.clientWidth * 0.6), h = Math.round(place.clientHeight * 0.6); // a blur needs no finer dots
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);
    gl.uniform1i(at.uNow, pictures[live]);
    gl.uniform1i(at.uBefore, pictures[1 - live]);
    gl.uniform2f(at.uSize, w, h);
    gl.uniform1f(at.uPower, power * (0.75 + 0.9 * kick));
    gl.uniform1f(at.uWay, way);
    gl.uniform1f(at.uFresh, fresh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.hidden = false;
  }
  function rest() {
    watchers.delete(frame);
    canvas.hidden = true;
    [power, kick, last, source, fresh] = [0, 0, 0, null, 1];
  }
  return (now, atOnce) => {
    if (now && !on) {
      kick = 1;
      watchers.add(frame);
    }
    on = now;
    if (atOnce) rest();
  };
};
