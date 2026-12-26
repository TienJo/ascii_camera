export type EngineMode = 'char' | 'pixel' | 'threshold' | 'dither' | 'jitter';

export type AspectRatioMode = 'auto' | '9:16' | '4:5' | '1:1' | '16:9';

export type MediaSourceMode = 'camera' | 'sample' | 'upload';

export type CaptureMode = 'photo' | 'video';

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

export interface FilterSettings {
  mode: EngineMode;
  asciiPixel: AsciiPixelSettings;
  threshold: ThresholdSettings;
  dither: DitherSettings;
  jitter: JitterSettings;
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
