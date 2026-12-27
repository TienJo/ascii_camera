import React, {useRef, useState} from 'react';
import {
  ArrowLeftRight,
  Dices,
  Download,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  BUILTIN_PRESETS,
  DITHER_STYLE_OPTIONS,
} from '../data/presets';
import {
  AspectRatioMode,
  AsciiPixelSettings,
  DitherFilterType,
  DitherSettings,
  FilterPreset,
  FilterSettings,
  FrameSettings,
  JitterSettings,
  JitterStyle,
  LayerConfig,
  LayeredStrokesSettings,
  PbnFontFamily,
  PbnLayerOverride,
  PbnSettings,
  StrokeLayerConfig,
  ThresholdSettings,
} from '../types/camera';

export type DockTraySection = 'params' | 'presets' | 'frame' | null;

interface BottomDockPanelProps {
  section: Exclude<DockTraySection, null>;
  activePresetId: string | null;
  filterSettings: FilterSettings;
  frameSettings: FrameSettings;
  customPresets: FilterPreset[];
  isExportingSequence: boolean;
  seqProgressText: string | null;
  onUpdateAsciiPixel: <K extends keyof AsciiPixelSettings>(
    key: K,
    value: AsciiPixelSettings[K]
  ) => void;
  onUpdateLayer: (index: number, patch: Partial<LayerConfig>) => void;
  onTogglePixel: (layerIndex: number, pixelIndex: number, forceValue?: 0 | 1) => void;
  onSetLayerPattern: (layerIndex: number, pattern: number[]) => void;
  onRandomizeLayerColor: (index: number, target: 'text' | 'bg') => void;
  onRandomizeAllColors: (target: 'text' | 'bg') => void;
  onUpdateThreshold: <K extends keyof ThresholdSettings>(
    key: K,
    value: ThresholdSettings[K]
  ) => void;
  onResetThreshold: () => void;
  onSwapThresholdColors: () => void;
  onUpdateDither: <K extends keyof DitherSettings>(
    key: K,
    value: DitherSettings[K]
  ) => void;
  onExportSequence: () => void;
  onUpdateJitter: <K extends keyof JitterSettings>(
    key: K,
    value: JitterSettings[K]
  ) => void;
  onSwapJitterColors: () => void;
  onRandomizeJitterColors: () => void;
  onUpdateStrokes: <K extends keyof LayeredStrokesSettings>(
    key: K,
    value: LayeredStrokesSettings[K]
  ) => void;
  onUpdateStrokeLayer: (index: number, patch: Partial<StrokeLayerConfig>) => void;
  onResetStrokeLayers: (count: number) => void;
  onRandomizeStrokeColors: () => void;
  onUpdatePbn: <K extends keyof PbnSettings>(
    key: K,
    value: PbnSettings[K]
  ) => void;
  onUpdatePbnLayerOverride: (index: number, patch: Partial<PbnLayerOverride>) => void;
  onRandomizePbnColors: () => void;
  onResetPbnColors: () => void;
  onSelectPreset: (preset: FilterPreset) => void;
  onUpdateFrame: <K extends keyof FrameSettings>(
    key: K,
    value: FrameSettings[K]
  ) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
}

interface CompactSliderProps {
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

const CompactSlider: React.FC<CompactSliderProps> = ({
  label,
  value,
  displayValue,
  min,
  max,
  step,
  onChange,
}) => (
  <label className="block min-w-0 space-y-0.5">
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="truncate text-[#C4C4CC]">{label}</span>
      <span className="font-mono-tabular shrink-0 text-[#8E8E98]">
        {displayValue}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="studio-slider"
    />
  </label>
);

const JITTER_STYLES: {id: JitterStyle; label: string}[] = [
  {id: 'ascii', label: 'ASCII 文字'},
  {id: 'square', label: '流體方塊'},
  {id: 'circle', label: '圓點矩陣'},
  {id: 'cross', label: '十字準星'},
];

const PBN_FONTS: {id: PbnFontFamily; label: string}[] = [
  {id: 'Helvetica, Arial, sans-serif', label: 'Helvetica / Arial'},
  {id: "'Courier New', monospace", label: 'Courier 等寬'},
  {id: 'Impact, sans-serif', label: 'Impact 粗體'},
  {id: 'cursive', label: '手寫體'},
];

export const BottomDockPanel: React.FC<BottomDockPanelProps> = ({
  section,
  activePresetId,
  filterSettings,
  frameSettings,
  customPresets,
  isExportingSequence,
  seqProgressText,
  onUpdateAsciiPixel,
  onUpdateLayer,
  onTogglePixel,
  onSetLayerPattern,
  onRandomizeLayerColor,
  onRandomizeAllColors,
  onUpdateThreshold,
  onResetThreshold,
  onSwapThresholdColors,
  onUpdateDither,
  onExportSequence,
  onUpdateJitter,
  onSwapJitterColors,
  onRandomizeJitterColors,
  onUpdateStrokes,
  onUpdateStrokeLayer,
  onResetStrokeLayers,
  onRandomizeStrokeColors,
  onUpdatePbn,
  onUpdatePbnLayerOverride,
  onRandomizePbnColors,
  onResetPbnColors,
  onSelectPreset,
  onUpdateFrame,
  onSavePreset,
  onDeletePreset,
}) => {
  const [editingLayerIdx, setEditingLayerIdx] = useState(0);
  const [newPresetName, setNewPresetName] = useState('');
  const paintValueRef = useRef<0 | 1 | null>(null);

  const safeEditIdx = Math.min(
    editingLayerIdx,
    Math.max(0, filterSettings.asciiPixel.levels - 1)
  );
  const activeLayer = filterSettings.asciiPixel.layers[safeEditIdx];
  const visibleLayers = filterSettings.asciiPixel.layers.slice(
    0,
    filterSettings.asciiPixel.levels
  );

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newPresetName.trim();
    if (!cleaned) return;
    onSavePreset(cleaned);
    setNewPresetName('');
  };

  return (
    <div
      className="max-h-[36dvh] overflow-y-auto border-t border-white/[0.08] bg-[#141418] px-4 pt-2 pb-3.5 lg:max-h-[270px] lg:px-6"
      onPointerUp={() => {
        paintValueRef.current = null;
      }}
      onPointerLeave={() => {
        paintValueRef.current = null;
      }}
    >
      <div className="mx-auto mb-2.5 h-[2px] w-8 rounded-full bg-white/15" aria-hidden="true" />
      <div className="mx-auto max-w-4xl">
        {/* === PARAMS FOR CURRENT MODE ONLY === */}
        {section === 'params' &&
          (filterSettings.mode === 'char' ||
            filterSettings.mode === 'pixel') && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
              {/* Core sliders + pixel grid editor if pixel mode */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-3 lg:grid-cols-1 lg:gap-1.5">
                  <CompactSlider
                    label="單位大小"
                    value={filterSettings.asciiPixel.unitSize}
                    displayValue={`${Math.round(filterSettings.asciiPixel.unitSize)}px`}
                    min={4}
                    max={40}
                    step={1}
                    onChange={(v) => onUpdateAsciiPixel('unitSize', v)}
                  />
                  <CompactSlider
                    label="對比度"
                    value={filterSettings.asciiPixel.contrast}
                    displayValue={`${Math.round(filterSettings.asciiPixel.contrast)}`}
                    min={-100}
                    max={100}
                    step={1}
                    onChange={(v) => onUpdateAsciiPixel('contrast', v)}
                  />
                  <CompactSlider
                    label="層級數量"
                    value={filterSettings.asciiPixel.levels}
                    displayValue={`${filterSettings.asciiPixel.levels}層`}
                    min={2}
                    max={8}
                    step={1}
                    onChange={(v) => {
                      onUpdateAsciiPixel('levels', v);
                      if (editingLayerIdx >= v) setEditingLayerIdx(v - 1);
                    }}
                  />
                </div>

                {filterSettings.mode === 'pixel' && activeLayer && (
                  <div className="flex items-center gap-3 rounded-md border border-transparent bg-white/[0.04] p-2.5">
                    <div
                      className="grid h-[96px] w-[96px] shrink-0 touch-none select-none grid-cols-5 gap-0.5 rounded-[3px] border border-white/[0.08] bg-black/40 p-1"
                      aria-label="5x5 像素編輯網格"
                    >
                      {activeLayer.pattern.map((cell, pIdx) => (
                        <button
                          key={pIdx}
                          type="button"
                          onPointerDown={(e) => {
                            e.preventDefault();
                            const nextVal: 0 | 1 = cell ? 0 : 1;
                            paintValueRef.current = nextVal;
                            onTogglePixel(safeEditIdx, pIdx, nextVal);
                          }}
                          onPointerEnter={() => {
                            if (paintValueRef.current !== null) {
                              onTogglePixel(
                                safeEditIdx,
                                pIdx,
                                paintValueRef.current
                              );
                            }
                          }}
                          className="rounded-[1px] cursor-pointer"
                          style={{
                            backgroundColor: cell
                              ? activeLayer.textColor
                              : activeLayer.bgColor,
                          }}
                        />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="text-[11px] font-medium tracking-wide text-[#EDEDEA]">
                        編輯第 {safeEditIdx + 1} 層 5×5
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onSetLayerPattern(safeEditIdx, Array(25).fill(1))
                          }
                          className="rounded-[5px] border border-transparent bg-white/[0.07] px-2 py-1 text-[10px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer"
                        >
                          全滿
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSetLayerPattern(safeEditIdx, Array(25).fill(0))
                          }
                          className="rounded-[5px] border border-transparent bg-white/[0.07] px-2 py-1 text-[10px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer"
                        >
                          清空
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSetLayerPattern(
                              safeEditIdx,
                              activeLayer.pattern.map((v) => (v ? 0 : 1))
                            )
                          }
                          className="rounded-[5px] border border-transparent bg-white/[0.07] px-2 py-1 text-[10px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer"
                        >
                          反轉
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Layer list + global random */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium tracking-wide text-[#D4D4CE]">
                    分層色票（前景色 / 背景色）
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRandomizeAllColors('text')}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-[5px] border border-transparent bg-white/[0.06] px-2 text-[10px] font-medium text-[#EDEDEA] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer whitespace-nowrap"
                    >
                      <Dices className="h-3 w-3" aria-hidden="true" />
                      <span>隨機前景</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRandomizeAllColors('bg')}
                      className="inline-flex min-h-[30px] items-center gap-1 rounded-[5px] border border-transparent bg-white/[0.06] px-2 text-[10px] font-medium text-[#EDEDEA] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer whitespace-nowrap"
                    >
                      <Dices className="h-3 w-3" aria-hidden="true" />
                      <span>隨機背景</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
                  {visibleLayers.map((layer, idx) => {
                    const isEditing =
                      filterSettings.mode === 'pixel' && idx === safeEditIdx;
                    return (
                      <div
                        key={idx}
                        className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 ${
                          isEditing
                            ? 'border-[#EDEDEA]/45 bg-white/[0.08]'
                            : 'border-transparent bg-white/[0.04]'
                        }`}
                      >
                        <span className="font-mono-tabular w-4 text-center text-[10px] text-[#868690]">
                          {idx + 1}
                        </span>
                        {filterSettings.mode === 'char' ? (
                          <input
                            type="text"
                            maxLength={1}
                            value={layer.char}
                            onChange={(e) =>
                              onUpdateLayer(idx, {char: e.target.value})
                            }
                            aria-label={`第 ${idx + 1} 層字元`}
                            className="h-7 w-9 shrink-0 rounded-[3px] border border-white/[0.08] bg-black/30 text-center font-mono text-xs font-bold text-[#EDEDEA] focus:border-white/40 focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingLayerIdx(idx)}
                            className={`h-7 shrink-0 rounded-[3px] border px-2 text-[10px] font-medium cursor-pointer ${
                              isEditing
                                ? 'border-[#EDEDEA] bg-[#EDEDEA] text-[#0D0D0F]'
                                : 'border-white/[0.08] bg-black/30 text-[#C4C4CC]'
                            }`}
                          >
                            {isEditing ? '編輯' : '選取'}
                          </button>
                        )}
                        <input
                          type="color"
                          value={layer.textColor}
                          onChange={(e) =>
                            onUpdateLayer(idx, {textColor: e.target.value})
                          }
                          aria-label={`第 ${idx + 1} 層前景色`}
                          className="h-7 w-6 shrink-0 studio-swatch"
                        />
                        <button
                          type="button"
                          onClick={() => onRandomizeLayerColor(idx, 'text')}
                          aria-label={`隨機第 ${idx + 1} 層前景`}
                          className="flex h-7 w-5 shrink-0 items-center justify-center rounded-[2px] text-[#868690] hover:text-[#EDEDEA] cursor-pointer"
                        >
                          <Dices className="h-3 w-3" />
                        </button>
                        <input
                          type="color"
                          value={layer.bgColor}
                          onChange={(e) =>
                            onUpdateLayer(idx, {bgColor: e.target.value})
                          }
                          aria-label={`第 ${idx + 1} 層背景色`}
                          className="h-7 w-6 shrink-0 studio-swatch"
                        />
                        <button
                          type="button"
                          onClick={() => onRandomizeLayerColor(idx, 'bg')}
                          aria-label={`隨機第 ${idx + 1} 層背景`}
                          className="flex h-7 w-5 shrink-0 items-center justify-center rounded-[2px] text-[#868690] hover:text-[#EDEDEA] cursor-pointer"
                        >
                          <Dices className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

        {section === 'params' && filterSettings.mode === 'threshold' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-x-5 gap-y-2 md:grid-cols-4">
              <CompactSlider
                label="曝光 Exposure"
                value={filterSettings.threshold.exposure}
                displayValue={filterSettings.threshold.exposure.toFixed(1)}
                min={0}
                max={3}
                step={0.1}
                onChange={(v) => onUpdateThreshold('exposure', v)}
              />
              <CompactSlider
                label="對比 Contrast"
                value={filterSettings.threshold.contrast}
                displayValue={`${Math.round(filterSettings.threshold.contrast)}`}
                min={-100}
                max={100}
                step={1}
                onChange={(v) => onUpdateThreshold('contrast', v)}
              />
              <CompactSlider
                label="噪點 Noise"
                value={filterSettings.threshold.noise}
                displayValue={`${Math.round(filterSettings.threshold.noise)}`}
                min={0}
                max={150}
                step={1}
                onChange={(v) => onUpdateThreshold('noise', v)}
              />
              <CompactSlider
                label="閾值切點 Cutoff"
                value={filterSettings.threshold.threshold}
                displayValue={`${Math.round(filterSettings.threshold.threshold)}`}
                min={0}
                max={255}
                step={1}
                onChange={(v) => onUpdateThreshold('threshold', v)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-3">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-xs text-[#C4C4CC]">
                  <span>亮部</span>
                  <input
                    type="color"
                    value={filterSettings.threshold.lightColor}
                    onChange={(e) =>
                      onUpdateThreshold('lightColor', e.target.value)
                    }
                    className="h-8 w-10 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs text-[#C4C4CC]">
                  <span>暗部</span>
                  <input
                    type="color"
                    value={filterSettings.threshold.darkColor}
                    onChange={(e) =>
                      onUpdateThreshold('darkColor', e.target.value)
                    }
                    className="h-8 w-10 studio-swatch"
                  />
                </label>
                <button
                  type="button"
                  onClick={onSwapThresholdColors}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-transparent bg-white/[0.06] px-2.5 text-[11px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>對調</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onResetThreshold}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-transparent bg-white/[0.06] px-3 text-[11px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>重設調整</span>
              </button>
            </div>
          </div>
        )}

        {section === 'params' && filterSettings.mode === 'dither' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block space-y-1">
                <span className="text-[11px] text-[#C4C4CC]">渲染風格</span>
                <select
                  value={filterSettings.dither.filterType}
                  onChange={(e) =>
                    onUpdateDither(
                      'filterType',
                      e.target.value as DitherFilterType
                    )
                  }
                  className="min-h-[36px] w-full rounded-md border border-transparent bg-white/[0.06] px-2.5 text-xs text-[#EDEDEA] focus:border-white/40 focus:outline-none"
                >
                  {DITHER_STYLE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
              <CompactSlider
                label="像素顆粒"
                value={filterSettings.dither.pixelSize}
                displayValue={`${Math.round(filterSettings.dither.pixelSize)}px`}
                min={1}
                max={10}
                step={1}
                onChange={(v) => onUpdateDither('pixelSize', v)}
              />
              <CompactSlider
                label="抖動強度"
                value={filterSettings.dither.ditherAmount}
                displayValue={filterSettings.dither.ditherAmount.toFixed(1)}
                min={0}
                max={2}
                step={0.1}
                onChange={(v) => onUpdateDither('ditherAmount', v)}
              />
              <CompactSlider
                label="影像對比"
                value={filterSettings.dither.contrast}
                displayValue={filterSettings.dither.contrast.toFixed(1)}
                min={0.5}
                max={3}
                step={0.1}
                onChange={(v) => onUpdateDither('contrast', v)}
              />
            </div>

            {/* Batch PNG sequence export from dither_2 */}
            <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3">
              <span className="text-[11px] font-medium text-[#A8A8B6]">
                序列匯出
              </span>
              <label className="flex items-center gap-1.5 text-[11px] text-[#8E8E98]">
                <span>起</span>
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={filterSettings.dither.seqStart}
                  onChange={(e) =>
                    onUpdateDither('seqStart', parseFloat(e.target.value) || 0)
                  }
                  className="h-8 w-14 rounded-[5px] border border-white/[0.08] bg-black/30 px-1.5 font-mono-tabular text-xs text-[#EDEDEA]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#8E8E98]">
                <span>終</span>
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={filterSettings.dither.seqEnd}
                  onChange={(e) =>
                    onUpdateDither('seqEnd', parseFloat(e.target.value) || 0)
                  }
                  className="h-8 w-14 rounded-[5px] border border-white/[0.08] bg-black/30 px-1.5 font-mono-tabular text-xs text-[#EDEDEA]"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[11px] text-[#8E8E98]">
                <span>幀數</span>
                <input
                  type="number"
                  min={2}
                  max={60}
                  value={filterSettings.dither.seqFrames}
                  onChange={(e) =>
                    onUpdateDither(
                      'seqFrames',
                      Math.max(2, parseInt(e.target.value, 10) || 12)
                    )
                  }
                  className="h-8 w-14 rounded-[5px] border border-white/[0.08] bg-black/30 px-1.5 font-mono-tabular text-xs text-[#EDEDEA]"
                />
              </label>
              <button
                type="button"
                disabled={isExportingSequence}
                onClick={onExportSequence}
                className="ml-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[11px] font-medium tracking-wide text-[#0A0A0C] hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {isExportingSequence
                    ? seqProgressText || '匯出中...'
                    : '批量匯出 PNG'}
                </span>
              </button>
            </div>
          </div>
        )}

        {section === 'params' && filterSettings.mode === 'jitter' && (
          <div className="space-y-3">
            {/* Style buttons + custom chars + fg/bg colors */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-md border border-transparent bg-white/[0.04] p-1">
                {JITTER_STYLES.map((opt) => {
                  const active = filterSettings.jitter.style === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateJitter('style', opt.id)}
                      className={`min-h-[30px] rounded-[3px] px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#EDEDEA] text-[#0D0D0F]'
                          : 'text-[#A0A0AC] hover:text-[#EDEDEA]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {filterSettings.jitter.style === 'ascii' && (
                <label className="flex flex-1 min-w-[160px] items-center gap-2 text-[11px] text-[#8E8E98]">
                  <span className="shrink-0">字符</span>
                  <input
                    type="text"
                    value={filterSettings.jitter.customChars}
                    onChange={(e) =>
                      onUpdateJitter('customChars', e.target.value)
                    }
                    placeholder=".:-=+*#%@"
                    className="h-8 flex-1 rounded-[5px] border border-white/[0.08] bg-black/30 px-2 font-mono text-xs text-[#EDEDEA] focus:border-white/40 focus:outline-none"
                  />
                </label>
              )}

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-[11px] text-[#8E8E98]">
                  <span>前景</span>
                  <input
                    type="color"
                    value={filterSettings.jitter.textColor}
                    onChange={(e) =>
                      onUpdateJitter('textColor', e.target.value)
                    }
                    className="h-8 w-8 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-1 text-[11px] text-[#8E8E98]">
                  <span>背景</span>
                  <input
                    type="color"
                    value={filterSettings.jitter.bgColor}
                    onChange={(e) =>
                      onUpdateJitter('bgColor', e.target.value)
                    }
                    className="h-8 w-8 studio-swatch"
                  />
                </label>
                <button
                  type="button"
                  onClick={onSwapJitterColors}
                  aria-label="對調前背景色"
                  className="flex h-8 w-8 items-center justify-center rounded-[5px] border border-transparent bg-white/[0.06] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onRandomizeJitterColors}
                  className="inline-flex h-8 items-center gap-1 rounded-[5px] border border-transparent bg-white/[0.06] px-2.5 text-[11px] font-medium text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer whitespace-nowrap"
                >
                  <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>隨機配色</span>
                </button>
              </div>
            </div>

            {/* Sliders */}
            <div className="grid grid-cols-2 gap-x-5 gap-y-2 md:grid-cols-5">
              <CompactSlider
                label="大小 Size"
                value={filterSettings.jitter.size}
                displayValue={`${Math.round(filterSettings.jitter.size)}px`}
                min={3}
                max={26}
                step={1}
                onChange={(v) => onUpdateJitter('size', v)}
              />
              <CompactSlider
                label="密度閾值"
                value={filterSettings.jitter.density}
                displayValue={filterSettings.jitter.density.toFixed(2)}
                min={0.15}
                max={1}
                step={0.01}
                onChange={(v) => onUpdateJitter('density', v)}
              />
              <CompactSlider
                label="單元縮放"
                value={filterSettings.jitter.unitScale}
                displayValue={`${Math.round(filterSettings.jitter.unitScale * 100)}%`}
                min={0.25}
                max={1.8}
                step={0.05}
                onChange={(v) => onUpdateJitter('unitScale', v)}
              />
              <CompactSlider
                label="位置噪波"
                value={filterSettings.jitter.positionJitter}
                displayValue={`${Math.round(filterSettings.jitter.positionJitter * 100)}%`}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => onUpdateJitter('positionJitter', v)}
              />
              <CompactSlider
                label="抖動 Dither"
                value={filterSettings.jitter.dithering}
                displayValue={`${Math.round(filterSettings.jitter.dithering * 100)}%`}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => onUpdateJitter('dithering', v)}
              />
            </div>
          </div>
        )}

        {/* === LAYERED STROKES PARAMS === */}
        {section === 'params' && filterSettings.mode === 'strokes' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="grid flex-1 grid-cols-2 gap-x-5 gap-y-2 min-w-[220px]">
                <CompactSlider
                  label="分層數量"
                  value={filterSettings.strokes.layerCount}
                  displayValue={`${filterSettings.strokes.layerCount} 層`}
                  min={1}
                  max={10}
                  step={1}
                  onChange={(v) => onResetStrokeLayers(Math.round(v))}
                />
                <CompactSlider
                  label="線條寬度"
                  value={filterSettings.strokes.lineWidth}
                  displayValue={`${Math.round(filterSettings.strokes.lineWidth)}px`}
                  min={1}
                  max={8}
                  step={1}
                  onChange={(v) => onUpdateStrokes('lineWidth', Math.round(v))}
                />
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onRandomizeStrokeColors}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-transparent bg-white/[0.06] px-2.5 text-[11px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer whitespace-nowrap"
                >
                  <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>隨機配色</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onResetStrokeLayers(filterSettings.strokes.layerCount)
                  }
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-transparent bg-white/[0.06] px-2.5 text-[11px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>重設</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t border-white/[0.07] pt-2.5">
              {filterSettings.strokes.layers
                .slice(0, filterSettings.strokes.layerCount)
                .map((layer, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[52px_1fr_auto_auto] items-center gap-2.5 rounded-md border border-transparent bg-white/[0.04] px-2.5 py-1.5"
                  >
                    <span className="font-mono-tabular text-[11px] text-[#C4C4CC]">
                      L{idx + 1} · {Math.round(layer.threshold)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={255}
                      step={1}
                      value={layer.threshold}
                      onChange={(e) =>
                        onUpdateStrokeLayer(idx, {
                          threshold: parseInt(e.target.value, 10),
                        })
                      }
                      aria-label={`圖層 ${idx + 1} 亮度閾值`}
                      className="studio-slider"
                    />
                    <label className="flex items-center gap-1 text-[10px] text-[#8E8E98]">
                      <span>填</span>
                      <input
                        type="color"
                        value={layer.fill}
                        onChange={(e) =>
                          onUpdateStrokeLayer(idx, {fill: e.target.value})
                        }
                        className="h-6 w-7 studio-swatch"
                      />
                    </label>
                    <label className="flex items-center gap-1 text-[10px] text-[#8E8E98]">
                      <span>線</span>
                      <input
                        type="color"
                        value={layer.stroke}
                        onChange={(e) =>
                          onUpdateStrokeLayer(idx, {stroke: e.target.value})
                        }
                        className="h-6 w-7 studio-swatch"
                      />
                    </label>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* === PAINT BY NUMBERS PARAMS === */}
        {section === 'params' && filterSettings.mode === 'pbn' && (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-x-4 gap-y-2">
              <CompactSlider
                label="色數 Colors"
                value={Math.min(10, filterSettings.pbn.colors)}
                displayValue={`${Math.min(10, filterSettings.pbn.colors)}`}
                min={2}
                max={10}
                step={1}
                onChange={(v) => onUpdatePbn('colors', Math.round(v))}
              />
              <CompactSlider
                label="邊框粗細"
                value={filterSettings.pbn.strokeWidth}
                displayValue={`${Math.round(filterSettings.pbn.strokeWidth)}`}
                min={0}
                max={5}
                step={1}
                onChange={(v) => onUpdatePbn('strokeWidth', Math.round(v))}
              />
              <CompactSlider
                label="文字大小"
                value={filterSettings.pbn.textScale}
                displayValue={`${filterSettings.pbn.textScale.toFixed(1)}×`}
                min={0.5}
                max={3.0}
                step={0.1}
                onChange={(v) => onUpdatePbn('textScale', v)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/[0.07] pt-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex items-center gap-1.5 text-[11px] text-[#C4C4CC]">
                  <span>線色</span>
                  <input
                    type="color"
                    value={filterSettings.pbn.strokeColor}
                    onChange={(e) => onUpdatePbn('strokeColor', e.target.value)}
                    className="h-6 w-7 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[#C4C4CC]">
                  <span>字色</span>
                  <input
                    type="color"
                    value={filterSettings.pbn.textColor}
                    onChange={(e) => onUpdatePbn('textColor', e.target.value)}
                    className="h-6 w-7 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[11px] text-[#C4C4CC]">
                  <span>底色</span>
                  <input
                    type="color"
                    value={filterSettings.pbn.bgColor}
                    onChange={(e) => onUpdatePbn('bgColor', e.target.value)}
                    className="h-6 w-7 studio-swatch"
                  />
                </label>
                <select
                  value={filterSettings.pbn.font}
                  onChange={(e) =>
                    onUpdatePbn('font', e.target.value as PbnFontFamily)
                  }
                  aria-label="標籤字體"
                  className="min-h-[30px] rounded-md border border-transparent bg-white/[0.06] px-2 text-xs text-[#EDEDEA] focus:border-white/40 focus:outline-none"
                >
                  {PBN_FONTS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onRandomizePbnColors}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-md border border-transparent bg-white/[0.06] px-2.5 text-[11px] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer whitespace-nowrap"
                >
                  <Dices className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>隨機配色</span>
                </button>
                <button
                  type="button"
                  onClick={onResetPbnColors}
                  aria-label="重設原圖配色"
                  className="flex min-h-[30px] w-8 items-center justify-center rounded-md border border-transparent bg-white/[0.06] text-[#D4D4CE] hover:bg-white/[0.12] hover:border-white/25 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePbn('fillAll', !filterSettings.pbn.fillAll)
                  }
                  className={`min-h-[30px] rounded-md border px-2.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    filterSettings.pbn.fillAll
                      ? 'border-[#EDEDEA] bg-[#EDEDEA] text-[#0D0D0F]'
                      : 'border-transparent bg-white/[0.06] text-[#D4D4CE]'
                  }`}
                >
                  {filterSettings.pbn.fillAll ? '已填色' : '填滿色塊'}
                </button>
              </div>
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-white/[0.07] pt-2">
              {Array.from({length: Math.min(10, filterSettings.pbn.colors)}, (_, i) => {
                const ov = filterSettings.pbn.layerOverrides[i];
                const isFilled =
                  ov?.fill !== undefined ? ov.fill : filterSettings.pbn.fillAll;
                return (
                  <div
                    key={i}
                    className="flex shrink-0 items-center gap-1 rounded-[5px] border border-transparent bg-white/[0.04] px-1.5 py-1"
                  >
                    <input
                      type="checkbox"
                      checked={isFilled}
                      onChange={(e) =>
                        onUpdatePbnLayerOverride(i, {fill: e.target.checked})
                      }
                      aria-label={`區間 ${i + 1} 填色`}
                      className="h-3.5 w-3.5 accent-white cursor-pointer"
                    />
                    <input
                      type="text"
                      maxLength={3}
                      value={ov?.label !== undefined ? ov.label : String(i + 1)}
                      onChange={(e) =>
                        onUpdatePbnLayerOverride(i, {label: e.target.value})
                      }
                      aria-label={`區間 ${i + 1} 標籤`}
                      className="h-6 w-8 rounded-[2px] border border-white/[0.08] bg-black/30 text-center font-mono text-[11px] text-[#EDEDEA] focus:border-white/40 focus:outline-none"
                    />
                    <input
                      type="color"
                      value={ov?.color ?? '#808080'}
                      onChange={(e) =>
                        onUpdatePbnLayerOverride(i, {
                          color: e.target.value,
                          fill: true,
                        })
                      }
                      aria-label={`區間 ${i + 1} 顏色`}
                      className="h-5 w-5 studio-swatch"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* === PRESETS SECTION === */}
        {section === 'presets' && (
          <div className="space-y-3">
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
              {BUILTIN_PRESETS.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectPreset(preset)}
                    className={`flex min-h-[52px] min-w-[126px] shrink-0 flex-col justify-between rounded-md border px-3 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#EDEDEA]/45 bg-white/[0.08]'
                        : 'border-transparent bg-white/[0.05] hover:bg-white/[0.1]'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[#EDEDEA]">
                        {preset.name}
                      </span>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[1px]"
                        style={{backgroundColor: preset.accent}}
                      />
                    </div>
                    <span className="text-[10px] text-[#868690]">
                      {preset.subtitle}
                    </span>
                  </button>
                );
              })}

              {customPresets.map((preset) => {
                const active = activePresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`flex min-h-[52px] shrink-0 items-center gap-1 rounded-md border px-2.5 py-2 ${
                      active
                        ? 'border-[#EDEDEA]/45 bg-white/[0.08]'
                        : 'border-transparent bg-white/[0.05]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPreset(preset)}
                      className="min-w-[80px] text-left cursor-pointer"
                    >
                      <div className="truncate text-xs font-semibold text-[#EDEDEA]">
                        {preset.name}
                      </div>
                      <div className="text-[10px] text-[#868690]">
                        {preset.subtitle}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePreset(preset.id)}
                      aria-label={`刪除 ${preset.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-[5px] text-[#868690] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSaveSubmit}
              className="flex items-center gap-2 border-t border-white/[0.07] pt-2.5"
            >
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="將目前參數存為自訂配方..."
                maxLength={28}
                className="min-h-[38px] flex-1 rounded-md border border-white/[0.08] bg-black/30 px-3 text-xs text-[#EDEDEA] placeholder-[#6E6E7C] focus:border-white/40 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newPresetName.trim()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-semibold text-[#0A0A0C] hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>儲存配方</span>
              </button>
            </form>
          </div>
        )}

        {/* === FRAME & RATIO SECTION === */}
        {section === 'frame' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {ASPECT_RATIO_OPTIONS.map((opt) => {
                  const active = frameSettings.aspectRatio === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateFrame('aspectRatio', opt.id as AspectRatioMode)
                      }
                      className={`min-h-[34px] rounded-md border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                        active
                          ? 'border-[#EDEDEA]/60 bg-white/[0.12] text-[#EDEDEA]'
                          : 'border-transparent bg-white/[0.05] text-[#C4C4CC] hover:bg-white/[0.1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={frameSettings.enabled}
                onClick={() => onUpdateFrame('enabled', !frameSettings.enabled)}
                className={`inline-flex min-h-[34px] items-center gap-2 rounded-md border px-3 text-[11px] font-medium tracking-wide cursor-pointer ${
                  frameSettings.enabled
                    ? 'border-[#EDEDEA] bg-[#EDEDEA] text-[#0D0D0F]'
                    : 'border-transparent bg-white/[0.06] text-[#D4D4CE]'
                }`}
              >
                <span>{frameSettings.enabled ? '海報框已開啟' : '開啟海報框'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-white/[0.07] pt-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]">
              <input
                type="text"
                value={frameSettings.title}
                onChange={(e) => onUpdateFrame('title', e.target.value)}
                maxLength={24}
                placeholder="底部主標題（例：OU / PROCESS）"
                className="min-h-[36px] rounded-md border border-white/[0.08] bg-black/30 px-3 text-xs text-[#EDEDEA] focus:border-white/40 focus:outline-none"
              />
              <input
                type="text"
                value={frameSettings.subtitle}
                onChange={(e) => onUpdateFrame('subtitle', e.target.value)}
                maxLength={28}
                placeholder="頂部副標（例：REALTIME CAPTURE）"
                className="min-h-[36px] rounded-md border border-white/[0.08] bg-black/30 px-3 text-xs text-[#EDEDEA] focus:border-white/40 focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {key: 'showCoordinates' as const, label: '座標'},
                  {key: 'showTimestamp' as const, label: '時間'},
                  {key: 'showSwatches' as const, label: '色票'},
                  {key: 'showCrosshairs' as const, label: '準星'},
                ].map((opt) => {
                  const on = frameSettings[opt.key];
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onUpdateFrame(opt.key, !on)}
                      className={`min-h-[34px] rounded-[5px] border px-2.5 text-[11px] font-medium cursor-pointer ${
                        on
                          ? 'border-[#EDEDEA]/60 bg-white/[0.12] text-[#EDEDEA]'
                          : 'border-transparent bg-white/[0.05] text-[#868690]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
