import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera,
  ChevronDown,
  ImagePlus,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  SwitchCamera,
} from 'lucide-react';
import {AspectRatioDrawer, getMiniFrameSize} from './components/AspectRatioDrawer';
import {BottomDockPanel} from './components/BottomDockPanel';
import {
  CameraCanvas,
  CameraCanvasHandle,
  ZoomCapabilities,
} from './components/CameraCanvas';
import {CaptureModal} from './components/CaptureModal';
import {VerticalFilmCanister} from './components/FilmCanister';
import {FilmParamsPanel} from './components/FilmParamsPanel';
import {FilmRollDrawer} from './components/FilmRollDrawer';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {ZoomDial} from './components/ZoomDial';
import {FILM_BRANDS, FILM_STOCKS, getFilmStockById} from './data/filmStocks';
import {
  ASPECT_RATIO_OPTIONS,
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
  AspectRatioMode,
  AsciiPixelSettings,
  CameraLensInfo,
  CapturedItem,
  DitherSettings,
  EngineMode,
  FilmBrand,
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
    hasHwZoom: false,
  });
  const [lenses, setLenses] = useState<CameraLensInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const manualLensLockRef = useRef(false);
  const autoLensTimerRef = useRef<number | null>(null);
  const lastLensSwitchTsRef = useRef<number>(0);
  const [isZoomDragging, setIsZoomDragging] = useState(false);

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

  // Collapsible bottom instrument dock (when collapsed, ONLY the shutter row remains)
  const [dockExpanded, setDockExpanded] = useState(true);
  const [paramsOpen, setParamsOpen] = useState(false);
  const [ratioDrawerOpen, setRatioDrawerOpen] = useState(false);
  const [filmDrawerOpen, setFilmDrawerOpen] = useState(false);
  const [activeFilmBrand, setActiveFilmBrand] = useState<FilmBrand>(
    () => FILM_STOCKS[0].brand
  );
  const dockDragStartYRef = useRef<number | null>(null);
  const dockSwipedRef = useRef(false);
  const subDrawerOpen =
    dockExpanded && (paramsOpen || (workspaceMode === 'film' && filmDrawerOpen));
  const anyDrawerOpen =
    dockExpanded || paramsOpen || (workspaceMode === 'film' && filmDrawerOpen);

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
  const [sensorAspect, setSensorAspect] = useState<number>(4 / 5);
  const [liveEvBias, setLiveEvBias] = useState<number>(0);
  const viewportBoxRef = useRef<HTMLDivElement | null>(null);
  const [viewportSize, setViewportSize] = useState<{w: number; h: number}>({
    w: 0,
    h: 0,
  });

  useEffect(() => {
    const el = viewportBoxRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize((prev) =>
          Math.abs(prev.w - rect.width) > 0.5 ||
          Math.abs(prev.h - rect.height) > 0.5
            ? {w: rect.width, h: rect.height}
            : prev
        );
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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

  const activeAspectMeta = useMemo(
    () =>
      ASPECT_RATIO_OPTIONS.find((opt) => opt.id === frameSettings.aspectRatio) ??
      ASPECT_RATIO_OPTIONS[0],
    [frameSettings.aspectRatio]
  );

  const fittedFrameStyle = useMemo<React.CSSProperties | undefined>(() => {
    if (viewportSize.w <= 0 || viewportSize.h <= 0) return undefined;
    const targetRatio = activeAspectMeta.ratio ?? sensorAspect;
    const boxRatio = viewportSize.w / viewportSize.h;
    if (boxRatio > targetRatio) {
      const h = viewportSize.h;
      const w = Math.max(48, Math.round(h * targetRatio));
      return {width: `${w}px`, height: `${h}px`};
    }
    const w = viewportSize.w;
    const h = Math.max(48, Math.round(w / targetRatio));
    return {width: `${w}px`, height: `${h}px`};
  }, [viewportSize.w, viewportSize.h, activeAspectMeta.ratio, sensorAspect]);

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

  const filmBrandCounts = useMemo(() => {
    const counts: Record<FilmBrand, number> = {
      fujifilm: 0,
      kodak: 0,
      ilford: 0,
      cinestill: 0,
      lomo: 0,
      agfa: 0,
      harman: 0,
      foma: 0,
      rollei: 0,
      konica: 0,
      ferrania: 0,
      orwo: 0,
      alt: 0,
    };
    for (const stock of FILM_STOCKS) {
      counts[stock.brand] += 1;
    }
    return counts;
  }, []);

  const handleSelectFilmStock = useCallback(
    (stockId: string) => {
      const stock = getFilmStockById(stockId);
      setActiveFilmBrand(stock.brand);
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

  const handleSelectFilmBrand = useCallback(
    (brand: FilmBrand) => {
      setParamsOpen(false);
      setRatioDrawerOpen(false);
      if (filmDrawerOpen && activeFilmBrand === brand) {
        setFilmDrawerOpen(false);
        return;
      }
      setActiveFilmBrand(brand);
      setFilmDrawerOpen(true);
    },
    [filmDrawerOpen, activeFilmBrand]
  );

  const handleToggleParamsDrawer = useCallback(() => {
    setParamsOpen((prev) => {
      const next = !prev;
      if (next) {
        setFilmDrawerOpen(false);
        setRatioDrawerOpen(false);
      }
      return next;
    });
  }, []);

  const handleToggleRatioDrawer = useCallback(() => {
    setRatioDrawerOpen((prev) => {
      const next = !prev;
      if (next) {
        setParamsOpen(false);
        setFilmDrawerOpen(false);
      }
      return next;
    });
  }, []);

  const handleSelectAspectRatio = useCallback((ratio: AspectRatioMode) => {
    setFrameSettings((prev) => ({...prev, aspectRatio: ratio}));
  }, []);

  const handleSwitchWorkspace = useCallback((mode: WorkspaceMode) => {
    setWorkspaceMode(mode);
    if (mode !== 'film') {
      setFilmDrawerOpen(false);
    }
  }, []);

  const handleDismissDrawers = useCallback(() => {
    setParamsOpen(false);
    setRatioDrawerOpen(false);
    setFilmDrawerOpen(false);
    setDockExpanded(false);
  }, []);

  const handleToggleDock = useCallback(() => {
    setDockExpanded((prev) => {
      const next = !prev;
      if (!next) {
        setParamsOpen(false);
        setRatioDrawerOpen(false);
        setFilmDrawerOpen(false);
      }
      return next;
    });
  }, []);

  const handleDockHandlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest('button')) return;
      dockDragStartYRef.current = e.clientY;
      dockSwipedRef.current = false;
    },
    []
  );

  const handleDockHandlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dockDragStartYRef.current === null || dockSwipedRef.current) return;
      const dy = e.clientY - dockDragStartYRef.current;
      if (dy < -18) {
        dockSwipedRef.current = true;
        setDockExpanded(true);
      } else if (dy > 18) {
        dockSwipedRef.current = true;
        handleDismissDrawers();
      }
    },
    [handleDismissDrawers]
  );

  const handleDockHandlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (dockDragStartYRef.current === null) return;
      const swiped = dockSwipedRef.current;
      dockDragStartYRef.current = null;
      dockSwipedRef.current = false;
      if (!swiped && e.target === e.currentTarget) {
        handleToggleDock();
      }
    },
    [handleToggleDock]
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

  const handleRandomizeJitterColors = useCallback(() => {
    const luma = (hex: string) => {
      const n = parseInt(hex.slice(1), 16);
      const r = (n >> 16) & 255;
      const g = (n >> 8) & 255;
      const b = n & 255;
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    };
    const fg = getRandomHexColor();
    let bg = getRandomHexColor();
    let tries = 0;
    while (Math.abs(luma(fg) - luma(bg)) < 0.38 && tries < 18) {
      bg = getRandomHexColor();
      tries++;
    }
    setFilterSettings((prev) => ({
      ...prev,
      jitter: {
        ...prev.jitter,
        textColor: fg,
        bgColor: bg,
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

  const handleRandomizePbnColors = useCallback(() => {
    setFilterSettings((prev) => {
      const count = Math.min(10, prev.pbn.colors);
      const next = [...prev.pbn.layerOverrides];
      for (let i = 0; i < count; i++) {
        next[i] = {
          ...(next[i] ?? {}),
          color: getRandomHexColor(),
          fill: true,
        };
      }
      return {
        ...prev,
        pbn: {
          ...prev.pbn,
          fillAll: true,
          layerOverrides: next,
        },
      };
    });
    setActivePresetId(null);
  }, []);

  const handleResetPbnColors = useCallback(() => {
    setFilterSettings((prev) => ({
      ...prev,
      pbn: {
        ...prev.pbn,
        fillAll: true,
        layerOverrides: prev.pbn.layerOverrides.map((ov) =>
          ov ? {...ov, color: undefined, fill: undefined} : ov
        ),
      },
    }));
    setActivePresetId(null);
  }, []);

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

  const autoSwitchableLenses = useMemo(
    () => lenses.filter((l) => l.autoSwitchable),
    [lenses]
  );

  const activeLensMultiplier = useMemo(() => {
    const match = lenses.find((l) => l.deviceId === activeDeviceId);
    return match ? match.approxMultiplier : 1;
  }, [lenses, activeDeviceId]);

  const effectiveMinZoom = useMemo(() => {
    const hwMin = zoomCaps.hasHwZoom ? zoomCaps.min : 1;
    const stopMin =
      zoomCaps.opticalStops && zoomCaps.opticalStops.length > 0
        ? Math.min(...zoomCaps.opticalStops)
        : 1;
    const lensMin =
      autoSwitchableLenses.length > 0
        ? Math.min(...autoSwitchableLenses.map((l) => l.approxMultiplier))
        : 1;
    return Math.max(0.5, Math.min(hwMin, stopMin, lensMin));
  }, [zoomCaps.hasHwZoom, zoomCaps.min, zoomCaps.opticalStops, autoSwitchableLenses]);

  const effectiveMaxZoom = useMemo(() => {
    const hwMax = zoomCaps.hasHwZoom ? zoomCaps.max : 5;
    const stopMax =
      zoomCaps.opticalStops && zoomCaps.opticalStops.length > 0
        ? Math.max(...zoomCaps.opticalStops) * 2.5
        : 5;
    const lensMax =
      autoSwitchableLenses.length > 0
        ? Math.max(...autoSwitchableLenses.map((l) => l.approxMultiplier)) * 2.5
        : 5;
    return Math.max(5, hwMax, stopMax, lensMax);
  }, [zoomCaps.hasHwZoom, zoomCaps.max, zoomCaps.opticalStops, autoSwitchableLenses]);

  // Auto-switch physical rear lenses (ultra-wide / main / telephoto) when zooming
  // across optical lens thresholds, deferred until finger lifts to eliminate mid-drag freezes.
  useEffect(() => {
    if (
      sourceMode !== 'camera' ||
      isRecording ||
      isZoomDragging ||
      manualLensLockRef.current ||
      autoSwitchableLenses.length < 2
    ) {
      if (autoLensTimerRef.current !== null) {
        window.clearTimeout(autoLensTimerRef.current);
        autoLensTimerRef.current = null;
      }
      return;
    }

    if (autoLensTimerRef.current !== null) {
      window.clearTimeout(autoLensTimerRef.current);
    }

    autoLensTimerRef.current = window.setTimeout(() => {
      autoLensTimerRef.current = null;
      const now = performance.now();
      if (now - lastLensSwitchTsRef.current < 650) {
        return;
      }
      // If current logical camera already spans wide/tele hardware zoom natively,
      // let Android Camera2 HAL switch physical sensors smoothly with zero restart.
      const hwMinAbs = zoomCaps.min * activeLensMultiplier;
      const hwMaxAbs = zoomCaps.max * activeLensMultiplier;
      const currentCoversOptically =
        zoomCaps.hasHwZoom &&
        zoom >= hwMinAbs - 0.02 &&
        zoom <= hwMaxAbs + 0.02 &&
        (zoomCaps.min < 0.9 || zoomCaps.max >= 3.0);
      if (currentCoversOptically) {
        return;
      }

      const sorted = [...autoSwitchableLenses].sort(
        (a, b) => a.approxMultiplier - b.approxMultiplier
      );
      const wideLenses = sorted.filter((l) => l.approxMultiplier < 0.92);
      const mainLens =
        sorted.find(
          (l) => l.approxMultiplier >= 0.92 && l.approxMultiplier <= 1.25
        ) ?? sorted[0];
      const teleLenses = sorted.filter((l) => l.approxMultiplier > 1.25);

      let best = mainLens;

      if (wideLenses.length > 0) {
        const widestMatch = wideLenses
          .filter((l) => zoom < Math.min(0.92, l.approxMultiplier * 1.45))
          .pop();
        if (widestMatch) {
          best = widestMatch;
        }
      }

      if (teleLenses.length > 0) {
        for (const lens of teleLenses) {
          if (zoom >= lens.approxMultiplier * 0.9) {
            best = lens;
          }
        }
      }

      if (best && best.deviceId !== activeDeviceId) {
        lastLensSwitchTsRef.current = now;
        setSelectedDeviceId(best.deviceId);
      }
    }, 320);

    return () => {
      if (autoLensTimerRef.current !== null) {
        window.clearTimeout(autoLensTimerRef.current);
        autoLensTimerRef.current = null;
      }
    };
  }, [
    sourceMode,
    isRecording,
    isZoomDragging,
    zoom,
    autoSwitchableLenses,
    activeDeviceId,
    activeLensMultiplier,
    zoomCaps.hasHwZoom,
    zoomCaps.min,
    zoomCaps.max,
  ]);

  const handleLensesDetected = useCallback((detected: CameraLensInfo[]) => {
    setLenses(detected);
  }, []);

  const handleZoomCapabilities = useCallback((caps: ZoomCapabilities) => {
    setZoomCaps(caps);
  }, []);

  const handleActiveDeviceChange = useCallback((deviceId: string | null) => {
    setActiveDeviceId(deviceId);
  }, []);

  const handleSelectLens = useCallback(
    (deviceId: string) => {
      if (autoLensTimerRef.current !== null) {
        window.clearTimeout(autoLensTimerRef.current);
        autoLensTimerRef.current = null;
      }
      lastLensSwitchTsRef.current = performance.now();
      const target = lenses.find((l) => l.deviceId === deviceId);
      manualLensLockRef.current = !target?.autoSwitchable;
      setSelectedDeviceId(deviceId);
      if (target?.autoSwitchable) {
        setZoom(target.approxMultiplier);
      } else {
        setZoom(1);
      }
    },
    [lenses]
  );

  const handleChangeZoom = useCallback(
    (nextZoom: number) => {
      manualLensLockRef.current = false;
      const clamped = Math.max(
        effectiveMinZoom,
        Math.min(effectiveMaxZoom, nextZoom)
      );
      setZoom(clamped);
    },
    [effectiveMinZoom, effectiveMaxZoom]
  );

  const handleRetryCamera = useCallback(() => {
    setCameraError(null);
    manualLensLockRef.current = false;
    setSourceMode('camera');
    setSelectedDeviceId(null);
    setCameraRetryKey((k) => k + 1);
  }, []);

  const handleFlipCamera = useCallback(() => {
    if (isRecording) return;
    setCameraError(null);
    manualLensLockRef.current = false;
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
      if (e.code === 'Escape' && (anyDrawerOpen || ratioDrawerOpen)) {
        e.preventDefault();
        if (ratioDrawerOpen) {
          setRatioDrawerOpen(false);
        } else {
          handleDismissDrawers();
        }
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
  }, [
    anyDrawerOpen,
    handleCapturePhoto,
    handleDismissDrawers,
    handleStopAndSaveVideo,
    isRecording,
    ratioDrawerOpen,
    selectedCapture,
  ]);

  const latestCapture = captures[0] ?? null;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#08080A] text-[#D8DCE2]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleImportFile}
        className="hidden"
      />

      {/* CLEAN ROUNDED LIVE VIEWFINDER */}
      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#08080A] px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
        {/* Centered viewport field where the rounded frame itself grows/shrinks to match aspect ratio */}
        <div
          ref={viewportBoxRef}
          className="relative flex min-h-0 flex-1 items-center justify-center"
        >
          {/* Rounded Live Viewfinder Frame (resizes smoothly to exact selected aspect ratio) */}
          <div
            style={fittedFrameStyle}
            className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[24px] bg-[#050507] ring-1 ring-[#D8DCE2]/[0.09] transition-[width,height] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
          >
            <CameraCanvas
              ref={cameraRef}
              sourceMode={sourceMode}
              sampleSrc={fallbackSample.src}
              uploadedUrl={uploadedUrl}
              uploadedKind={uploadedKind}
              facingMode={facingMode}
              selectedDeviceId={selectedDeviceId}
              activeLensMultiplier={activeLensMultiplier}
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
              onFrameAspectChange={setSensorAspect}
              onEvBiasChange={setLiveEvBias}
            />

            {sourceMode === 'camera' && cameraError && (
              <button
                type="button"
                onClick={handleRetryCamera}
                aria-label="重新開啟相機"
                className="absolute inset-0 m-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#D8DCE2]/15 bg-[#121216] text-[#ECEFF4] transition-transform active:scale-95 hover:border-[#D8DCE2]/40 cursor-pointer"
              >
                <RefreshCw className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}

            {showFlash && (
              <div className="animate-shutter-flash pointer-events-none absolute inset-0 bg-[#ECEFF4]" />
            )}
          </div>

          {/* Situational Top Overlay anchored to outer viewport (never squeezed on XPan/16:9) */}
          {(sourceMode === 'upload' || isRecording) && (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-3.5 pt-3">
              <div className="pointer-events-auto">
                {sourceMode === 'upload' && (
                  <button
                    type="button"
                    onClick={handleRetryCamera}
                    className="flex h-8 w-8 items-center justify-center text-[#ECEFF4]/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] transition-opacity hover:opacity-100 cursor-pointer"
                    aria-label="返回鏡頭"
                  >
                    <Camera className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div>
                {isRecording && (
                  <div className="flex items-center gap-2 font-mono-tabular text-[11px] font-medium tracking-wider text-[#ECEFF4] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D94B4B] animate-pulse" />
                    <span>{formatRecordingTimer(recordSeconds)}</span>
                  </div>
                )}
              </div>

              <div className="w-8" />
            </div>
          )}

          {/* Quiet tap-to-reset EV readout shown ONLY while brightness bias is non-zero */}
          {Math.abs(liveEvBias) >= 0.05 && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                cameraRef.current?.resetEvBias();
              }}
              aria-label="重設曝光補償"
              className="absolute top-[18px] right-[64px] z-20 flex items-center gap-1 font-mono-tabular text-[11px] font-medium tracking-[0.04em] text-[#ECEFF4] drop-shadow-[0_1px_4px_rgba(0,0,0,0.92)] transition-opacity hover:opacity-80 active:scale-95 cursor-pointer"
            >
              <Sun className="h-3 w-3 text-[#ECEFF4]" strokeWidth={1.7} aria-hidden="true" />
              <span>
                {liveEvBias > 0 ? `+${liveEvBias.toFixed(1)}` : liveEvBias.toFixed(1)} EV
              </span>
            </button>
          )}

          {/* Floating Direct-Drag Zoom Dial (shows only 1× at idle, hides while any drawer is open) */}
          {(sourceMode === 'camera' || workspaceMode === 'film') && (
            <div
              className={`pointer-events-none absolute inset-x-0 bottom-0 z-10 flex justify-center transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                anyDrawerOpen
                  ? 'translate-y-3 opacity-0'
                  : 'translate-y-0 opacity-100'
              }`}
              aria-hidden={anyDrawerOpen}
            >
              <ZoomDial
                zoom={zoom}
                minZoom={effectiveMinZoom}
                maxZoom={effectiveMaxZoom}
                lenses={sourceMode === 'camera' ? lenses : []}
                activeDeviceId={activeDeviceId}
                hidden={anyDrawerOpen}
                onChangeZoom={handleChangeZoom}
                onSelectLens={handleSelectLens}
                onDraggingChange={setIsZoomDragging}
              />
            </div>
          )}

          {/* Top-right borderless Aspect Ratio trigger (ratio label stacked beneath frame icon) */}
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleToggleRatioDrawer}
            aria-label={`畫幅比例：${activeAspectMeta.label}`}
            aria-expanded={ratioDrawerOpen}
            className={`absolute top-3 right-3 z-30 flex w-[44px] flex-col items-center justify-center gap-[3px] py-1 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] transition-all duration-150 active:scale-90 focus-visible:outline-none cursor-pointer ${
              ratioDrawerOpen ? 'text-[#FFFFFF]' : 'text-[#ECEFF4]/90 hover:text-[#FFFFFF]'
            }`}
          >
            <span
              className="flex h-[14px] w-[22px] items-center justify-center"
              aria-hidden="true"
            >
              <span
                className={`rounded-[1px] border-[1.5px] border-current ${
                  activeAspectMeta.ratio === null ? 'border-dashed' : 'border-solid'
                }`}
                style={{
                  width: `${getMiniFrameSize(activeAspectMeta.ratio).w}px`,
                  height: `${getMiniFrameSize(activeAspectMeta.ratio).h}px`,
                }}
              />
            </span>
            <span className="font-mono-tabular text-[9.5px] font-semibold leading-none tracking-tight whitespace-nowrap">
              {activeAspectMeta.label}
            </span>
          </button>

          {/* Compact Vertical Aspect Ratio Strip below the top-right trigger */}
          <AspectRatioDrawer
            open={ratioDrawerOpen}
            value={frameSettings.aspectRatio}
            onSelect={handleSelectAspectRatio}
            onClose={() => setRatioDrawerOpen(false)}
          />

          {/* Transparent tap-to-dismiss catcher while top-right ratio drawer is open */}
          {ratioDrawerOpen && (
            <button
              type="button"
              aria-label="收合畫幅選單"
              onPointerDown={(e) => {
                e.stopPropagation();
                setRatioDrawerOpen(false);
              }}
              className="absolute inset-0 z-[25] cursor-default bg-transparent"
            />
          )}

          {/* Transparent tap-to-dismiss catcher while any bottom drawer is open (zero blur/dim, suppresses tap-to-focus) */}
          {anyDrawerOpen && (
            <button
              type="button"
              aria-label="收合面板返回取景畫面"
              onPointerDown={(e) => {
                e.stopPropagation();
                handleDismissDrawers();
              }}
              className="absolute inset-0 z-[15] cursor-default bg-transparent"
            />
          )}
        </div>
      </main>

      {/* === MATTE BLACK SWISS DARKROOM SHUTTER BAR (ONLY LAYER LEFT WHEN COLLAPSED) === */}
      <footer className="relative z-20 shrink-0 border-t border-[#D8DCE2]/[0.08] bg-[#0B0B0E] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {/* Slide-Up Dock Overlay (modes / film canisters / params / film roll drawer) */}
        <div
          className={`pointer-events-none absolute inset-x-0 bottom-full transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
            dockExpanded
              ? 'translate-y-0 opacity-100'
              : 'translate-y-8 opacity-0'
          }`}
          aria-hidden={!dockExpanded}
        >
          <div
            className={`darkroom-dock relative transition-[border-radius,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
              subDrawerOpen ? 'rounded-t-none darkroom-dock-fused' : 'rounded-t-[20px]'
            } ${
              dockExpanded ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            {/* Smooth Slide-Up Parameter Drawer Overlay above the Dock */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-full overflow-hidden"
              aria-hidden={!paramsOpen || !dockExpanded}
            >
              <div
                className={`transform transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                  paramsOpen && dockExpanded
                    ? 'pointer-events-auto translate-y-0 opacity-100'
                    : 'pointer-events-none translate-y-full opacity-0'
                }`}
              >
                {workspaceMode === 'film' ? (
                  <FilmParamsPanel
                    filmSettings={filmSettings}
                    onUpdate={handleUpdateFilm}
                    onReset={handleResetFilm}
                    onClose={() => setParamsOpen(false)}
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
                    onRandomizeJitterColors={handleRandomizeJitterColors}
                    onUpdateStrokes={handleUpdateStrokes}
                    onUpdateStrokeLayer={handleUpdateStrokeLayer}
                    onResetStrokeLayers={handleResetStrokeLayers}
                    onRandomizeStrokeColors={handleRandomizeStrokeColors}
                    onUpdatePbn={handleUpdatePbn}
                    onUpdatePbnLayerOverride={handleUpdatePbnLayerOverride}
                    onRandomizePbnColors={handleRandomizePbnColors}
                    onResetPbnColors={handleResetPbnColors}
                    onSelectPreset={handleSelectPreset}
                    onUpdateFrame={handleUpdateFrame}
                    onSavePreset={handleSavePreset}
                    onDeletePreset={deletePreset}
                    onClose={() => setParamsOpen(false)}
                  />
                )}
              </div>
            </div>

            {/* Tactile 35mm Film Roll Pull-Out Drawer above the Canister Shelf */}
            {workspaceMode === 'film' && (
              <FilmRollDrawer
                open={filmDrawerOpen && dockExpanded}
                brand={activeFilmBrand}
                activeStockId={filmSettings.stockId}
                onSelectStock={handleSelectFilmStock}
                onClose={() => setFilmDrawerOpen(false)}
              />
            )}

            {/* Top grab bar pinned to the top edge of the dock ONLY when no sub-drawer sits above it */}
            {!subDrawerOpen && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.dataset.startY = String(e.clientY);
                  e.currentTarget.dataset.swiped = '0';
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                }}
                onPointerMove={(e) => {
                  const startY = Number(e.currentTarget.dataset.startY ?? NaN);
                  if (!Number.isFinite(startY) || e.currentTarget.dataset.swiped === '1') return;
                  if (e.clientY - startY > 18) {
                    e.currentTarget.dataset.swiped = '1';
                    handleDismissDrawers();
                  }
                }}
                onPointerUp={(e) => {
                  const swiped = e.currentTarget.dataset.swiped === '1';
                  delete e.currentTarget.dataset.startY;
                  delete e.currentTarget.dataset.swiped;
                  if (!swiped) handleDismissDrawers();
                }}
                onPointerCancel={(e) => {
                  delete e.currentTarget.dataset.startY;
                  delete e.currentTarget.dataset.swiped;
                }}
                aria-label="收合工具列"
                className="group flex h-5 w-full touch-none items-center justify-center rounded-t-[20px] pt-1 cursor-pointer"
              >
                <span className="h-[3px] w-9 rounded-full bg-[#D8DCE2]/[0.26] transition-all duration-150 group-hover:w-11 group-hover:bg-[#ECEFF4]/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.65)]" />
              </button>
            )}

            {/* Unified Workspace Switch (藝術 / 底片) + Right-Aligned Precision Params Trigger */}
            <div className={`mx-auto flex max-w-lg items-center justify-between px-4 pb-2 ${subDrawerOpen ? 'pt-2.5' : 'pt-1'}`}>
              <div
                role="tablist"
                aria-label="拍攝模式切換"
                className="darkroom-well relative inline-grid grid-cols-2 items-center rounded-[9px] p-[3px]"
              >
                {/* Sliding cool-silver anodized switch thumb */}
                <span
                  aria-hidden="true"
                  className={`darkroom-key-active pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] w-[calc(50%-3px)] rounded-[6px] transition-transform duration-220 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                    workspaceMode === 'film' ? 'translate-x-full' : 'translate-x-0'
                  }`}
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspaceMode === 'art'}
                  onClick={() => handleSwitchWorkspace('art')}
                  className={`relative z-10 flex h-[26px] min-w-[44px] items-center justify-center rounded-[6px] px-2.5 text-[11px] font-medium tracking-[0.06em] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                    workspaceMode === 'art'
                      ? 'text-[#08080A]'
                      : 'text-[#838A96] hover:text-[#D8DCE2]'
                  }`}
                >
                  藝術
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={workspaceMode === 'film'}
                  onClick={() => handleSwitchWorkspace('film')}
                  className={`relative z-10 flex h-[26px] min-w-[44px] items-center justify-center rounded-[6px] px-2.5 text-[11px] font-medium tracking-[0.06em] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                    workspaceMode === 'film'
                      ? 'text-[#08080A]'
                      : 'text-[#838A96] hover:text-[#D8DCE2]'
                  }`}
                >
                  底片
                </button>
              </div>

              <button
                type="button"
                onClick={handleToggleParamsDrawer}
                aria-label={workspaceMode === 'film' ? '底片參數' : `${activeModeLabel}參數`}
                aria-expanded={paramsOpen}
                className={`flex h-8 w-9 items-center justify-center rounded-[8px] transition-colors active:scale-95 cursor-pointer ${
                  paramsOpen ? 'text-[#FFFFFF]' : 'text-[#8F96A3] hover:text-[#ECEFF4]'
                }`}
              >
                {paramsOpen ? (
                  <ChevronDown className="h-4 w-4 transition-transform duration-200" strokeWidth={1.6} aria-hidden="true" />
                ) : (
                  <SlidersHorizontal className="h-4 w-4 transition-transform duration-200" strokeWidth={1.6} aria-hidden="true" />
                )}
              </button>
            </div>

            {/* Independent Recessed Lower Panel for Mode / Film Brand Rail */}
            <div className="mx-auto max-w-lg px-3 pb-2">
              <div className="darkroom-recessed-panel overflow-hidden rounded-[11px]">
                {workspaceMode === 'art' ? (
                  <div
                    role="tablist"
                    aria-label="藝術濾鏡模式"
                    className="no-scrollbar overflow-x-auto px-2 py-0.5"
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      {ENGINE_MODES.map((mode) => {
                        const active = filterSettings.mode === mode.id;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => handleSwitchMode(mode.id)}
                            className={`flex min-h-[30px] flex-1 min-w-[40px] shrink-0 items-center justify-center px-1 text-[11.5px] tracking-[0.04em] transition-colors whitespace-nowrap cursor-pointer ${
                              active
                                ? 'font-bold text-[#FFFFFF]'
                                : 'font-normal text-[#78808E] hover:text-[#D8DCE2]'
                            }`}
                          >
                            <span>{mode.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div
                    role="tablist"
                    aria-label="底片膠捲廠牌"
                    className="no-scrollbar darkroom-rail-fade relative overflow-x-auto overscroll-x-contain px-3 pt-2 pb-1.5"
                  >
                    <div className="mx-auto flex w-max min-w-full items-end justify-between gap-3">
                      {FILM_BRANDS.map((brand) => {
                        const isOpenBrand = filmDrawerOpen && activeFilmBrand === brand.id;
                        const isLoadedBrand = activeFilmStock.brand === brand.id;
                        const highlighted = isOpenBrand || (!filmDrawerOpen && isLoadedBrand);
                        return (
                          <button
                            key={brand.id}
                            type="button"
                            role="tab"
                            aria-selected={highlighted}
                            aria-expanded={isOpenBrand}
                            aria-label={`${brand.label} 膠捲（${filmBrandCounts[brand.id]} 卷）`}
                            onClick={() => handleSelectFilmBrand(brand.id)}
                            className={`group relative flex min-h-[64px] shrink-0 flex-col items-center justify-end pb-0.5 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-95 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ECEFF4] rounded-[4px] cursor-pointer ${
                              isOpenBrand
                                ? '-translate-y-[6px]'
                                : highlighted
                                  ? '-translate-y-[3px]'
                                  : 'translate-y-0'
                            }`}
                          >
                            <VerticalFilmCanister
                              brand={brand.id}
                              size="shelf"
                              count={filmBrandCounts[brand.id]}
                              active={highlighted}
                              open={isOpenBrand}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Top grab bar on shutter bar ONLY when the entire dock is collapsed */}
        {!dockExpanded && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.currentTarget.dataset.startY = String(e.clientY);
              e.currentTarget.dataset.swiped = '0';
              e.currentTarget.setPointerCapture?.(e.pointerId);
            }}
            onPointerMove={(e) => {
              const startY = Number(e.currentTarget.dataset.startY ?? NaN);
              if (!Number.isFinite(startY) || e.currentTarget.dataset.swiped === '1') return;
              if (e.clientY - startY < -18) {
                e.currentTarget.dataset.swiped = '1';
                setDockExpanded(true);
              }
            }}
            onPointerUp={(e) => {
              const swiped = e.currentTarget.dataset.swiped === '1';
              delete e.currentTarget.dataset.startY;
              delete e.currentTarget.dataset.swiped;
              if (!swiped) setDockExpanded(true);
            }}
            onPointerCancel={(e) => {
              delete e.currentTarget.dataset.startY;
              delete e.currentTarget.dataset.swiped;
            }}
            aria-label="展開濾鏡與底片抽屜"
            aria-expanded={false}
            className="group flex h-5 w-full touch-none items-center justify-center bg-[#0B0B0E] pt-1 cursor-pointer"
          >
            <span className="h-[3px] w-9 rounded-full bg-[#D8DCE2]/[0.24] transition-all duration-150 group-hover:w-11 group-hover:bg-[#ECEFF4]/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.65)]" />
          </button>
        )}

        {/* Primary Sculpted Shutter Row (ONLY persistent bottom bar when collapsed) */}
        <div
          onPointerDown={handleDockHandlePointerDown}
          onPointerMove={handleDockHandlePointerMove}
          onPointerUp={handleDockHandlePointerUp}
          onPointerCancel={() => {
            dockDragStartYRef.current = null;
            dockSwipedRef.current = false;
          }}
          className={`mx-auto grid max-w-lg grid-cols-[1fr_auto_1fr] items-center px-5 pb-1.5 ${
            dockExpanded ? 'pt-3' : 'pt-1'
          }`}
        >
          {/* Left: Latest capture thumbnail + architectural Swiss import well */}
          <div className="flex items-center gap-2.5 justify-self-start">
            {latestCapture && (
              <button
                type="button"
                onClick={() => setSelectedCapture(latestCapture)}
                aria-label="檢視已拍攝作品"
                className="darkroom-btn relative h-11 w-11 shrink-0 overflow-hidden rounded-[10px] p-[2px] transition-all active:scale-95 cursor-pointer"
              >
                <img
                  src={latestCapture.thumbUrl}
                  alt="最新作品"
                  className="h-full w-full rounded-[7px] object-cover"
                />
                {captures.length > 1 && (
                  <span className="absolute right-1 bottom-0.5 font-mono-tabular text-[9px] font-medium text-[#ECEFF4] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                    {captures.length}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="匯入照片或影片"
              className="darkroom-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] text-[#C8CFD9] transition-all hover:text-[#ECEFF4] active:scale-95 cursor-pointer"
            >
              <ImagePlus className="h-[18px] w-[18px]" strokeWidth={1.4} />
            </button>
          </div>

          {/* Center: Precision concentric cool-silver shutter / Hold 2s safelight video lock */}
          <div className="relative flex h-[76px] w-[76px] items-center justify-center justify-self-center">
            {isHolding && !isRecording && (
              <svg
                className="pointer-events-none absolute inset-0 -rotate-90"
                viewBox="0 0 76 76"
                aria-hidden="true"
              >
                <circle
                  cx="38"
                  cy="38"
                  r="33"
                  fill="none"
                  stroke="#D94B4B"
                  strokeWidth="1.8"
                  strokeLinecap="square"
                  strokeDasharray="207.345"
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
              className={`relative flex h-[68px] w-[68px] select-none touch-none items-center justify-center rounded-full border bg-[#08080A] p-[7px] transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.94] cursor-pointer ${
                isRecording
                  ? 'border-[#D94B4B]'
                  : 'border-[#D8DCE2]/55 hover:border-[#ECEFF4]/80'
              }`}
            >
              <span
                className={`h-full w-full transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isRecording
                    ? 'scale-[0.54] rounded-[6px] bg-[#D94B4B]'
                    : 'rounded-full bg-[#ECEFF4]'
                }`}
              />
            </button>
          </div>

          {/* Right: Symmetrical architectural camera switch well */}
          <button
            type="button"
            disabled={isRecording}
            onClick={handleFlipCamera}
            aria-label="切換前後鏡頭"
            className="darkroom-btn flex h-11 w-11 items-center justify-center justify-self-end rounded-[10px] text-[#C8CFD9] transition-all hover:text-[#ECEFF4] active:scale-95 cursor-pointer disabled:opacity-45"
          >
            <SwitchCamera className="h-[18px] w-[18px]" strokeWidth={1.4} aria-hidden="true" />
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
