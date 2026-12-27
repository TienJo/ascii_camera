import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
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
    };
  }
}

export interface ZoomCapabilities {
  min: number;
  max: number;
  step: number;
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
}

interface CameraCanvasProps {
  sourceMode: MediaSourceMode;
  sampleSrc: string;
  uploadedUrl: string | null;
  uploadedKind: 'image' | 'video' | null;
  facingMode: 'environment' | 'user';
  selectedDeviceId?: string | null;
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
}

interface FocusReticleState {
  id: number;
  x: number;
  y: number;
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

function parseLensMultiplier(label: string, index: number): number {
  const lower = label.toLowerCase();
  if (
    lower.includes('ultra') ||
    lower.includes('0.5') ||
    lower.includes('0.6') ||
    lower.includes('super wide') ||
    lower.includes('ultrawide')
  ) {
    return 0.6;
  }
  const xMatch = lower.match(/(\d+(?:\.\d+)?)\s*x\b/);
  if (xMatch) {
    const val = parseFloat(xMatch[1]);
    if (Number.isFinite(val) && val >= 0.4 && val <= 15) {
      return val;
    }
  }
  if (lower.includes('periscope')) return 5;
  if (lower.includes('tele') || lower.includes('zoom')) return 3;
  if (lower.includes('macro')) return 1.5;
  if (index === 0 || lower.includes('main') || lower.includes('wide')) return 1;
  return Number((1 + index * 0.5).toFixed(1));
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
  targetFacing: 'environment' | 'user'
): CameraLensInfo[] {
  const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId);
  if (videoInputs.length === 0) return [];

  const matched = videoInputs.filter(
    (d) => classifyDeviceFacing(d.label || '') === targetFacing
  );
  const pool = matched.length > 0 ? matched : videoInputs;

  const rawList: CameraLensInfo[] = pool.map((dev, idx) => {
    const label = dev.label || `鏡頭 ${idx + 1}`;
    const mult = parseLensMultiplier(label, idx);
    return {
      deviceId: dev.deviceId,
      label,
      shortLabel: formatLensShortLabel(mult),
      approxMultiplier: mult,
      facing: targetFacing,
    };
  });

  rawList.sort((a, b) => a.approxMultiplier - b.approxMultiplier);

  // Deduplicate identical short labels if the device reports generic names
  const seen = new Map<string, number>();
  return rawList.map((lens, idx) => {
    const count = seen.get(lens.shortLabel) ?? 0;
    seen.set(lens.shortLabel, count + 1);
    if (count > 0) {
      return {
        ...lens,
        shortLabel: `L${idx + 1}`,
      };
    }
    return lens;
  });
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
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
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const displayCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const filmCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const ditherCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const extra2dCanvasRef = useRef<HTMLCanvasElement | null>(null);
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
    const startCameraFnRef = useRef<(() => Promise<void>) | null>(null);

    const zoomRef = useRef(zoom);
    const hwZoomRangeRef = useRef<ZoomCapabilities | null>(null);
    const digitalCropScaleRef = useRef(1.0);
    const focusTimerRef = useRef<number | null>(null);
    const focusResetRef = useRef<number | null>(null);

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

    const onCameraErrorRef = useRef(onCameraError);
    const onCameraReadyRef = useRef(onCameraReady);
    const onLensesDetectedRef = useRef(onLensesDetected);
    const onZoomCapabilitiesRef = useRef(onZoomCapabilities);
    const onActiveDeviceChangeRef = useRef(onActiveDeviceChange);

    useEffect(() => {
      onCameraErrorRef.current = onCameraError;
      onCameraReadyRef.current = onCameraReady;
      onLensesDetectedRef.current = onLensesDetected;
      onZoomCapabilitiesRef.current = onZoomCapabilities;
      onActiveDeviceChangeRef.current = onActiveDeviceChange;
    }, [
      onCameraError,
      onCameraReady,
      onLensesDetected,
      onZoomCapabilities,
      onActiveDeviceChange,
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

    const applyZoomToActiveTrack = useCallback(async (requestedZoom: number) => {
      const safeReq = Math.max(0.5, requestedZoom);
      const stream = streamRef.current;
      const track = stream?.getVideoTracks()[0];
      const hwRange = hwZoomRangeRef.current;

      if (track && hwRange && track.readyState === 'live') {
        const hwTarget = clamp(safeReq, hwRange.min, hwRange.max);
        try {
          await track.applyConstraints({
            advanced: [{zoom: hwTarget} as MediaTrackConstraintSet],
          });
          digitalCropScaleRef.current = Math.max(
            1.0,
            safeReq / Math.max(hwTarget, 0.25)
          );
          return;
        } catch {
          // Fall back to digital shader crop if driver rejects zoom constraint
        }
      }
      digitalCropScaleRef.current = Math.max(1.0, safeReq);
    }, []);

    useEffect(() => {
      zoomRef.current = zoom;
      if (modeRef.current === 'camera') {
        void applyZoomToActiveTrack(zoom);
      } else {
        digitalCropScaleRef.current = Math.max(1.0, zoom);
      }
    }, [zoom, applyZoomToActiveTrack]);

    useEffect(() => {
      pausedRef.current = isPaused;
      if (isPaused) return;
      // Resume playback or recover camera stream after returning from preview modal
      const mode = modeRef.current;
      const video = videoElRef.current;
      if (mode === 'camera') {
        const stream = streamRef.current;
        const hasLiveTrack =
          !!stream &&
          stream.getVideoTracks().some((track) => track.readyState === 'live');
        if (!hasLiveTrack) {
          void startCameraFnRef.current?.();
        } else if (video) {
          if (video.srcObject !== stream) {
            video.srcObject = stream;
          }
          if (video.paused) {
            void video.play().catch(() => {});
          }
        }
      } else if (mode === 'upload' && uploadKindRef.current === 'video' && video) {
        if (video.paused) {
          void video.play().catch(() => {});
        }
      }
    }, [isPaused]);

    useEffect(() => {
      const glCanvas = document.createElement('canvas');
      const filmCanvas = document.createElement('canvas');
      const ditherCanvas = document.createElement('canvas');
      const extra2dCanvas = document.createElement('canvas');
      glCanvasRef.current = glCanvas;
      filmCanvasRef.current = filmCanvas;
      ditherCanvasRef.current = ditherCanvas;
      extra2dCanvasRef.current = extra2dCanvas;

      try {
        ditherEngineRef.current = new DitherRenderer();
      } catch {
        // Handled gracefully if unavailable
      }
      try {
        pbnEngineRef.current = new PbnRenderer();
      } catch {
        // Handled gracefully if unavailable
      }

      try {
        filmEngineRef.current = new FilmShaderEngine(filmCanvas);
      } catch {
        // Handled gracefully if unavailable
      }

      try {
        engineRef.current = new AsciiShaderEngine(glCanvas);
        setWebglError(null);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : '無法初始化 WebGL2 著色器引擎';
        setWebglError(msg);
      }

      return () => {
        if (focusTimerRef.current !== null) {
          window.clearTimeout(focusTimerRef.current);
        }
        if (focusResetRef.current !== null) {
          window.clearTimeout(focusResetRef.current);
        }
        engineRef.current?.dispose();
        engineRef.current = null;
        filmEngineRef.current?.dispose();
        filmEngineRef.current = null;
        ditherEngineRef.current = null;
        pbnEngineRef.current = null;
      };
    }, []);

    const stopCameraStream = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoElRef.current) {
        videoElRef.current.srcObject = null;
      }
      hwZoomRangeRef.current = null;
    };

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
        const targetVideo: MediaTrackConstraints = selectedDeviceId
          ? {
              deviceId: {exact: selectedDeviceId},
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
          // Fallback to lower resolution / relaxed constraint
          const fallbackVideo: MediaTrackConstraints = selectedDeviceId
            ? {deviceId: {exact: selectedDeviceId}}
            : {
                facingMode: {ideal: facingMode},
                width: {ideal: 1280},
                height: {ideal: 1280},
              };
          return await navigator.mediaDevices.getUserMedia({
            video: fallbackVideo,
            audio: false,
          });
        }
      };

      const startCamera = async () => {
        stopCameraStream();
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          !navigator.mediaDevices.getUserMedia
        ) {
          onCameraErrorRef.current('unavailable');
          return;
        }

        const nativeGranted = await ensureAndroidCameraPermission();
        if (cancelled) return;
        if (!nativeGranted) {
          onCameraErrorRef.current('denied');
          return;
        }

        try {
          const stream = await acquireStream();
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          const track = stream.getVideoTracks()[0];

          if (track) {
            const trackSettings = track.getSettings?.() ?? {};
            onActiveDeviceChangeRef.current?.(trackSettings.deviceId ?? null);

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
              const range: ZoomCapabilities = {
                min: caps.zoom.min,
                max: caps.zoom.max,
                step: typeof caps.zoom.step === 'number' ? caps.zoom.step : 0.1,
              };
              hwZoomRangeRef.current = range;
              onZoomCapabilitiesRef.current?.(range);
            } else {
              hwZoomRangeRef.current = null;
              onZoomCapabilitiesRef.current?.({min: 1, max: 5, step: 0.1});
            }

            void applyZoomToActiveTrack(zoomRef.current);
          }

          if (navigator.mediaDevices.enumerateDevices) {
            navigator.mediaDevices
              .enumerateDevices()
              .then((devices) => {
                if (cancelled) return;
                onLensesDetectedRef.current?.(buildLensList(devices, facingMode));
              })
              .catch(() => {});
          }

          const video = videoElRef.current;
          if (video) {
            video.srcObject = stream;
            video.muted = true;
            video.playsInline = true;
            await video.play();
            onCameraReadyRef.current();
          }
        } catch (err) {
          if (cancelled) return;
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
        if (sourceMode === 'camera') {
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
    ]);

    const handleViewfinderTap = useCallback(
      (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (modeRef.current !== 'camera' || pausedRef.current) return;
        const canvas = displayCanvasRef.current;
        const container = containerRef.current;
        if (!canvas || !container) return;

        const cRect = canvas.getBoundingClientRect();
        const boxRect = container.getBoundingClientRect();
        if (cRect.width <= 0 || cRect.height <= 0) return;

        const normX = clamp((e.clientX - cRect.left) / cRect.width, 0, 1);
        const normY = clamp((e.clientY - cRect.top) / cRect.height, 0, 1);
        const localX = e.clientX - boxRect.left;
        const localY = e.clientY - boxRect.top;

        setFocusReticle({
          id: Date.now(),
          x: localX,
          y: localY,
        });
        if (focusTimerRef.current !== null) {
          window.clearTimeout(focusTimerRef.current);
        }
        focusTimerRef.current = window.setTimeout(() => {
          setFocusReticle(null);
        }, 950);

        const track = streamRef.current?.getVideoTracks()[0];
        if (!track || track.readyState !== 'live') return;

        const sensorX = facingRef.current === 'user' ? 1 - normX : normX;
        const constraint = {
          focusMode: 'single-shot',
          pointsOfInterest: [{x: sensorX, y: normY}],
        } as unknown as MediaTrackConstraintSet;

        void track
          .applyConstraints({advanced: [constraint]})
          .catch(() => {
            // Fallback for devices that only accept continuous/single-shot without pointsOfInterest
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
        }, 1400);
      },
      []
    );

    const getActiveSource = () => {
      const mode = modeRef.current;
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

    // Continuous real-time rendering loop dispatching between WebGL2, FilmShader, DitherRenderer & PbnRenderer
    useEffect(() => {
      let rafId = 0;
      let frameCount = 0;
      let lastFpsTs = performance.now();

      const renderTick = (now: number) => {
        try {
          if (pausedRef.current) {
            lastFpsTs = now;
            frameCount = 0;
            return;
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

          if (displayCanvas && glCanvas && filmCanvas && ditherCanvas && extra2dCanvas) {
            const active = getActiveSource();
            if (active) {
              const fs = frameRef.current;
              const st = settingsRef.current;
              const ws = workspaceRef.current;
              const filmCfg = filmSettingsRef.current;
              const dims = computeCanvasDimensions(
                fs.aspectRatio,
                active.width,
                active.height,
                1080
              );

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
              if (ws === 'film' && filmEngine && filmCfg) {
                filmEngine.render(
                  active.el,
                  active.width,
                  active.height,
                  innerW,
                  innerH,
                  filmCfg,
                  active.mirror,
                  digitalCropScaleRef.current
                );
                renderedCanvas = filmCanvas;
              } else if (st.mode === 'dither' && ditherEngine) {
                ditherEngine.render(
                  active.el,
                  active.width,
                  active.height,
                  ditherCanvas,
                  innerW,
                  innerH,
                  st.dither,
                  active.mirror,
                  now * 0.001,
                  false
                );
                renderedCanvas = ditherCanvas;
              } else if (st.mode === 'pbn' && pbnEngine) {
                pbnEngine.render(
                  active.el,
                  active.width,
                  active.height,
                  extra2dCanvas,
                  innerW,
                  innerH,
                  st.pbn,
                  active.mirror,
                  false
                );
                renderedCanvas = extra2dCanvas;
              } else if (engine) {
                engine.render(
                  active.el,
                  active.width,
                  active.height,
                  innerW,
                  innerH,
                  st,
                  active.mirror
                );
                renderedCanvas = glCanvas;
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
                  onFpsUpdate(Math.round((frameCount * 1000) / (now - lastFpsTs)));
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
    }, [onFpsUpdate]);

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
        if (!glCanvas || !filmCanvas || !ditherCanvas || !extra2dCanvas) return null;

        const active = getActiveSource();
        if (!active) return null;

        const fs = frameRef.current;
        const st = settingsRef.current;
        const ws = workspaceRef.current;
        const filmCfg = filmSettingsRef.current;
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

        let renderedCanvas: HTMLCanvasElement | null = null;
        if (ws === 'film' && filmEngine && filmCfg) {
          filmEngine.render(
            active.el,
            active.width,
            active.height,
            innerW,
            innerH,
            filmCfg,
            active.mirror,
            digitalCropScaleRef.current
          );
          renderedCanvas = filmCanvas;
        } else if (st.mode === 'dither' && ditherEngine) {
          ditherEngine.render(
            active.el,
            active.width,
            active.height,
            ditherCanvas,
            innerW,
            innerH,
            st.dither,
            active.mirror,
            performance.now() * 0.001,
            true
          );
          renderedCanvas = ditherCanvas;
        } else if (st.mode === 'pbn' && pbnEngine) {
          pbnEngine.render(
            active.el,
            active.width,
            active.height,
            extra2dCanvas,
            innerW,
            innerH,
            st.pbn,
            active.mirror,
            true
          );
          renderedCanvas = extra2dCanvas;
        } else if (engine) {
          engine.render(
            active.el,
            active.width,
            active.height,
            innerW,
            innerH,
            st,
            active.mirror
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
          active.el,
          active.width,
          active.height,
          hiDims.width,
          hiDims.height,
          active.mirror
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
        const active = getActiveSource();
        if (!ditherEngine || !ditherCanvas || !active) return 0;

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
            active.el,
            active.width,
            active.height,
            ditherCanvas,
            innerW,
            innerH,
            frameFilter.dither,
            active.mirror,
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
            onPointerDown={handleViewfinderTap}
            className="block max-h-full max-w-full touch-none object-contain shadow-2xl"
            style={{imageRendering: 'auto'}}
            aria-label="即時相機預覽畫面"
          />
        )}

        {/* Crisp tap-to-focus reticle */}
        {focusReticle && (
          <div
            key={focusReticle.id}
            style={{
              left: `${focusReticle.x}px`,
              top: `${focusReticle.y}px`,
            }}
            className="pointer-events-none absolute h-16 w-16 -translate-x-1/2 -translate-y-1/2"
            aria-hidden="true"
          >
            <div className="h-full w-full rounded-sm border-[1.5px] border-white/95 shadow-[0_0_8px_rgba(0,0,0,0.65)] transition-transform duration-150" />
            <div className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/90" />
          </div>
        )}
      </div>
    );
  }
);

CameraCanvas.displayName = 'CameraCanvas';
