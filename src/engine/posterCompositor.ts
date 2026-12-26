import {
  ASPECT_RATIO_OPTIONS,
  getActiveAccentColor,
  getActiveSwatches,
} from '../data/presets';
import {AspectRatioMode, FilterSettings, FrameSettings} from '../types/camera';

export function computeCanvasDimensions(
  aspectRatio: AspectRatioMode,
  sourceWidth: number,
  sourceHeight: number,
  maxLongEdge: number
): {width: number; height: number} {
  const option = ASPECT_RATIO_OPTIONS.find((item) => item.id === aspectRatio);
  const ratio =
    option && option.ratio !== null
      ? option.ratio
      : sourceWidth > 0 && sourceHeight > 0
        ? sourceWidth / sourceHeight
        : 4 / 5;

  let width: number;
  let height: number;
  if (ratio >= 1) {
    width = maxLongEdge;
    height = Math.round(maxLongEdge / ratio);
  } else {
    height = maxLongEdge;
    width = Math.round(maxLongEdge * ratio);
  }

  width = Math.max(2, width - (width % 2));
  height = Math.max(2, height - (height % 2));
  return {width, height};
}

function formatTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  arm: number,
  color: string,
  lineWidth: number
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(x - arm, y);
  ctx.lineTo(x + arm, y);
  ctx.moveTo(x, y - arm);
  ctx.lineTo(x, y + arm);
  ctx.stroke();
  ctx.restore();
}

function getModeSpecLabel(settings: FilterSettings): string {
  if (settings.mode === 'threshold') {
    return `THRESHOLD ${Math.round(settings.threshold.threshold)}  ·  EXP ${settings.threshold.exposure.toFixed(1)}`;
  }
  if (settings.mode === 'dither') {
    return `DITHER ${settings.dither.filterType.toUpperCase()}  ·  ${settings.dither.ditherAmount.toFixed(1)}`;
  }
  if (settings.mode === 'jitter') {
    return `FLUID ${settings.jitter.style.toUpperCase()}  ·  JIT ${Math.round(settings.jitter.positionJitter * 100)}%`;
  }
  if (settings.mode === 'strokes') {
    return `STROKES  ·  ${settings.strokes.layerCount} LVL  ·  ${settings.strokes.lineWidth}PX`;
  }
  if (settings.mode === 'pcb') {
    return `PCB  ·  ${settings.pcb.layerCount} TIER  ·  ${settings.pcb.unitSize}PX`;
  }
  if (settings.mode === 'pbn') {
    return `PBN  ·  ${settings.pbn.colors} COL`;
  }
  const modeTag = settings.mode === 'pixel' ? 'PIXEL 5×5' : 'CHAR';
  return `${modeTag}  ·  ${settings.asciiPixel.levels} LVL  ·  ${Math.round(settings.asciiPixel.unitSize)}PX`;
}

export function composePosterFrame(
  ctx: CanvasRenderingContext2D,
  asciiCanvas: HTMLCanvasElement,
  filterSettings: FilterSettings,
  frameSettings: FrameSettings,
  coordinatesText: string,
  now = new Date()
) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const accent = getActiveAccentColor(filterSettings);
  const swatches = getActiveSwatches(filterSettings);

  ctx.fillStyle = '#09090B';
  ctx.fillRect(0, 0, W, H);

  if (!frameSettings.enabled) {
    ctx.drawImage(asciiCanvas, 0, 0, W, H);
    return;
  }

  const unit = Math.min(W, H);
  const padX = Math.round(unit * 0.048);
  const headerH = Math.round(unit * 0.072);
  const footerH = Math.round(unit * 0.112);

  const imgX = padX;
  const imgY = padX + headerH;
  const imgW = W - padX * 2;
  const imgH = H - padX * 2 - headerH - footerH;

  const strokeW = Math.max(1, Math.round(unit * 0.002));
  ctx.strokeStyle = 'rgba(244, 244, 245, 0.22)';
  ctx.lineWidth = strokeW;
  ctx.strokeRect(
    imgX - strokeW,
    imgY - strokeW,
    imgW + strokeW * 2,
    imgH + strokeW * 2
  );

  ctx.save();
  ctx.beginPath();
  ctx.rect(imgX, imgY, imgW, imgH);
  ctx.clip();
  ctx.drawImage(asciiCanvas, imgX, imgY, imgW, imgH);

  if (frameSettings.showCrosshairs) {
    const chInset = Math.round(unit * 0.045);
    const chArm = Math.round(unit * 0.018);
    const chColor = 'rgba(255, 255, 255, 0.72)';
    const chLw = Math.max(1.2, unit * 0.0024);

    drawCrosshair(ctx, imgX + chInset, imgY + chInset, chArm, chColor, chLw);
    drawCrosshair(ctx, imgX + imgW - chInset, imgY + chInset, chArm, chColor, chLw);
    drawCrosshair(ctx, imgX + chInset, imgY + imgH - chInset, chArm, chColor, chLw);
    drawCrosshair(
      ctx,
      imgX + imgW - chInset,
      imgY + imgH - chInset,
      chArm,
      chColor,
      chLw
    );

    ctx.fillStyle = accent;
    ctx.fillRect(
      imgX,
      imgY,
      Math.round(unit * 0.065),
      Math.max(3, Math.round(unit * 0.006))
    );
  }
  ctx.restore();

  const topMidY = padX + headerH * 0.48;
  const labelSize = Math.max(10, Math.round(unit * 0.021));
  const smallSize = Math.max(9, Math.round(unit * 0.017));

  ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.fillRect(
    padX,
    topMidY - Math.round(unit * 0.009),
    Math.round(unit * 0.012),
    Math.round(unit * 0.018)
  );

  ctx.font = `600 ${labelSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = '#F4F4F5';
  ctx.textAlign = 'left';
  ctx.fillText(
    (frameSettings.subtitle || 'REALTIME CAPTURE').toUpperCase(),
    padX + Math.round(unit * 0.024),
    topMidY
  );

  ctx.font = `500 ${smallSize}px "JetBrains Mono", monospace`;
  ctx.fillStyle = 'rgba(244, 244, 245, 0.65)';
  ctx.textAlign = 'right';
  ctx.fillText(getModeSpecLabel(filterSettings), W - padX, topMidY);

  const footerTop = imgY + imgH + Math.round(unit * 0.02);
  const titleSize = Math.max(18, Math.round(unit * 0.056));

  ctx.font = `700 ${titleSize}px "Barlow Condensed", "PingFang TC", sans-serif`;
  ctx.fillStyle = '#F4F4F5';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(
    (frameSettings.title || 'OU / PROCESS').toUpperCase(),
    padX,
    footerTop
  );

  const metaY = H - padX - Math.round(unit * 0.014);
  const metaItems: string[] = [];
  if (frameSettings.showCoordinates && coordinatesText) {
    metaItems.push(coordinatesText);
  }
  if (frameSettings.showTimestamp) {
    metaItems.push(formatTimestamp(now));
  }

  if (metaItems.length > 0) {
    ctx.font = `500 ${smallSize}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(244, 244, 245, 0.62)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(metaItems.join('   /   '), padX, metaY);
  }

  if (frameSettings.showSwatches) {
    const swSize = Math.max(10, Math.round(unit * 0.022));
    const swGap = Math.max(3, Math.round(unit * 0.008));
    const totalW = swatches.length * swSize + (swatches.length - 1) * swGap;
    const startX = W - padX - totalW;
    const swY = footerTop + Math.round(titleSize * 0.28);

    swatches.forEach((hex, idx) => {
      ctx.fillStyle = hex;
      ctx.fillRect(startX + idx * (swSize + swGap), swY, swSize, swSize);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = Math.max(1, unit * 0.0014);
      ctx.strokeRect(startX + idx * (swSize + swGap), swY, swSize, swSize);
    });

    const barY = swY + swSize + Math.round(unit * 0.016);
    const barH = Math.max(4, Math.round(unit * 0.009));
    ctx.save();
    ctx.beginPath();
    ctx.rect(startX, barY, totalW, barH);
    ctx.clip();
    ctx.fillStyle = 'rgba(244,244,245,0.12)';
    ctx.fillRect(startX, barY, totalW, barH);
    ctx.fillStyle = accent;
    for (let sx = startX - barH; sx < startX + totalW + barH; sx += barH * 2.2) {
      ctx.beginPath();
      ctx.moveTo(sx, barY + barH);
      ctx.lineTo(sx + barH * 0.9, barY);
      ctx.lineTo(sx + barH * 1.9, barY);
      ctx.lineTo(sx + barH, barY + barH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

export function drawOriginalSnapshot(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  mirror: boolean
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(targetWidth, 1280);
  const scale = canvas.width / targetWidth;
  canvas.height = Math.round(targetHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const canvasAspect = canvas.width / Math.max(canvas.height, 1);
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

  ctx.save();
  if (mirror) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  ctx.restore();

  return canvas.toDataURL('image/jpeg', 0.86);
}
