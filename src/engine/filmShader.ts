import {FilmSettings, FilmStockConfig} from '../types/camera';
import {getFilmStockById} from '../data/filmStocks';

const VERT_SRC = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSource;
uniform vec2 uResolution;
uniform vec2 uSourceSize;
uniform float uMirror;
uniform float uTime;
uniform float uCropScale;

// Color science uniforms
uniform float uExposure;
uniform float uContrast;
uniform float uSaturation;
uniform float uBlackPoint;
uniform float uWhitePoint;
uniform float uTemp;
uniform vec3 uGamma;
uniform mat3 uColorMatrix;
uniform vec3 uShadowTint;
uniform vec3 uHighlightTint;
uniform float uBlueShift;
uniform float uGreenShift;
uniform float uWarmShift;
uniform float uIrShift;
uniform float uMonochrome;
uniform vec3 uBwWeights;
uniform vec3 uMonoShadow;
uniform vec3 uMonoHighlight;

// Optical film artifacts
uniform float uGrainAmount;
uniform float uGrainSize;
uniform float uHalation;
uniform float uVignette;

vec2 mapCoverUv(vec2 uv) {
  float canvasAspect = uResolution.x / max(uResolution.y, 1.0);
  float sourceAspect = uSourceSize.x / max(uSourceSize.y, 1.0);
  vec2 centered = uv - 0.5;
  centered.y = -centered.y;
  // Remaining digital crop (hardware lens zoom handles primary focal length sharply)
  centered /= max(uCropScale, 1.0);
  if (sourceAspect > canvasAspect) {
    centered.x *= canvasAspect / sourceAspect;
  } else {
    centered.y *= sourceAspect / canvasAspect;
  }
  vec2 res = centered + 0.5;
  if (uMirror > 0.5) {
    res.x = 1.0 - res.x;
  }
  return clamp(res, vec2(0.001), vec2(0.999));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float grainNoise(vec2 px, float grainSize, float seed) {
  vec2 g = px / max(grainSize, 0.75);
  vec2 i = floor(g);
  vec2 f = fract(g);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i + seed);
  float b = hash12(i + vec2(1.0, 0.0) + seed);
  float c = hash12(i + vec2(0.0, 1.0) + seed);
  float d = hash12(i + vec2(1.0, 1.0) + seed);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y) * 2.0 - 1.0;
}

float sCurve(float x, float contrast) {
  x = clamp(x, 0.0, 1.0);
  float centered = x - 0.5;
  float curved = 0.5 + tanh(centered * contrast * 2.0) / (2.0 * tanh(contrast));
  return clamp(curved, 0.0, 1.0);
}

vec3 applySelectiveShifts(vec3 c, float blueShift, float greenShift, float warmShift) {
  float mx = max(c.r, max(c.g, c.b));
  float mn = min(c.r, min(c.g, c.b));
  float chroma = mx - mn;
  if (chroma < 0.01) return c;

  // Blue -> cyan/steel-blue
  float blueMask = clamp((c.b - max(c.r, c.g * 0.90)) * 2.4, 0.0, 1.0);
  c.g += blueMask * blueShift * 0.18;
  c.r -= blueMask * blueShift * 0.14;
  c.b -= blueMask * blueShift * 0.06;

  // Green -> olive/earthy (positive) or deep emerald (negative)
  float greenMask = clamp((c.g - max(c.r * 0.94, c.b * 0.94)) * 2.5, 0.0, 1.0);
  if (greenShift > 0.0) {
    c.r += greenMask * greenShift * 0.22;
    c.b -= greenMask * greenShift * 0.14;
    c.g -= greenMask * greenShift * 0.08;
  } else {
    float e = -greenShift;
    c.g += greenMask * e * 0.18;
    c.r -= greenMask * e * 0.12;
    c.b += greenMask * e * 0.06;
  }

  // Warm skin / yellow / red push
  float warmMask = clamp((c.r - c.b) * 1.8, 0.0, 1.0);
  c.r += warmMask * warmShift * 0.11;
  c.g += warmMask * warmShift * 0.05;
  c.b -= warmMask * warmShift * 0.09;

  return clamp(c, 0.0, 1.0);
}

void main() {
  vec2 suv = mapCoverUv(vUv);
  vec3 col = texture(uSource, suv).rgb;

  // 1. Halation glow (signature red/orange bloom around highlights)
  if (uHalation > 0.01) {
    vec2 px = 1.0 / max(uResolution, vec2(1.0));
    float radius = 3.8 * (uResolution.x / 720.0 + 0.5);
    vec3 glow = vec3(0.0);
    float totalW = 0.0;
    vec2 dirs[8] = vec2[8](
      vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0),
      vec2(0.707, 0.707), vec2(-0.707, 0.707), vec2(0.707, -0.707), vec2(-0.707, -0.707)
    );
    for (int r = 1; r <= 3; r++) {
      float rf = float(r) * radius * 1.4;
      float w = 1.0 / float(r);
      for (int i = 0; i < 8; i++) {
        vec2 off = dirs[i] * px * rf;
        vec3 s = texture(uSource, clamp(suv + off, vec2(0.001), vec2(0.999))).rgb;
        float lum = dot(s, vec3(0.299, 0.587, 0.114));
        float hi = smoothstep(0.60, 0.96, lum);
        glow += s * hi * w;
        totalW += w;
      }
    }
    glow /= max(totalW, 1.0);
    vec3 halationTint = vec3(1.6, 0.34, 0.14);
    col = 1.0 - (1.0 - col) * (1.0 - clamp(glow * halationTint * uHalation * 2.2, 0.0, 0.95));
  }

  // 2. Exposure & white balance temperature shift
  col *= exp2(uExposure);
  col.r *= 1.0 + uTemp * 0.28;
  col.b *= 1.0 - uTemp * 0.28;
  col = clamp(col, 0.0, 1.0);

  // 3. Per-channel gamma curve
  col = pow(max(col, vec3(0.0001)), uGamma);

  // 4. Stock-specific matrix, optional infrared foliage swap, or duotone monochrome
  if (uMonochrome > 0.5) {
    float mono = clamp(dot(col, uBwWeights), 0.0, 1.0);
    float toned = sCurve(mono, uContrast);
    col = mix(uMonoShadow, uMonoHighlight, toned);
  } else {
    vec3 pre = col;
    col = clamp(uColorMatrix * col, 0.0, 1.0);
    if (uIrShift > 0.01) {
      float foliage = smoothstep(0.02, 0.24, pre.g - max(pre.r * 0.85, pre.b * 0.85));
      col = mix(col, vec3(min(1.0, pre.g * 1.38 + 0.14), pre.r * 0.28, pre.b * 0.38 + 0.10), foliage * uIrShift);
    }
    col = applySelectiveShifts(col, uBlueShift, uGreenShift, uWarmShift);

    // 5. Analog S-curve contrast
    col.r = sCurve(col.r, uContrast);
    col.g = sCurve(col.g, uContrast);
    col.b = sCurve(col.b, uContrast);

    // Split-toning (shadow cast & highlight warmth)
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    float shadowMask = pow(1.0 - luma, 1.75);
    float highlightMask = pow(luma, 1.75);
    col += uShadowTint * shadowMask;
    col += uHighlightTint * highlightMask;

    // Saturation scaling
    float postLuma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(postLuma), col, uSaturation);
  }

  // Remap dynamic range to emulsion black/white points
  col = mix(vec3(uBlackPoint), vec3(uWhitePoint), clamp(col, 0.0, 1.0));

  // 6. Optical lens vignette
  if (uVignette > 0.005) {
    vec2 distVec = (vUv - 0.5) * vec2(1.0, uResolution.y / max(uResolution.x, 1.0) * 0.92);
    float dist = length(distVec);
    float vig = 1.0 - smoothstep(0.28, 0.86, dist) * uVignette * 0.88;
    col *= clamp(vig, 0.10, 1.0);
  }

  // 7. Silver-halide organic film grain
  if (uGrainAmount > 0.005) {
    float gSeed = fract(uTime * 19.37) * 231.0;
    float fine = hash12(gl_FragCoord.xy + gSeed) * 2.0 - 1.0;
    float clump = grainNoise(gl_FragCoord.xy, uGrainSize, gSeed * 0.7);
    float n = mix(fine, clump, 0.6);
    float gLum = dot(col, vec3(0.299, 0.587, 0.114));
    float gWeight = 0.35 + 0.65 * (1.0 - abs(gLum - 0.38) * 1.45);
    col += n * uGrainAmount * 0.15 * clamp(gWeight, 0.25, 1.0);
  }

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('無法建立底片著色器');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) || 'Shader compile error';
    gl.deleteShader(shader);
    throw new Error(info);
  }
  return shader;
}

export class FilmShaderEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private program: WebGLProgram;
  private vao: WebGLVertexArrayObject;
  private sourceTex: WebGLTexture;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private startTs = performance.now();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('瀏覽器不支援 WebGL2 底片引擎');
    }
    this.gl = gl;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    const prog = gl.createProgram();
    if (!prog) throw new Error('無法建立底片著色器程式');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Film program link error');
    }
    this.program = prog;

    const vao = gl.createVertexArray();
    if (!vao) throw new Error('無法建立 VAO');
    this.vao = vao;
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    if (!tex) throw new Error('無法建立影像貼圖');
    this.sourceTex = tex;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const names = [
      'uSource',
      'uResolution',
      'uSourceSize',
      'uMirror',
      'uTime',
      'uCropScale',
      'uExposure',
      'uContrast',
      'uSaturation',
      'uBlackPoint',
      'uWhitePoint',
      'uTemp',
      'uGamma',
      'uColorMatrix',
      'uShadowTint',
      'uHighlightTint',
      'uBlueShift',
      'uGreenShift',
      'uWarmShift',
      'uIrShift',
      'uMonochrome',
      'uBwWeights',
      'uMonoShadow',
      'uMonoHighlight',
      'uGrainAmount',
      'uGrainSize',
      'uHalation',
      'uVignette',
    ];
    for (const n of names) {
      this.uniforms[n] = gl.getUniformLocation(prog, n);
    }
  }

  public render(
    source: TexImageSource,
    sourceWidth: number,
    sourceHeight: number,
    targetWidth: number,
    targetHeight: number,
    settings: FilmSettings,
    mirror: boolean,
    digitalCropScale = 1.0
  ) {
    if (
      sourceWidth <= 0 ||
      sourceHeight <= 0 ||
      targetWidth <= 0 ||
      targetHeight <= 0
    ) {
      return;
    }

    if (
      this.canvas.width !== targetWidth ||
      this.canvas.height !== targetHeight
    ) {
      this.canvas.width = targetWidth;
      this.canvas.height = targetHeight;
    }

    const gl = this.gl;
    const stock: FilmStockConfig = getFilmStockById(settings.stockId);

    gl.viewport(0, 0, targetWidth, targetHeight);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      source
    );

    const u = this.uniforms;
    gl.uniform1i(u.uSource, 0);
    gl.uniform2f(u.uResolution, targetWidth, targetHeight);
    gl.uniform2f(u.uSourceSize, sourceWidth, sourceHeight);
    gl.uniform1f(u.uMirror, mirror ? 1.0 : 0.0);
    gl.uniform1f(u.uTime, (performance.now() - this.startTs) * 0.001);
    gl.uniform1f(u.uCropScale, Math.max(1.0, digitalCropScale));

    gl.uniform1f(u.uExposure, stock.exposure + settings.exposure);
    gl.uniform1f(u.uContrast, Math.max(0.4, stock.contrast * settings.contrast));
    gl.uniform1f(u.uSaturation, stock.saturation);
    gl.uniform1f(u.uBlackPoint, stock.blackPoint);
    gl.uniform1f(u.uWhitePoint, stock.whitePoint);
    gl.uniform1f(u.uTemp, settings.temperature);
    gl.uniform3f(u.uGamma, stock.gamma[0], stock.gamma[1], stock.gamma[2]);

    const m = stock.matrix;
    gl.uniformMatrix3fv(
      u.uColorMatrix,
      false,
      new Float32Array([m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]])
    );
    gl.uniform3f(
      u.uShadowTint,
      stock.shadowTint[0],
      stock.shadowTint[1],
      stock.shadowTint[2]
    );
    gl.uniform3f(
      u.uHighlightTint,
      stock.highlightTint[0],
      stock.highlightTint[1],
      stock.highlightTint[2]
    );
    gl.uniform1f(u.uBlueShift, stock.blueShift);
    gl.uniform1f(u.uGreenShift, stock.greenShift);
    gl.uniform1f(u.uWarmShift, stock.warmShift);
    gl.uniform1f(u.uIrShift, stock.irShift ?? 0.0);
    gl.uniform1f(u.uMonochrome, stock.monochrome ? 1.0 : 0.0);
    const bw = stock.bwWeights ?? [0.299, 0.587, 0.114];
    gl.uniform3f(u.uBwWeights, bw[0], bw[1], bw[2]);
    const ms = stock.monoShadow ?? [0, 0, 0];
    const mh = stock.monoHighlight ?? [1, 1, 1];
    gl.uniform3f(u.uMonoShadow, ms[0], ms[1], ms[2]);
    gl.uniform3f(u.uMonoHighlight, mh[0], mh[1], mh[2]);

    gl.uniform1f(u.uGrainAmount, settings.grain);
    gl.uniform1f(u.uGrainSize, stock.grainSize);
    gl.uniform1f(u.uHalation, settings.halation);
    gl.uniform1f(u.uVignette, settings.vignette);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  public dispose() {
    const gl = this.gl;
    gl.deleteTexture(this.sourceTex);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
