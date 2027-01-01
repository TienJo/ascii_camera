import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {Sun} from 'lucide-react';
import {AsciiShaderEngine} from '../engine/asciiShader';
import {DitherRenderer} from '../engine/ditherRenderer';
import {FilmShaderEngine} from '../engine/filmShader';
import {PbnRenderer} from '../engine/pbnRenderer';
import {
  composePosterFrame,
  computeCanvasDimensions,
  drawOriginalSnapshot,
} from '../engine/posterCompositor';
import {
  CameraLensInfo,
  FilmSettings,
  FilterSettings,
  FrameSettings,
  MediaSourceMode,
  WorkspaceMode,
} from '../types/camera';

declare global {
  interface Window {
    AndroidCameraBridge?: {
      hasCameraPermission: () => boolean;
      requestCameraPermission: () => void;
      isNativeCameraSupported?: () => boolean;
      getCameraLensesJson?: () => string;
      startNativeCamera?: (lensId: string, initialZoom: number) => boolean;
      stopNativeCamera?: () => void;
      setNativeZoom?: (zoom: number) => string;
      triggerNativeFocus?: (normX: number, normY: number) => void;
      getNativeCameraStateJson?: () => string;
    };
  }
}

interface NativeCameraLens {
  cameraId: string;
  facing: 'environment' | 'user';
  eqMm: number;
  multiplier: number;
  minZoom: number;
  maxZoom: number;
  isTopLevel: boolean;
  isLogical?: boolean;
  isVirtualZoomStop?: boolean;
  canOpenDirectly?: boolean;
  parentLogicalId?: string;
  source?: string;
  physicalIds?: string[];
}

interface NativeCameraState {
  running?: boolean;
  activeCameraId?: string;
  requestedId?: string;
  facing?: 'environment' | 'user';
  activeLensMult?: number;
  minZoom?: number;
  maxZoom?: number;
  hasHwZoom?: boolean;
  appliedHwZoom?: number;
  frameSeq?: number;
  width?: number;
  height?: number;
  rotationDeg?: number;
  mirror?: boolean;
  error?: string;
}

function isNativeCameraMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(window.AndroidCameraBridge?.isNativeCameraSupported?.());
  } catch {
    return false;
  }
}

export interface ZoomCapabilities {
  min: number;
  max: number;
  step: number;
  hasHwZoom: boolean;
  opticalStops?: number[];
}

export interface PhotoCaptureResult {
  blob: Blob;
  thumbUrl: string;
  originalUrl: string;
  width: number;
  height: number;
}

export interface VideoCaptureResult {
  blob: Blob;
  mimeType: string;
  extension: string;
  thumbUrl: string;
  width: number;
  height: number;
  durationSec: number;
}

export interface CameraCanvasHandle {
  capturePhoto: () => Promise<PhotoCaptureResult | null>;
  exportDitherSequence: (
    onProgress?: (current: number, total: number) => void
  ) => Promise<number>;
  startRecording: () => boolean;
  stopRecording: () => Promise<VideoCaptureResult | null>;
  resetEvBias: () => void;
}

interface CameraCanvasProps {
  sourceMode: MediaSourceMode;
  sampleSrc: string;
  uploadedUrl: string | null;
  uploadedKind: 'image' | 'video' | null;
  facingMode: 'environment' | 'user';
  selectedDeviceId?: string | null;
  activeLensMultiplier?: number;
  zoom?: number;
  cameraRetryKey?: number;
  isPaused?: boolean;
  workspaceMode?: WorkspaceMode;
  filmSettings?: FilmSettings;
  filterSettings: FilterSettings;
  frameSettings: FrameSettings;
  coordinatesText: string;
  onCameraError: (message: string) => void;
  onCameraReady: () => void;
  onLensesDetected?: (lenses: CameraLensInfo[]) => void;
  onZoomCapabilities?: (caps: ZoomCapabilities) => void;
  onActiveDeviceChange?: (deviceId: string | null) => void;
  onFpsUpdate?: (fps: number) => void;
  onFrameAspectChange?: (ratio: number) => void;
  onEvBiasChange?: (ev: number) => void;
}

interface FocusReticleState {
  id: number;
  x: number;
  y: number;
  placeLeft: boolean;
}

interface ActiveFrameSource {
  el: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  width: number;
  height: number;
  mirror: boolean;
}

function selectVideoMimeType(): {mimeType: string; extension: string} {
  const candidates = [
    {mimeType: 'video/mp4;codecs=avc1.42E01E', extension: 'mp4'},
    {mimeType: 'video/mp4', extension: 'mp4'},
    {mimeType: 'video/webm;codecs=vp9', extension: 'webm'},
    {mimeType: 'video/webm;codecs=vp8', extension: 'webm'},
    {mimeType: 'video/webm', extension: 'webm'},
  ];
  for (const c of candidates) {
    if (
      typeof MediaRecorder !== 'undefined' &&
      MediaRecorder.isTypeSupported(c.mimeType)
    ) {
      return c;
    }
  }
  return {mimeType: 'video/webm', extension: 'webm'};
}

/**
 * Inside the Android APK, pre-request Manifest.permission.CAMERA natively before
 * invoking getUserMedia to prevent Capacitor BridgeWebChromeClient race crashes.
 */
async function ensureAndroidCameraPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.AndroidCameraBridge) {
    return true;
  }
  try {
    if (window.AndroidCameraBridge.hasCameraPermission()) {
      return true;
    }
  } catch {
    return true;
  }

  return await new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (granted: boolean) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('android-camera-permission', onEvent);
      window.clearTimeout(timer);
      resolve(granted);
    };

    const onEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<{granted?: boolean}>).detail;
      finish(Boolean(detail?.granted));
    };

    const timer = window.setTimeout(() => {
      try {
        finish(Boolean(window.AndroidCameraBridge?.hasCameraPermission()));
      } catch {
        finish(false);
      }
    }, 30000);

    window.addEventListener('android-camera-permission', onEvent);
    try {
      window.AndroidCameraBridge?.requestCameraPermission();
    } catch {
      finish(false);
    }
  });
}

function getNativeCameraLenses(): NativeCameraLens[] {
  if (typeof window === 'undefined' || !window.AndroidCameraBridge?.getCameraLensesJson) {
    return [];
  }
  try {
    const raw = window.AndroidCameraBridge.getCameraLensesJson();
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.cameraId === 'string')
      .map((item) => ({
        cameraId: String(item.cameraId),
        facing: item.facing === 'user' ? 'user' : 'environment',
        eqMm: Number.isFinite(Number(item.eqMm)) ? Number(item.eqMm) : 0,
        multiplier:
          Number.isFinite(Number(item.multiplier)) && Number(item.multiplier) > 0
            ? Number(item.multiplier)
            : 1,
        minZoom:
          Number.isFinite(Number(item.minZoom)) && Number(item.minZoom) > 0
            ? Number(item.minZoom)
            : 1,
        maxZoom:
          Number.isFinite(Number(item.maxZoom)) && Number(item.maxZoom) >= 1
            ? Number(item.maxZoom)
            : 1,
        isTopLevel: Boolean(item.isTopLevel),
        isLogical: Boolean(item.isLogical),
        isVirtualZoomStop: Boolean(item.isVirtualZoomStop),
        canOpenDirectly:
          item.canOpenDirectly !== undefined
            ? Boolean(item.canOpenDirectly)
            : Boolean(item.isTopLevel),
        parentLogicalId:
          typeof item.parentLogicalId === 'string'
            ? item.parentLogicalId
            : undefined,
        source: typeof item.source === 'string' ? item.source : undefined,
        physicalIds: Array.isArray(item.physicalIds)
          ? item.physicalIds.map((p: unknown) => String(p))
          : [],
      }));
  } catch {
    return [];
  }
}

function buildNativeLensList(
  nativeLenses: NativeCameraLens[],
  targetFacing: 'environment' | 'user'
): CameraLensInfo[] {
  const candidates = nativeLenses.filter((n) => n.facing === targetFacing);
  if (candidates.length === 0) return [];

  const priority = (n: NativeCameraLens): number => {
    let score = 0;
    if (n.isTopLevel) score += 20;
    if (n.isLogical) score += 10;
    if (n.source === 'physical') score += 6;
    if (n.source === 'probe') score += 4;
    if (n.isVirtualZoomStop) score += 2;
    if (n.maxZoom > 1.5 || n.minZoom < 0.9) score += 3;
    return score;
  };

  if (targetFacing === 'user') {
    const sorted = [...candidates].sort((a, b) => priority(b) - priority(a));
    const front = sorted[0];
    return [
      {
        deviceId: front.cameraId,
        label: '前置鏡頭',
        shortLabel: '1×',
        approxMultiplier: 1,
        facing: 'user',
        autoSwitchable: true,
      },
    ];
  }

  // Group rear lenses by optical multiplier bucket and keep highest-priority entry per focal stop.
  const buckets = new Map<string, NativeCameraLens>();
  const valid = candidates.filter(
    (n) => n.multiplier >= 0.4 && n.multiplier <= 15
  );
  for (const lens of valid) {
    const bucketKey = formatLensShortLabel(lens.multiplier);
    const prev = buckets.get(bucketKey);
    if (!prev || priority(lens) > priority(prev)) {
      buckets.set(bucketKey, lens);
    }
  }

  const deduped = Array.from(buckets.values()).sort(
    (a, b) => a.multiplier - b.multiplier
  );

  return deduped.map((n) => {
    const shortLabel = formatLensShortLabel(n.multiplier);
    const mmLabel = n.eqMm > 5 ? ` ${Math.round(n.eqMm)}mm` : '';
    const desc =
      n.multiplier < 0.9
        ? '超廣角'
        : n.multiplier > 1.25
          ? '長焦'
          : '主鏡頭';
    return {
      deviceId: n.cameraId,
      label: `${desc} ${shortLabel}${mmLabel}`,
      shortLabel,
      approxMultiplier: n.multiplier,
      facing: 'environment',
      autoSwitchable: true,
    };
  });
}

function extractCamera2Id(label: string): string | null {
  const m = label.match(/\bcamera2?\s+(\d+)\b/i);
  return m ? m[1] : null;
}

function matchNativeLens(
  deviceId: string | undefined,
  label: string,
  nativeLenses: NativeCameraLens[],
  targetFacing: 'environment' | 'user'
): NativeCameraLens | null {
  if (nativeLenses.length === 0) return null;
  const cam2Id = extractCamera2Id(label);
  if (cam2Id) {
    const byLabel = nativeLenses.find((n) => n.cameraId === cam2Id);
    if (byLabel) return byLabel;
  }
  if (deviceId) {
    const byId = nativeLenses.find((n) => n.cameraId === deviceId);
    if (byId) return byId;
  }
  const facingMatches = nativeLenses.filter(
    (n) => n.facing === targetFacing && n.isTopLevel
  );
  if (facingMatches.length === 1 && !cam2Id) {
    return facingMatches[0];
  }
  return null;
}

function collectOpticalStops(
  nativeLenses: NativeCameraLens[],
  lenses: CameraLensInfo[],
  targetFacing: 'environment' | 'user'
): number[] {
  const values: number[] = [];
  for (const n of nativeLenses) {
    if (n.facing === targetFacing && n.eqMm > 5 && n.multiplier >= 0.4 && n.multiplier <= 15) {
      values.push(n.multiplier);
    }
  }
  for (const l of lenses) {
    if (l.autoSwitchable && l.approxMultiplier >= 0.4 && l.approxMultiplier <= 15) {
      values.push(l.approxMultiplier);
    }
  }
  const sorted = values.sort((a, b) => a - b);
  const unique: number[] = [];
  for (const v of sorted) {
    if (unique.length === 0 || Math.abs(v - unique[unique.length - 1]) >= 0.12) {
      unique.push(v);
    }
  }
  return unique;
}

function parseLensMeta(
  label: string,
  index: number
): {multiplier: number; autoSwitchable: boolean} {
  const lower = label.toLowerCase();
  if (
    lower.includes('ultra') ||
    lower.includes('0.5') ||
    lower.includes('0.6') ||
    lower.includes('super wide') ||
    lower.includes('ultrawide')
  ) {
    return {multiplier: 0.6, autoSwitchable: true};
  }
  const xMatch = lower.match(/(\d+(?:\.\d+)?)\s*x\b/);
  if (xMatch) {
    const val = parseFloat(xMatch[1]);
    if (Number.isFinite(val) && val >= 0.4 && val <= 15) {
      return {multiplier: val, autoSwitchable: true};
    }
  }
  if (lower.includes('periscope')) return {multiplier: 5, autoSwitchable: true};
  if (lower.includes('tele') || lower.includes('zoom')) {
    return {multiplier: 3, autoSwitchable: true};
  }
  if (lower.includes('macro') || lower.includes('depth') || lower.includes('tof')) {
    return {multiplier: 1.5, autoSwitchable: false};
  }
  if (
    lower.includes('main') ||
    lower.includes('wide') ||
    lower.includes('camera2 0') ||
    index === 0
  ) {
    return {multiplier: 1, autoSwitchable: true};
  }
  return {multiplier: Number((1 + index * 0.5).toFixed(1)), autoSwitchable: false};
}

function classifyDeviceFacing(label: string): 'environment' | 'user' {
  const lower = label.toLowerCase();
  if (
    lower.includes('front') ||
    lower.includes('user') ||
    lower.includes('selfie') ||
    lower.includes('facetime')
  ) {
    return 'user';
  }
  return 'environment';
}

function formatLensShortLabel(multiplier: number): string {
  if (multiplier < 1) {
    return multiplier.toFixed(1);
  }
  return multiplier % 1 === 0 ? `${multiplier}×` : `${multiplier.toFixed(1)}×`;
}

function buildLensList(
  devices: MediaDeviceInfo[],
  targetFacing: 'environment' | 'user',
  nativeLenses: NativeCameraLens[],
  failedDeviceIds: Set<string>
): CameraLensInfo[] {
  const videoInputs = devices.filter(
    (d) => d.kind === 'videoinput' && d.deviceId
  );
  if (videoInputs.length === 0) return [];

  const matched = videoInputs.filter((d) => {
    const native = matchNativeLens(d.deviceId, d.label || '', nativeLenses, targetFacing);
    if (native) return native.facing === targetFacing;
    return classifyDeviceFacing(d.label || '') === targetFacing;
  });
  const pool = matched.length > 0 ? matched : videoInputs;

  const rawList: Array<CameraLensInfo & {nativePriority: number}> = pool.map((dev, idx) => {
    const label = dev.label || `鏡頭 ${idx + 1}`;
    const lower = label.toLowerCase();
    const isDepthOrMacro =
      lower.includes('macro') || lower.includes('depth') || lower.includes('tof');
    const isFailed = failedDeviceIds.has(dev.deviceId);
    const native = matchNativeLens(dev.deviceId, label, nativeLenses, targetFacing);

    let multiplier: number;
    let autoSwitchable: boolean;
    let nativePriority = 0;

    if (native && native.eqMm > 5 && !isDepthOrMacro) {
      multiplier = native.multiplier;
      autoSwitchable = !isFailed && multiplier >= 0.4 && multiplier <= 15;
      nativePriority =
        ((native.physicalIds?.length ?? 0) > 0 ? 4 : 0) +
        (native.maxZoom > 1.5 || native.minZoom < 0.9 ? 2 : 0) +
        (native.isTopLevel ? 1 : 0);
    } else {
      const meta = parseLensMeta(label, idx);
      multiplier = meta.multiplier;
      autoSwitchable = !isFailed && meta.autoSwitchable;
    }

    return {
      deviceId: dev.deviceId,
      label,
      shortLabel: autoSwitchable
        ? formatLensShortLabel(multiplier)
        : `L${idx + 1}`,
      approxMultiplier: multiplier,
      facing: targetFacing,
      autoSwitchable,
      nativePriority,
    };
  });

  // Sort by focal multiplier; on ties prefer logical/wide-range Camera2 entry first.
  rawList.sort((a, b) => {
    const diff = a.approxMultiplier - b.approxMultiplier;
    if (Math.abs(diff) > 0.01) return diff;
    return b.nativePriority - a.nativePriority;
  });

  const seen = new Map<string, number>();
  return rawList.map((entry, idx) => {
    const {nativePriority: _p, ...lens} = entry;
    const count = seen.get(lens.shortLabel) ?? 0;
    seen.set(lens.shortLabel, count + 1);
    if (count > 0) {
      return {
        ...lens,
        shortLabel: `L${idx + 1}`,
        autoSwitchable: false,
      };
    }
    return lens;
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Produces a centered cropped and exposure-adjusted offscreen canvas so ALL
 * 7 artistic modes (char, pixel, threshold, dither, jitter, strokes, pbn)
 * respond smoothly to both zoom and focus-slide brightness (EV).
 */
function prepareCroppedSource(
  active: ActiveFrameSource,
  cropScale: number,
  cropCanvas: HTMLCanvasElement,
  evBias = 0
): ActiveFrameSource {
  const needsCrop = cropScale > 1.005;
  const needsEv = Math.abs(evBias) >= 0.02;
  if (!needsCrop && !needsEv) {
    return active;
  }
  const cw = needsCrop ? Math.max(16, Math.round(active.width / cropScale)) : active.width;
  const ch = needsCrop ? Math.max(16, Math.round(active.height / cropScale)) : active.height;
  const sx = needsCrop ? (active.width - cw) / 2 : 0;
  const sy = needsCrop ? (active.height - ch) / 2 : 0;

  if (cropCanvas.width !== cw || cropCanvas.height !== ch) {
    cropCanvas.width = cw;
    cropCanvas.height = ch;
  }
  const ctx = cropCanvas.getContext('2d');
  if (!ctx) return active;

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.clearRect(0, 0, cw, ch);
  ctx.drawImage(active.el, sx, sy, cw, ch, 0, 0, cw, ch);

  if (needsEv) {
    if (evBias > 0) {
      // GPU-accelerated linear exposure gain (works identically across Safari, WebView & Chrome)
      const extraGain = Math.pow(2, evBias * 0.85) - 1;
      let remaining = extraGain;
      ctx.globalCompositeOperation = 'lighter';
      while (remaining > 0.01) {
        const pass = Math.min(1, remaining);
        ctx.globalAlpha = pass;
        ctx.drawImage(active.el, sx, sy, cw, ch, 0, 0, cw, ch);
        remaining -= pass;
      }
      // Subtle highlight lift at extreme +EV so dark scenes remain legible
      if (evBias > 0.9) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(0.18, (evBias - 0.9) * 0.14);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, cw, ch);
      }
    } else {
      // Multiplicative shadow pull toward black
      const attenuation = 1 - Math.pow(2, evBias * 0.85);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = clamp(attenuation, 0, 0.88);
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, cw, ch);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  return {
    el: cropCanvas,
    width: cw,
    height: ch,
    mirror: active.mirror,
  };
}

export const CameraCanvas = forwardRef<CameraCanvasHandle, CameraCanvasProps>(
  (
    {
      sourceMode,
      sampleSrc,
      uploadedUrl,
      uploadedKind,
      facingMode,
      selectedDeviceId = null,
      activeLensMultiplier = 1,
      zoom = 1,
      cameraRetryKey = 0,
      isPaused = false,
      workspaceMode = 'art',
      filmSettings,
      filterSettings,
      frameSettings,
      coordinatesText,
      onCameraError,
      onCameraReady,
      onLensesDetected,
      onZoomCapabilities,
      onActiveDeviceChange,
      onFpsUpdate,
      onFrameAspectChange,
      onEvBiasChange,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const filmCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ditherCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const extra2dCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const cropCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const nativeFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const nativeFrameReadyRef = useRef(false);
    const nativeMirrorRef = useRef(false);
    const nativeModeRef = useRef(false);
    const lastNativeSeqRef = useRef(0);
    const lastNativeProgressTsRef = useRef(0);
    const nativeOpeningRef = useRef(false);
    const nativePumpBusyRef = useRef(false);
    const nativePumpTimerRef = useRef<number | null>(null);
    const ensureNativePollRef = useRef<(() => void) | null>(null);
    const lastNativeActiveIdRef = useRef<string | null>(null);
    const lastNativeCapsKeyRef = useRef<string>('');
    const nativeReadyFiredRef = useRef(false);
    const nativeLensesRef = useRef<NativeCameraLens[]>([]);
    const lastRetryKeyRef = useRef<number>(cameraRetryKey);
    const lastSentNativeZoomRef = useRef<number>(-1);
    const hwZoomInFlightRef = useRef(false);
    const pendingHwZoomRef = useRef<number | null>(null);
    const prevCamLifecycleRef = useRef<{
      sourceMode: MediaSourceMode;
      facingMode: 'environment' | 'user';
      retryKey: number;
    }>({sourceMode, facingMode, retryKey: cameraRetryKey});

    const engineRef = useRef<AsciiShaderEngine | null>(null);
    const filmEngineRef = useRef<FilmShaderEngine | null>(null);
    const ditherEngineRef = useRef<DitherRenderer | null>(null);
    const pbnEngineRef = useRef<PbnRenderer | null>(null);

    const videoElRef = useRef<HTMLVideoElement | null>(null);
    const imageElRef = useRef<HTMLImageElement | null>(null);
    const streamRef = useRef<MediaStream | null>(null);

    const settingsRef = useRef(filterSettings);
    const workspaceRef = useRef<WorkspaceMode>(workspaceMode);
    const filmSettingsRef = useRef<FilmSettings | undefined>(filmSettings);
    const frameRef = useRef(frameSettings);
    const coordRef = useRef(coordinatesText);
    const modeRef = useRef(sourceMode);
    const facingRef = useRef(facingMode);
    const uploadKindRef = useRef(uploadedKind);
    const pausedRef = useRef(isPaused);
    const hiddenByAppRef = useRef(false);
    const isRestartingRef = useRef(false);
    const resumeTimerRef = useRef<number | null>(null);
    const startCameraFnRef = useRef<(() => Promise<void>) | null>(null);

    const lastVideoTimeRef = useRef(-1);
    const lastVideoProgressTsRef = useRef(0);

    const zoomRef = useRef(zoom);
    const activeLensMultRef = useRef(activeLensMultiplier);
    const lensesRef = useRef<CameraLensInfo[]>([]);
    const failedDeviceIdsRef = useRef<Set<string>>(new Set());
    const hwZoomRangeRef = useRef<ZoomCapabilities | null>(null);
    const digitalCropScaleRef = useRef(1.0);
    const focusTimerRef = useRef<number | null>(null);
    const focusResetRef = useRef<number | null>(null);
    const evBiasRef = useRef(0);
    const evDragRef = useRef<{
      pointerId: number;
      startY: number;
      startEv: number;
      adjusted: boolean;
      crossedZero: boolean;
    } | null>(null);

    const recorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const recordStartTimeRef = useRef<number>(0);
    const recordMimeRef = useRef<{mimeType: string; extension: string}>({
      mimeType: 'video/webm',
      extension: 'webm',
    });

    const [webglError, setWebglError] = useState<string | null>(null);
    const [focusReticle, setFocusReticle] = useState<FocusReticleState | null>(
      null
    );
    const [evBias, setEvBias] = useState(0);
    const [isAdjustingEv, setIsAdjustingEv] = useState(false);

    const onCameraErrorRef = useRef(onCameraError);
    const onCameraReadyRef = useRef(onCameraReady);
    const onLensesDetectedRef = useRef(onLensesDetected);
    const onZoomCapabilitiesRef = useRef(onZoomCapabilities);
    const onActiveDeviceChangeRef = useRef(onActiveDeviceChange);
    const onFrameAspectChangeRef = useRef(onFrameAspectChange);
    const onEvBiasChangeRef = useRef(onEvBiasChange);
    const lastReportedAspectRef = useRef<number>(0);

    useEffect(() => {
      onCameraErrorRef.current = onCameraError;
      onCameraReadyRef.current = onCameraReady;
      onLensesDetectedRef.current = onLensesDetected;
      onZoomCapabilitiesRef.current = onZoomCapabilities;
      onActiveDeviceChangeRef.current = onActiveDeviceChange;
      onFrameAspectChangeRef.current = onFrameAspectChange;
      onEvBiasChangeRef.current = onEvBiasChange;
    }, [
      onCameraError,
      onCameraReady,
      onLensesDetected,
      onZoomCapabilities,
      onActiveDeviceChange,
      onFrameAspectChange,
      onEvBiasChange,
    ]);

    useEffect(() => {
      settingsRef.current = filterSettings;
    }, [filterSettings]);

    useEffect(() => {
      workspaceRef.current = workspaceMode;
    }, [workspaceMode]);

    useEffect(() => {
      filmSettingsRef.current = filmSettings;
    }, [filmSettings]);

    useEffect(() => {
      frameRef.current = frameSettings;
    }, [frameSettings]);

    useEffect(() => {
      coordRef.current = coordinatesText;
    }, [coordinatesText]);

    useEffect(() => {
      modeRef.current = sourceMode;
    }, [sourceMode]);

    useEffect(() => {
      facingRef.current = facingMode;
    }, [facingMode]);

    useEffect(() => {
      uploadKindRef.current = uploadedKind;
    }, [uploadedKind]);

    const applyZoomToActiveTrack = useCallback((requestedZoom: number, force = false) => {
      if (nativeModeRef.current && window.AndroidCameraBridge?.setNativeZoom) {
        if (!force && Math.abs(requestedZoom - lastSentNativeZoomRef.current) < 0.01) {
          return;
        }
        lastSentNativeZoomRef.current = requestedZoom;
        try {
          const raw = window.AndroidCameraBridge.setNativeZoom(requestedZoom);
          const parsed = raw ? JSON.parse(raw) : {};
          const lensBase =
            Number.isFinite(Number(parsed.activeLensMult)) &&
            Number(parsed.activeLensMult) > 0
              ? Number(parsed.activeLensMult)
              : Math.max(0.4, activeLensMultRef.current);
          const appliedHw =
            Number.isFinite(Number(parsed.appliedHw)) &&
            Number(parsed.appliedHw) > 0
              ? Number(parsed.appliedHw)
              : 1;
          const relativeZoom = Math.max(0.4, requestedZoom / lensBase);
          digitalCropScaleRef.current = Math.max(
            1.0,
            relativeZoom / Math.max(appliedHw, 0.25)
          );
          return;
        } catch {
          // Fall through to digital crop calculation
        }
      }

      const lensBase = Math.max(0.4, activeLensMultRef.current);
      const relativeZoom = Math.max(0.5, requestedZoom / lensBase);
      const stream = streamRef.current;
      const track = stream?.getVideoTracks()[0];
      const hwRange = hwZoomRangeRef.current;

      if (track && hwRange?.hasHwZoom && track.readyState === 'live') {
        const hwTarget = clamp(relativeZoom, hwRange.min, hwRange.max);
        // Immediately update digital crop fallback so preview tracks smoothly with zero lag
        digitalCropScaleRef.current = Math.max(
          1.0,
          relativeZoom / Math.max(hwTarget, 0.25)
        );
        pendingHwZoomRef.current = hwTarget;
        if (hwZoomInFlightRef.current) {
          return;
        }
        const drain = async () => {
          hwZoomInFlightRef.current = true;
          try {
            while (pendingHwZoomRef.current !== null) {
              const target = pendingHwZoomRef.current;
              pendingHwZoomRef.current = null;
              const liveTrack = streamRef.current?.getVideoTracks()[0];
              if (!liveTrack || liveTrack.readyState !== 'live') break;
              try {
                await liveTrack.applyConstraints({
                  advanced: [{zoom: target} as MediaTrackConstraintSet],
                });
              } catch {
                try {
                  await liveTrack.applyConstraints({
                    zoom: target,
                  } as unknown as MediaTrackConstraints);
                } catch {
                  // Driver rejected zoom constraint; rely on crisp digital crop
                  const curRel = Math.max(
                    0.5,
                    zoomRef.current / Math.max(0.4, activeLensMultRef.current)
                  );
                  digitalCropScaleRef.current = Math.max(1.0, curRel);
                  break;
                }
              }
            }
          } finally {
            hwZoomInFlightRef.current = false;
          }
        };
        void drain();
        return;
      }
      digitalCropScaleRef.current = Math.max(1.0, relativeZoom);
    }, []);

    useEffect(() => {
      if (Number.isFinite(activeLensMultiplier) && activeLensMultiplier > 0) {
        activeLensMultRef.current = activeLensMultiplier;
      }
      if (modeRef.current === 'camera') {
        applyZoomToActiveTrack(zoomRef.current, true);
      }
    }, [activeLensMultiplier, applyZoomToActiveTrack]);

    useEffect(() => {
      zoomRef.current = zoom;
      if (modeRef.current === 'camera') {
        applyZoomToActiveTrack(zoom);
      } else {
        digitalCropScaleRef.current = Math.max(1.0, zoom);
      }
    }, [zoom, applyZoomToActiveTrack]);

    const stopNativePump = useCallback(() => {
      if (nativePumpTimerRef.current !== null) {
        window.clearTimeout(nativePumpTimerRef.current);
        nativePumpTimerRef.current = null;
      }
      nativePumpBusyRef.current = false;
    }, []);

    const stopCameraStream = useCallback(() => {
      stopNativePump();
      if (nativeModeRef.current) {
        try {
          window.AndroidCameraBridge?.stopNativeCamera?.();
        } catch {
          // Ignore teardown errors
        }
        nativeModeRef.current = false;
        nativeReadyFiredRef.current = false;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => {
          track.onended = null;
          track.stop();
        });
        streamRef.current = null;
      }
      if (videoElRef.current) {
        videoElRef.current.srcObject = null;
      }
      hwZoomRangeRef.current = null;
    }, [stopNativePump]);

    const safeRestartCamera = useCallback(() => {
      if (modeRef.current !== 'camera') return;
      if (pausedRef.current || hiddenByAppRef.current) return;
      if (isRestartingRef.current) return;
      isRestartingRef.current = true;
      void Promise.resolve(startCameraFnRef.current?.()).finally(() => {
        isRestartingRef.current = false;
      });
    }, []);

    // Recover cleanly when returning from capture modal
    useEffect(() => {
      pausedRef.current = isPaused;
      if (isPaused) return;
      const mode = modeRef.current;
      const video = videoElRef.current;
      if (mode === 'camera') {
        if (nativeModeRef.current) {
          if (!nativeFrameReadyRef.current) {
            safeRestartCamera();
          } else {
            lastNativeProgressTsRef.current = performance.now();
            ensureNativePollRef.current?.();
          }
          return;
        }
        const stream = streamRef.current;
        const hasLiveTrack =
          !!stream &&
          stream
            .getVideoTracks()
            .some((track) => track.readyState === 'live' && !track.muted);
        if (!hasLiveTrack) {
          safeRestartCamera();
        } else if (video) {
          if (video.srcObject !== stream) {
            video.srcObject = stream;
          }
          if (video.paused) {
            void video.play().catch(() => safeRestartCamera());
          }
        }
      } else if (mode === 'upload' && uploadKindRef.current === 'video' && video) {
        if (video.paused) {
          void video.play().catch(() => {});
        }
      }
    }, [isPaused, safeRestartCamera]);

    // Robust Android APK / mobile browser background & resume recovery
    useEffect(() => {
      const handleAppPause = () => {
        if (hiddenByAppRef.current) return;
        hiddenByAppRef.current = true;
        if (resumeTimerRef.current !== null) {
          window.clearTimeout(resumeTimerRef.current);
          resumeTimerRef.current = null;
        }
        // Release camera hardware cleanly while app is minimized so Android Camera2 HAL
        // never leaves a frozen zombie decoder session on return.
        if (modeRef.current === 'camera' && !recorderRef.current) {
          nativeFrameReadyRef.current = false;
          stopCameraStream();
        }
      };

      const handleAppResume = () => {
        hiddenByAppRef.current = false;
        if (modeRef.current !== 'camera' || pausedRef.current) return;
        if (resumeTimerRef.current !== null) {
          window.clearTimeout(resumeTimerRef.current);
        }
        resumeTimerRef.current = window.setTimeout(() => {
          resumeTimerRef.current = null;
          if (hiddenByAppRef.current || pausedRef.current) return;
          if (modeRef.current !== 'camera') return;
          if (isNativeCameraMode()) {
            if (!nativeModeRef.current || !nativeFrameReadyRef.current) {
              safeRestartCamera();
            } else {
              lastNativeProgressTsRef.current = performance.now();
              ensureNativePollRef.current?.();
            }
            return;
          }
          const stream = streamRef.current;
          const hasHealthyTrack =
            !!stream &&
            stream
              .getVideoTracks()
              .some((t) => t.readyState === 'live' && !t.muted);
          const video = videoElRef.current;
          if (!hasHealthyTrack || !video || video.readyState < 2 || video.paused) {
            safeRestartCamera();
          } else {
            lastVideoProgressTsRef.current = performance.now();
          }
        }, 160);
      };

      const onVisibilityChange = () => {
        if (document.visibilityState === 'hidden') {
          handleAppPause();
        } else {
          handleAppResume();
        }
      };

      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('pageshow', handleAppResume);
      window.addEventListener('app-paused', handleAppPause);
      window.addEventListener('app-resumed', handleAppResume);

      return () => {
        if (resumeTimerRef.current !== null) {
          window.clearTimeout(resumeTimerRef.current);
        }
        document.removeEventListener('visibilitychange', onVisibilityChange);
        window.removeEventListener('pageshow', handleAppResume);
        window.removeEventListener('app-paused', handleAppPause);
        window.removeEventListener('app-resumed', handleAppResume);
      };
    }, [safeRestartCamera, stopCameraStream]);

    // Initialize rendering engines + WebGL context loss/restore recovery
    useEffect(() => {
      const glCanvas = document.createElement('canvas');
      const filmCanvas = document.createElement('canvas');
      const ditherCanvas = document.createElement('canvas');
      const extra2dCanvas = document.createElement('canvas');
      const cropCanvas = document.createElement('canvas');
      const nativeFrameCanvas = document.createElement('canvas');
      glCanvasRef.current = glCanvas;
      filmCanvasRef.current = filmCanvas;
      ditherCanvasRef.current = ditherCanvas;
      extra2dCanvasRef.current = extra2dCanvas;
      cropCanvasRef.current = cropCanvas;
      nativeFrameCanvasRef.current = nativeFrameCanvas;

      const initAscii = () => {
        try {
          engineRef.current = new AsciiShaderEngine(glCanvas);
          setWebglError(null);
        } catch (err) {
          const msg =
            err instanceof Error ? err.message : '無法初始化 WebGL2 著色器引擎';
          setWebglError(msg);
        }
      };

      const initFilm = () => {
        try {
          filmEngineRef.current = new FilmShaderEngine(filmCanvas);
        } catch {
          // Handled gracefully if unavailable
        }
      };

      const onGlLost = (e: Event) => {
        e.preventDefault();
        engineRef.current = null;
      };
      const onGlRestored = () => {
        initAscii();
      };
      const onFilmLost = (e: Event) => {
        e.preventDefault();
        filmEngineRef.current = null;
      };
      const onFilmRestored = () => {
        initFilm();
      };

      glCanvas.addEventListener('webglcontextlost', onGlLost);
      glCanvas.addEventListener('webglcontextrestored', onGlRestored);
      filmCanvas.addEventListener('webglcontextlost', onFilmLost);
      filmCanvas.addEventListener('webglcontextrestored', onFilmRestored);

      try {
        ditherEngineRef.current = new DitherRenderer();
      } catch {
        // Handled gracefully
      }
      try {
        pbnEngineRef.current = new PbnRenderer();
      } catch {
        // Handled gracefully
      }
      initFilm();
      initAscii();

      return () => {
        if (focusTimerRef.current !== null) {
          window.clearTimeout(focusTimerRef.current);
        }
        if (focusResetRef.current !== null) {
          window.clearTimeout(focusResetRef.current);
        }
        glCanvas.removeEventListener('webglcontextlost', onGlLost);
        glCanvas.removeEventListener('webglcontextrestored', onGlRestored);
        filmCanvas.removeEventListener('webglcontextlost', onFilmLost);
        filmCanvas.removeEventListener('webglcontextrestored', onFilmRestored);
        engineRef.current?.dispose();
        engineRef.current = null;
        filmEngineRef.current?.dispose();
        filmEngineRef.current = null;
        ditherEngineRef.current = null;
        pbnEngineRef.current = null;
      };
    }, []);

    useEffect(() => {
      let cancelled = false;

      const loadImage = (src: string) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.decoding = 'async';
        img.onload = () => {
          if (!cancelled) {
            imageElRef.current = img;
          }
        };
        img.src = src;
      };

      const acquireStream = async (): Promise<MediaStream> => {
        const useSelected =
          Boolean(selectedDeviceId) &&
          !failedDeviceIdsRef.current.has(selectedDeviceId as string);
        const targetVideo: MediaTrackConstraints = useSelected
          ? {
              deviceId: {exact: selectedDeviceId as string},
              width: {ideal: 1920},
              height: {ideal: 1920},
            }
          : {
              facingMode: {ideal: facingMode},
              width: {ideal: 1920},
              height: {ideal: 1920},
            };
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: targetVideo,
            audio: false,
          });
        } catch {
          if (useSelected) {
            try {
              return await navigator.mediaDevices.getUserMedia({
                video: {deviceId: {exact: selectedDeviceId as string}},
                audio: false,
              });
            } catch {
              // Remember inaccessible sub-camera so auto-switch stops retrying it
              failedDeviceIdsRef.current.add(selectedDeviceId as string);
            }
          }
          return await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: {ideal: facingMode},
              width: {ideal: 1280},
              height: {ideal: 1280},
            },
            audio: false,
          });
        }
      };

      const startNativeCameraFlow = async (nativeLenses: NativeCameraLens[], isSeamlessSwitch: boolean) => {
        const detected = buildNativeLensList(nativeLenses, facingMode);
        nativeLensesRef.current = nativeLenses;
        lensesRef.current = detected;
        onLensesDetectedRef.current?.(detected);

        const defaultLensId =
          selectedDeviceId &&
          detected.some((l) => l.deviceId === selectedDeviceId)
            ? selectedDeviceId
            : facingMode === 'user'
              ? '__front__'
              : '__rear__';

        const opticalStops = collectOpticalStops(
          nativeLenses,
          detected,
          facingMode
        );
        const targetMeta = nativeLenses.find(
          (n) => n.cameraId === defaultLensId
        );
        if (targetMeta && targetMeta.multiplier > 0) {
          activeLensMultRef.current = targetMeta.isVirtualZoomStop
            ? 1
            : targetMeta.multiplier;
        } else {
          activeLensMultRef.current = 1;
        }

        nativeModeRef.current = true;
        nativeOpeningRef.current = true;
        lastSentNativeZoomRef.current = zoomRef.current;
        if (!isSeamlessSwitch) {
          nativeReadyFiredRef.current = false;
          nativeFrameReadyRef.current = false;
          lastNativeSeqRef.current = 0;
          lastNativeActiveIdRef.current = null;
          lastNativeCapsKeyRef.current = '';
        }
        lastNativeProgressTsRef.current = performance.now();

        const started =
          window.AndroidCameraBridge?.startNativeCamera?.(
            defaultLensId,
            zoomRef.current
          ) ?? false;
        if (!started) {
          nativeModeRef.current = false;
          nativeOpeningRef.current = false;
          onCameraErrorRef.current('unavailable');
          return;
        }

        const schedulePoll = (delayMs: number) => {
          if (cancelled || !nativeModeRef.current) return;
          if (nativePumpTimerRef.current !== null) {
            window.clearTimeout(nativePumpTimerRef.current);
          }
          nativePumpTimerRef.current = window.setTimeout(() => {
            nativePumpTimerRef.current = null;
            void pollNativeFrame();
          }, delayMs);
        };

        const pollNativeFrame = async () => {
          if (cancelled || !nativeModeRef.current || hiddenByAppRef.current || pausedRef.current) {
            return;
          }
          if (nativePumpBusyRef.current) {
            schedulePoll(16);
            return;
          }

          let state: NativeCameraState = {};
          try {
            const raw = window.AndroidCameraBridge?.getNativeCameraStateJson?.();
            if (raw) state = JSON.parse(raw);
          } catch {
            schedulePoll(60);
            return;
          }

          nativeOpeningRef.current = Boolean((state as NativeCameraState & {opening?: boolean}).opening);

          if (state.error === 'denied') {
            onCameraErrorRef.current('denied');
            schedulePoll(300);
            return;
          }
          if (state.error && !state.running && !nativeOpeningRef.current) {
            onCameraErrorRef.current('unavailable');
            schedulePoll(300);
            return;
          }

          if (
            state.activeCameraId &&
            state.activeCameraId !== lastNativeActiveIdRef.current
          ) {
            lastNativeActiveIdRef.current = state.activeCameraId;
            onActiveDeviceChangeRef.current?.(state.activeCameraId);
          }

          if (
            typeof state.activeLensMult === 'number' &&
            state.activeLensMult > 0
          ) {
            activeLensMultRef.current = state.activeLensMult;
          }

          const minZ =
            typeof state.minZoom === 'number' && state.minZoom > 0
              ? state.minZoom
              : 1;
          const maxZ =
            typeof state.maxZoom === 'number' && state.maxZoom >= minZ
              ? state.maxZoom
              : 5;
          const hasHw = Boolean(state.hasHwZoom);
          const capsKey = `${minZ}|${maxZ}|${hasHw}|${opticalStops.join(',')}`;
          if (capsKey !== lastNativeCapsKeyRef.current) {
            lastNativeCapsKeyRef.current = capsKey;
            const caps: ZoomCapabilities = {
              min: minZ,
              max: maxZ,
              step: 0.05,
              hasHwZoom: hasHw,
              opticalStops,
            };
            hwZoomRangeRef.current = caps;
            onZoomCapabilitiesRef.current?.(caps);
            applyZoomToActiveTrack(zoomRef.current, true);
          }

          const seq = Number(state.frameSeq ?? 0);
          if (seq <= 0 || seq <= lastNativeSeqRef.current) {
            schedulePoll(state.running ? 16 : 48);
            return;
          }

          nativePumpBusyRef.current = true;
          const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const fetchTimer = abortCtrl
            ? window.setTimeout(() => abortCtrl.abort(), 1500)
            : null;
          try {
            const resp = await fetch(`/__native_cam/frame?s=${seq}`, {
              cache: 'no-store',
              signal: abortCtrl?.signal,
            });
            if (cancelled || !nativeModeRef.current) return;
            if (resp.status === 200) {
              const rot = parseInt(resp.headers.get('X-Frame-Rot') || '90', 10) || 0;
              const mirrorHdr = resp.headers.get('X-Frame-Mirror') === '1';
              const hdrSeq =
                parseInt(resp.headers.get('X-Frame-Seq') || String(seq), 10) ||
                seq;
              const blob = await resp.blob();
              if (cancelled || !nativeModeRef.current) return;
              const bitmap = await createImageBitmap(blob);
              try {
                const targetCanvas = nativeFrameCanvasRef.current;
                if (targetCanvas) {
                  const swap = rot === 90 || rot === 270;
                  const outW = swap ? bitmap.height : bitmap.width;
                  const outH = swap ? bitmap.width : bitmap.height;
                  if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
                    targetCanvas.width = outW;
                    targetCanvas.height = outH;
                  }
                  const ctx = targetCanvas.getContext('2d');
                  if (ctx) {
                    ctx.save();
                    ctx.setTransform(1, 0, 0, 1, 0, 0);
                    ctx.translate(outW / 2, outH / 2);
                    ctx.rotate((rot * Math.PI) / 180);
                    ctx.drawImage(
                      bitmap,
                      -bitmap.width / 2,
                      -bitmap.height / 2
                    );
                    ctx.restore();
                  }
                  nativeMirrorRef.current = mirrorHdr;
                  nativeFrameReadyRef.current = true;
                  lastNativeSeqRef.current = hdrSeq;
                  lastNativeProgressTsRef.current = performance.now();
                  if (!nativeReadyFiredRef.current) {
                    nativeReadyFiredRef.current = true;
                    onCameraReadyRef.current();
                  }
                }
              } finally {
                bitmap.close();
              }
            }
          } catch {
            // Keep polling across transient WebView decode hiccups or aborted slow frame fetches
          } finally {
            if (fetchTimer !== null) window.clearTimeout(fetchTimer);
            nativePumpBusyRef.current = false;
          }

          schedulePoll(12);
        };

        ensureNativePollRef.current = () => {
          if (cancelled || !nativeModeRef.current || hiddenByAppRef.current || pausedRef.current) {
            return;
          }
          if (nativePumpTimerRef.current === null && !nativePumpBusyRef.current) {
            schedulePoll(12);
          }
        };

        schedulePoll(isSeamlessSwitch ? 16 : 36);
      };

      const startCamera = async () => {
        const prevLife = prevCamLifecycleRef.current;
        const retryChanged = prevLife.retryKey !== cameraRetryKey;
        const facingChanged = prevLife.facingMode !== facingMode;
        const enteredCamera = prevLife.sourceMode !== 'camera';
        prevCamLifecycleRef.current = {sourceMode, facingMode, retryKey: cameraRetryKey};

        const nativeSupported = isNativeCameraMode();
        const isSeamlessNativeSwitch =
          nativeSupported &&
          nativeModeRef.current &&
          !enteredCamera &&
          !facingChanged &&
          !retryChanged;

        if (!isSeamlessNativeSwitch) {
          stopCameraStream();
        } else {
          stopNativePump();
        }

        if (!nativeSupported) {
          if (
            typeof navigator === 'undefined' ||
            !navigator.mediaDevices ||
            !navigator.mediaDevices.getUserMedia
          ) {
            onCameraErrorRef.current('unavailable');
            return;
          }
        }

        const nativeGranted = await ensureAndroidCameraPermission();
        if (cancelled) return;
        if (!nativeGranted) {
          onCameraErrorRef.current('denied');
          return;
        }

        const needsLensRefresh =
          nativeLensesRef.current.length === 0 ||
          retryChanged ||
          lastRetryKeyRef.current !== cameraRetryKey;
        if (needsLensRefresh) {
          lastRetryKeyRef.current = cameraRetryKey;
        }
        const nativeLenses = nativeSupported
          ? needsLensRefresh
            ? getNativeCameraLenses()
            : nativeLensesRef.current
          : getNativeCameraLenses();
        if (nativeSupported && nativeLenses.length > 0) {
          await startNativeCameraFlow(nativeLenses, isSeamlessNativeSwitch);
          return;
        }

        try {
          const stream = await acquireStream();
          if (cancelled || hiddenByAppRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          const track = stream.getVideoTracks()[0];
          let activeTrackDeviceId: string | null = null;
          let activeHwRange: ZoomCapabilities | null = null;
          let opticalStops = collectOpticalStops(
            nativeLenses,
            lensesRef.current,
            facingMode
          );

          if (track) {
            track.onended = () => {
              if (!cancelled && !hiddenByAppRef.current && !pausedRef.current) {
                safeRestartCamera();
              }
            };

            const trackSettings = track.getSettings?.() ?? {};
            activeTrackDeviceId = trackSettings.deviceId ?? null;
            onActiveDeviceChangeRef.current?.(activeTrackDeviceId);

            // Synchronously resolve the active lens multiplier BEFORE applying zoom
            // so switching e.g. from 1× to 3× never double-crops with the stale multiplier.
            const matchedNative = matchNativeLens(
              activeTrackDeviceId ?? undefined,
              track.label || '',
              nativeLenses,
              facingMode
            );
            const matchedLens = lensesRef.current.find(
              (l) => l.deviceId === (activeTrackDeviceId ?? selectedDeviceId)
            );
            if (matchedNative && matchedNative.eqMm > 5) {
              activeLensMultRef.current = matchedNative.multiplier;
            } else if (matchedLens) {
              activeLensMultRef.current = matchedLens.approxMultiplier;
            } else if (track.label) {
              const meta = parseLensMeta(track.label, 0);
              if (meta.autoSwitchable) {
                activeLensMultRef.current = meta.multiplier;
              }
            }

            const caps = (
              track.getCapabilities ? track.getCapabilities() : {}
            ) as MediaTrackCapabilities & {
              zoom?: {min?: number; max?: number; step?: number};
            };
            if (
              caps.zoom &&
              typeof caps.zoom.min === 'number' &&
              typeof caps.zoom.max === 'number' &&
              caps.zoom.max > caps.zoom.min
            ) {
              activeHwRange = {
                min: caps.zoom.min,
                max: caps.zoom.max,
                step: typeof caps.zoom.step === 'number' ? caps.zoom.step : 0.1,
                hasHwZoom: true,
                opticalStops,
              };
              hwZoomRangeRef.current = activeHwRange;
              onZoomCapabilitiesRef.current?.(activeHwRange);
            } else {
              hwZoomRangeRef.current = null;
              onZoomCapabilitiesRef.current?.({
                min: 1,
                max: 5,
                step: 0.1,
                hasHwZoom: false,
                opticalStops,
              });
            }

            void applyZoomToActiveTrack(zoomRef.current);
          }

          if (navigator.mediaDevices.enumerateDevices) {
            navigator.mediaDevices
              .enumerateDevices()
              .then((devices) => {
                if (cancelled) return;
                const detected = buildLensList(
                  devices,
                  facingMode,
                  nativeLenses,
                  failedDeviceIdsRef.current
                );
                lensesRef.current = detected;
                onLensesDetectedRef.current?.(detected);

                // Re-sync multiplier & opticalStops if enumerateDevices refined lens mapping
                const activeEntry = activeTrackDeviceId
                  ? detected.find((l) => l.deviceId === activeTrackDeviceId)
                  : undefined;
                if (
                  activeEntry &&
                  Math.abs(activeEntry.approxMultiplier - activeLensMultRef.current) > 0.02
                ) {
                  activeLensMultRef.current = activeEntry.approxMultiplier;
                  void applyZoomToActiveTrack(zoomRef.current);
                }

                const refinedStops = collectOpticalStops(
                  nativeLenses,
                  detected,
                  facingMode
                );
                if (refinedStops.length > opticalStops.length) {
                  opticalStops = refinedStops;
                  const baseRange = activeHwRange ?? {
                    min: 1,
                    max: 5,
                    step: 0.1,
                    hasHwZoom: false,
                  };
                  onZoomCapabilitiesRef.current?.({
                    ...baseRange,
                    opticalStops: refinedStops,
                  });
                }
              })
              .catch(() => {});
          }

          const video = videoElRef.current;
          if (video) {
            video.srcObject = stream;
            video.muted = true;
            video.playsInline = true;
            lastVideoTimeRef.current = -1;
            lastVideoProgressTsRef.current = performance.now();
            await video.play();
            onCameraReadyRef.current();
          }
        } catch (err) {
          if (cancelled || hiddenByAppRef.current) return;
          const reason =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'denied'
              : 'unavailable';
          onCameraErrorRef.current(reason);
        }
      };

      startCameraFnRef.current = startCamera;

      if (sourceMode === 'camera') {
        void startCamera();
      } else if (sourceMode === 'sample') {
        stopCameraStream();
        if (videoElRef.current) {
          videoElRef.current.pause();
          videoElRef.current.removeAttribute('src');
        }
        loadImage(sampleSrc);
      } else if (sourceMode === 'upload' && uploadedUrl) {
        stopCameraStream();
        if (uploadedKind === 'image') {
          if (videoElRef.current) {
            videoElRef.current.pause();
            videoElRef.current.removeAttribute('src');
          }
          loadImage(uploadedUrl);
        } else if (uploadedKind === 'video' && videoElRef.current) {
          imageElRef.current = null;
          const video = videoElRef.current;
          video.src = uploadedUrl;
          video.loop = true;
          video.muted = true;
          video.playsInline = true;
          void video.play().catch(() => {});
        }
      }

      return () => {
        cancelled = true;
        // Stop native polling timer cleanly, but DO NOT tear down native CameraDevice
        // when switching rear lenses — startNativeCamera handles seamless reuse or switch atomically.
        if (nativeModeRef.current) {
          stopNativePump();
        } else if (sourceMode === 'camera') {
          stopCameraStream();
        }
      };
    }, [
      sourceMode,
      sampleSrc,
      uploadedUrl,
      uploadedKind,
      facingMode,
      selectedDeviceId,
      cameraRetryKey,
      applyZoomToActiveTrack,
      safeRestartCamera,
      stopCameraStream,
      stopNativePump,
    ]);

    // Release camera hardware unconditionally only when CameraCanvas unmounts
    useEffect(() => {
      return () => {
        stopCameraStream();
      };
    }, [stopCameraStream]);

    const scheduleFocusHide = useCallback((delayMs: number) => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
      focusTimerRef.current = window.setTimeout(() => {
        setFocusReticle(null);
        setIsAdjustingEv(false);
        focusTimerRef.current = null;
      }, delayMs);
    }, []);

    const handleResetEvBias = useCallback(
      (e?: React.PointerEvent | React.MouseEvent) => {
        e?.stopPropagation();
        evBiasRef.current = 0;
        setEvBias(0);
        onEvBiasChangeRef.current?.(0);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(10);
        }
      },
      []
    );

    const handleViewfinderPointerDown = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (pausedRef.current) return;
        const canvas = displayCanvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        const cRect = canvas.getBoundingClientRect();
        const boxRect = container.getBoundingClientRect();
        if (cRect.width <= 0 || cRect.height <= 0) return;

        const normX = clamp((e.clientX - cRect.left) / cRect.width, 0, 1);
        const normY = clamp((e.clientY - cRect.top) / cRect.height, 0, 1);
        const localX = clamp(e.clientX - boxRect.left, 28, Math.max(28, boxRect.width - 28));
        const localY = clamp(e.clientY - boxRect.top, 58, Math.max(58, boxRect.height - 58));
        const placeLeft = localX > boxRect.width - 96;

        // Capture pointer so vertical brightness drag continues smoothly anywhere
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {
          // Ignore if unsupported
        }

        evDragRef.current = {
          pointerId: e.pointerId,
          startY: e.clientY,
          startEv: evBiasRef.current,
          adjusted: false,
          crossedZero: evBiasRef.current === 0,
        };

        if (focusTimerRef.current !== null) {
          window.clearTimeout(focusTimerRef.current);
          focusTimerRef.current = null;
        }
        setFocusReticle({
          id: Date.now(),
          x: localX,
          y: localY,
          placeLeft,
        });
        setIsAdjustingEv(false);

        if (modeRef.current !== 'camera') return;

        if (nativeModeRef.current && window.AndroidCameraBridge?.triggerNativeFocus) {
          try {
            window.AndroidCameraBridge.triggerNativeFocus(normX, normY);
          } catch {
            // Ignore focus bridge hiccups
          }
          return;
        }

        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || track.readyState !== 'live') return;

        const sensorX = facingRef.current === 'user' ? 1 - normX : normX;
        const constraint = {
          focusMode: 'single-shot',
          pointsOfInterest: [{x: sensorX, y: normY}],
        } as unknown as MediaTrackConstraintSet;

        void track.applyConstraints({advanced: [constraint]}).catch(() => {
          void track
            .applyConstraints({
              advanced: [
                {focusMode: 'single-shot'} as unknown as MediaTrackConstraintSet,
              ],
            })
            .catch(() => {});
        });

        if (focusResetRef.current !== null) {
          window.clearTimeout(focusResetRef.current);
        }
        focusResetRef.current = window.setTimeout(() => {
          if (track.readyState !== 'live') return;
          void track
            .applyConstraints({
              advanced: [
                {focusMode: 'continuous'} as unknown as MediaTrackConstraintSet,
              ],
            })
            .catch(() => {});
        }, 1600);
      },
      []
    );

    const handleViewfinderPointerMove = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>) => {
        const drag = evDragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        const dy = e.clientY - drag.startY;
        if (!drag.adjusted && Math.abs(dy) < 6) return;

        if (!drag.adjusted) {
          drag.adjusted = true;
          setIsAdjustingEv(true);
        }
        if (focusTimerRef.current !== null) {
          window.clearTimeout(focusTimerRef.current);
          focusTimerRef.current = null;
        }

        // Slide UP (-dy) increases brightness (+EV); slide DOWN (+dy) decreases (-EV)
        const nextEvRaw = clamp(drag.startEv + (-dy / 160) * 2.0, -2.0, 2.0);
        const nextEv = Math.round(nextEvRaw * 20) / 20;
        const prevEv = evBiasRef.current;
        // Subtle snap & haptic detent right at 0.0 EV
        const snappedEv = Math.abs(nextEv) < 0.07 ? 0 : nextEv;
        if (snappedEv === 0 && prevEv !== 0 && !drag.crossedZero) {
          drag.crossedZero = true;
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(10);
          }
        } else if (Math.abs(snappedEv) >= 0.15) {
          drag.crossedZero = false;
        }

        if (snappedEv !== prevEv) {
          evBiasRef.current = snappedEv;
          setEvBias(snappedEv);
          onEvBiasChangeRef.current?.(snappedEv);
        }
      },
      []
    );

    const handleViewfinderPointerUp = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>) => {
        const drag = evDragRef.current;
        if (!drag || drag.pointerId !== e.pointerId) return;
        const wasAdjusted = drag.adjusted;
        evDragRef.current = null;
        try {
          e.currentTarget.releasePointerCapture?.(e.pointerId);
        } catch {
          // Ignore if already released
        }
        scheduleFocusHide(wasAdjusted ? 1350 : 1050);
      },
      [scheduleFocusHide]
    );

    const getActiveSource = (): ActiveFrameSource | null => {
      const mode = modeRef.current;
      if (mode === 'camera' && nativeModeRef.current) {
        const frameCanvas = nativeFrameCanvasRef.current;
        if (
          frameCanvas &&
          nativeFrameReadyRef.current &&
          frameCanvas.width > 0 &&
          frameCanvas.height > 0
        ) {
          return {
            el: frameCanvas,
            width: frameCanvas.width,
            height: frameCanvas.height,
            mirror: nativeMirrorRef.current,
          };
        }
        return null;
      }
      if (
        mode === 'camera' ||
        (mode === 'upload' && uploadKindRef.current === 'video')
      ) {
        const video = videoElRef.current;
        if (video && video.readyState >= 2 && video.videoWidth > 0) {
          return {
            el: video,
            width: video.videoWidth,
            height: video.videoHeight,
            mirror: mode === 'camera' && facingRef.current === 'user',
          };
        }
        return null;
      }
      const img = imageElRef.current;
      if (img && img.complete && img.naturalWidth > 0) {
        return {
          el: img,
          width: img.naturalWidth,
          height: img.naturalHeight,
          mirror: false,
        };
      }
      return null;
    };

    // Continuous real-time rendering loop + stalled camera watchdog
    useEffect(() => {
      let rafId = 0;
      let frameCount = 0;
      let lastFpsTs = performance.now();

      const renderTick = (now: number) => {
        try {
          if (pausedRef.current || hiddenByAppRef.current) {
            lastFpsTs = now;
            lastVideoProgressTsRef.current = now;
            lastNativeProgressTsRef.current = now;
            frameCount = 0;
            return;
          }

          // Frame-stall watchdog for camera mode on Android WebViews (both Web & Native Camera2)
          if (modeRef.current === 'camera' && nativeModeRef.current) {
            if (
              !nativeOpeningRef.current &&
              lastNativeProgressTsRef.current > 0 &&
              now - lastNativeProgressTsRef.current > 3800
            ) {
              lastNativeProgressTsRef.current = now;
              safeRestartCamera();
            }
          } else if (modeRef.current === 'camera' && streamRef.current) {
            const video = videoElRef.current;
            if (video && video.readyState >= 2) {
              if (video.currentTime !== lastVideoTimeRef.current) {
                lastVideoTimeRef.current = video.currentTime;
                lastVideoProgressTsRef.current = now;
              } else if (
                lastVideoProgressTsRef.current > 0 &&
                now - lastVideoProgressTsRef.current > 2600
              ) {
                lastVideoProgressTsRef.current = now;
                safeRestartCamera();
              }
            }
          }

          const engine = engineRef.current;
          const filmEngine = filmEngineRef.current;
          const ditherEngine = ditherEngineRef.current;
          const pbnEngine = pbnEngineRef.current;
          const displayCanvas = displayCanvasRef.current;
          const glCanvas = glCanvasRef.current;
          const filmCanvas = filmCanvasRef.current;
          const ditherCanvas = ditherCanvasRef.current;
          const extra2dCanvas = extra2dCanvasRef.current;
          const cropCanvas = cropCanvasRef.current;

          if (
            displayCanvas &&
            glCanvas &&
            filmCanvas &&
            ditherCanvas &&
            extra2dCanvas &&
            cropCanvas
          ) {
            const active = getActiveSource();
            if (active) {
              const fs = frameRef.current;
              const st = settingsRef.current;
              const ws = workspaceRef.current;
              const filmCfg = filmSettingsRef.current;
              const cropScale = digitalCropScaleRef.current;
              const dims = computeCanvasDimensions(
                fs.aspectRatio,
                active.width,
                active.height,
                1080
              );

              if (active.width > 0 && active.height > 0) {
                const natRatio = active.width / active.height;
                if (Math.abs(natRatio - lastReportedAspectRef.current) > 0.01) {
                  lastReportedAspectRef.current = natRatio;
                  onFrameAspectChangeRef.current?.(natRatio);
                }
              }

              if (
                displayCanvas.width !== dims.width ||
                displayCanvas.height !== dims.height
              ) {
                displayCanvas.width = dims.width;
                displayCanvas.height = dims.height;
              }

              const unit = Math.min(dims.width, dims.height);
              const padX = fs.enabled ? Math.round(unit * 0.048) : 0;
              const headerH = fs.enabled ? Math.round(unit * 0.072) : 0;
              const footerH = fs.enabled ? Math.round(unit * 0.112) : 0;
              const innerW = Math.max(64, dims.width - padX * 2);
              const innerH = Math.max(64, dims.height - padX * 2 - headerH - footerH);

              let renderedCanvas: HTMLCanvasElement | null = null;
              const liveEv = evBiasRef.current;
              if (ws === 'film' && filmEngine && filmCfg) {
                const exposedFilmCfg =
                  Math.abs(liveEv) >= 0.02
                    ? {...filmCfg, exposure: clamp(filmCfg.exposure + liveEv, -2.5, 2.5)}
                    : filmCfg;
                filmEngine.render(
                  active.el,
                  active.width,
                  active.height,
                  innerW,
                  innerH,
                  exposedFilmCfg,
                  active.mirror,
                  cropScale
                );
                renderedCanvas = filmCanvas;
              } else {
                // Apply crop zoom & focus-slide brightness universally to ALL 7 art modes
                const artSrc = prepareCroppedSource(active, cropScale, cropCanvas, liveEv);
                if (st.mode === 'dither' && ditherEngine) {
                  ditherEngine.render(
                    artSrc.el,
                    artSrc.width,
                    artSrc.height,
                    ditherCanvas,
                    innerW,
                    innerH,
                    st.dither,
                    artSrc.mirror,
                    now * 0.001,
                    false
                  );
                  renderedCanvas = ditherCanvas;
                } else if (st.mode === 'pbn' && pbnEngine) {
                  pbnEngine.render(
                    artSrc.el,
                    artSrc.width,
                    artSrc.height,
                    extra2dCanvas,
                    innerW,
                    innerH,
                    st.pbn,
                    artSrc.mirror,
                    false
                  );
                  renderedCanvas = extra2dCanvas;
                } else if (engine) {
                  engine.render(
                    artSrc.el,
                    artSrc.width,
                    artSrc.height,
                    innerW,
                    innerH,
                    st,
                    artSrc.mirror
                  );
                  renderedCanvas = glCanvas;
                }
              }

              if (renderedCanvas) {
                const ctx = displayCanvas.getContext('2d');
                if (ctx) {
                  composePosterFrame(
                    ctx,
                    renderedCanvas,
                    st,
                    fs,
                    coordRef.current
                  );
                }
              }

              frameCount++;
              if (now - lastFpsTs >= 1000) {
                if (onFpsUpdate) {
                  onFpsUpdate(
                    Math.round((frameCount * 1000) / (now - lastFpsTs))
                  );
                }
                frameCount = 0;
                lastFpsTs = now;
              }
            }
          }
        } catch {
          // Keep animation loop alive across transient WebGL/video hiccups
        } finally {
          rafId = requestAnimationFrame(renderTick);
        }
      };

      rafId = requestAnimationFrame(renderTick);
      return () => cancelAnimationFrame(rafId);
    }, [onFpsUpdate, safeRestartCamera]);

    useImperativeHandle(ref, () => ({
      capturePhoto: async () => {
        const engine = engineRef.current;
        const filmEngine = filmEngineRef.current;
        const ditherEngine = ditherEngineRef.current;
        const pbnEngine = pbnEngineRef.current;
        const glCanvas = glCanvasRef.current;
        const filmCanvas = filmCanvasRef.current;
        const ditherCanvas = ditherCanvasRef.current;
        const extra2dCanvas = extra2dCanvasRef.current;
        const cropCanvas = cropCanvasRef.current;
        if (
          !glCanvas ||
          !filmCanvas ||
          !ditherCanvas ||
          !extra2dCanvas ||
          !cropCanvas
        ) {
          return null;
        }

        const active = getActiveSource();
        if (!active) return null;

        const fs = frameRef.current;
        const st = settingsRef.current;
        const ws = workspaceRef.current;
        const filmCfg = filmSettingsRef.current;
        const cropScale = digitalCropScaleRef.current;
        const hiDims = computeCanvasDimensions(
          fs.aspectRatio,
          active.width,
          active.height,
          1920
        );

        const unit = Math.min(hiDims.width, hiDims.height);
        const padX = fs.enabled ? Math.round(unit * 0.048) : 0;
        const headerH = fs.enabled ? Math.round(unit * 0.072) : 0;
        const footerH = fs.enabled ? Math.round(unit * 0.112) : 0;
        const innerW = Math.max(64, hiDims.width - padX * 2);
        const innerH = Math.max(64, hiDims.height - padX * 2 - headerH - footerH);

        const liveEv = evBiasRef.current;
        const croppedSrc = prepareCroppedSource(active, cropScale, cropCanvas, liveEv);
        let renderedCanvas: HTMLCanvasElement | null = null;
        if (ws === 'film' && filmEngine && filmCfg) {
          const exposedFilmCfg =
            Math.abs(liveEv) >= 0.02
              ? {...filmCfg, exposure: clamp(filmCfg.exposure + liveEv, -2.5, 2.5)}
              : filmCfg;
          filmEngine.render(
            active.el,
            active.width,
            active.height,
            innerW,
            innerH,
            exposedFilmCfg,
            active.mirror,
            cropScale
          );
          renderedCanvas = filmCanvas;
        } else if (st.mode === 'dither' && ditherEngine) {
          ditherEngine.render(
            croppedSrc.el,
            croppedSrc.width,
            croppedSrc.height,
            ditherCanvas,
            innerW,
            innerH,
            st.dither,
            croppedSrc.mirror,
            performance.now() * 0.001,
            true
          );
          renderedCanvas = ditherCanvas;
        } else if (st.mode === 'pbn' && pbnEngine) {
          pbnEngine.render(
            croppedSrc.el,
            croppedSrc.width,
            croppedSrc.height,
            extra2dCanvas,
            innerW,
            innerH,
            st.pbn,
            croppedSrc.mirror,
            true
          );
          renderedCanvas = extra2dCanvas;
        } else if (engine) {
          engine.render(
            croppedSrc.el,
            croppedSrc.width,
            croppedSrc.height,
            innerW,
            innerH,
            st,
            croppedSrc.mirror
          );
          renderedCanvas = glCanvas;
        }

        if (!renderedCanvas) return null;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = hiDims.width;
        outCanvas.height = hiDims.height;
        const ctx = outCanvas.getContext('2d');
        if (!ctx) return null;

        composePosterFrame(
          ctx,
          renderedCanvas,
          st,
          fs,
          coordRef.current,
          new Date()
        );

        const originalUrl = drawOriginalSnapshot(
          croppedSrc.el,
          croppedSrc.width,
          croppedSrc.height,
          hiDims.width,
          hiDims.height,
          croppedSrc.mirror
        );

        const thumbCanvas = document.createElement('canvas');
        const thumbScale = 160 / Math.max(hiDims.width, hiDims.height);
        thumbCanvas.width = Math.max(32, Math.round(hiDims.width * thumbScale));
        thumbCanvas.height = Math.max(32, Math.round(hiDims.height * thumbScale));
        const tCtx = thumbCanvas.getContext('2d');
        if (tCtx) {
          tCtx.drawImage(outCanvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
        }
        const thumbUrl = thumbCanvas.toDataURL('image/jpeg', 0.8);

        const blob = await new Promise<Blob | null>((resolve) =>
          outCanvas.toBlob((b) => resolve(b), 'image/png')
        );
        if (!blob) return null;

        return {
          blob,
          thumbUrl,
          originalUrl,
          width: hiDims.width,
          height: hiDims.height,
        };
      },

      exportDitherSequence: async (onProgress) => {
        const ditherEngine = ditherEngineRef.current;
        const ditherCanvas = ditherCanvasRef.current;
        const cropCanvas = cropCanvasRef.current;
        const active = getActiveSource();
        if (!ditherEngine || !ditherCanvas || !cropCanvas || !active) return 0;

        const croppedSrc = prepareCroppedSource(
          active,
          digitalCropScaleRef.current,
          cropCanvas,
          evBiasRef.current
        );
        const fs = frameRef.current;
        const ditherCfg = settingsRef.current.dither;
        const startVal = Number.isFinite(ditherCfg.seqStart)
          ? ditherCfg.seqStart
          : 2.0;
        const endVal = Number.isFinite(ditherCfg.seqEnd) ? ditherCfg.seqEnd : 0.0;
        const totalFrames = Math.max(
          2,
          Math.min(100, Math.round(ditherCfg.seqFrames || 12))
        );

        const dims = computeCanvasDimensions(
          fs.aspectRatio,
          active.width,
          active.height,
          1280
        );
        const unit = Math.min(dims.width, dims.height);
        const padX = fs.enabled ? Math.round(unit * 0.048) : 0;
        const headerH = fs.enabled ? Math.round(unit * 0.072) : 0;
        const footerH = fs.enabled ? Math.round(unit * 0.112) : 0;
        const innerW = Math.max(64, dims.width - padX * 2);
        const innerH = Math.max(64, dims.height - padX * 2 - headerH - footerH);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = dims.width;
        outCanvas.height = dims.height;
        const ctx = outCanvas.getContext('2d');
        if (!ctx) return 0;

        for (let i = 0; i < totalFrames; i++) {
          const t = i / (totalFrames - 1);
          const currentDither = Number(
            (startVal + (endVal - startVal) * t).toFixed(2)
          );
          const frameFilter: FilterSettings = {
            ...settingsRef.current,
            dither: {...ditherCfg, ditherAmount: currentDither},
          };

          ditherEngine.render(
            croppedSrc.el,
            croppedSrc.width,
            croppedSrc.height,
            ditherCanvas,
            innerW,
            innerH,
            frameFilter.dither,
            croppedSrc.mirror,
            i * 0.18,
            true
          );

          composePosterFrame(
            ctx,
            ditherCanvas,
            frameFilter,
            fs,
            coordRef.current,
            new Date()
          );

          const link = document.createElement('a');
          link.download = `frame_${String(i).padStart(3, '0')}_dither_${currentDither.toFixed(2)}.png`;
          link.href = outCanvas.toDataURL('image/png');
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);

          onProgress?.(i + 1, totalFrames);
          await new Promise((r) => setTimeout(r, 320));
        }

        return totalFrames;
      },

      startRecording: () => {
        const displayCanvas = displayCanvasRef.current;
        if (!displayCanvas || typeof MediaRecorder === 'undefined') return false;
        try {
          const stream = displayCanvas.captureStream(30);
          const mimeInfo = selectVideoMimeType();
          recordMimeRef.current = mimeInfo;
          chunksRef.current = [];

          const recorder = new MediaRecorder(stream, {
            mimeType: mimeInfo.mimeType,
            videoBitsPerSecond: 6_000_000,
          });
          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              chunksRef.current.push(ev.data);
            }
          };
          recorder.start(100);
          recorderRef.current = recorder;
          recordStartTimeRef.current = performance.now();
          return true;
        } catch {
          return false;
        }
      },

      stopRecording: async () => {
        const recorder = recorderRef.current;
        const displayCanvas = displayCanvasRef.current;
        if (!recorder || !displayCanvas) return null;

        const durationSec = Math.max(
          0.1,
          (performance.now() - recordStartTimeRef.current) / 1000
        );

        const thumbUrl = displayCanvas.toDataURL('image/jpeg', 0.72);
        const width = displayCanvas.width;
        const height = displayCanvas.height;

        return await new Promise<VideoCaptureResult | null>((resolve) => {
          recorder.onstop = () => {
            const mimeInfo = recordMimeRef.current;
            const blob = new Blob(chunksRef.current, {type: mimeInfo.mimeType});
            chunksRef.current = [];
            recorderRef.current = null;
            if (blob.size === 0) {
              resolve(null);
              return;
            }
            resolve({
              blob,
              mimeType: mimeInfo.mimeType,
              extension: mimeInfo.extension,
              thumbUrl,
              width,
              height,
              durationSec,
            });
          };
          recorder.stop();
        });
      },

      resetEvBias: () => {
        handleResetEvBias();
      },
    }));

    return (
      <div
        ref={containerRef}
        className="relative flex h-full w-full items-center justify-center overflow-hidden"
      >
        <video
          ref={videoElRef}
          className="pointer-events-none absolute h-px w-px opacity-0"
          playsInline
          muted
          autoPlay
          loop
        />
        {webglError ? (
          <div className="max-w-md rounded-lg border border-[#26262E] bg-[#141418] p-6 text-center">
            <h3 className="text-base font-semibold text-[#F4F4F5]">
              無法啟動即時著色器
            </h3>
            <p className="mt-2 text-sm text-[#9898A4]">{webglError}</p>
          </div>
        ) : (
          <canvas
            ref={displayCanvasRef}
            onPointerDown={handleViewfinderPointerDown}
            onPointerMove={handleViewfinderPointerMove}
            onPointerUp={handleViewfinderPointerUp}
            onPointerCancel={handleViewfinderPointerUp}
            className="block h-full w-full touch-none object-cover"
            style={{imageRendering: 'auto'}}
            aria-label="即時相機預覽畫面"
          />
        )}

        {/* Quiet tap-to-reset EV readout shown inside frame only if parent doesn't host it */}
        {!onEvBiasChange && Math.abs(evBias) >= 0.05 && (
          <button
            type="button"
            onPointerDown={handleResetEvBias}
            aria-label="重設曝光補償"
            className="absolute top-[18px] right-[64px] z-10 flex items-center gap-1 font-mono-tabular text-[11px] font-medium tracking-[0.04em] text-[#ECEFF4] drop-shadow-[0_1px_4px_rgba(0,0,0,0.92)] transition-opacity hover:opacity-80 active:scale-95 cursor-pointer"
          >
            <Sun className="h-3 w-3 text-[#ECEFF4]" strokeWidth={1.7} aria-hidden="true" />
            <span>{evBias > 0 ? `+${evBias.toFixed(1)}` : evBias.toFixed(1)} EV</span>
          </button>
        )}

        {/* Swiss minimal tap-to-focus bracket + vertical slide-to-adjust brightness EV rail */}
        {focusReticle && (
          <div
            key={focusReticle.id}
            style={{
              left: `${focusReticle.x}px`,
              top: `${focusReticle.y}px`,
            }}
            className="animate-focus-reticle pointer-events-none absolute z-10 h-[58px] w-[58px]"
            aria-hidden="true"
          >
            {/* 4 crisp cool-silver corner brackets */}
            <span className="absolute top-0 left-0 h-3 w-3 border-t-[1.5px] border-l-[1.5px] border-[#ECEFF4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
            <span className="absolute top-0 right-0 h-3 w-3 border-t-[1.5px] border-r-[1.5px] border-[#ECEFF4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
            <span className="absolute bottom-0 left-0 h-3 w-3 border-b-[1.5px] border-l-[1.5px] border-[#ECEFF4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
            <span className="absolute right-0 bottom-0 h-3 w-3 border-r-[1.5px] border-b-[1.5px] border-[#ECEFF4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]" />
            <span className="absolute top-1/2 left-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ECEFF4] shadow-[0_0_4px_rgba(0,0,0,0.85)]" />

            {/* Vertical EV brightness track (auto-flips to left side near right edge) */}
            {(() => {
              const evNorm = (2.0 - evBias) / 4.0; // 0 = top (+2 EV), 1 = bottom (-2 EV)
              const sunPct = clamp(evNorm * 100, 0, 100);
              const fillTop = Math.min(50, sunPct);
              const fillHeight = Math.abs(sunPct - 50);
              const sideClass = focusReticle.placeLeft ? '-left-8' : '-right-8';
              const labelSideClass = focusReticle.placeLeft ? 'right-5' : 'left-5';
              return (
                <div
                  className={`absolute top-1/2 flex h-[108px] w-5 -translate-y-1/2 flex-col items-center justify-center transition-opacity duration-150 ${sideClass} ${
                    isAdjustingEv || Math.abs(evBias) >= 0.05 ? 'opacity-100' : 'opacity-80'
                  }`}
                >
                  {/* Vertical hairline rail */}
                  <div className="relative h-full w-[1px] bg-[#D8DCE2]/35 shadow-[0_0_3px_rgba(0,0,0,0.85)]">
                    {/* Zero reference center tick */}
                    <span className="absolute top-1/2 left-1/2 h-[1px] w-[7px] -translate-x-1/2 -translate-y-1/2 bg-[#ECEFF4]/70" />
                    {/* Active fill from center to current EV */}
                    {fillHeight > 0.5 && (
                      <span
                        className="absolute left-1/2 w-[1.5px] -translate-x-1/2 bg-[#ECEFF4]"
                        style={{
                          top: `${fillTop}%`,
                          height: `${fillHeight}%`,
                        }}
                      />
                    )}
                    {/* Sliding sun brightness dial */}
                    <div
                      className="absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center"
                      style={{top: `${sunPct}%`}}
                    >
                      <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#08080A]/55 text-[#ECEFF4] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                        <Sun
                          className={`transition-transform duration-100 ${
                            isAdjustingEv ? 'h-4 w-4 scale-105' : 'h-3.5 w-3.5'
                          }`}
                          strokeWidth={1.7}
                        />
                      </div>
                      {(isAdjustingEv || Math.abs(evBias) >= 0.05) && (
                        <span
                          className={`absolute whitespace-nowrap font-mono-tabular text-[10px] font-medium tracking-tight text-[#ECEFF4] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] ${labelSideClass}`}
                        >
                          {evBias > 0 ? `+${evBias.toFixed(1)}` : evBias.toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    );
  }
);

CameraCanvas.displayName = 'CameraCanvas';
