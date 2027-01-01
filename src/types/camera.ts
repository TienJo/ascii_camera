export type EngineMode =
  | 'char'
  | 'pixel'
  | 'threshold'
  | 'dither'
  | 'jitter'
  | 'strokes'
  | 'pbn';

export type AspectRatioMode =
  | 'auto'
  | '9:16'
  | '2:3'
  | '3:4'
  | '4:5'
  | '1:1'
  | '4:3'
  | '3:2'
  | '16:9'
  | '65:24';

export type MediaSourceMode = 'camera' | 'sample' | 'upload';

export type CaptureMode = 'photo' | 'video';

export type WorkspaceMode = 'art' | 'film';

export type FilmFocalLength = 24 | 28 | 35 | 40 | 50 | 85;

export type FilmBrand =
  | 'fujifilm'
  | 'kodak'
  | 'ilford'
  | 'cinestill'
  | 'lomo'
  | 'agfa'
  | 'harman'
  | 'foma'
  | 'rollei'
  | 'konica'
  | 'ferrania'
  | 'orwo'
  | 'alt';

export interface FilmBrandMeta {
  id: FilmBrand;
  label: string;
  shortLabel: string;
  cassetteLabel: string;
  /** Muted authentic cassette accent stripe (low saturation, non-neon) */
  stripeColor: string;
}

export interface CameraLensInfo {
  deviceId: string;
  label: string;
  shortLabel: string;
  approxMultiplier: number;
  facing: 'environment' | 'user';
  autoSwitchable?: boolean;
}

export interface FilmStockConfig {
  id: string;
  brand: FilmBrand;
  shortLabel: string;
  name: string;
  cameraLabel: string;
  focalLength: FilmFocalLength;
  exposure: number;
  contrast: number;
  saturation: number;
  blackPoint: number;
  whitePoint: number;
  gamma: [number, number, number];
  matrix: [
    number, number, number,
    number, number, number,
    number, number, number,
  ];
  shadowTint: [number, number, number];
  highlightTint: [number, number, number];
  blueShift: number;
  greenShift: number;
  warmShift: number;
  /** False-color infrared shift (e.g. Kodak Aerochrome) */
  irShift?: number;
  monochrome: boolean;
  bwWeights?: [number, number, number];
  /** Optional monochrome duotone tint for shadows and highlights */
  monoShadow?: [number, number, number];
  monoHighlight?: [number, number, number];
  grainAmount: number;
  grainSize: number;
  halation: number;
  vignette: number;
}

export interface FilmSettings {
  stockId: string;
  focalLength: FilmFocalLength;
  /** Additional EV adjustment (-1.5 .. +1.5, default 0) */
  exposure: number;
  /** Contrast multiplier (0.5 .. 1.6, default 1.0) */
  contrast: number;
  /** Grain intensity (0 .. 1) */
  grain: number;
  /** Optical vignette intensity (0 .. 1) */
  vignette: number;
  /** Red/orange halation intensity (0 .. 1) */
  halation: number;
  /** White balance temperature shift (-1 .. +1, default 0) */
  temperature: number;
}

export interface LayerConfig {
  char: string;
  textColor: string;
  bgColor: string;
  /** 25 entries (5x5 row-major), each 0 or 1 */
  pattern: number[];
}

export interface AsciiPixelSettings {
  /** Cell size in pixels (4 - 40, default 8) */
  unitSize: number;
  /** Contrast (-100 - 100, default 0) using original factor formula */
  contrast: number;
  /** Quantization level count (2 - 8, default 8) */
  levels: number;
  /** 8 customizable layers (char + 5x5 pattern + fg/bg colors) */
  layers: LayerConfig[];
}

export interface ThresholdSettings {
  /** Exposure multiplier (0.0 - 3.0, default 1.0) */
  exposure: number;
  /** Contrast (-100 - 100, default 0) */
  contrast: number;
  /** Grain / Noise intensity (0 - 150, default 0) */
  noise: number;
  /** Luminance cutoff (0 - 255, default 128) */
  threshold: number;
  /** Highlight output color (default #ff2200) */
  lightColor: string;
  /** Shadow output color (default #000000) */
  darkColor: string;
}

export type DitherFilterType =
  | 'custom'
  | 'retro8'
  | 'adaptive'
  | 'grayscale'
  | 'waveform'
  | 'rgbsplit'
  | 'scanline'
  | 'emerald';

export interface DitherSettings {
  /** Pixel grain downscale factor (1 - 10, default 2) */
  pixelSize: number;
  /** Floyd-Steinberg error diffusion amount (0.0 - 2.0, default 1.0) */
  ditherAmount: number;
  /** Image contrast multiplier (0.5 - 3.0, default 1.2) */
  contrast: number;
  /** Render style palette / FX */
  filterType: DitherFilterType;
  /** Batch sequence export start dither */
  seqStart: number;
  /** Batch sequence export end dither */
  seqEnd: number;
  /** Batch sequence export frame count */
  seqFrames: number;
}

export type JitterStyle = 'ascii' | 'square' | 'circle' | 'cross';

export interface JitterSettings {
  /** Unit rendering style */
  style: JitterStyle;
  /** Custom chars ramp (light to dark or dark to light), default ".:-=+*#%@" */
  customChars: string;
  /** Unit cell size in pixels (3 - 28, default 5) */
  size: number;
  /** Density threshold (0.0 - 1.0, default 0.92) */
  density: number;
  /** Unit visual scale inside cell (0.2 - 1.8, default 1.0) */
  unitScale: number;
  /** Foreground text / shape color (default #CBEBFF) */
  textColor: string;
  /** Background color (default #0A1D5E) */
  bgColor: string;
  /** Position jitter chaos (0.0 - 1.0, default 0.22) */
  positionJitter: number;
  /** Bayer dithering amount (0.0 - 1.0, default 0.14) */
  dithering: number;
}

export interface StrokeLayerConfig {
  /** Luminance upper threshold (0 - 255) */
  threshold: number;
  /** Layer fill color */
  fill: string;
  /** Layer edge stroke color */
  stroke: string;
}

export interface LayeredStrokesSettings {
  /** Number of active layers (1 - 10, default 3) */
  layerCount: number;
  /** Edge detection width in pixels (1 - 8, default 1) */
  lineWidth: number;
  /** Up to 10 customizable layers */
  layers: StrokeLayerConfig[];
}

export type PbnFontFamily =
  | 'Helvetica, Arial, sans-serif'
  | "'Courier New', monospace"
  | 'Impact, sans-serif'
  | 'cursive';

export interface PbnLayerOverride {
  /** Optional custom fill color overriding quantized centroid */
  color?: string;
  /** Custom label text (defaults to "1", "2", ...) */
  label?: string;
  /** Whether to fill this layer region */
  fill?: boolean;
}

export interface PbnSettings {
  /** Number of quantized color clusters (2 - 16, default 8) */
  colors: number;
  /** Minimum region area threshold (50 = high detail, 200 = balanced, 500 = blocky) */
  minArea: number;
  /** Contour stroke width (0 - 5, default 1) */
  strokeWidth: number;
  /** Contour stroke color (default #333333) */
  strokeColor: string;
  /** Label font family */
  font: PbnFontFamily;
  /** Label text size multiplier (0.5 - 3.0, default 1.0) */
  textScale: number;
  /** Label text color (default #333333) */
  textColor: string;
  /** Canvas background color (default #ffffff) */
  bgColor: string;
  /** Global fill toggle when no per-layer override is set */
  fillAll: boolean;
  /** Optional per-layer overrides indexed 0..15 (sorted dark to light) */
  layerOverrides: PbnLayerOverride[];
}

export interface FilterSettings {
  mode: EngineMode;
  asciiPixel: AsciiPixelSettings;
  threshold: ThresholdSettings;
  dither: DitherSettings;
  jitter: JitterSettings;
  strokes: LayeredStrokesSettings;
  pbn: PbnSettings;
}

export interface FrameSettings {
  enabled: boolean;
  aspectRatio: AspectRatioMode;
  title: string;
  subtitle: string;
  showCoordinates: boolean;
  showSwatches: boolean;
  showCrosshairs: boolean;
  showTimestamp: boolean;
}

export interface FilterPreset {
  id: string;
  name: string;
  subtitle: string;
  accent: string;
  isCustom?: boolean;
  settings: FilterSettings;
  frame?: Partial<FrameSettings>;
}

export interface SampleScene {
  id: string;
  label: string;
  src: string;
  location: string;
}

export interface CapturedItem {
  id: string;
  type: 'photo' | 'video';
  url: string;
  originalUrl?: string;
  thumbUrl: string;
  mimeType: string;
  extension: string;
  presetName: string;
  paletteAccent: string;
  width: number;
  height: number;
  durationSec?: number;
  createdAt: number;
}
