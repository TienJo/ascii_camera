import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera,
  ChevronDown,
  ImagePlus,
  RefreshCw,
  SlidersHorizontal,
  SwitchCamera,
} from 'lucide-react';
import {BottomDockPanel} from './components/BottomDockPanel';
import {
  CameraCanvas,
  CameraCanvasHandle,
  ZoomCapabilities,
} from './components/CameraCanvas';
import {CaptureModal} from './components/CaptureModal';
import {FilmParamsPanel} from './components/FilmParamsPanel';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {ZoomDial} from './components/ZoomDial';
import {FILM_STOCKS, getFilmStockById} from './data/filmStocks';
import {
  BUILTIN_PRESETS,
  cloneFilterSettings,
  createDefaultStrokeLayers,
  DEFAULT_FILTER_SETTINGS,
  DEFAULT_FRAME_SETTINGS,
  ENGINE_MODES,
  getActiveAccentColor,
  getRandomHexColor,
  SAMPLE_SCENES,
} from './data/presets';
import {usePresetsStorage} from './hooks/usePresetsStorage';
import {
  AsciiPixelSettings,
  CameraLensInfo,
  CapturedItem,
  DitherSettings,
  EngineMode,
  FilmSettings,
  FilterPreset,
  FilterSettings,
  FrameSettings,
  JitterSettings,
  LayerConfig,
  LayeredStrokesSettings,
  MediaSourceMode,
  PbnLayerOverride,
  PbnSettings,
  StrokeLayerConfig,
  ThresholdSettings,
  WorkspaceMode,
} from './types/camera';
import {saveMediaBlob} from './utils/saveMedia';

function formatRecordingTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const cameraRef = useRef<CameraCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const isPressingRef = useRef(false);
  const longPressTriggeredRef = useRef(false);
  const stopOnUpRef = useRef(false);

  const [sourceMode, setSourceMode] = useState<MediaSourceMode>('camera');
  const [cameraRetryKey, setCameraRetryKey] = useState(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedKind, setUploadedKind] = useState<'image' | 'video' | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [zoom, setZoom] = useState<number>(1);
  const [zoomCaps, setZoomCaps] = useState<ZoomCapabilities>({
    min: 1,
    max: 5,
    step: 0.1,
  });
  const [lenses, setLenses] = useState<CameraLensInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);

  const [filterSettings, setFilterSettings] = useState<FilterSettings>(() =>
    cloneFilterSettings(DEFAULT_FILTER_SETTINGS)
  );
  const [frameSettings, setFrameSettings] = useState<FrameSettings>(
    DEFAULT_FRAME_SETTINGS
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(
    BUILTIN_PRESETS[0].id
  );

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('art');
  const [filmSettings, setFilmSettings] = useState<FilmSettings>(() => {
    const initial = FILM_STOCKS[0];
    return {
      stockId: initial.id,
      focalLength: initial.focalLength,
      exposure: 0,
      contrast: 1,
      grain: initial.grainAmount,
      vignette: initial.vignette,
      halation: initial.halation,
      temperature: 0,
    };
  });

  // Expandable parameter panel (toggled by the tiny borderless icon above modes)
  const [paramsOpen, setParamsOpen] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isHolding, setIsHolding] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [showFlash, setShowFlash] = useState(false);
  const [isExportingSequence, setIsExportingSequence] = useState(false);
  const [seqProgressText, setSeqProgressText] = useState<string | null>(null);

  const [captures, setCaptures] = useState<CapturedItem[]>([]);
  const [selectedCapture, setSelectedCapture] = useState<CapturedItem | null>(null);

  const [liveFps, setLiveFps] = useState<number>(60);
  const [coordinatesText, setCoordinatesText] = useState<string>('CAMERA FEED');

  const {customPresets, savePreset, deletePreset} = usePresetsStorage();

  const currentAccent = useMemo(
    () => getActiveAccentColor(filterSettings),
    [filterSettings]
  );

  const fallbackSample = SAMPLE_SCENES[0];

  const activeFilmStock = useMemo(
    () => getFilmStockById(filmSettings.stockId),
    [filmSettings.stockId]
  );

  const activeModeLabel = useMemo(
    () =>
      ENGINE_MODES.find((m) => m.id === filterSettings.mode)?.label ?? '文字',
    [filterSettings.mode]
  );

  const syncZoomToFocalLength = useCallback(
    (mm: number) => {
      const target = mm / 24;
      const clamped = Math.max(
        zoomCaps.min,
        Math.min(zoomCaps.max, Math.round(target * 20) / 20)
      );
      setZoom(clamped);
    },
    [zoomCaps.min, zoomCaps.max]
  );

  const handleSelectFilmStock = useCallback(
    (stockId: string) => {
      const stock = getFilmStockById(stockId);
      setFilmSettings({
        stockId: stock.id,
        focalLength: stock.focalLength,
        exposure: 0,
        contrast: 1,
        grain: stock.grainAmount,
        vignette: stock.vignette,
        halation: stock.halation,
        temperature: 0,
      });
      syncZoomToFocalLength(stock.focalLength);
    },
    [syncZoomToFocalLength]
  );

  const handleUpdateFilm = useCallback(
    <K extends keyof FilmSettings>(key: K, value: FilmSettings[K]) => {
      setFilmSettings((prev) => ({...prev, [key]: value}));
      if (key === 'focalLength') {
        syncZoomToFocalLength(value as number);
      }
    },
    [syncZoomToFocalLength]
  );

  const handleResetFilm = useCallback(() => {
    const stock = getFilmStockById(filmSettings.stockId);
    setFilmSettings({
      stockId: stock.id,
      focalLength: stock.focalLength,
      exposure: 0,
      contrast: 1,
      grain: stock.grainAmount,
      vignette: stock.vignette,
      halation: stock.halation,
      temperature: 0,
    });
    syncZoomToFocalLength(stock.focalLength);
  }, [filmSettings.stockId, syncZoomToFocalLength]);

  useEffect(() => {
    setCoordinatesText(sourceMode === 'upload' ? 'LOCAL IMPORT' : 'CAMERA FEED');
  }, [sourceMode]);

  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setRecordSeconds((Date.now() - start) / 1000);
    }, 200);
    return () => window.clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  // Engine mode & parameter handlers
  const handleSwitchMode = useCallback((mode: EngineMode) => {
    setFilterSettings((prev) => ({...prev, mode}));
    setActivePresetId(null);
  }, []);

  const handleUpdateAsciiPixel = useCallback(
    <K extends keyof AsciiPixelSettings>(key: K, value: AsciiPixelSettings[K]) => {
      setFilterSettings((prev) => ({
        ...prev,
        asciiPixel: {...prev.asciiPixel, [key]: value},
      }));
      setActivePresetId(null);
    },
    []
  );

  const handleUpdateLayer = useCallback(
    (index: number, patch: Partial<LayerConfig>) => {
      setFilterSettings((prev) => {
        const layers = prev.asciiPixel.layers.map((layer, i) =>
          i === index ? {...layer, ...patch} : layer
        );
        return {
          ...prev,
          asciiPixel: {...prev.asciiPixel, layers},
        };
      });
      setActivePresetId(null);
    },
    []
  );

  const handleTogglePixel = useCallback(
    (layerIndex: number, pixelIndex: number, forceValue?: 0 | 1) => {
      setFilterSettings((prev) => {
        const layers = prev.asciiPixel.layers.map((layer, i) => {
          if (i !== layerIndex) return layer;
          const nextPattern = [...layer.pattern];
          nextPattern[pixelIndex] =
            forceValue !== undefined ? forceValue : nextPattern[pixelIndex] ? 0 : 1;
          return {...layer, pattern: nextPattern};
        });
        return {
          ...prev,
          asciiPixel: {...prev.asciiPixel, layers},
        };
      });
      setActivePresetId(null);
    },
    []
  );

  const handleSetLayerPattern = useCallback(
    (layerIndex: number, pattern: number[]) => {
      setFilterSettings((prev) => {
        const layers = prev.asciiPixel.layers.map((layer, i) =>
          i === layerIndex ? {...layer, pattern: [...pattern]} : layer
        );
        return {
          ...prev,
          asciiPixel: {...prev.asciiPixel, layers},
        };
      });
      setActivePresetId(null);
    },
    []
  );

  const handleRandomizeLayerColor = useCallback(
    (index: number, target: 'text' | 'bg') => {
      const hex = getRandomHexColor();
      handleUpdateLayer(
        index,
        target === 'text' ? {textColor: hex} : {bgColor: hex}
      );
    },
    [handleUpdateLayer]
  );

  const handleRandomizeAllColors = useCallback((target: 'text' | 'bg') => {
    setFilterSettings((prev) => {
      const count = prev.asciiPixel.levels;
      const layers = prev.asciiPixel.layers.map((layer, i) => {
        if (i >= count) return layer;
        const hex = getRandomHexColor();
        return target === 'text'
          ? {...layer, textColor: hex}
          : {...layer, bgColor: hex};
      });
      return {
        ...prev,
        asciiPixel: {...prev.asciiPixel, layers},
      };
    });
    setActivePresetId(null);
  }, []);

  const handleUpdateThreshold = useCallback(
    <K extends keyof ThresholdSettings>(key: K, value: ThresholdSettings[K]) => {
      setFilterSettings((prev) => ({
        ...prev,
        threshold: {...prev.threshold, [key]: value},
      }));
      setActivePresetId(null);
    },
    []
  );

  const handleResetThreshold = useCallback(() => {
    setFilterSettings((prev) => ({
      ...prev,
      threshold: {
        ...prev.threshold,
        exposure: 1.0,
        contrast: 0,
        noise: 0,
      },
    }));
  }, []);

  const handleSwapThresholdColors = useCallback(() => {
    setFilterSettings((prev) => ({
      ...prev,
      threshold: {
        ...prev.threshold,
        lightColor: prev.threshold.darkColor,
        darkColor: prev.threshold.lightColor,
      },
    }));
    setActivePresetId(null);
  }, []);

  const handleUpdateDither = useCallback(
    <K extends keyof DitherSettings>(key: K, value: DitherSettings[K]) => {
      setFilterSettings((prev) => ({
        ...prev,
        dither: {...prev.dither, [key]: value},
      }));
      setActivePresetId(null);
    },
    []
  );

  const handleExportSequence = useCallback(async () => {
    if (!cameraRef.current || isExportingSequence) return;
    setIsExportingSequence(true);
    setSeqProgressText('...');
    try {
      await cameraRef.current.exportDitherSequence((cur, total) =>
        setSeqProgressText(`${cur}/${total}`)
      );
    } finally {
      setIsExportingSequence(false);
      setSeqProgressText(null);
    }
  }, [isExportingSequence]);

  const handleUpdateJitter = useCallback(
    <K extends keyof JitterSettings>(key: K, value: JitterSettings[K]) => {
      setFilterSettings((prev) => ({
        ...prev,
        jitter: {...prev.jitter, [key]: value},
      }));
      setActivePresetId(null);
    },
    []
  );

  const handleSwapJitterColors = useCallback(() => {
    setFilterSettings((prev) => ({
      ...prev,
      jitter: {
        ...prev.jitter,
        textColor: prev.jitter.bgColor,
        bgColor: prev.jitter.textColor,
      },
    }));
    setActivePresetId(null);
  }, []);

  const handleUpdateStrokes = useCallback(
    <K extends keyof LayeredStrokesSettings>(
      key: K,
      value: LayeredStrokesSettings[K]
    ) => {
      setFilterSettings((prev) => ({
        ...prev,
        strokes: {...prev.strokes, [key]: value},
      }));
      setActivePresetId(null);
    },
    []
  );

  const handleUpdateStrokeLayer = useCallback(
    (index: number, patch: Partial<StrokeLayerConfig>) => {
      setFilterSettings((prev) => ({
        ...prev,
        strokes: {
          ...prev.strokes,
          layers: prev.strokes.layers.map((layer, i) =>
            i === index ? {...layer, ...patch} : layer
          ),
        },
      }));
      setActivePresetId(null);
    },
    []
  );

  const handleResetStrokeLayers = useCallback((count: number) => {
    const safeCount = Math.max(1, Math.min(10, Math.round(count)));
    setFilterSettings((prev) => ({
      ...prev,
      strokes: {
        ...prev.strokes,
        layerCount: safeCount,
        layers: createDefaultStrokeLayers(safeCount),
      },
    }));
    setActivePresetId(null);
  }, []);

  const handleRandomizeStrokeColors = useCallback(() => {
    setFilterSettings((prev) => ({
      ...prev,
      strokes: {
        ...prev.strokes,
        layers: prev.strokes.layers.map((layer) => ({
          ...layer,
          fill: getRandomHexColor(),
          stroke: getRandomHexColor(),
        })),
      },
    }));
    setActivePresetId(null);
  }, []);

  const handleUpdatePbn = useCallback(
    <K extends keyof PbnSettings>(key: K, value: PbnSettings[K]) => {
      setFilterSettings((prev) => {
        if (key === 'fillAll') {
          const clearedOverrides = prev.pbn.layerOverrides.map((ov) =>
            ov ? {...ov, fill: undefined} : ov
          );
          return {
            ...prev,
            pbn: {
              ...prev.pbn,
              fillAll: value as boolean,
              layerOverrides: clearedOverrides,
            },
          };
        }
        return {
          ...prev,
          pbn: {...prev.pbn, [key]: value},
        };
      });
      setActivePresetId(null);
    },
    []
  );

  const handleUpdatePbnLayerOverride = useCallback(
    (index: number, patch: Partial<PbnLayerOverride>) => {
      setFilterSettings((prev) => {
        const next = [...prev.pbn.layerOverrides];
        next[index] = {...(next[index] ?? {}), ...patch};
        return {
          ...prev,
          pbn: {...prev.pbn, layerOverrides: next},
        };
      });
      setActivePresetId(null);
    },
    []
  );

  const handleSelectPreset = useCallback((preset: FilterPreset) => {
    setFilterSettings(cloneFilterSettings(preset.settings));
    if (preset.frame) {
      setFrameSettings((prev) => ({...prev, ...preset.frame}));
    }
    setActivePresetId(preset.id);
  }, []);

  const handleUpdateFrame = useCallback(
    <K extends keyof FrameSettings>(key: K, value: FrameSettings[K]) => {
      setFrameSettings((prev) => ({...prev, [key]: value}));
    },
    []
  );

  const handleSavePreset = useCallback(
    (name: string) => {
      const created = savePreset(name, filterSettings, {
        enabled: frameSettings.enabled,
        aspectRatio: frameSettings.aspectRatio,
      });
      if (created) {
        setActivePresetId(created.id);
      }
    },
    [filterSettings, frameSettings.enabled, frameSettings.aspectRatio, savePreset]
  );

  const activePresetLabel = useMemo(() => {
    if (workspaceMode === 'film') {
      return `${activeFilmStock.name} (${filmSettings.focalLength}mm)`;
    }
    if (activePresetId) {
      const all = [...customPresets, ...BUILTIN_PRESETS];
      const match = all.find((p) => p.id === activePresetId);
      if (match) return match.name;
    }
    return activeModeLabel;
  }, [
    workspaceMode,
    activeFilmStock.name,
    filmSettings.focalLength,
    activePresetId,
    customPresets,
    activeModeLabel,
  ]);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) return;
    const objectUrl = URL.createObjectURL(file);
    if (uploadedUrl) {
      URL.revokeObjectURL(uploadedUrl);
    }
    setUploadedUrl(objectUrl);
    setUploadedKind(isVideo ? 'video' : 'image');
    setCameraError(null);
    setSourceMode('upload');
  };

  const handleCameraError = useCallback((reason: string) => {
    setCameraError(reason);
  }, []);

  const handleCameraReady = useCallback(() => {
    setCameraError(null);
  }, []);

  const handleLensesDetected = useCallback((detected: CameraLensInfo[]) => {
    setLenses(detected);
  }, []);

  const handleZoomCapabilities = useCallback((caps: ZoomCapabilities) => {
    setZoomCaps(caps);
    setZoom((prev) => Math.max(caps.min, Math.min(caps.max, prev)));
  }, []);

  const handleActiveDeviceChange = useCallback((deviceId: string | null) => {
    setActiveDeviceId(deviceId);
  }, []);

  const handleSelectLens = useCallback((deviceId: string) => {
    setSelectedDeviceId(deviceId);
    setZoom(1);
  }, []);

  const handleChangeZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(zoomCaps.min, Math.min(zoomCaps.max, nextZoom));
      setZoom(clamped);
    },
    [zoomCaps.min, zoomCaps.max]
  );

  const handleRetryCamera = useCallback(() => {
    setCameraError(null);
    setSourceMode('camera');
    setSelectedDeviceId(null);
    setCameraRetryKey((k) => k + 1);
  }, []);

  const handleFlipCamera = useCallback(() => {
    if (isRecording) return;
    setCameraError(null);
    setSelectedDeviceId(null);
    setZoom(1);
    if (sourceMode !== 'camera') {
      setSourceMode('camera');
    } else {
      setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
    }
  }, [isRecording, sourceMode]);

  const handleCapturePhoto = useCallback(async () => {
    if (!cameraRef.current || isCapturing) return;
    setIsCapturing(true);
    setShowFlash(true);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25);
    }
    window.setTimeout(() => setShowFlash(false), 180);

    try {
      const result = await cameraRef.current.capturePhoto();
      if (!result) return;
      const timestamp = Date.now();
      const fileName = `ou-ascii-${timestamp}.png`;
      void saveMediaBlob(result.blob, 'image/png', fileName);

      const url = URL.createObjectURL(result.blob);
      const item: CapturedItem = {
        id: String(timestamp),
        type: 'photo',
        url,
        originalUrl: result.originalUrl,
        thumbUrl: result.thumbUrl,
        mimeType: 'image/png',
        extension: 'png',
        presetName: activePresetLabel,
        paletteAccent: currentAccent,
        width: result.width,
        height: result.height,
        createdAt: timestamp,
      };
      setCaptures((prev) => [item, ...prev]);
    } finally {
      setIsCapturing(false);
    }
  }, [activePresetLabel, currentAccent, isCapturing]);

  const handleStartRecording = useCallback(() => {
    if (!cameraRef.current || isRecording) return;
    const ok = cameraRef.current.startRecording();
    if (!ok) return;
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([20, 30]);
    }
    setIsRecording(true);
  }, [isRecording]);

  const handleStopAndSaveVideo = useCallback(async () => {
    if (!cameraRef.current) return;
    setIsRecording(false);
    const result = await cameraRef.current.stopRecording();
    if (!result) return;

    const timestamp = Date.now();
    const fileName = `ou-ascii-${timestamp}.${result.extension}`;

    // Save directly to device gallery (Android MediaStore) or instant download (Web)
    // without opening any confirmation / download / delete modal.
    void saveMediaBlob(result.blob, result.mimeType, fileName);

    const url = URL.createObjectURL(result.blob);
    const item: CapturedItem = {
      id: String(timestamp),
      type: 'video',
      url,
      thumbUrl: result.thumbUrl,
      mimeType: result.mimeType,
      extension: result.extension,
      presetName: activePresetLabel,
      paletteAccent: currentAccent,
      width: result.width,
      height: result.height,
      durationSec: result.durationSec,
      createdAt: timestamp,
    };
    setCaptures((prev) => [item, ...prev]);
  }, [activePresetLabel, currentAccent]);

  const clearHoldTimer = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  const handleShutterPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (isCapturing || isPressingRef.current) return;

      e.currentTarget.setPointerCapture?.(e.pointerId);
      isPressingRef.current = true;
      longPressTriggeredRef.current = false;

      if (isRecording) {
        stopOnUpRef.current = true;
        return;
      }

      stopOnUpRef.current = false;
      setIsHolding(true);
      clearHoldTimer();
      holdTimerRef.current = window.setTimeout(() => {
        holdTimerRef.current = null;
        if (!isPressingRef.current) return;
        longPressTriggeredRef.current = true;
        setIsHolding(false);
        handleStartRecording();
      }, 2000);
    },
    [clearHoldTimer, handleStartRecording, isCapturing, isRecording]
  );

  const handleShutterPointerUp = useCallback(() => {
    if (!isPressingRef.current) return;
    isPressingRef.current = false;
    clearHoldTimer();
    setIsHolding(false);

    if (stopOnUpRef.current) {
      stopOnUpRef.current = false;
      void handleStopAndSaveVideo();
      return;
    }

    if (longPressTriggeredRef.current) {
      // Released after 2s hold: keep recording hands-free until the next tap.
      longPressTriggeredRef.current = false;
      return;
    }

    void handleCapturePhoto();
  }, [clearHoldTimer, handleCapturePhoto, handleStopAndSaveVideo]);

  const handleDeleteCapture = useCallback(
    (id: string) => {
      setCaptures((prev) => {
        const target = prev.find((c) => c.id === id);
        if (target) URL.revokeObjectURL(target.url);
        const next = prev.filter((c) => c.id !== id);
        if (selectedCapture?.id === id) {
          setSelectedCapture(next[0] ?? null);
        }
        return next;
      });
    },
    [selectedCapture]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || selectedCapture) {
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (isRecording) {
          void handleStopAndSaveVideo();
        } else {
          void handleCapturePhoto();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCapturePhoto, handleStopAndSaveVideo, isRecording, selectedCapture]);

  const latestCapture = captures[0] ?? null;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#0A0A0C] text-[#F4F4F5]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleImportFile}
        className="hidden"
      />

      {/* FULL-BLEED LIVE VIEWFINDER (camera extends behind mode bar & param icon) */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#060608]">
        {/* Live Canvas Frame */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
          <CameraCanvas
            ref={cameraRef}
            sourceMode={sourceMode}
            sampleSrc={fallbackSample.src}
            uploadedUrl={uploadedUrl}
            uploadedKind={uploadedKind}
            facingMode={facingMode}
            selectedDeviceId={selectedDeviceId}
            zoom={zoom}
            cameraRetryKey={cameraRetryKey}
            isPaused={Boolean(selectedCapture)}
            workspaceMode={workspaceMode}
            filmSettings={filmSettings}
            filterSettings={filterSettings}
            frameSettings={frameSettings}
            coordinatesText={coordinatesText}
            onCameraError={handleCameraError}
            onCameraReady={handleCameraReady}
            onLensesDetected={handleLensesDetected}
            onZoomCapabilities={handleZoomCapabilities}
            onActiveDeviceChange={handleActiveDeviceChange}
            onFpsUpdate={setLiveFps}
          />

          {sourceMode === 'camera' && cameraError && (
            <button
              type="button"
              onClick={handleRetryCamera}
              aria-label="重新開啟相機"
              className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#30303C] bg-[#141418]/90 text-[#F4F4F5] hover:border-[var(--accent)] cursor-pointer"
            >
              <RefreshCw className="h-6 w-6" aria-hidden="true" />
            </button>
          )}

          {showFlash && (
            <div className="animate-shutter-flash pointer-events-none absolute inset-0 bg-white" />
          )}
        </div>

        {/* Floating Top Overlay (transparent over camera view, safe-area padded) */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-2 px-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <div className="pointer-events-auto flex min-w-0 items-center gap-1.5">
            {sourceMode === 'upload' ? (
              <button
                type="button"
                onClick={handleRetryCamera}
                className="flex h-8 w-8 items-center justify-center text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] cursor-pointer"
                aria-label="返回鏡頭"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-center">
            {isRecording && (
              <div className="flex items-center gap-2 rounded-sm bg-black/75 px-3 py-1 font-mono-tabular text-xs font-semibold text-white">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                <span>{formatRecordingTimer(recordSeconds)}</span>
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
            <PWAInstallButton />
            <div className="rounded-sm bg-black/40 px-2 py-0.5 font-mono-tabular text-[11px] text-white/90 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
              {liveFps} fps
            </div>
          </div>
        </div>

        {/* Floating Direct-Drag Zoom Dial (hides smoothly while parameter drawer is open) */}
        {(sourceMode === 'camera' || workspaceMode === 'film') && (
          <div
            className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              paramsOpen
                ? 'translate-y-3 opacity-0'
                : 'translate-y-0 opacity-100'
            }`}
            aria-hidden={paramsOpen}
          >
            <ZoomDial
              zoom={zoom}
              minZoom={zoomCaps.min}
              maxZoom={zoomCaps.max}
              lenses={sourceMode === 'camera' ? lenses : []}
              activeDeviceId={activeDeviceId}
              hidden={paramsOpen}
              onChangeZoom={handleChangeZoom}
              onSelectLens={handleSelectLens}
            />
          </div>
        )}
      </main>

      {/* === SOLID BLACK BOTTOM DOCK (param icon, mode bar, shutter row; drawer slides smoothly over bottom of viewfinder without shifting camera) === */}
      <footer className="relative z-20 shrink-0 bg-[#0B0B0E] pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        {/* Smooth Slide-Up Parameter Drawer Overlay */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-full overflow-hidden"
          aria-hidden={!paramsOpen}
        >
          <div
            className={`transform bg-[#0B0B0E] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              paramsOpen
                ? 'pointer-events-auto translate-y-0 opacity-100'
                : 'pointer-events-none translate-y-full opacity-0'
            }`}
          >
            {workspaceMode === 'film' ? (
              <FilmParamsPanel
                filmSettings={filmSettings}
                onUpdate={handleUpdateFilm}
                onReset={handleResetFilm}
              />
            ) : (
              <BottomDockPanel
                section="params"
                activePresetId={activePresetId}
                filterSettings={filterSettings}
                frameSettings={frameSettings}
                customPresets={customPresets}
                isExportingSequence={isExportingSequence}
                seqProgressText={seqProgressText}
                onUpdateAsciiPixel={handleUpdateAsciiPixel}
                onUpdateLayer={handleUpdateLayer}
                onTogglePixel={handleTogglePixel}
                onSetLayerPattern={handleSetLayerPattern}
                onRandomizeLayerColor={handleRandomizeLayerColor}
                onRandomizeAllColors={handleRandomizeAllColors}
                onUpdateThreshold={handleUpdateThreshold}
                onResetThreshold={handleResetThreshold}
                onSwapThresholdColors={handleSwapThresholdColors}
                onUpdateDither={handleUpdateDither}
                onExportSequence={handleExportSequence}
                onUpdateJitter={handleUpdateJitter}
                onSwapJitterColors={handleSwapJitterColors}
                onUpdateStrokes={handleUpdateStrokes}
                onUpdateStrokeLayer={handleUpdateStrokeLayer}
                onResetStrokeLayers={handleResetStrokeLayers}
                onRandomizeStrokeColors={handleRandomizeStrokeColors}
                onUpdatePbn={handleUpdatePbn}
                onUpdatePbnLayerOverride={handleUpdatePbnLayerOverride}
                onSelectPreset={handleSelectPreset}
                onUpdateFrame={handleUpdateFrame}
                onSavePreset={handleSavePreset}
                onDeletePreset={deletePreset}
              />
            )}
          </div>
        </div>

        {/* Dual Workspace Switcher (藝術 | 底片) + Tiny borderless parameter icon */}
        <div className="mx-auto grid max-w-xl grid-cols-[1fr_auto_1fr] items-center px-4 pt-1.5 pb-0.5">
          <div className="flex items-center gap-3 justify-self-start">
            <button
              type="button"
              onClick={() => setWorkspaceMode('art')}
              className={`text-[11px] font-semibold tracking-wider transition-colors cursor-pointer ${
                workspaceMode === 'art'
                  ? 'text-white'
                  : 'text-[#6E6E7B] hover:text-[#B4B4C2]'
              }`}
            >
              藝術
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceMode('film')}
              className={`text-[11px] font-semibold tracking-wider transition-colors cursor-pointer ${
                workspaceMode === 'film'
                  ? 'text-white'
                  : 'text-[#6E6E7B] hover:text-[#B4B4C2]'
              }`}
            >
              底片
            </button>
          </div>

          <button
            type="button"
            onClick={() => setParamsOpen((prev) => !prev)}
            aria-label={workspaceMode === 'film' ? '底片參數' : `${activeModeLabel}參數`}
            aria-expanded={paramsOpen}
            className="flex h-7 w-10 items-center justify-center justify-self-center text-white/90 transition-transform hover:text-white active:scale-90 cursor-pointer"
          >
            {paramsOpen ? (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            ) : (
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <div className="justify-self-end font-mono-tabular text-[10px] text-[#7E7E8B]">
            {workspaceMode === 'film' ? `${filmSettings.focalLength}mm` : ''}
          </div>
        </div>

        {/* Scrollable Mode / Film Stock Strip on solid black background */}
        {workspaceMode === 'art' ? (
          <div
            role="tablist"
            aria-label="藝術濾鏡模式"
            className="no-scrollbar overflow-x-auto px-2 pb-1.5"
          >
            <div className="mx-auto flex w-max min-w-full items-center justify-center gap-0.5">
              {ENGINE_MODES.map((mode) => {
                const active = filterSettings.mode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSwitchMode(mode.id)}
                    className={`relative flex min-h-[34px] min-w-[52px] shrink-0 items-center justify-center px-3 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'text-white'
                        : 'text-[#8C8C99] hover:text-[#E4E4EA]'
                    }`}
                  >
                    <span>{mode.label}</span>
                    {active && (
                      <span className="absolute right-3 bottom-0.5 left-3 h-[2px] rounded-full bg-white" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            role="tablist"
            aria-label="經典底片相機"
            className="no-scrollbar overflow-x-auto px-2 pb-1.5"
          >
            <div className="mx-auto flex w-max min-w-full items-center justify-center gap-1">
              {FILM_STOCKS.map((stock) => {
                const active = filmSettings.stockId === stock.id;
                return (
                  <button
                    key={stock.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectFilmStock(stock.id)}
                    className={`relative flex min-h-[38px] min-w-[54px] shrink-0 flex-col items-center justify-center px-2.5 transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'text-white'
                        : 'text-[#8C8C99] hover:text-[#E4E4EA]'
                    }`}
                  >
                    <span className="text-[11px] font-semibold tracking-wide leading-tight">
                      {stock.shortLabel}
                    </span>
                    <span
                      className={`font-mono-tabular text-[9px] leading-tight ${
                        active ? 'text-[#B8B8C4]' : 'text-[#5C5C68]'
                      }`}
                    >
                      {stock.focalLength}mm
                    </span>
                    {active && (
                      <span className="absolute right-2.5 bottom-0 left-2.5 h-[2px] rounded-full bg-white" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Primary Shutter Bar */}
        <div className="mx-auto grid max-w-xl grid-cols-[1fr_auto_1fr] items-center px-5 pt-2 pb-1">
          {/* Left: Gallery preview thumbnail + persistent import (+) button beside it */}
          <div className="flex items-center gap-2 justify-self-start">
            {latestCapture && (
              <button
                type="button"
                onClick={() => setSelectedCapture(latestCapture)}
                aria-label="檢視已拍攝作品"
                className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border border-[#32323E] bg-[#16161B] transition-transform active:scale-95 cursor-pointer"
              >
                <img
                  src={latestCapture.thumbUrl}
                  alt="最新作品"
                  className="h-full w-full object-cover"
                />
                {captures.length > 1 && (
                  <span className="absolute right-0 bottom-0 bg-black/80 px-1 font-mono-tabular text-[10px] font-medium text-white">
                    {captures.length}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="匯入照片或影片"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-[#2A2A34] bg-[#141418] text-[#D4D4DC] transition-transform active:scale-95 hover:border-white cursor-pointer"
            >
              <ImagePlus className="h-5 w-5" />
            </button>
          </div>

          {/* Center: Short-press Photo (white) / Hold 2s Video (red, release stays recording, tap to stop & auto-save) */}
          <div className="relative flex h-[74px] w-[74px] items-center justify-center justify-self-center">
            {isHolding && !isRecording && (
              <svg
                className="pointer-events-none absolute inset-0 -rotate-90"
                viewBox="0 0 74 74"
                aria-hidden="true"
              >
                <circle
                  cx="37"
                  cy="37"
                  r="34"
                  fill="none"
                  stroke="#F43F5E"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeDasharray="213.628"
                  className="animate-hold-ring"
                />
              </svg>
            )}
            <button
              type="button"
              onPointerDown={handleShutterPointerDown}
              onPointerUp={handleShutterPointerUp}
              onPointerCancel={handleShutterPointerUp}
              onContextMenu={(e) => e.preventDefault()}
              disabled={isCapturing}
              aria-label="快門"
              className={`flex h-[64px] w-[64px] select-none touch-none items-center justify-center rounded-full border-[3px] p-1.5 transition-transform active:scale-95 cursor-pointer ${
                isRecording ? 'scale-105 border-rose-500' : 'border-white'
              }`}
            >
              <span
                className={`transition-all duration-150 ${
                  isRecording
                    ? 'h-full w-full rounded-full bg-rose-500'
                    : 'h-full w-full rounded-full bg-white'
                }`}
              />
            </button>
          </div>

          {/* Right: Front / Rear camera switch */}
          <button
            type="button"
            disabled={isRecording}
            onClick={handleFlipCamera}
            aria-label="切換前後鏡頭"
            className="flex h-12 w-12 items-center justify-center justify-self-end rounded-md border border-[#2A2A34] bg-[#141418] text-[#D4D4DC] transition-transform active:scale-95 hover:border-white cursor-pointer disabled:opacity-50"
          >
            <SwitchCamera className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </footer>

      <CaptureModal
        items={captures}
        activeItem={selectedCapture}
        onSelect={setSelectedCapture}
        onDelete={handleDeleteCapture}
        onClose={() => setSelectedCapture(null)}
      />

      <OfflineIndicator />
    </div>
  );
}
