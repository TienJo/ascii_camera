import {DitherFilterType, DitherSettings} from '../types/camera';

// Exact palettes from user's dither_2_5e8dc5fb.html
const PAL_CUSTOM: [number, number, number][] = [
  [255, 255, 255],
  [0, 0, 0],
  [33, 42, 56],
  [57, 71, 89],
  [230, 188, 172],
  [166, 106, 80],
  [128, 80, 144],
  [160, 112, 176],
];

const PAL_8BIT: [number, number, number][] = [
  [0, 0, 0],
  [255, 255, 255],
  [255, 0, 0],
  [0, 255, 0],
  [0, 0, 255],
  [255, 255, 0],
  [255, 0, 255],
  [0, 255, 255],
  [128, 128, 128],
  [128, 0, 0],
  [128, 128, 0],
  [0, 128, 0],
];

const PAL_EMERALD: [number, number, number][] = [
  [15, 56, 15],
  [48, 98, 48],
  [139, 172, 15],
  [155, 188, 15],
];

function findClosestColor(
  r: number,
  g: number,
  b: number,
  type: DitherFilterType
): [number, number, number] {
  if (type === 'grayscale') {
    const v = r * 0.299 + g * 0.587 + b * 0.114;
    const stepped = Math.round(v / 64) * 64;
    return [stepped, stepped, stepped];
  }
  if (
    type === 'adaptive' ||
    type === 'waveform' ||
    type === 'rgbsplit' ||
    type === 'scanline'
  ) {
    return [
      Math.round(r / 64) * 64,
      Math.round(g / 64) * 64,
      Math.round(b / 64) * 64,
    ];
  }

  let pal = PAL_CUSTOM;
  if (type === 'retro8') pal = PAL_8BIT;
  if (type === 'emerald') pal = PAL_EMERALD;

  let min = Infinity;
  let chosen = pal[0];
  for (let i = 0; i < pal.length; i++) {
    const c = pal[i];
    const dr = r - c[0];
    const dg = g - c[1];
    const db = b - c[2];
    const d = dr * dr + dg * dg + db * db;
    if (d < min) {
      min = d;
      chosen = c;
    }
  }
  return chosen;
}

/**
 * Exact Floyd-Steinberg error-diffusion renderer ported from user's dither_2_5e8dc5fb.html.
 * Renders center-cropped source into a reusable offscreen work canvas and outputs crisp
 * nearest-neighbor pixelated image to targetCanvas.
 */
export class DitherRenderer {
  private workCanvas: HTMLCanvasElement;
  private workCtx: CanvasRenderingContext2D;

  constructor() {
    this.workCanvas = document.createElement('canvas');
    const ctx = this.workCanvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) {
      throw new Error('無法初始化 Dither 畫布');
    }
    this.workCtx = ctx;
  }

  public render(
    source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    sourceWidth: number,
    sourceHeight: number,
    targetCanvas: HTMLCanvasElement,
    targetWidth: number,
    targetHeight: number,
    settings: DitherSettings,
    mirror = false,
    timeSec = 0,
    isHighResExport = false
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
      targetCanvas.width !== targetWidth ||
      targetCanvas.height !== targetHeight
    ) {
      targetCanvas.width = targetWidth;
      targetCanvas.height = targetHeight;
    }

    // Keep live camera super smooth while matching full pixelSize ratio on high-res export
    const pSize = Math.max(1, Math.round(settings.pixelSize));
    const maxPreviewCells = isHighResExport ? 960 : 320;
    const rawW = Math.max(16, Math.floor(targetWidth / pSize));
    const rawH = Math.max(16, Math.floor(targetHeight / pSize));
    const downscale = Math.min(1, maxPreviewCells / Math.max(rawW, rawH));

    const w = Math.max(16, Math.floor(rawW * downscale));
    const h = Math.max(16, Math.floor(rawH * downscale));

    if (this.workCanvas.width !== w || this.workCanvas.height !== h) {
      this.workCanvas.width = w;
      this.workCanvas.height = h;
    }

    // Center-crop calculation matching mapCoverUv
    const targetAspect = targetWidth / Math.max(targetHeight, 1);
    const sourceAspect = sourceWidth / Math.max(sourceHeight, 1);
    let sx = 0;
    let sy = 0;
    let sw = sourceWidth;
    let sh = sourceHeight;

    if (sourceAspect > targetAspect) {
      sw = sourceHeight * targetAspect;
      sx = (sourceWidth - sw) * 0.5;
    } else {
      sh = sourceWidth / targetAspect;
      sy = (sourceHeight - sh) * 0.5;
    }

    const ctx = this.workCtx;
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);

    if (mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }

    ctx.filter = `contrast(${settings.contrast})`;

    if (settings.filterType === 'waveform') {
      const sliceH = sh / h;
      const phase = timeSec * 3.0;
      for (let i = 0; i < h; i++) {
        const xOffset = Math.sin(i * 0.2 + phase) * 5;
        ctx.drawImage(
          source,
          sx,
          sy + i * sliceH,
          sw,
          sliceH,
          xOffset,
          i,
          w,
          1
        );
      }
    } else {
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    }

    ctx.filter = 'none';
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const dither = settings.ditherAmount;
    const filter = settings.filterType;

    // Exact Floyd-Steinberg error diffusion loop
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        let r = data[i];
        const g = data[i + 1];
        let b = data[i + 2];

        if (filter === 'rgbsplit' && x > 2 && x < w - 2) {
          r = data[i - 8];
          b = data[i + 8];
        }

        const closest = findClosestColor(r, g, b, filter);

        if (filter === 'scanline' && y % 2 === 0) {
          data[i] = closest[0] * 0.7;
          data[i + 1] = closest[1] * 0.7;
          data[i + 2] = closest[2] * 0.7;
        } else {
          data[i] = closest[0];
          data[i + 1] = closest[1];
          data[i + 2] = closest[2];
        }

        const er = (r - closest[0]) * dither;
        const eg = (g - closest[1]) * dither;
        const eb = (b - closest[2]) * dither;

        // 7/16 right, 3/16 bottom-left, 5/16 bottom, 1/16 bottom-right
        if (x + 1 < w) {
          const ri = i + 4;
          data[ri] += er * 0.4375;
          data[ri + 1] += eg * 0.4375;
          data[ri + 2] += eb * 0.4375;
        }
        if (y + 1 < h) {
          if (x > 0) {
            const bli = i + (w - 1) * 4;
            data[bli] += er * 0.1875;
            data[bli + 1] += eg * 0.1875;
            data[bli + 2] += eb * 0.1875;
          }
          const bi = i + w * 4;
          data[bi] += er * 0.3125;
          data[bi + 1] += eg * 0.3125;
          data[bi + 2] += eb * 0.3125;
          if (x + 1 < w) {
            const bri = i + (w + 1) * 4;
            data[bri] += er * 0.0625;
            data[bri + 1] += eg * 0.0625;
            data[bri + 2] += eb * 0.0625;
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);

    const outCtx = targetCanvas.getContext('2d');
    if (outCtx) {
      outCtx.imageSmoothingEnabled = false;
      outCtx.drawImage(this.workCanvas, 0, 0, targetWidth, targetHeight);
      outCtx.imageSmoothingEnabled = true;
    }
  }
}
