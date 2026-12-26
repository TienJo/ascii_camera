import {PbnSettings} from '../types/camera';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length !== 6) return [51, 51, 51];
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return [51, 51, 51];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * High-precision, offline, zero-dependency real-time Paint-by-Numbers renderer.
 * Pipeline:
 *   1. Separable 3x3 box pre-blur to eliminate camera noise before quantization.
 *   2. Warm-started K-Means color clustering sorted by luminance (temporal stability).
 *   3. Fast-path majority smoothing + micro-island absorption (removes noisy confetti).
 *   4. Smooth diagonal Marching Squares iso-contour rendering (replaces blocky staircases).
 */
export class PbnRenderer {
  private workCanvas: HTMLCanvasElement;
  private workCtx: CanvasRenderingContext2D;
  private outCanvas: HTMLCanvasElement;
  private outCtx: CanvasRenderingContext2D;
  private prevCentroids: Float32Array | null = null;
  private prevK = 0;

  // Reusable typed buffers to avoid GC pauses during real-time camera preview
  private bufSize = 0;
  private blurTmp: Uint8ClampedArray = new Uint8ClampedArray(0);
  private blurRgb: Uint8ClampedArray = new Uint8ClampedArray(0);
  private labelMap: Uint8Array = new Uint8Array(0);
  private smoothMap: Uint8Array = new Uint8Array(0);
  private visited: Uint8Array = new Uint8Array(0);
  private queue: Int32Array = new Int32Array(0);

  constructor() {
    this.workCanvas = document.createElement('canvas');
    const wCtx = this.workCanvas.getContext('2d', {willReadFrequently: true});
    this.outCanvas = document.createElement('canvas');
    const oCtx = this.outCanvas.getContext('2d');
    if (!wCtx || !oCtx) {
      throw new Error('無法初始化 PBN 2D 畫布');
    }
    this.workCtx = wCtx;
    this.outCtx = oCtx;
  }

  private ensureBuffers(total: number) {
    if (this.bufSize === total) return;
    this.bufSize = total;
    this.blurTmp = new Uint8ClampedArray(total * 3);
    this.blurRgb = new Uint8ClampedArray(total * 3);
    this.labelMap = new Uint8Array(total);
    this.smoothMap = new Uint8Array(total);
    this.visited = new Uint8Array(total);
    this.queue = new Int32Array(total);
  }

  public render(
    source: CanvasImageSource,
    sourceWidth: number,
    sourceHeight: number,
    targetCanvas: HTMLCanvasElement,
    targetWidth: number,
    targetHeight: number,
    settings: PbnSettings,
    mirror: boolean,
    highQuality = false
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

    // Higher working resolution for fine organic contours (hair, eyes, lips)
    const maxWorkDim = highQuality ? 760 : 320;
    const scale = maxWorkDim / Math.max(targetWidth, targetHeight);
    const w = Math.max(48, Math.round(targetWidth * scale));
    const h = Math.max(48, Math.round(targetHeight * scale));
    const total = w * h;

    this.ensureBuffers(total);

    if (this.workCanvas.width !== w || this.workCanvas.height !== h) {
      this.workCanvas.width = w;
      this.workCanvas.height = h;
    }
    if (this.outCanvas.width !== w || this.outCanvas.height !== h) {
      this.outCanvas.width = w;
      this.outCanvas.height = h;
    }

    // Cover-crop source onto working buffer
    const wCtx = this.workCtx;
    wCtx.save();
    wCtx.setTransform(1, 0, 0, 1, 0, 0);
    wCtx.clearRect(0, 0, w, h);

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
      wCtx.translate(w, 0);
      wCtx.scale(-1, 1);
    }
    wCtx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
    wCtx.restore();

    const data = wCtx.getImageData(0, 0, w, h).data;
    const blurTmp = this.blurTmp;
    const blurRgb = this.blurRgb;

    // 1. Separable 3-tap box blur (smooths sensor grain so contours stay flowing)
    for (let y = 0; y < h; y++) {
      const ro = y * w;
      for (let x = 0; x < w; x++) {
        const xm = x > 0 ? x - 1 : 0;
        const xp = x < w - 1 ? x + 1 : w - 1;
        const o0 = (ro + xm) * 4;
        const o1 = (ro + x) * 4;
        const o2 = (ro + xp) * 4;
        const t = (ro + x) * 3;
        blurTmp[t] = (data[o0] + (data[o1] << 1) + data[o2]) >> 2;
        blurTmp[t + 1] = (data[o0 + 1] + (data[o1 + 1] << 1) + data[o2 + 1]) >> 2;
        blurTmp[t + 2] = (data[o0 + 2] + (data[o1 + 2] << 1) + data[o2 + 2]) >> 2;
      }
    }
    for (let y = 0; y < h; y++) {
      const ym = (y > 0 ? y - 1 : 0) * w;
      const y0 = y * w;
      const yp = (y < h - 1 ? y + 1 : h - 1) * w;
      for (let x = 0; x < w; x++) {
        const t0 = (ym + x) * 3;
        const t1 = (y0 + x) * 3;
        const t2 = (yp + x) * 3;
        blurRgb[t1] = (blurTmp[t0] + (blurTmp[t1] << 1) + blurTmp[t2]) >> 2;
        blurRgb[t1 + 1] =
          (blurTmp[t0 + 1] + (blurTmp[t1 + 1] << 1) + blurTmp[t2 + 1]) >> 2;
        blurRgb[t1 + 2] =
          (blurTmp[t0 + 2] + (blurTmp[t1 + 2] << 1) + blurTmp[t2 + 2]) >> 2;
      }
    }

    // 2. Warm-started K-Means clustering
    const k = Math.max(2, Math.min(10, Math.round(settings.colors)));
    const centroids = new Float32Array(k * 3);
    if (this.prevCentroids && this.prevK === k) {
      centroids.set(this.prevCentroids);
    } else {
      for (let i = 0; i < k; i++) {
        const v = (i / Math.max(1, k - 1)) * 255;
        centroids[i * 3] = v;
        centroids[i * 3 + 1] = v;
        centroids[i * 3 + 2] = v;
      }
    }

    const sumR = new Float32Array(k);
    const sumG = new Float32Array(k);
    const sumB = new Float32Array(k);
    const counts = new Uint32Array(k);

    const iterations = highQuality ? 5 : 2;
    const sampleStride = highQuality ? 3 : 5;

    for (let iter = 0; iter < iterations; iter++) {
      sumR.fill(0);
      sumG.fill(0);
      sumB.fill(0);
      counts.fill(0);

      for (let i = 0; i < total; i += sampleStride) {
        const o = i * 3;
        const r = blurRgb[o];
        const g = blurRgb[o + 1];
        const b = blurRgb[o + 2];

        let best = 0;
        let bestDist = Infinity;
        for (let c = 0; c < k; c++) {
          const dr = r - centroids[c * 3];
          const dg = g - centroids[c * 3 + 1];
          const db = b - centroids[c * 3 + 2];
          const d = dr * dr + dg * dg + db * db;
          if (d < bestDist) {
            bestDist = d;
            best = c;
          }
        }
        sumR[best] += r;
        sumG[best] += g;
        sumB[best] += b;
        counts[best]++;
      }

      for (let c = 0; c < k; c++) {
        if (counts[c] > 0) {
          centroids[c * 3] = sumR[c] / counts[c];
          centroids[c * 3 + 1] = sumG[c] / counts[c];
          centroids[c * 3 + 2] = sumB[c] / counts[c];
        }
      }
    }

    // Sort clusters by luminance so IDs (1..K) stay rock-steady across frames
    const order = Array.from({length: k}, (_, i) => i);
    order.sort((a, b) => {
      const la =
        0.299 * centroids[a * 3] +
        0.587 * centroids[a * 3 + 1] +
        0.114 * centroids[a * 3 + 2];
      const lb =
        0.299 * centroids[b * 3] +
        0.587 * centroids[b * 3 + 1] +
        0.114 * centroids[b * 3 + 2];
      return la - lb;
    });

    const sortedCentroids = new Float32Array(k * 3);
    for (let i = 0; i < k; i++) {
      const srcIdx = order[i];
      sortedCentroids[i * 3] = centroids[srcIdx * 3];
      sortedCentroids[i * 3 + 1] = centroids[srcIdx * 3 + 1];
      sortedCentroids[i * 3 + 2] = centroids[srcIdx * 3 + 2];
    }
    this.prevCentroids = sortedCentroids;
    this.prevK = k;

    const labelMap = this.labelMap;
    for (let i = 0; i < total; i++) {
      const o = i * 3;
      const r = blurRgb[o];
      const g = blurRgb[o + 1];
      const b = blurRgb[o + 2];
      let best = 0;
      let bestDist = Infinity;
      for (let c = 0; c < k; c++) {
        const dr = r - sortedCentroids[c * 3];
        const dg = g - sortedCentroids[c * 3 + 1];
        const db = b - sortedCentroids[c * 3 + 2];
        const d = dr * dr + dg * dg + db * db;
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
      labelMap[i] = best;
    }

    // 3. Fast-path 3x3 majority smoothing (emulates medianBlur cleanly)
    const smoothMap = this.smoothMap;
    const freq = new Uint8Array(k);
    const smoothPasses = highQuality ? 2 : 1;

    for (let pass = 0; pass < smoothPasses; pass++) {
      const srcMap = pass === 0 ? labelMap : smoothMap;
      const dstMap = pass === 0 ? smoothMap : labelMap;
      for (let y = 0; y < h; y++) {
        const ro = y * w;
        for (let x = 0; x < w; x++) {
          const idx = ro + x;
          const center = srcMap[idx];
          if (x === 0 || y === 0 || x === w - 1 || y === h - 1) {
            dstMap[idx] = center;
            continue;
          }
          const l = srcMap[idx - 1];
          const r = srcMap[idx + 1];
          const u = srcMap[idx - w];
          const d = srcMap[idx + w];
          // Fast-path: skip uniform interior pixels (~80% of frame)
          if (center === l && center === r && center === u && center === d) {
            dstMap[idx] = center;
            continue;
          }
          freq.fill(0);
          freq[srcMap[idx - w - 1]]++;
          freq[u]++;
          freq[srcMap[idx - w + 1]]++;
          freq[l]++;
          freq[center]++;
          freq[r]++;
          freq[srcMap[idx + w - 1]]++;
          freq[d]++;
          freq[srcMap[idx + w + 1]]++;

          let bestLbl = center;
          let bestCnt = freq[center];
          for (let c = 0; c < k; c++) {
            if (freq[c] > bestCnt) {
              bestCnt = freq[c];
              bestLbl = c;
            }
          }
          dstMap[idx] = bestLbl;
        }
      }
    }
    const finalMap = smoothPasses % 2 === 0 ? labelMap : smoothMap;

    // 4. Connected components: absorb tiny noisy specks & collect label centroids
    const visited = this.visited;
    visited.fill(0);
    const queue = this.queue;
    const minAreaPx = Math.max(
      16,
      Math.round((settings.minArea / 200) * (total / 950))
    );
    const absorbMaxPx = Math.max(4, Math.round(total / 4200));
    const regionLabels: {x: number; y: number; id: number}[] = [];

    for (let i = 0; i < total; i++) {
      if (visited[i]) continue;
      const cid = finalMap[i];
      let head = 0;
      let tail = 0;
      queue[tail++] = i;
      visited[i] = 1;
      let sxAcc = 0;
      let syAcc = 0;
      let neighborHint = -1;
      const neighborFreq = freq;
      neighborFreq.fill(0);

      while (head < tail) {
        const p = queue[head++];
        const py = Math.floor(p / w);
        const px = p - py * w;
        sxAcc += px;
        syAcc += py;

        if (px + 1 < w) {
          const np = p + 1;
          const nc = finalMap[np];
          if (nc === cid) {
            if (!visited[np]) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          } else if (tail <= absorbMaxPx) {
            neighborFreq[nc]++;
            neighborHint = nc;
          }
        }
        if (px - 1 >= 0) {
          const np = p - 1;
          const nc = finalMap[np];
          if (nc === cid) {
            if (!visited[np]) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          } else if (tail <= absorbMaxPx) {
            neighborFreq[nc]++;
            neighborHint = nc;
          }
        }
        if (py + 1 < h) {
          const np = p + w;
          const nc = finalMap[np];
          if (nc === cid) {
            if (!visited[np]) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          } else if (tail <= absorbMaxPx) {
            neighborFreq[nc]++;
            neighborHint = nc;
          }
        }
        if (py - 1 >= 0) {
          const np = p - w;
          const nc = finalMap[np];
          if (nc === cid) {
            if (!visited[np]) {
              visited[np] = 1;
              queue[tail++] = np;
            }
          } else if (tail <= absorbMaxPx) {
            neighborFreq[nc]++;
            neighborHint = nc;
          }
        }
      }

      if (tail < absorbMaxPx && neighborHint >= 0) {
        // Absorb tiny confetti speck into its dominant neighboring color
        let bestN = neighborHint;
        let bestNCnt = 0;
        for (let c = 0; c < k; c++) {
          if (c !== cid && neighborFreq[c] > bestNCnt) {
            bestNCnt = neighborFreq[c];
            bestN = c;
          }
        }
        for (let q = 0; q < tail; q++) {
          finalMap[queue[q]] = bestN;
        }
      } else if (tail >= minAreaPx) {
        let lx = sxAcc / tail;
        let ly = syAcc / tail;
        const cx = Math.max(0, Math.min(w - 1, Math.round(lx)));
        const cy = Math.max(0, Math.min(h - 1, Math.round(ly)));
        // If centroid falls outside a curved/C-shaped region, snap to closest interior pixel
        if (finalMap[cy * w + cx] !== cid) {
          let bestDist = Infinity;
          const step = tail > 600 ? Math.floor(tail / 300) : 1;
          for (let q = 0; q < tail; q += step) {
            const p = queue[q];
            const py = Math.floor(p / w);
            const px = p - py * w;
            const dx = px - lx;
            const dy = py - ly;
            const d = dx * dx + dy * dy;
            if (d < bestDist) {
              bestDist = d;
              lx = px;
              ly = py;
            }
          }
        }
        regionLabels.push({
          x: (lx + 0.5) / w,
          y: (ly + 0.5) / h,
          id: cid,
        });
      }
    }

    // 5. Build filled color layer
    const bgRgb = hexToRgb(settings.bgColor || '#ffffff');
    const fillPalette: [number, number, number][] = [];
    const fillEnabled: boolean[] = [];
    const labelText: string[] = [];

    for (let i = 0; i < k; i++) {
      const ov = settings.layerOverrides[i];
      if (ov?.color) {
        fillPalette.push(hexToRgb(ov.color));
      } else {
        fillPalette.push([
          Math.round(sortedCentroids[i * 3]),
          Math.round(sortedCentroids[i * 3 + 1]),
          Math.round(sortedCentroids[i * 3 + 2]),
        ]);
      }
      fillEnabled.push(ov?.fill !== undefined ? ov.fill : settings.fillAll);
      labelText.push(ov?.label !== undefined ? ov.label : String(i + 1));
    }

    const outImg = this.outCtx.createImageData(w, h);
    const out = outImg.data;
    for (let i = 0; i < total; i++) {
      const cid = finalMap[i];
      const o = i * 4;
      if (fillEnabled[cid]) {
        const fc = fillPalette[cid];
        out[o] = fc[0];
        out[o + 1] = fc[1];
        out[o + 2] = fc[2];
      } else {
        out[o] = bgRgb[0];
        out[o + 1] = bgRgb[1];
        out[o + 2] = bgRgb[2];
      }
      out[o + 3] = 255;
    }

    this.outCtx.putImageData(outImg, 0, 0);

    ctx.fillStyle = settings.bgColor || '#ffffff';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.outCanvas, 0, 0, targetWidth, targetHeight);

    // 6. Smooth diagonal Marching Squares iso-contour rendering
    if (settings.strokeWidth > 0) {
      const scaleX = targetWidth / w;
      const scaleY = targetHeight / h;
      const lineUnit = Math.max(0.9, targetWidth / 460);

      ctx.beginPath();
      for (let y = 0; y < h - 1; y++) {
        const ro = y * w;
        const roNext = ro + w;
        const yTop = (y + 0.5) * scaleY;
        const yMid = (y + 1.0) * scaleY;
        const yBot = (y + 1.5) * scaleY;

        for (let x = 0; x < w - 1; x++) {
          const a = finalMap[ro + x];
          const b = finalMap[ro + x + 1];
          const c = finalMap[roNext + x];
          const d = finalMap[roNext + x + 1];

          if (a === b && b === c && c === d) continue;

          const xLeft = (x + 0.5) * scaleX;
          const xMid = (x + 1.0) * scaleX;
          const xRight = (x + 1.5) * scaleX;

          const diffTop = a !== b;
          const diffRight = b !== d;
          const diffBottom = c !== d;
          const diffLeft = a !== c;
          const diffCount =
            (diffTop ? 1 : 0) +
            (diffRight ? 1 : 0) +
            (diffBottom ? 1 : 0) +
            (diffLeft ? 1 : 0);

          if (diffCount === 2) {
            // Smooth diagonal corner cut or straight midline segment
            if (diffTop && diffLeft) {
              ctx.moveTo(xMid, yTop);
              ctx.lineTo(xLeft, yMid);
            } else if (diffTop && diffRight) {
              ctx.moveTo(xMid, yTop);
              ctx.lineTo(xRight, yMid);
            } else if (diffLeft && diffBottom) {
              ctx.moveTo(xLeft, yMid);
              ctx.lineTo(xMid, yBot);
            } else if (diffRight && diffBottom) {
              ctx.moveTo(xRight, yMid);
              ctx.lineTo(xMid, yBot);
            } else if (diffLeft && diffRight) {
              ctx.moveTo(xLeft, yMid);
              ctx.lineTo(xRight, yMid);
            } else if (diffTop && diffBottom) {
              ctx.moveTo(xMid, yTop);
              ctx.lineTo(xMid, yBot);
            }
          } else {
            // 3- or 4-label junction / saddle: route edge midpoints smoothly through center
            if (diffTop) {
              ctx.moveTo(xMid, yTop);
              ctx.lineTo(xMid, yMid);
            }
            if (diffRight) {
              ctx.moveTo(xRight, yMid);
              ctx.lineTo(xMid, yMid);
            }
            if (diffBottom) {
              ctx.moveTo(xMid, yBot);
              ctx.lineTo(xMid, yMid);
            }
            if (diffLeft) {
              ctx.moveTo(xLeft, yMid);
              ctx.lineTo(xMid, yMid);
            }
          }
        }
      }

      ctx.strokeStyle = settings.strokeColor || '#333333';
      ctx.lineWidth = settings.strokeWidth * lineUnit;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // 7. Draw crisp number labels at region centroids
    const baseSize = Math.max(9, targetWidth / 76);
    const finalSize = baseSize * settings.textScale;
    ctx.font = `bold ${finalSize}px ${settings.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = settings.textColor || '#333333';
    ctx.strokeStyle = settings.bgColor || '#ffffff';
    ctx.lineWidth = Math.max(2, finalSize * 0.25);

    const anyFilled = fillEnabled.some(Boolean);
    const useHalo = settings.strokeWidth > 0 || anyFilled;
    for (let i = 0; i < regionLabels.length; i++) {
      const rl = regionLabels[i];
      const txt = labelText[rl.id];
      if (!txt) continue;
      const lx = rl.x * targetWidth;
      const ly = rl.y * targetHeight;
      if (useHalo) {
        ctx.strokeText(txt, lx, ly);
      }
      ctx.fillText(txt, lx, ly);
    }
  }
}
