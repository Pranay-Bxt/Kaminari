// The few things Micro Slats needs from the ogl library, with the same names: full-screen passes and targets to draw them into.

const SET = { 0x1404: "1i", 0x1406: "1f", 0x8b50: "2fv", 0x8b51: "3fv", 0x8b52: "4fv", 0x8b5e: "sampler" };

export class Renderer {
  constructor() {
    this.gl = document.createElement("canvas").getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    this.isWebgl2 = !!this.gl;
    this.dpr = 1;
  }
  setSize(width, height) {
    Object.assign(this.gl.canvas, { width: Math.round(width * this.dpr), height: Math.round(height * this.dpr) });
  }
  render({ scene: { program }, target, clear = true }) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target?.buffer ?? null);
    gl.viewport(0, 0, target?.width ?? gl.canvas.width, target?.height ?? gl.canvas.height);
    if (clear) gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(program.program);
    let unit = 0;
    for (const { name, type, at } of program.active) {
      const { value } = program.uniforms[name];
      if (SET[type] !== "sampler") { gl[`uniform${SET[type]}`](at, value); continue; }
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, value.texture);
      gl.uniform1i(at, unit++);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
export class Triangle {
  constructor(gl) { // one triangle larger than the screen, for every pass
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
}
export class Program {
  constructor(gl, { vertex, fragment, uniforms }) {
    const program = (this.program = gl.createProgram());
    for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, "position");
    gl.linkProgram(program);
    this.uniforms = uniforms;
    this.active = Array.from({ length: gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0 }, (_, i) => {
      const { name, type } = gl.getActiveUniform(program, i);
      return { name, type, at: gl.getUniformLocation(program, name) };
    });
  }
}
export class Mesh {
  constructor(gl, { program }) { this.program = program; }
}
function textureOf(gl, { width = 1, height = 1, type = gl.UNSIGNED_BYTE, format = gl.RGBA, internalFormat = format, minFilter = gl.LINEAR, magFilter = gl.LINEAR } = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, format, type, null);
  for (const [what, value] of [["MIN_FILTER", minFilter], ["MAG_FILTER", magFilter], ["WRAP_S", gl.CLAMP_TO_EDGE], ["WRAP_T", gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, gl[`TEXTURE_${what}`], value);
  return texture;
}
export class Texture {
  constructor(gl) { this.texture = textureOf(gl); }
}
export class RenderTarget {
  constructor(gl, options) {
    Object.assign(this, { width: options.width, height: options.height, buffer: gl.createFramebuffer(), texture: { texture: textureOf(gl, options) } });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture.texture, 0);
  }
}
