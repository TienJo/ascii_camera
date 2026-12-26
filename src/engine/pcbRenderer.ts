import {PcbSettings} from '../types/camera';

function drawTeardrop(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  traceW: number,
  padR: number
) {
  if (traceW >= padR * 1.6) return;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;

  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;
  const taperLen = Math.min(padR * 1.5, len / 2.2);
  const w2 = traceW / 2;
  const tx = x1 + ux * taperLen;
  const ty = y1 + uy * taperLen;
  const p1x = tx + px * w2;
  const p1y = ty + py * w2;
  const p2x = tx - px * w2;
  const p2y = ty - py * w2;
  const angle = Math.atan2(dy, dx);
  const spread = Math.PI / 2.5;
  const c1x = x1 + Math.cos(angle + spread) * padR;
  const c1y = y1 + Math.sin(angle + spread) * padR;
  const c2x = x1 + Math.cos(angle - spread) * padR;
  const c2y = y1 + Math.sin(angle - spread) * padR;

  ctx.beginPath();
  ctx.moveTo(p1x, p1y);
  ctx.quadraticCurveTo(x1 + px * w2 * 2, y1 + py * w2 * 2, c2x, c2y);
  ctx.lineTo(c1x, c1y);
  ctx.quadraticCurveTo(x1 - px * w2 * 2, y1 - py * w2 * 2, p2x, p2y);
  ctx.closePath();
  ctx.fill();
}

function drawConnection(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  padDiameter: number
) {
  const padR = padDiameter / 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  drawTeardrop(ctx, x1, y1, x2, y2, w, padR);
  drawTeardrop(ctx, x2, y2, x1, y1, w, padR);
}

/**
 * Real-time Canvas 2D port of PCB_studio with a single batched grid sample per frame.
 */
export class PcbRenderer {
  private sampleCanvas: HTMLCanvasElement;
  private sampleCtx: CanvasRenderingContext2D;

  constructor() {
    this.sampleCanvas = document.createElement('canvas');
    const ctx = this.sampleCanvas.getContext('2d', {willReadFrequently: true});
    if (!ctx) {
      throw new Error('無法初始化 PCB 2D 採樣畫布');
    }
    this.sampleCtx = ctx;
  }

  public render(
    source: CanvasImageSource,
    sourceWidth: number,
    sourceHeight: number,
    targetCanvas: HTMLCanvasElement,
    targetWidth: number,
    targetHeight: number,
    settings: PcbSettings,
    mirror: boolean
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

    const ctx = targetCanvas.getContext('2d');
    if (!ctx) return;

    const scaleFactor = Math.max(targetWidth, targetHeight) / 960;
    const gridSize = Math.max(8, Math.round(settings.unitSize * scaleFactor));
    const padScale = settings.padScale;
    const bg = settings.boardColor || '#0a0a0a';

    const cols = Math.max(4, Math.ceil(targetWidth / gridSize));
    const rows = Math.max(4, Math.ceil(targetHeight / gridSize));

    if (this.sampleCanvas.width !== cols || this.sampleCanvas.height !== rows) {
      this.sampleCanvas.width = cols;
      this.sampleCanvas.height = rows;
    }

    // Cover-crop sample directly into cols x rows grid in one GPU-backed drawImage
    const sCtx = this.sampleCtx;
    sCtx.save();
    sCtx.setTransform(1, 0, 0, 1, 0, 0);
    sCtx.clearRect(0, 0, cols, rows);

    const canvasAspect = targetWidth / Math.max(targetHeight, 1);
    const sourceAspect = sourceWidth / Math.max(sourceHeight, 1);
    let sx = 0;
    let sy = 0;
    let sw = sourceWidth;
    let sh = sourceHeight;
    if (sourceAspect > canvasAspect) {
      sw = sourceHeight * canvasAspect;
      sx = (sourceWidth - sw) * 0.5;
    } else {
      sh = sourceWidth / canvasAspect;
      sy = (sourceHeight - sh) * 0.5;
    }

    if (mirror) {
      sCtx.translate(cols, 0);
      sCtx.scale(-1, 1);
    }
    sCtx.drawImage(source, sx, sy, sw, sh, 0, 0, cols, rows);
    sCtx.restore();

    const imgData = sCtx.getImageData(0, 0, cols, rows).data;
    const lumGrid = new Float32Array(cols * rows);
    for (let i = 0; i < cols * rows; i++) {
      const o = i * 4;
      lumGrid[i] =
        0.299 * imgData[o] + 0.587 * imgData[o + 1] + 0.114 * imgData[o + 2];
    }

    // Clear board
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, targetWidth, targetHeight);

    const activeCount = Math.max(
      2,
      Math.min(6, Math.round(settings.layerCount), settings.layers.length)
    );
    const descLayers = settings.layers
      .slice(0, activeCount)
      .sort((a, b) => b.threshold - a.threshold);
    const ascLayers = [...descLayers].reverse();

    const padDiameter = gridSize * padScale;
    const halfGrid = gridSize * 0.5;

    // 1. Render traces low-to-high with teardrop joints
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let lIdx = 0; lIdx < ascLayers.length; lIdx++) {
      const layer = ascLayers[lIdx];
      const traceW = Math.max(1, layer.width * scaleFactor);
      const minVal = layer.threshold;

      ctx.lineWidth = traceW;
      ctx.strokeStyle = layer.color;
      ctx.fillStyle = layer.color;

      for (let y = 0; y < rows; y++) {
        const rowOff = y * cols;
        const cy = y * gridSize + halfGrid;
        for (let x = 0; x < cols; x++) {
          const val = lumGrid[rowOff + x];
          if (val < minVal) continue;

          // Bucket check: skip if it belongs to a higher tier
          let belongsToHigher = false;
          for (let hIdx = lIdx + 1; hIdx < ascLayers.length; hIdx++) {
            if (val >= ascLayers[hIdx].threshold) {
              belongsToHigher = true;
              break;
            }
          }
          if (belongsToHigher) continue;

          const cx = x * gridSize + halfGrid;
          const vDR =
            x + 1 < cols && y + 1 < rows ? lumGrid[rowOff + cols + x + 1] : 0;
          const vDL =
            x - 1 >= 0 && y + 1 < rows ? lumGrid[rowOff + cols + x - 1] : 0;
          const vR = x + 1 < cols ? lumGrid[rowOff + x + 1] : 0;
          const vD = y + 1 < rows ? lumGrid[rowOff + cols + x] : 0;

          if (vDR >= minVal) {
            drawConnection(ctx, cx, cy, cx + gridSize, cy + gridSize, traceW, padDiameter);
          } else if (vDL >= minVal) {
            drawConnection(ctx, cx, cy, cx - gridSize, cy + gridSize, traceW, padDiameter);
          } else if (vR >= minVal) {
            drawConnection(ctx, cx, cy, cx + gridSize, cy, traceW, padDiameter);
          } else if (vD >= minVal) {
            drawConnection(ctx, cx, cy, cx, cy + gridSize, traceW, padDiameter);
          }
        }
      }
    }

    // 2. Render pads (top tier square, lower tiers circular) + drill holes
    const r = padDiameter * 0.5;
    const drillR = r * 0.35;

    for (let y = 0; y < rows; y++) {
      const rowOff = y * cols;
      const cy = y * gridSize + halfGrid;
      for (let x = 0; x < cols; x++) {
        const val = lumGrid[rowOff + x];
        let activeIdx = -1;
        for (let i = 0; i < descLayers.length; i++) {
          if (val >= descLayers[i].threshold) {
            activeIdx = i;
            break;
          }
        }
        if (activeIdx < 0) continue;

        const cx = x * gridSize + halfGrid;
        ctx.fillStyle = descLayers[activeIdx].color;
        ctx.beginPath();
        if (activeIdx === 0) {
          ctx.rect(cx - r, cy - r, r * 2, r * 2);
        } else {
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
        }
        ctx.fill();

        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.arc(cx, cy, drillR, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
