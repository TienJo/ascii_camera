import {
  forwardRef,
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
  FilmSettings,
  FilterSettings,
  FrameSettings,
  MediaSourceMode,
  WorkspaceMode,
} from '../types/camera';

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
  cameraRetryKey?: number;
  isPaused?: boolean;
  workspaceMode?: WorkspaceMode;
  filmSettings?: FilmSettings;
  filterSettings: FilterSettings;
  frameSettings: FrameSettings;
  coordinatesText: string;
  onCameraError: (message: string) => void;
  onCameraReady: () => void;
  onFpsUpdate?: (fps: number) => void;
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

export const CameraCanvas = forwardRef<CameraCanvasHandle, CameraCanvasProps>(
  (
    {
      sourceMode,
      sampleSrc,
      uploadedUrl,
      uploadedKind,
      facingMode,
      cameraRetryKey = 0,
      isPaused = false,
      workspaceMode = 'art',
      filmSettings,
      filterSettings,
      frameSettings,
      coordinatesText,
      onCameraError,
      onCameraReady,
      onFpsUpdate,
    },
    ref
  ) => {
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

    const recorderRef = useRef<MediaRecorder | null>(null);
    const chunksRef = useRef<Blob[]>([]);
    const recordStartTimeRef = useRef<number>(0);
    const recordMimeRef = useRef<{mimeType: string; extension: string}>({
      mimeType: 'video/webm',
      extension: 'webm',
    });

    const [webglError, setWebglError] = useState<string | null>(null);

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

      const startCamera = async () => {
        stopCameraStream();
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          !navigator.mediaDevices.getUserMedia
        ) {
          onCameraError('unavailable');
          return;
        }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: {ideal: facingMode},
              width: {ideal: 1280},
              height: {ideal: 1280},
            },
            audio: false,
          });
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          const video = videoElRef.current;
          if (video) {
            video.srcObject = stream;
            video.muted = true;
            video.playsInline = true;
            await video.play();
            onCameraReady();
          }
        } catch (err) {
          if (cancelled) return;
          const reason =
            err instanceof DOMException && err.name === 'NotAllowedError'
              ? 'denied'
              : 'unavailable';
          onCameraError(reason);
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
    }, [sourceMode, sampleSrc, uploadedUrl, uploadedKind, facingMode, cameraRetryKey]);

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

    // Continuous real-time rendering loop dispatching between WebGL2 and DitherRenderer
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
                  active.mirror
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
            active.mirror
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
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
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
            className="block max-h-full max-w-full object-contain shadow-2xl"
            style={{imageRendering: 'auto'}}
            aria-label="即時相機預覽畫面"
          />
        )}
      </div>
    );
  }
);

CameraCanvas.displayName = 'CameraCanvas';
