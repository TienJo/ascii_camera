import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Camera,
  ChevronDown,
  FlipHorizontal,
  Frame,
  ImagePlus,
  Images,
  Layers,
  SlidersHorizontal,
  Square,
  Video,
} from 'lucide-react';
import {
  BottomDockPanel,
  DockTraySection,
} from './components/BottomDockPanel';
import {CameraCanvas, CameraCanvasHandle} from './components/CameraCanvas';
import {CaptureModal} from './components/CaptureModal';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {
  BUILTIN_PRESETS,
  cloneFilterSettings,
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
  CapturedItem,
  CaptureMode,
  DitherSettings,
  EngineMode,
  FilterPreset,
  FilterSettings,
  FrameSettings,
  JitterSettings,
  LayerConfig,
  MediaSourceMode,
  ThresholdSettings,
} from './types/camera';

function formatRecordingTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function App() {
  const cameraRef = useRef<CameraCanvasHandle | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceMode, setSourceMode] = useState<MediaSourceMode>('sample');
  const [sampleId, setSampleId] = useState<string>(SAMPLE_SCENES[0].id);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [uploadedKind, setUploadedKind] = useState<'image' | 'video' | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');

  const [filterSettings, setFilterSettings] = useState<FilterSettings>(() =>
    cloneFilterSettings(DEFAULT_FILTER_SETTINGS)
  );
  const [frameSettings, setFrameSettings] = useState<FrameSettings>(
    DEFAULT_FRAME_SETTINGS
  );
  const [activePresetId, setActivePresetId] = useState<string | null>(
    BUILTIN_PRESETS[0].id
  );

  // Camera-app style expandable bottom tray (NEVER overlaps the live viewfinder!)
  const [openTray, setOpenTray] = useState<DockTraySection>(null);

  const [captureMode, setCaptureMode] = useState<CaptureMode>('photo');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);
  const [showFlash, setShowFlash] = useState(false);
  const [isExportingSequence, setIsExportingSequence] = useState(false);
  const [seqProgressText, setSeqProgressText] = useState<string | null>(null);

  const [captures, setCaptures] = useState<CapturedItem[]>([]);
  const [selectedCapture, setSelectedCapture] = useState<CapturedItem | null>(null);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [liveFps, setLiveFps] = useState<number>(60);
  const [coordinatesText, setCoordinatesText] = useState<string>(
    SAMPLE_SCENES[0].location
  );

  const {customPresets, savePreset, deletePreset} = usePresetsStorage();

  const currentAccent = useMemo(
    () => getActiveAccentColor(filterSettings),
    [filterSettings]
  );

  const currentSample = useMemo(
    () => SAMPLE_SCENES.find((s) => s.id === sampleId) ?? SAMPLE_SCENES[0],
    [sampleId]
  );

  const activeModeLabel = useMemo(
    () =>
      ENGINE_MODES.find((m) => m.id === filterSettings.mode)?.label ?? '文字',
    [filterSettings.mode]
  );

  useEffect(() => {
    const safeAccent =
      currentAccent.toLowerCase() === '#000000' ||
      currentAccent.toLowerCase() === '#0a0a0c' ||
      currentAccent.toLowerCase() === '#0a1d5e'
        ? '#C5F82A'
        : currentAccent;
    document.documentElement.style.setProperty('--accent', safeAccent);
  }, [currentAccent]);

  useEffect(() => {
    if (sourceMode === 'sample') {
      setCoordinatesText(currentSample.location);
    } else if (sourceMode === 'upload') {
      setCoordinatesText('LOCAL IMPORT');
    } else if (
      sourceMode === 'camera' &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation
    ) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const latStr = `${Math.abs(lat).toFixed(4)}°${lat >= 0 ? 'N' : 'S'}`;
          const lngStr = `${Math.abs(lng).toFixed(4)}°${lng >= 0 ? 'E' : 'W'}`;
          setCoordinatesText(`${latStr} ${lngStr}`);
        },
        () => {
          setCoordinatesText('CAMERA FEED');
        },
        {timeout: 5000, maximumAge: 60000}
      );
    }
  }, [sourceMode, currentSample.location]);

  const showNotice = useCallback((message: string) => {
    setStatusNotice(message);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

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
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  // Toggle bottom tray section cleanly
  const toggleTray = useCallback((section: Exclude<DockTraySection, null>) => {
    setOpenTray((prev) => (prev === section ? null : section));
  }, []);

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
    showNotice('已重設曝光、對比與噪點');
  }, [showNotice]);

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
    setSeqProgressText('準備中...');
    try {
      const count = await cameraRef.current.exportDitherSequence(
        (cur, total) => setSeqProgressText(`${cur}/${total}`)
      );
      if (count > 0) {
        showNotice(`已匯出 ${count} 幀點陣序列 PNG`);
      } else {
        showNotice('畫面尚未就緒，無法匯出序列');
      }
    } finally {
      setIsExportingSequence(false);
      setSeqProgressText(null);
    }
  }, [isExportingSequence, showNotice]);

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
        showNotice(`已儲存配方「${created.name}」`);
      }
    },
    [
      filterSettings,
      frameSettings.enabled,
      frameSettings.aspectRatio,
      savePreset,
      showNotice,
    ]
  );

  const activePresetLabel = useMemo(() => {
    if (activePresetId) {
      const all = [...customPresets, ...BUILTIN_PRESETS];
      const match = all.find((p) => p.id === activePresetId);
      if (match) return match.name;
    }
    return activeModeLabel;
  }, [activePresetId, customPresets, activeModeLabel]);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      showNotice('請選擇圖片或影片檔案');
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    if (uploadedUrl) {
      URL.revokeObjectURL(uploadedUrl);
    }
    setUploadedUrl(objectUrl);
    setUploadedKind(isVideo ? 'video' : 'image');
    setSourceMode('upload');
    showNotice(isVideo ? '已載入相簿影片，可即時套用濾鏡與錄影' : '已載入相簿照片');
  };

  const handleCameraError = useCallback(
    (msg: string) => {
      setSourceMode('sample');
      showNotice(msg);
    },
    [showNotice]
  );

  const handleCameraReady = useCallback(() => {
    showNotice('已開啟即時鏡頭');
  }, [showNotice]);

  const handleCapturePhoto = useCallback(async () => {
    if (!cameraRef.current || isCapturing) return;
    setIsCapturing(true);
    setShowFlash(true);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25);
    }
    window.setTimeout(() => setShowFlash(false), 200);

    try {
      const result = await cameraRef.current.capturePhoto();
      if (!result) {
        showNotice('畫面尚未就緒，請稍候再試');
        return;
      }
      const url = URL.createObjectURL(result.blob);
      const item: CapturedItem = {
        id: String(Date.now()),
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
        createdAt: Date.now(),
      };
      setCaptures((prev) => [item, ...prev]);
      showNotice(`已拍攝高畫質成片（${result.width}×${result.height}）`);
    } finally {
      setIsCapturing(false);
    }
  }, [activePresetLabel, currentAccent, isCapturing, showNotice]);

  const handleToggleRecording = useCallback(async () => {
    if (!cameraRef.current) return;
    if (!isRecording) {
      const ok = cameraRef.current.startRecording();
      if (!ok) {
        showNotice('目前瀏覽器不支援畫布錄影匯出');
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([20, 40, 20]);
      }
      setIsRecording(true);
    } else {
      const result = await cameraRef.current.stopRecording();
      setIsRecording(false);
      if (!result) {
        showNotice('錄影匯出失敗，請再試一次');
        return;
      }
      const url = URL.createObjectURL(result.blob);
      const item: CapturedItem = {
        id: String(Date.now()),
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
        createdAt: Date.now(),
      };
      setCaptures((prev) => [item, ...prev]);
      setSelectedCapture(item);
      showNotice(`已完成 ${result.durationSec.toFixed(1)} 秒短片錄製`);
    }
  }, [activePresetLabel, currentAccent, isRecording, showNotice]);

  const handlePrimaryShutter = useCallback(() => {
    if (captureMode === 'photo') {
      void handleCapturePhoto();
    } else {
      void handleToggleRecording();
    }
  }, [captureMode, handleCapturePhoto, handleToggleRecording]);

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
      if (e.code === 'Space') {
        e.preventDefault();
        handlePrimaryShutter();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePrimaryShutter, selectedCapture]);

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

      {/* UNOBSTRUCTED LIVE VIEWFINDER (no top header bar; safe-area padded for Android/iOS status bar) */}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#060608] px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:px-4 sm:pb-3">
        {/* Compact Top Strip (sample switcher / REC badge / fps) */}
        <div className="flex min-h-[40px] shrink-0 items-center justify-between gap-2 pb-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            {sourceMode === 'sample' ? (
              <div className="flex items-center gap-1 rounded-md border border-[#26262E]/80 bg-black/65 p-1 backdrop-blur-sm">
                {SAMPLE_SCENES.map((scene) => {
                  const active = scene.id === sampleId;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => setSampleId(scene.id)}
                      className={`h-8 w-8 overflow-hidden rounded-[3px] border transition-all cursor-pointer ${
                        active
                          ? 'border-[var(--accent)] opacity-100'
                          : 'border-transparent opacity-55 hover:opacity-90'
                      }`}
                      title={scene.label}
                      aria-label={`切換範例：${scene.label}`}
                    >
                      <img
                        src={scene.src}
                        alt={scene.label}
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </button>
                  );
                })}
              </div>
            ) : sourceMode === 'upload' ? (
              <button
                type="button"
                onClick={() => setSourceMode('sample')}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[#26262E] bg-[#121216] px-2.5 text-[11px] font-medium text-[#C4C4D0] hover:border-[var(--accent)] hover:text-[#F4F4F5] cursor-pointer"
              >
                <Images className="h-3.5 w-3.5" aria-hidden="true" />
                <span>回範例</span>
              </button>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-center">
            {isRecording && (
              <div className="pointer-events-none flex items-center gap-2 rounded-sm bg-black/85 px-3 py-1 font-mono-tabular text-xs font-semibold text-white">
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                <span>REC {formatRecordingTimer(recordSeconds)}</span>
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <PWAInstallButton />
            <div className="pointer-events-none rounded-sm bg-black/55 px-2 py-1 font-mono-tabular text-[11px] text-[#C4C4D0]">
              {liveFps} fps
            </div>
          </div>
        </div>

        {/* Live Canvas Frame */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
          <CameraCanvas
            ref={cameraRef}
            sourceMode={sourceMode}
            sampleSrc={currentSample.src}
            uploadedUrl={uploadedUrl}
            uploadedKind={uploadedKind}
            facingMode={facingMode}
            filterSettings={filterSettings}
            frameSettings={frameSettings}
            coordinatesText={coordinatesText}
            onCameraError={handleCameraError}
            onCameraReady={handleCameraReady}
            onFpsUpdate={setLiveFps}
          />

          {showFlash && (
            <div className="animate-shutter-flash pointer-events-none absolute inset-0 bg-white" />
          )}

          {statusNotice && (
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-none absolute bottom-3 left-1/2 max-w-[90vw] -translate-x-1/2 truncate rounded-md border border-[#2E2E38] bg-[#121216]/95 px-3.5 py-2 text-xs text-[#F4F4F5] shadow-xl backdrop-blur-sm"
            >
              {statusNotice}
            </div>
          )}
        </div>
      </main>

      {/* === CAMERA BOTTOM DOCK (Everything lives below the live image) === */}
      <footer className="shrink-0 border-t border-[#1F1F28] bg-[#0B0B0E] pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        {/* 1. Contextual Parameter & Source Bar RIGHT ABOVE Selected Mode */}
        <div className="no-scrollbar overflow-x-auto px-2.5 py-2">
          <div className="mx-auto flex w-max min-w-full items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleTray('params')}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                openTray === 'params'
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[#0A0A0C]'
                  : 'border-[#30303C] bg-[#15151B] text-[#F4F4F5] hover:border-[var(--accent)]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{activeModeLabel}參數</span>
              {openTray === 'params' && (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => toggleTray('presets')}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                openTray === 'presets'
                  ? 'border-[var(--accent)] bg-[#1A1A22] text-[var(--accent)]'
                  : 'border-[#262630] bg-[#131318] text-[#C4C4D0] hover:text-[#F4F4F5]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>預設</span>
            </button>

            <button
              type="button"
              onClick={() => toggleTray('frame')}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                openTray === 'frame' || frameSettings.enabled
                  ? 'border-[var(--accent)] bg-[#1A1A22] text-[var(--accent)]'
                  : 'border-[#262630] bg-[#131318] text-[#C4C4D0] hover:text-[#F4F4F5]'
              }`}
            >
              <Frame className="h-3.5 w-3.5" aria-hidden="true" />
              <span>海報</span>
            </button>

            <span className="mx-0.5 h-5 w-px shrink-0 bg-[#262630]" aria-hidden="true" />

            <button
              type="button"
              onClick={() =>
                setSourceMode((prev) => (prev === 'camera' ? 'sample' : 'camera'))
              }
              aria-label={sourceMode === 'camera' ? '切換回範例圖片' : '開啟即時鏡頭'}
              className={`inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                sourceMode === 'camera'
                  ? 'border-[var(--accent)] bg-[#1A1A22] text-[var(--accent)]'
                  : 'border-[#262630] bg-[#131318] text-[#C4C4D0] hover:text-[#F4F4F5]'
              }`}
            >
              {sourceMode === 'camera' ? (
                <>
                  <Images className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>範例</span>
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>鏡頭</span>
                </>
              )}
            </button>

            {sourceMode === 'camera' && (
              <button
                type="button"
                onClick={() =>
                  setFacingMode((prev) =>
                    prev === 'environment' ? 'user' : 'environment'
                  )
                }
                aria-label="切換前後鏡頭"
                title="切換前後鏡頭"
                className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md border border-[#262630] bg-[#131318] text-[#E4E4EA] hover:border-[var(--accent)] cursor-pointer"
              >
                <FlipHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            {latestCapture && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="匯入照片或影片"
                title="匯入照片或影片"
                className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-md border border-[#262630] bg-[#131318] text-[#E4E4EA] hover:border-[var(--accent)] cursor-pointer"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* 2. Expandable INLINE Settings Panel (sits below viewfinder, ZERO overlap!) */}
        {openTray !== null && (
          <BottomDockPanel
            section={openTray}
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
            onSelectPreset={handleSelectPreset}
            onUpdateFrame={handleUpdateFrame}
            onSavePreset={handleSavePreset}
            onDeletePreset={deletePreset}
          />
        )}

        {/* 3. Camera Mode Selector Strip */}
        <div
          role="tablist"
          aria-label="濾鏡模式選擇"
          className="border-t border-[#1D1D25] px-2 pt-1.5"
        >
          <div className="no-scrollbar mx-auto flex max-w-lg items-center justify-around gap-1 overflow-x-auto">
            {ENGINE_MODES.map((mode) => {
              const active = filterSettings.mode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSwitchMode(mode.id)}
                  className={`relative flex min-h-[38px] min-w-[56px] shrink-0 items-center justify-center px-3 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'text-[var(--accent)]'
                      : 'text-[#8C8C99] hover:text-[#E4E4EA]'
                  }`}
                >
                  <span>{mode.label}</span>
                  {active && (
                    <span className="absolute right-3 bottom-0 left-3 h-[2px] rounded-full bg-[var(--accent)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Primary Shutter Bar */}
        <div className="mx-auto flex max-w-xl items-center justify-between px-5 pt-2 pb-1">
          {/* Left: Gallery preview thumbnail or import */}
          {latestCapture ? (
            <button
              type="button"
              onClick={() => setSelectedCapture(latestCapture)}
              aria-label="檢視已拍攝作品"
              className="relative h-12 w-12 overflow-hidden rounded-md border border-[#32323E] bg-[#16161B] transition-transform active:scale-95 cursor-pointer"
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
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="匯入照片或影片"
              className="flex h-12 w-12 items-center justify-center rounded-md border border-[#2A2A34] bg-[#141418] text-[#D4D4DC] hover:border-[var(--accent)] cursor-pointer"
            >
              <ImagePlus className="h-5 w-5" />
            </button>
          )}

          {/* Center: Big Tactile Shutter Button */}
          <button
            type="button"
            onClick={handlePrimaryShutter}
            disabled={isCapturing}
            aria-label={
              captureMode === 'photo'
                ? '拍攝照片'
                : isRecording
                  ? '停止錄影'
                  : '開始錄影'
            }
            className={`flex h-[66px] w-[66px] items-center justify-center rounded-full border-[3px] p-1.5 transition-transform active:scale-95 cursor-pointer ${
              captureMode === 'video' ? 'border-rose-500' : 'border-[#F4F4F5]'
            }`}
          >
            {captureMode === 'video' ? (
              isRecording ? (
                <Square className="h-6 w-6 fill-rose-500 text-rose-500" />
              ) : (
                <span className="h-full w-full rounded-full bg-rose-500" />
              )
            ) : (
              <span
                className="h-full w-full rounded-full transition-colors"
                style={{backgroundColor: currentAccent}}
              />
            )}
          </button>

          {/* Right: Photo / Video mode switch */}
          <button
            type="button"
            disabled={isRecording}
            onClick={() =>
              setCaptureMode((prev) => (prev === 'photo' ? 'video' : 'photo'))
            }
            aria-label="切換拍照或錄影模式"
            className={`flex h-12 min-w-[48px] flex-col items-center justify-center gap-0.5 rounded-md border px-2 text-[10px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
              captureMode === 'video'
                ? 'border-rose-500/70 bg-[#1D1216] text-rose-400'
                : 'border-[#2A2A34] bg-[#141418] text-[#D4D4DC] hover:border-[var(--accent)]'
            }`}
          >
            {captureMode === 'video' ? (
              <>
                <Video className="h-4 w-4" aria-hidden="true" />
                <span>{isRecording ? '錄影中' : '錄影'}</span>
              </>
            ) : (
              <>
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>拍照</span>
              </>
            )}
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
