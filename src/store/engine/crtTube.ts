/**
 * A big curved CRT for a video: the picture bulges like tube glass, with scanlines, a phosphor stripe, dark corners,
 * a shine on the glass and the picture's own glow on the rim around it. Draws onto its own canvas (WebGL 2).
 */
const VERT = `#version 300 es
in vec2 p;
out vec2 at;
void main() { at = p; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 at;
out vec4 color;
uniform sampler2D tape;
uniform vec2 size;    // canvas pixels
uniform float warm;   // 0 off, 1 on: the picture opens from a bright line
uniform float hasPicture;
uniform float wide;   // how much wider than the tube's 4:3 the picture is: it gets bars above and below
uniform float snow;   // 0 for the picture, else a seed for static
uniform sampler2D words;
uniform float hasWords;
const float LINES = 270.0;

// where on the flat picture this spot of the glass looks (-1..1); past 1 is the dark rim
vec2 bulge(vec2 p) {
  p *= 1.035;
  return p * (1.0 + vec2(0.075, 0.105) * p.yx * p.yx);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + snow) * 43758.5453); }
vec3 look(vec2 q) {
  if (snow > 0.0) return vec3(0.75, 0.82, 0.9) * (0.08 + 0.5 * hash(floor(q * vec2(180.0, 135.0))) * (0.7 + 0.3 * sin(q.y * 5.0 + snow)));
  q *= vec2(min(wide, 1.0) == wide ? 1.0 / wide : 1.0, max(wide, 1.0));
  if (max(abs(q.x), abs(q.y)) > 1.0) return vec3(0.0);
  return texture(tape, q * vec2(0.5, -0.5) + 0.5).rgb;
}

void main() {
  vec2 q = bulge(at);
  // power on: a line, then the whole picture
  vec2 open = vec2(smoothstep(0.0, 0.35, warm), mix(0.006, 1.0, smoothstep(0.3, 1.0, warm)));
  vec2 s = q / max(open, 1e-3);
  // rounded corners, softened by about a pixel
  vec2 c = abs(s) - (1.0 - 0.09);
  float edge = length(max(c, 0.0)) - 0.09;
  float inside = 1.0 - smoothstep(-1.5 / size.y, 2.5 / size.y, edge);

  // the gun is a little out of line toward the sides
  float off = 0.0011 * s.x * s.x * sign(s.x);
  vec3 pic = vec3(look(s - vec2(off, 0.0)).r, look(s).g, look(s + vec2(off, 0.0)).b);
  if (hasWords > 0.0) {
    vec4 t = texture(words, s * vec2(0.5, -0.5) + 0.5); // premultiplied
    pic = pic * (1.0 - t.a) + t.rgb;
  }
  float light = dot(pic, vec3(0.3, 0.6, 0.1));
  // scanlines fade out where the canvas is too small to hold them, and in the brights
  float room = smoothstep(1.8, 3.0, size.y / LINES);
  float scan = 0.5 + 0.5 * cos(s.y * LINES * 3.14159265);
  pic *= 1.0 - room * mix(0.42, 0.2, light) * (1.0 - scan);
  // phosphor stripes, three pixels wide
  float stripe = mod(gl_FragCoord.x, 3.0);
  pic *= mix(vec3(1.0), vec3(stripe < 1.0 ? 1.12 : 0.94, stripe >= 1.0 && stripe < 2.0 ? 1.12 : 0.94, stripe >= 2.0 ? 1.12 : 0.94), room);
  pic *= 1.22 * (1.0 - 0.42 * pow(clamp(length(s) / 1.4142, 0.0, 1.0), 3.0));
  pic = mix(vec3(0.012, 0.016, 0.018), pic, hasPicture);
  pic += (1.0 - smoothstep(0.0, 0.9, warm)) * vec3(0.85, 0.95, 1.0) * step(0.001, warm);

  // the rim: dark glass that picks up the nearest edge of the picture
  vec2 m = clamp(q, -1.0, 1.0) * 2.0 - q;
  vec3 rim = vec3(0.016) + 0.22 * hasPicture * smoothstep(0.7, 1.0, warm) * look(clamp(m, -0.99, 0.99)) * exp(-22.0 * max(edge, 0.0));
  vec3 outc = mix(rim, pic, inside);

  // the room's light on the glass: a soft window, upper left, bent by the curve
  vec2 w = (q - vec2(-0.56, 0.62)) / vec2(0.3, 0.2);
  w.x += 0.35 * w.y;
  outc += 0.05 * vec3(0.8, 0.9, 1.0) * exp(-pow(dot(w, w), 1.6));
  outc += 0.022 * smoothstep(0.1, 1.5, q.y - 0.35 * q.x);
  color = vec4(outc, 1.0);
}`;

const MAX_ROWS = 1350;

export interface CrtTube {
  /**
   * Draw the video's current frame (or dark glass until it has one). `warm`: 0 off to 1 fully on. `snow`: static
   * instead, a different pattern for each number above 0.
   */
  draw(video: HTMLVideoElement, warm: number, snow?: number): void;
  /** Words on the picture, until told otherwise: one line along the bottom, a message in the middle. */
  write(text: { left: string; right: string; middle: string } | null): void;
  dispose(): void;
}

/** The words as a transparent 4:3 picture. The bottom line sits in the bar under a widescreen trailer. */
function letter({ left, right, middle }: { left: string; right: string; middle: string }): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 960;
  const g = c.getContext('2d')!;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = '#000';
  g.lineWidth = 8;
  const put = (text: string, x: number, y: number, color: string) => {
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  };
  g.font = '46px VT323, monospace';
  g.textAlign = 'right';
  const aside = right.toUpperCase();
  if (aside) put(aside, 1190, 896, '#9fc8d8');
  const taken = aside ? g.measureText(aside).width + 40 : 0;
  g.font = '58px VT323, monospace';
  g.textAlign = 'left';
  const room = 1100 - taken;
  let title = left.toUpperCase();
  while (title.length > 1 && g.measureText(title).width > room) title = `${title.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
  if (title) put(title, 90, 894, '#ffd866');
  if (middle) {
    g.font = '64px VT323, monospace';
    g.textAlign = 'center';
    const w = g.measureText(middle.toUpperCase()).width;
    g.fillStyle = '#0b0c14';
    g.fillRect(640 - w / 2 - 28, 430, w + 56, 92);
    put(middle.toUpperCase(), 640, 478, '#f6f3ea');
  }
  return c;
}

/** Null where WebGL 2 isn't there; the video can be shown flat instead. */
export function createCrtTube(canvas: HTMLCanvasElement): CrtTube | null {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, FRAG],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const p = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(p);
  gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  const texture = (unit: number) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
  };
  texture(1); // the words
  texture(0); // the picture: left active, it's the one that changes
  gl.uniform1i(gl.getUniformLocation(program, 'words'), 1);
  const size = gl.getUniformLocation(program, 'size');
  const warmth = gl.getUniformLocation(program, 'warm');
  const hasPicture = gl.getUniformLocation(program, 'hasPicture');
  const wide = gl.getUniformLocation(program, 'wide');
  const snowing = gl.getUniformLocation(program, 'snow');
  const hasWords = gl.getUniformLocation(program, 'hasWords');
  let picture = false;
  let shape = 1;
  return {
    draw(video, warm, snow = 0) {
      // follow the canvas's size on the page, up to about five pixels a scanline: more is only work
      const scale = Math.min(window.devicePixelRatio || 1, 1.5, MAX_ROWS / Math.max(1, canvas.clientHeight));
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (!snow && video.readyState >= 2) {
        shape = (video.videoWidth || 4) / (video.videoHeight || 3) / (4 / 3);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        picture = true;
      }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(size, w, h);
      gl.uniform1f(warmth, warm);
      gl.uniform1f(hasPicture, picture || snow ? 1 : 0);
      gl.uniform1f(wide, shape);
      gl.uniform1f(snowing, snow);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    write(text) {
      gl.uniform1f(hasWords, text ? 1 : 0);
      if (!text) return;
      gl.activeTexture(gl.TEXTURE1);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, letter(text));
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.activeTexture(gl.TEXTURE0);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
