import {FilterSettings, JitterStyle, LayerConfig} from '../types/camera';

function hexToRgbVec3(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [1, 1, 1];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [1, 1, 1];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

const vec2 POSITIONS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2(3.0, -1.0),
  vec2(-1.0, 3.0)
);

out vec2 vUv;

void main() {
  vec2 pos = POSITIONS[gl_VertexID];
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

// Unified WebGL2 GLSL ES 3.00 engine:
// 0 = char (ACSII_5), 1 = pixel 5x5 (ACSII_5),
// 2 = threshold (2_color_trans), 3 = fluid_square_with_jitter
export const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSource;
uniform sampler2D uAtlas;

uniform vec2 uResolution;
uniform vec2 uSourceSize;
uniform float uMirror;
uniform float uTime;

uniform int uMode;

// ACSII_5 uniforms
uniform float uUnitSize;
uniform float uContrast;
uniform float uLevels;
uniform vec3 uFgColors[8];
uniform vec3 uBgColors[8];

// 2_color_trans uniforms
uniform float uExposure;
uniform float uNoise;
uniform float uThreshold;
uniform vec3 uLightColor;
uniform vec3 uDarkColor;

// fluid_square_with_jitter uniforms
uniform int uJitterStyle;
uniform float uJitterSize;
uniform float uJitterDensity;
uniform float uJitterScale;
uniform float uJitterAmount;
uniform float uJitterDither;
uniform float uJitterCharCount;
uniform vec3 uJitterTextColor;
uniform vec3 uJitterBgColor;

// Layered_strokes uniforms (up to 10 sorted layers)
uniform int uStrokeCount;
uniform int uStrokeWidth;
uniform float uStrokeThresholds[10];
uniform vec3 uStrokeFills[10];
uniform vec3 uStrokeColors[10];

vec2 mapCoverUv(vec2 uv) {
  vec2 u = vec2(uv.x, 1.0 - uv.y);
  if (uMirror > 0.5) {
    u.x = 1.0 - u.x;
  }
  float canvasAspect = uResolution.x / max(uResolution.y, 1.0);
  float sourceAspect = uSourceSize.x / max(uSourceSize.y, 1.0);
  if (sourceAspect > canvasAspect) {
    float scale = canvasAspect / sourceAspect;
    u.x = (u.x - 0.5) * scale + 0.5;
  } else {
    float scale = sourceAspect / canvasAspect;
    u.y = (u.y - 0.5) * scale + 0.5;
  }
  return clamp(u, 0.001, 0.999);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453);
}

float bayer4x4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int idx = y * 4 + x;
  float m = 0.0;
  if (idx == 0) m = 0.0;
  else if (idx == 1) m = 8.0;
  else if (idx == 2) m = 2.0;
  else if (idx == 3) m = 10.0;
  else if (idx == 4) m = 12.0;
  else if (idx == 5) m = 4.0;
  else if (idx == 6) m = 14.0;
  else if (idx == 7) m = 6.0;
  else if (idx == 8) m = 3.0;
  else if (idx == 9) m = 11.0;
  else if (idx == 10) m = 1.0;
  else if (idx == 11) m = 9.0;
  else if (idx == 12) m = 15.0;
  else if (idx == 13) m = 7.0;
  else if (idx == 14) m = 13.0;
  else if (idx == 15) m = 5.0;
  return (m / 16.0) - 0.5;
}

float contrastFactor(float c) {
  return (259.0 * (c + 255.0)) / (255.0 * (259.0 - c));
}

int findStrokeLayer(float brightness) {
  int count = uStrokeCount;
  if (count < 1) count = 1;
  int idx = count - 1;
  for (int j = 0; j < 10; j++) {
    if (j >= count) break;
    if (brightness <= uStrokeThresholds[j]) {
      idx = j;
      break;
    }
  }
  return idx;
}

void main() {
  // MODE 4: Exact Layered_strokes (multi-layer brightness threshold + bottom-right edge stroke)
  if (uMode == 4) {
    vec2 suv = mapCoverUv(vUv);
    vec3 c0 = texture(uSource, suv).rgb * 255.0;
    float b0 = 0.299 * c0.r + 0.587 * c0.g + 0.114 * c0.b;
    int curLayer = findStrokeLayer(b0);

    vec2 pxStep = 1.0 / max(uResolution, vec2(1.0));
    int lw = int(clamp(float(uStrokeWidth), 1.0, 8.0));
    bool isEdge = false;

    for (int dy = 0; dy <= 8; dy++) {
      if (dy > lw || isEdge) break;
      for (int dx = 0; dx <= 8; dx++) {
        if (dx > lw) break;
        if (dx == 0 && dy == 0) continue;
        vec2 nUv = vUv + vec2(float(dx) * pxStep.x, -float(dy) * pxStep.y);
        if (nUv.x >= 0.0 && nUv.x <= 1.0 && nUv.y >= 0.0 && nUv.y <= 1.0) {
          vec3 cn = texture(uSource, mapCoverUv(nUv)).rgb * 255.0;
          float bn = 0.299 * cn.r + 0.587 * cn.g + 0.114 * cn.b;
          if (findStrokeLayer(bn) != curLayer) {
            isEdge = true;
            break;
          }
        }
      }
    }

    vec3 outCol = isEdge ? uStrokeColors[0] : uStrokeFills[0];
    for (int i = 0; i < 10; i++) {
      if (i == curLayer) {
        outCol = isEdge ? uStrokeColors[i] : uStrokeFills[i];
      }
    }
    fragColor = vec4(outCol, 1.0);
    return;
  }

  // MODE 2: Exact 2_color_trans (OU / PROCESS Advanced Thresholding)
  if (uMode == 2) {
    vec2 suv = mapCoverUv(vUv);
    vec3 rgb = texture(uSource, suv).rgb * 255.0;

    if (uNoise > 0.0) {
      float rnd = (hash21(floor(gl_FragCoord.xy) + fract(uTime * 13.73) * 197.0) - 0.5) * uNoise;
      rgb += rnd;
    }
    if (abs(uContrast) > 0.01) {
      float f = contrastFactor(uContrast);
      rgb = f * (rgb - 128.0) + 128.0;
    }
    if (abs(uExposure - 1.0) > 0.001) {
      rgb *= uExposure;
    }
    rgb = clamp(rgb, 0.0, 255.0);
    float brightness = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
    vec3 outColor = (brightness >= uThreshold) ? uLightColor : uDarkColor;
    fragColor = vec4(outColor, 1.0);
    return;
  }

  // MODE 3: fluid_square_with_jitter (ASCII / Fluid Square / Dot / Cross + Position Jitter + Dither)
  if (uMode == 3) {
    vec2 gridCount = max(vec2(1.0), floor(uResolution / max(uJitterSize, 1.0)));
    vec2 gridPos = vUv * gridCount;
    vec2 cellIdx = floor(gridPos);
    vec2 localUv = fract(gridPos);

    // Subtle organic position jitter per cell
    vec2 rndOff = (hash22(cellIdx) - 0.5) * uJitterAmount * 0.88;
    vec2 shiftedLocal = localUv - rndOff;
    vec2 cellCenter = clamp((cellIdx + 0.5 + rndOff) / gridCount, 0.001, 0.999);

    vec3 src = texture(uSource, mapCoverUv(cellCenter)).rgb;
    float lum = dot(src, vec3(0.299, 0.587, 0.114));

    // Apply ordered Bayer dithering
    float dithered = clamp(lum + bayer4x4(cellIdx) * uJitterDither * 0.65, 0.0, 1.0);

    // Density threshold gates sparse empty blueprint regions
    if (dithered > uJitterDensity) {
      fragColor = vec4(uJitterBgColor, 1.0);
      return;
    }

    float normalized = clamp(dithered / max(uJitterDensity, 0.05), 0.0, 1.0);
    float mask = 0.0;

    if (uJitterStyle == 0) {
      // ASCII custom char ramp (dark/light mapped cleanly via atlas)
      vec2 sc = (shiftedLocal - 0.5) / max(uJitterScale, 0.2) + 0.5;
      if (sc.x >= 0.0 && sc.x <= 1.0 && sc.y >= 0.0 && sc.y <= 1.0) {
        float cIdx = floor(normalized * max(uJitterCharCount - 0.001, 1.0));
        vec2 aUv = vec2((cIdx + sc.x) / max(uJitterCharCount, 1.0), 1.0 - sc.y);
        mask = texture(uAtlas, aUv).r;
      }
    } else {
      // Fluid procedural shapes scaled organically by luminance
      float r = max(0.05, (0.14 + 0.36 * normalized) * uJitterScale);
      vec2 d = abs(shiftedLocal - 0.5);
      if (uJitterStyle == 1) {
        // Fluid Square
        mask = (max(d.x, d.y) <= r) ? 1.0 : 0.0;
      } else if (uJitterStyle == 2) {
        // Dot Matrix Circle
        mask = (length(d) <= r) ? 1.0 : 0.0;
      } else {
        // Crosshair / Plus
        float thick = r * 0.38;
        bool hBar = (d.x <= r && d.y <= thick);
        bool vBar = (d.y <= r && d.x <= thick);
        mask = (hBar || vBar) ? 1.0 : 0.0;
      }
    }

    fragColor = vec4(mix(uJitterBgColor, uJitterTextColor, mask), 1.0);
    return;
  }

  // MODE 0 (char) & MODE 1 (5x5 pixel): Exact ACSII_5 algorithm
  vec2 gridCount = max(vec2(1.0), floor(uResolution / max(uUnitSize, 1.0)));
  vec2 gridPos = vUv * gridCount;
  vec2 cellIdx = floor(gridPos);
  vec2 localUv = fract(gridPos);
  vec2 cellCenter = (cellIdx + 0.5) / gridCount;

  vec3 rgb = texture(uSource, mapCoverUv(cellCenter)).rgb * 255.0;
  float f = contrastFactor(uContrast);
  rgb = f * (rgb - 128.0) + 128.0;

  float gray = clamp(0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b, 0.0, 255.0);

  int lvlCount = int(clamp(uLevels, 2.0, 8.0));
  int levelIndex = int(floor((gray / 256.0) * float(lvlCount)));
  if (levelIndex >= lvlCount) levelIndex = lvlCount - 1;
  if (levelIndex < 0) levelIndex = 0;

  vec2 atlasUv = vec2((float(levelIndex) + localUv.x) / 8.0, 1.0 - localUv.y);
  float mask = texture(uAtlas, atlasUv).r;

  vec3 fg = uFgColors[0];
  vec3 bg = uBgColors[0];
  for (int i = 0; i < 8; i++) {
    if (i == levelIndex) {
      fg = uFgColors[i];
      bg = uBgColors[i];
    }
  }

  fragColor = vec4(mix(bg, fg, mask), 1.0);
}
`;

export function getExportableGlslSource(): string {
  return FRAGMENT_SHADER_SOURCE.trim();
}

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('無法建立 WebGL2 Shader 物件');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  const program = gl.createProgram();
  if (!program) {
    throw new Error('無法建立 WebGL2 Program');
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program) || 'Unknown program link error';
    gl.deleteProgram(program);
    throw new Error(info);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return program;
}

function buildCharAtlas(chars: string[]): HTMLCanvasElement {
  const count = Math.max(1, chars.length);
  const cellRes = 64;
  const canvas = document.createElement('canvas');
  canvas.width = count * cellRes;
  canvas.height = cellRes;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(cellRes * 0.9)}px "Courier New", Courier, monospace`;

  for (let i = 0; i < count; i++) {
    const ch = chars[i] ?? ' ';
    if (!ch || ch === ' ') continue;
    const cx = i * cellRes + cellRes * 0.5;
    const cy = cellRes * 0.5 + cellRes * 0.05;
    ctx.fillText(ch, cx, cy);
  }

  return canvas;
}

function buildPixelAtlas(layers: LayerConfig[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 8 * 5;
  canvas.height = 5;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#FFFFFF';
  for (let i = 0; i < 8; i++) {
    const pat = layers[i]?.pattern;
    if (!pat) continue;
    const ox = i * 5;
    for (let p = 0; p < 25; p++) {
      if (pat[p] === 1) {
        const r = Math.floor(p / 5);
        const c = p % 5;
        ctx.fillRect(ox + c, r, 1, 1);
      }
    }
  }

  return canvas;
}

function getAtlasSignature(settings: FilterSettings): string {
  if (
    settings.mode === 'threshold' ||
    settings.mode === 'dither' ||
    settings.mode === 'strokes' ||
    settings.mode === 'pcb' ||
    settings.mode === 'pbn'
  ) {
    return settings.mode;
  }
  if (settings.mode === 'char') {
    return 'char:' + settings.asciiPixel.layers.map((l) => l.char || ' ').join('|');
  }
  if (settings.mode === 'jitter') {
    return 'jitter:' + (settings.jitter.customChars || '.:-=+*#%@');
  }
  return (
    'pixel:' + settings.asciiPixel.layers.map((l) => l.pattern.join('')).join('|')
  );
}

function jitterStyleToInt(style: JitterStyle): number {
  switch (style) {
    case 'square':
      return 1;
    case 'circle':
      return 2;
    case 'cross':
      return 3;
    default:
      return 0;
  }
}

export class AsciiShaderEngine {
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject | null;
  private sourceTex: WebGLTexture | null;
  private atlasTex: WebGLTexture | null;
  private atlasSig = '';
  private jitterCharCount = 9;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('此裝置或瀏覽器不支援 WebGL2');
    }
    this.gl = gl;
    this.program = createProgram(gl);
    this.vao = gl.createVertexArray();
    this.sourceTex = gl.createTexture();
    this.atlasTex = gl.createTexture();

    this.initTextures();
    this.cacheUniforms();
  }

  private initTextures() {
    const gl = this.gl;

    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    );

    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }

  private cacheUniforms() {
    const gl = this.gl;
    const names = [
      'uSource',
      'uAtlas',
      'uResolution',
      'uSourceSize',
      'uMirror',
      'uTime',
      'uMode',
      'uUnitSize',
      'uContrast',
      'uLevels',
      'uFgColors',
      'uBgColors',
      'uExposure',
      'uNoise',
      'uThreshold',
      'uLightColor',
      'uDarkColor',
      'uJitterStyle',
      'uJitterSize',
      'uJitterDensity',
      'uJitterScale',
      'uJitterAmount',
      'uJitterDither',
      'uJitterCharCount',
      'uJitterTextColor',
      'uJitterBgColor',
      'uStrokeCount',
      'uStrokeWidth',
      'uStrokeThresholds',
      'uStrokeFills',
      'uStrokeColors',
    ];
    for (const name of names) {
      this.uniforms[name] = gl.getUniformLocation(this.program, name);
    }
  }

  private ensureAtlas(settings: FilterSettings) {
    if (settings.mode === 'threshold' || settings.mode === 'dither') return;
    const sig = getAtlasSignature(settings);
    if (this.atlasSig === sig) return;
    this.atlasSig = sig;

    const gl = this.gl;
    let atlasCanvas: HTMLCanvasElement;
    let isNearest = false;

    if (settings.mode === 'pixel') {
      atlasCanvas = buildPixelAtlas(settings.asciiPixel.layers);
      isNearest = true;
    } else if (settings.mode === 'jitter') {
      const chars = Array.from(settings.jitter.customChars || '.:-=+*#%@');
      this.jitterCharCount = chars.length;
      atlasCanvas = buildCharAtlas(chars);
    } else {
      const chars = settings.asciiPixel.layers.map((l) => l.char || ' ');
      atlasCanvas = buildCharAtlas(chars);
    }

    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    const filter = isNearest ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      atlasCanvas
    );
  }

  public render(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    sourceWidth: number,
    sourceHeight: number,
    targetWidth: number,
    targetHeight: number,
    settings: FilterSettings,
    mirror = false
  ) {
    const gl = this.gl;
    if (
      sourceWidth <= 0 ||
      sourceHeight <= 0 ||
      targetWidth <= 0 ||
      targetHeight <= 0
    ) {
      return;
    }

    if (gl.canvas.width !== targetWidth || gl.canvas.height !== targetHeight) {
      gl.canvas.width = targetWidth;
      gl.canvas.height = targetHeight;
    }

    this.ensureAtlas(settings);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);

    gl.viewport(0, 0, targetWidth, targetHeight);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    const modeInt =
      settings.mode === 'char'
        ? 0
        : settings.mode === 'pixel'
          ? 1
          : settings.mode === 'threshold'
            ? 2
            : settings.mode === 'strokes'
              ? 4
              : 3;

    const scaleFactor = Math.max(targetWidth, targetHeight) / 960;
    const effectiveUnitSize = Math.max(
      2,
      settings.asciiPixel.unitSize * scaleFactor
    );
    const effectiveJitterSize = Math.max(
      2.5,
      settings.jitter.size * scaleFactor
    );

    const fgArray = new Float32Array(24);
    const bgArray = new Float32Array(24);
    for (let i = 0; i < 8; i++) {
      const layer = settings.asciiPixel.layers[i];
      const fg = hexToRgbVec3(layer?.textColor ?? '#ffffff');
      const bg = hexToRgbVec3(layer?.bgColor ?? '#000000');
      fgArray[i * 3] = fg[0];
      fgArray[i * 3 + 1] = fg[1];
      fgArray[i * 3 + 2] = fg[2];
      bgArray[i * 3] = bg[0];
      bgArray[i * 3 + 1] = bg[1];
      bgArray[i * 3 + 2] = bg[2];
    }

    const light = hexToRgbVec3(settings.threshold.lightColor);
    const dark = hexToRgbVec3(settings.threshold.darkColor);
    const jText = hexToRgbVec3(settings.jitter.textColor);
    const jBg = hexToRgbVec3(settings.jitter.bgColor);

    gl.uniform1i(this.uniforms.uSource, 0);
    gl.uniform1i(this.uniforms.uAtlas, 1);
    gl.uniform2f(this.uniforms.uResolution, targetWidth, targetHeight);
    gl.uniform2f(this.uniforms.uSourceSize, sourceWidth, sourceHeight);
    gl.uniform1f(this.uniforms.uMirror, mirror ? 1.0 : 0.0);
    gl.uniform1f(this.uniforms.uTime, performance.now() * 0.001);
    gl.uniform1i(this.uniforms.uMode, modeInt);

    gl.uniform1f(this.uniforms.uUnitSize, effectiveUnitSize);
    gl.uniform1f(
      this.uniforms.uContrast,
      settings.mode === 'threshold'
        ? settings.threshold.contrast
        : settings.asciiPixel.contrast
    );
    gl.uniform1f(this.uniforms.uLevels, settings.asciiPixel.levels);
    gl.uniform3fv(this.uniforms.uFgColors, fgArray);
    gl.uniform3fv(this.uniforms.uBgColors, bgArray);

    gl.uniform1f(this.uniforms.uExposure, settings.threshold.exposure);
    gl.uniform1f(this.uniforms.uNoise, settings.threshold.noise);
    gl.uniform1f(this.uniforms.uThreshold, settings.threshold.threshold);
    gl.uniform3f(this.uniforms.uLightColor, light[0], light[1], light[2]);
    gl.uniform3f(this.uniforms.uDarkColor, dark[0], dark[1], dark[2]);

    gl.uniform1i(
      this.uniforms.uJitterStyle,
      jitterStyleToInt(settings.jitter.style)
    );
    gl.uniform1f(this.uniforms.uJitterSize, effectiveJitterSize);
    gl.uniform1f(this.uniforms.uJitterDensity, settings.jitter.density);
    gl.uniform1f(this.uniforms.uJitterScale, settings.jitter.unitScale);
    gl.uniform1f(this.uniforms.uJitterAmount, settings.jitter.positionJitter);
    gl.uniform1f(this.uniforms.uJitterDither, settings.jitter.dithering);
    gl.uniform1f(this.uniforms.uJitterCharCount, this.jitterCharCount);
    gl.uniform3f(this.uniforms.uJitterTextColor, jText[0], jText[1], jText[2]);
    gl.uniform3f(this.uniforms.uJitterBgColor, jBg[0], jBg[1], jBg[2]);

    const sortedStrokes = [...settings.strokes.layers]
      .slice(0, Math.max(1, Math.min(10, settings.strokes.layerCount)))
      .sort((a, b) => a.threshold - b.threshold);
    const strokeThresholds = new Float32Array(10);
    const strokeFills = new Float32Array(30);
    const strokeCols = new Float32Array(30);
    for (let i = 0; i < 10; i++) {
      const layer = sortedStrokes[Math.min(i, sortedStrokes.length - 1)];
      strokeThresholds[i] = layer?.threshold ?? 255;
      const f = hexToRgbVec3(layer?.fill ?? '#ffffff');
      const s = hexToRgbVec3(layer?.stroke ?? '#ff3300');
      strokeFills[i * 3] = f[0];
      strokeFills[i * 3 + 1] = f[1];
      strokeFills[i * 3 + 2] = f[2];
      strokeCols[i * 3] = s[0];
      strokeCols[i * 3 + 1] = s[1];
      strokeCols[i * 3 + 2] = s[2];
    }
    const effectiveStrokeW = Math.max(
      1,
      Math.min(8, Math.round(settings.strokes.lineWidth))
    );
    gl.uniform1i(this.uniforms.uStrokeCount, sortedStrokes.length);
    gl.uniform1i(this.uniforms.uStrokeWidth, effectiveStrokeW);
    gl.uniform1fv(this.uniforms.uStrokeThresholds, strokeThresholds);
    gl.uniform3fv(this.uniforms.uStrokeFills, strokeFills);
    gl.uniform3fv(this.uniforms.uStrokeColors, strokeCols);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  public dispose() {
    const gl = this.gl;
    if (this.sourceTex) gl.deleteTexture(this.sourceTex);
    if (this.atlasTex) gl.deleteTexture(this.atlasTex);
    if (this.vao) gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
