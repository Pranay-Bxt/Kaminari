// The moving background of standby: slow rays of light from the top right corner.
// Drawn after Animated Rays from Vengeance UI (MIT licence, see vengeance-ui.LICENSE.md). The original is made of CSS
// gradients that the browser would repaint all day. This draws the same gradients on the graphics chip instead.

import { never, soon } from "/calm.js";

const WHOLE_SCREEN = `#version 300 es
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
