import React, {useRef, useState} from 'react';
import {
  ArrowLeftRight,
  Dices,
  Download,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {PrecisionSlider} from './PrecisionSlider';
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
  onClose?: () => void;
}

interface CompactSliderProps {
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  defaultValue?: number;
  zeroValue?: number;
  onChange: (value: number) => void;
}

const CompactSlider: React.FC<CompactSliderProps> = (props) => (
  <PrecisionSlider {...props} />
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
  onClose,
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
    <div className="darkroom-drawer rounded-t-[20px]">
      {/* Interactive top grab bar */}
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
            onClose?.();
          }
        }}
        onPointerUp={(e) => {
          const swiped = e.currentTarget.dataset.swiped === '1';
          delete e.currentTarget.dataset.startY;
          delete e.currentTarget.dataset.swiped;
          if (!swiped) onClose?.();
        }}
        onPointerCancel={(e) => {
          delete e.currentTarget.dataset.startY;
          delete e.currentTarget.dataset.swiped;
        }}
        aria-label="收合參數面板"
        className="group flex h-6 w-full touch-none items-center justify-center rounded-t-[20px] cursor-pointer"
      >
        <span className="h-[3px] w-9 rounded-full bg-[#D8DCE2]/[0.26] transition-all duration-150 group-hover:w-11 group-hover:bg-[#ECEFF4]/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.65)]" />
      </button>
      <div
        className="max-h-[36dvh] overflow-y-auto px-4 pt-0.5 pb-4 lg:max-h-[268px] lg:px-6"
        onPointerUp={() => {
          paintValueRef.current = null;
        }}
        onPointerLeave={() => {
          paintValueRef.current = null;
        }}
      >
        <div className="mx-auto max-w-4xl">
        {/* === PARAMS FOR CURRENT MODE ONLY === */}
        {section === 'params' &&
          (filterSettings.mode === 'char' ||
            filterSettings.mode === 'pixel') && (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
              {/* Core sliders + pixel grid editor if pixel mode */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-x-4 gap-y-2 lg:grid-cols-1 lg:gap-2">
                  <CompactSlider
                    label="單位大小"
                    value={filterSettings.asciiPixel.unitSize}
                    displayValue={`${Math.round(filterSettings.asciiPixel.unitSize)}px`}
                    min={4}
                    max={40}
                    step={1}
                    defaultValue={8}
                    onChange={(v) => onUpdateAsciiPixel('unitSize', v)}
                  />
                  <CompactSlider
                    label="對比度"
                    value={filterSettings.asciiPixel.contrast}
                    displayValue={`${filterSettings.asciiPixel.contrast > 0 ? '+' : ''}${Math.round(filterSettings.asciiPixel.contrast)}`}
                    min={-100}
                    max={100}
                    step={1}
                    defaultValue={0}
                    zeroValue={0}
                    onChange={(v) => onUpdateAsciiPixel('contrast', v)}
                  />
                  <CompactSlider
                    label="層級數量"
                    value={filterSettings.asciiPixel.levels}
                    displayValue={`${filterSettings.asciiPixel.levels} 層`}
                    min={2}
                    max={8}
                    step={1}
                    defaultValue={8}
                    onChange={(v) => {
                      onUpdateAsciiPixel('levels', v);
                      if (editingLayerIdx >= v) setEditingLayerIdx(v - 1);
                    }}
                  />
                </div>

                {filterSettings.mode === 'pixel' && activeLayer && (
                  <div className="flex items-center gap-3 border-t border-[#D8DCE2]/[0.07] pt-3">
                    <div
                      className="grid h-[96px] w-[96px] shrink-0 touch-none select-none grid-cols-5 gap-0.5 rounded-[3px] border border-[#D8DCE2]/[0.12] bg-[#08080A] p-1"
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
                      <div className="text-[11px] font-medium tracking-[0.03em] text-[#ECEFF4]">
                        第 {safeEditIdx + 1} 層 · 5×5
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSetLayerPattern(safeEditIdx, Array(25).fill(1))
                          }
                          className="darkroom-btn rounded-[6px] px-2.5 py-1 text-[10px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer"
                        >
                          全滿
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSetLayerPattern(safeEditIdx, Array(25).fill(0))
                          }
                          className="darkroom-btn rounded-[6px] px-2.5 py-1 text-[10px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer"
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
                          className="darkroom-btn rounded-[6px] px-2.5 py-1 text-[10px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer"
                        >
                          反轉
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Layer list + global random */}
              <div className="space-y-2.5 border-t border-[#D8DCE2]/[0.07] pt-3 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-normal tracking-[0.04em] text-[#9FA6B2]">
                    分層色票
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onRandomizeAllColors('text')}
                      className="inline-flex min-h-[28px] items-center gap-1 darkroom-btn rounded-[6px] px-2 text-[10px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
                    >
                      <Dices className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                      <span>隨機前景</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRandomizeAllColors('bg')}
                      className="inline-flex min-h-[28px] items-center gap-1 darkroom-btn rounded-[6px] px-2 text-[10px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
                    >
                      <Dices className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                      <span>隨機背景</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-x-3 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-4">
                  {visibleLayers.map((layer, idx) => {
                    const isEditing =
                      filterSettings.mode === 'pixel' && idx === safeEditIdx;
                    return (
                      <div
                        key={idx}
                        className={`flex items-center gap-1.5 border-b py-1.5 transition-colors ${
                          isEditing
                            ? 'border-[#D8DCE2]/70'
                            : 'border-[#D8DCE2]/[0.07]'
                        }`}
                      >
                        <span className="font-mono-tabular w-4 text-center text-[10px] text-[#6C7380]">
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
                            className="h-7 w-9 shrink-0 rounded-[3px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] text-center font-mono text-xs font-semibold text-[#ECEFF4] focus:border-[#D8DCE2]/50 focus:outline-none"
                          />
                        ) : (
                          <button
                            type="button"
                            onClick={() => setEditingLayerIdx(idx)}
                            className={`h-7 shrink-0 rounded-[3px] px-2 text-[10px] font-medium transition-colors cursor-pointer ${
                              isEditing
                                ? 'bg-[#D8DCE2] text-[#08080A]'
                                : 'border border-[#D8DCE2]/[0.10] bg-[#18191E] text-[#9FA6B2] hover:text-[#ECEFF4]'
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
                          className="flex h-7 w-5 shrink-0 items-center justify-center text-[#6C7380] transition-colors hover:text-[#ECEFF4] cursor-pointer"
                        >
                          <Dices className="h-3 w-3" strokeWidth={1.5} />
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
                          className="flex h-7 w-5 shrink-0 items-center justify-center text-[#6C7380] transition-colors hover:text-[#ECEFF4] cursor-pointer"
                        >
                          <Dices className="h-3 w-3" strokeWidth={1.5} />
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
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-4">
              <CompactSlider
                label="曝光"
                value={filterSettings.threshold.exposure}
                displayValue={filterSettings.threshold.exposure.toFixed(1)}
                min={0}
                max={3}
                step={0.1}
                defaultValue={1.0}
                onChange={(v) => onUpdateThreshold('exposure', v)}
              />
              <CompactSlider
                label="對比"
                value={filterSettings.threshold.contrast}
                displayValue={`${filterSettings.threshold.contrast > 0 ? '+' : ''}${Math.round(filterSettings.threshold.contrast)}`}
                min={-100}
                max={100}
                step={1}
                defaultValue={0}
                zeroValue={0}
                onChange={(v) => onUpdateThreshold('contrast', v)}
              />
              <CompactSlider
                label="噪點"
                value={filterSettings.threshold.noise}
                displayValue={`${Math.round(filterSettings.threshold.noise)}`}
                min={0}
                max={150}
                step={1}
                defaultValue={0}
                onChange={(v) => onUpdateThreshold('noise', v)}
              />
              <CompactSlider
                label="閾值"
                value={filterSettings.threshold.threshold}
                displayValue={`${Math.round(filterSettings.threshold.threshold)}`}
                min={0}
                max={255}
                step={1}
                defaultValue={128}
                onChange={(v) => onUpdateThreshold('threshold', v)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#D8DCE2]/[0.07] pt-3">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-[11px] text-[#9FA6B2]">
                  <span>亮部</span>
                  <input
                    type="color"
                    value={filterSettings.threshold.lightColor}
                    onChange={(e) =>
                      onUpdateThreshold('lightColor', e.target.value)
                    }
                    className="h-7 w-9 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-2 text-[11px] text-[#9FA6B2]">
                  <span>暗部</span>
                  <input
                    type="color"
                    value={filterSettings.threshold.darkColor}
                    onChange={(e) =>
                      onUpdateThreshold('darkColor', e.target.value)
                    }
                    className="h-7 w-9 studio-swatch"
                  />
                </label>
                <button
                  type="button"
                  onClick={onSwapThresholdColors}
                  className="inline-flex min-h-[30px] items-center gap-1 darkroom-btn rounded-[6px] px-2.5 text-[10.5px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer"
                >
                  <ArrowLeftRight className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>對調</span>
                </button>
              </div>
              <button
                type="button"
                onClick={onResetThreshold}
                className="inline-flex min-h-[30px] items-center gap-1.5 darkroom-btn rounded-[6px] px-2.5 text-[10.5px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                <span>重設</span>
              </button>
            </div>
          </div>
        )}

        {section === 'params' && filterSettings.mode === 'dither' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
              <label className="block space-y-1">
                <span className="text-[11px] tracking-[0.04em] text-[#9FA6B2]">
                  風格
                </span>
                <select
                  value={filterSettings.dither.filterType}
                  onChange={(e) =>
                    onUpdateDither(
                      'filterType',
                      e.target.value as DitherFilterType
                    )
                  }
                  className="min-h-[32px] w-full rounded-[4px] border border-[#D8DCE2]/[0.12] bg-[#18191E] px-2.5 text-[11px] text-[#ECEFF4] focus:border-[#D8DCE2]/45 focus:outline-none"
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
                defaultValue={2}
                onChange={(v) => onUpdateDither('pixelSize', v)}
              />
              <CompactSlider
                label="抖動強度"
                value={filterSettings.dither.ditherAmount}
                displayValue={filterSettings.dither.ditherAmount.toFixed(1)}
                min={0}
                max={2}
                step={0.1}
                defaultValue={1.0}
                onChange={(v) => onUpdateDither('ditherAmount', v)}
              />
              <CompactSlider
                label="影像對比"
                value={filterSettings.dither.contrast}
                displayValue={filterSettings.dither.contrast.toFixed(1)}
                min={0.5}
                max={3}
                step={0.1}
                defaultValue={1.2}
                onChange={(v) => onUpdateDither('contrast', v)}
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[#D8DCE2]/[0.07] pt-3">
              <span className="text-[11px] tracking-[0.04em] text-[#8F96A3]">
                序列匯出
              </span>
              <label className="flex items-center gap-1.5 text-[10.5px] text-[#6C7380]">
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
                  className="h-7 w-14 rounded-[3px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] px-1.5 font-mono-tabular text-[11px] text-[#ECEFF4] focus:border-[#D8DCE2]/45 focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[10.5px] text-[#6C7380]">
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
                  className="h-7 w-14 rounded-[3px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] px-1.5 font-mono-tabular text-[11px] text-[#ECEFF4] focus:border-[#D8DCE2]/45 focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[10.5px] text-[#6C7380]">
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
                  className="h-7 w-14 rounded-[3px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] px-1.5 font-mono-tabular text-[11px] text-[#ECEFF4] focus:border-[#D8DCE2]/45 focus:outline-none"
                />
              </label>
              <button
                type="button"
                disabled={isExportingSequence}
                onClick={onExportSequence}
                className="ml-auto inline-flex min-h-[30px] items-center gap-1.5 rounded-[4px] bg-[#D8DCE2] px-3 text-[10.5px] font-medium tracking-[0.03em] text-[#08080A] transition-opacity hover:opacity-90 disabled:opacity-45 whitespace-nowrap cursor-pointer"
              >
                <Download className="h-3 w-3" strokeWidth={1.6} aria-hidden="true" />
                <span>
                  {isExportingSequence
                    ? seqProgressText || '匯出中...'
                    : '批量匯出'}
                </span>
              </button>
            </div>
          </div>
        )}

        {section === 'params' && filterSettings.mode === 'jitter' && (
          <div className="space-y-3">
            {/* Style buttons + custom chars + fg/bg colors */}
            <div className="flex flex-wrap items-center gap-2 border-b border-[#D8DCE2]/[0.07] pb-2.5">
              <div className="darkroom-well flex items-center gap-0.5 rounded-[8px] p-0.5">
                {JITTER_STYLES.map((opt) => {
                  const active = filterSettings.jitter.style === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateJitter('style', opt.id)}
                      className={`min-h-[28px] rounded-[6px] px-2.5 text-[10.5px] transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'darkroom-key-active font-medium'
                          : 'text-[#8F96A3] hover:bg-[#1A1C23] hover:text-[#D8DCE2]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {filterSettings.jitter.style === 'ascii' && (
                <label className="flex min-w-[140px] flex-1 items-center gap-2 text-[10.5px] text-[#8F96A3]">
                  <span className="shrink-0">字符</span>
                  <input
                    type="text"
                    value={filterSettings.jitter.customChars}
                    onChange={(e) =>
                      onUpdateJitter('customChars', e.target.value)
                    }
                    placeholder=".:-=+*#%@"
                    className="h-7 flex-1 rounded-[3px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] px-2 font-mono text-[11px] text-[#ECEFF4] focus:border-[#D8DCE2]/45 focus:outline-none"
                  />
                </label>
              )}

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-[10.5px] text-[#8F96A3]">
                  <span>前景</span>
                  <input
                    type="color"
                    value={filterSettings.jitter.textColor}
                    onChange={(e) =>
                      onUpdateJitter('textColor', e.target.value)
                    }
                    className="h-7 w-7 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-1 text-[10.5px] text-[#8F96A3]">
                  <span>背景</span>
                  <input
                    type="color"
                    value={filterSettings.jitter.bgColor}
                    onChange={(e) =>
                      onUpdateJitter('bgColor', e.target.value)
                    }
                    className="h-7 w-7 studio-swatch"
                  />
                </label>
                <button
                  type="button"
                  onClick={onSwapJitterColors}
                  aria-label="對調前背景色"
                  className="flex h-7 w-7 items-center justify-center darkroom-btn rounded-[6px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer"
                >
                  <ArrowLeftRight className="h-3 w-3" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={onRandomizeJitterColors}
                  className="inline-flex h-7 items-center gap-1 darkroom-btn rounded-[6px] px-2.5 text-[10.5px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
                >
                  <Dices className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>隨機配色</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-5">
              <CompactSlider
                label="大小"
                value={filterSettings.jitter.size}
                displayValue={`${Math.round(filterSettings.jitter.size)}px`}
                min={3}
                max={26}
                step={1}
                defaultValue={5}
                onChange={(v) => onUpdateJitter('size', v)}
              />
              <CompactSlider
                label="密度"
                value={filterSettings.jitter.density}
                displayValue={filterSettings.jitter.density.toFixed(2)}
                min={0.15}
                max={1}
                step={0.01}
                defaultValue={0.92}
                onChange={(v) => onUpdateJitter('density', v)}
              />
              <CompactSlider
                label="縮放"
                value={filterSettings.jitter.unitScale}
                displayValue={`${Math.round(filterSettings.jitter.unitScale * 100)}%`}
                min={0.25}
                max={1.8}
                step={0.05}
                defaultValue={1.0}
                onChange={(v) => onUpdateJitter('unitScale', v)}
              />
              <CompactSlider
                label="噪波"
                value={filterSettings.jitter.positionJitter}
                displayValue={`${Math.round(filterSettings.jitter.positionJitter * 100)}%`}
                min={0}
                max={1}
                step={0.02}
                defaultValue={0.22}
                onChange={(v) => onUpdateJitter('positionJitter', v)}
              />
              <CompactSlider
                label="抖動"
                value={filterSettings.jitter.dithering}
                displayValue={`${Math.round(filterSettings.jitter.dithering * 100)}%`}
                min={0}
                max={1}
                step={0.02}
                defaultValue={0.14}
                onChange={(v) => onUpdateJitter('dithering', v)}
              />
            </div>
          </div>
        )}

        {/* === LAYERED STROKES PARAMS === */}
        {section === 'params' && filterSettings.mode === 'strokes' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="grid min-w-[220px] flex-1 grid-cols-2 gap-x-6 gap-y-2">
                <CompactSlider
                  label="分層數量"
                  value={filterSettings.strokes.layerCount}
                  displayValue={`${filterSettings.strokes.layerCount} 層`}
                  min={1}
                  max={10}
                  step={1}
                  defaultValue={3}
                  onChange={(v) => onResetStrokeLayers(Math.round(v))}
                />
                <CompactSlider
                  label="線條寬度"
                  value={filterSettings.strokes.lineWidth}
                  displayValue={`${Math.round(filterSettings.strokes.lineWidth)}px`}
                  min={1}
                  max={8}
                  step={1}
                  defaultValue={1}
                  onChange={(v) => onUpdateStrokes('lineWidth', Math.round(v))}
                />
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={onRandomizeStrokeColors}
                  className="inline-flex min-h-[30px] items-center gap-1.5 darkroom-btn rounded-[6px] px-2.5 text-[10.5px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
                >
                  <Dices className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>隨機配色</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onResetStrokeLayers(filterSettings.strokes.layerCount)
                  }
                  className="inline-flex min-h-[30px] items-center gap-1.5 darkroom-btn rounded-[6px] px-2.5 text-[10.5px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>重設</span>
                </button>
              </div>
            </div>

            <div className="divide-y divide-[#D8DCE2]/[0.07] border-t border-[#D8DCE2]/[0.07]">
              {filterSettings.strokes.layers
                .slice(0, filterSettings.strokes.layerCount)
                .map((layer, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-[54px_1fr_auto_auto] items-center gap-3 py-1.5"
                  >
                    <span className="font-mono-tabular text-[10.5px] text-[#9FA6B2]">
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
                      className="studio-slider studio-slider-bare"
                    />
                    <label className="flex items-center gap-1 text-[10px] text-[#7D8491]">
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
                    <label className="flex items-center gap-1 text-[10px] text-[#7D8491]">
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
            <div className="grid grid-cols-3 gap-x-5 gap-y-2">
              <CompactSlider
                label="色數"
                value={Math.min(10, filterSettings.pbn.colors)}
                displayValue={`${Math.min(10, filterSettings.pbn.colors)}`}
                min={2}
                max={10}
                step={1}
                defaultValue={8}
                onChange={(v) => onUpdatePbn('colors', Math.round(v))}
              />
              <CompactSlider
                label="邊框"
                value={filterSettings.pbn.strokeWidth}
                displayValue={`${Math.round(filterSettings.pbn.strokeWidth)}px`}
                min={0}
                max={5}
                step={1}
                defaultValue={1}
                onChange={(v) => onUpdatePbn('strokeWidth', Math.round(v))}
              />
              <CompactSlider
                label="字級"
                value={filterSettings.pbn.textScale}
                displayValue={`${filterSettings.pbn.textScale.toFixed(1)}×`}
                min={0.5}
                max={3.0}
                step={0.1}
                defaultValue={1.0}
                onChange={(v) => onUpdatePbn('textScale', v)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#D8DCE2]/[0.07] pt-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex items-center gap-1.5 text-[10.5px] text-[#9FA6B2]">
                  <span>線色</span>
                  <input
                    type="color"
                    value={filterSettings.pbn.strokeColor}
                    onChange={(e) => onUpdatePbn('strokeColor', e.target.value)}
                    className="h-6 w-7 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[10.5px] text-[#9FA6B2]">
                  <span>字色</span>
                  <input
                    type="color"
                    value={filterSettings.pbn.textColor}
                    onChange={(e) => onUpdatePbn('textColor', e.target.value)}
                    className="h-6 w-7 studio-swatch"
                  />
                </label>
                <label className="flex items-center gap-1.5 text-[10.5px] text-[#9FA6B2]">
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
                  className="min-h-[28px] rounded-[4px] border border-[#D8DCE2]/[0.12] bg-[#18191E] px-2 text-[11px] text-[#ECEFF4] focus:border-[#D8DCE2]/45 focus:outline-none"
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
                  className="inline-flex min-h-[28px] items-center gap-1 darkroom-btn rounded-[6px] px-2.5 text-[10.5px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer whitespace-nowrap"
                >
                  <Dices className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                  <span>隨機配色</span>
                </button>
                <button
                  type="button"
                  onClick={onResetPbnColors}
                  aria-label="重設原圖配色"
                  className="flex min-h-[28px] w-7 items-center justify-center darkroom-btn rounded-[6px] text-[#C8CFD9] transition-colors hover:border-[#D8DCE2]/25 hover:text-[#ECEFF4] cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdatePbn('fillAll', !filterSettings.pbn.fillAll)
                  }
                  className={`min-h-[28px] rounded-[4px] px-2.5 text-[10.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    filterSettings.pbn.fillAll
                      ? 'bg-[#D8DCE2] text-[#08080A]'
                      : 'border border-[#D8DCE2]/[0.10] bg-[#18191E] text-[#C8CFD9]'
                  }`}
                >
                  {filterSettings.pbn.fillAll ? '已填色' : '填滿色塊'}
                </button>
              </div>
            </div>

            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-[#D8DCE2]/[0.07] pt-2.5">
              {Array.from({length: Math.min(10, filterSettings.pbn.colors)}, (_, i) => {
                const ov = filterSettings.pbn.layerOverrides[i];
                const isFilled =
                  ov?.fill !== undefined ? ov.fill : filterSettings.pbn.fillAll;
                return (
                  <div
                    key={i}
                    className="flex shrink-0 items-center gap-1 border-b border-[#D8DCE2]/[0.10] pb-1"
                  >
                    <input
                      type="checkbox"
                      checked={isFilled}
                      onChange={(e) =>
                        onUpdatePbnLayerOverride(i, {fill: e.target.checked})
                      }
                      aria-label={`區間 ${i + 1} 填色`}
                      className="h-3.5 w-3.5 accent-[#D8DCE2] cursor-pointer"
                    />
                    <input
                      type="text"
                      maxLength={3}
                      value={ov?.label !== undefined ? ov.label : String(i + 1)}
                      onChange={(e) =>
                        onUpdatePbnLayerOverride(i, {label: e.target.value})
                      }
                      aria-label={`區間 ${i + 1} 標籤`}
                      className="h-6 w-8 rounded-[2px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] text-center font-mono text-[10.5px] text-[#ECEFF4] focus:border-[#D8DCE2]/45 focus:outline-none"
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
                    className={`flex min-h-[52px] min-w-[126px] shrink-0 flex-col justify-between rounded-[8px] px-3 py-2 text-left transition-all cursor-pointer ${
                      active
                        ? 'border border-[#ECEFF4]/50 bg-[#1B1D24] shadow-[inset_0_1px_0_rgba(236,239,244,0.14),0_2px_8px_rgba(0,0,0,0.45)]'
                        : 'darkroom-well hover:border-[#D8DCE2]/22'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="truncate text-[11.5px] font-medium text-[#ECEFF4]">
                        {preset.name}
                      </span>
                      <span
                        className="h-2 w-2 shrink-0 rounded-[1px]"
                        style={{backgroundColor: preset.accent}}
                      />
                    </div>
                    <span className="text-[10px] text-[#7D8491]">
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
                    className={`flex min-h-[50px] shrink-0 items-center gap-1 rounded-[4px] border px-2.5 py-2 ${
                      active
                        ? 'border-[#D8DCE2]/55 bg-[#18191E]'
                        : 'border-[#D8DCE2]/[0.08] bg-[#0C0C0F]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPreset(preset)}
                      className="min-w-[80px] text-left cursor-pointer"
                    >
                      <div className="truncate text-[11.5px] font-medium text-[#ECEFF4]">
                        {preset.name}
                      </div>
                      <div className="text-[10px] text-[#7D8491]">
                        {preset.subtitle}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePreset(preset.id)}
                      aria-label={`刪除 ${preset.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-[3px] text-[#6C7380] transition-colors hover:text-[#D94B4B] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSaveSubmit}
              className="flex items-center gap-2 border-t border-[#D8DCE2]/[0.07] pt-2.5"
            >
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                placeholder="將目前參數存為自訂配方..."
                maxLength={28}
                className="min-h-[36px] flex-1 rounded-[4px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] px-3 text-[11.5px] text-[#ECEFF4] placeholder-[#5D636E] focus:border-[#D8DCE2]/45 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!newPresetName.trim()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] bg-[#D8DCE2] px-3.5 text-[11px] font-medium text-[#08080A] transition-opacity hover:opacity-90 disabled:opacity-35 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                <span>儲存配方</span>
              </button>
            </form>
          </div>
        )}

        {/* === FRAME & RATIO SECTION === */}
        {section === 'frame' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="darkroom-well flex items-center gap-0.5 rounded-[8px] p-0.5">
                {ASPECT_RATIO_OPTIONS.map((opt) => {
                  const active = frameSettings.aspectRatio === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateFrame('aspectRatio', opt.id as AspectRatioMode)
                      }
                      className={`min-h-[30px] rounded-[6px] px-2.5 text-[11px] transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'darkroom-key-active font-medium'
                          : 'text-[#8F96A3] hover:bg-[#1A1C23] hover:text-[#D8DCE2]'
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
                className={`inline-flex min-h-[32px] items-center gap-2 rounded-[4px] px-3 text-[11px] font-medium tracking-[0.03em] transition-colors cursor-pointer ${
                  frameSettings.enabled
                    ? 'bg-[#D8DCE2] text-[#08080A]'
                    : 'border border-[#D8DCE2]/[0.10] bg-[#18191E] text-[#C8CFD9]'
                }`}
              >
                <span>{frameSettings.enabled ? '海報框已開啟' : '開啟海報框'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-[#D8DCE2]/[0.07] pt-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]">
              <input
                type="text"
                value={frameSettings.title}
                onChange={(e) => onUpdateFrame('title', e.target.value)}
                maxLength={24}
                placeholder="底部主標題"
                className="min-h-[34px] rounded-[4px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] px-3 text-[11.5px] text-[#ECEFF4] placeholder-[#5D636E] focus:border-[#D8DCE2]/45 focus:outline-none"
              />
              <input
                type="text"
                value={frameSettings.subtitle}
                onChange={(e) => onUpdateFrame('subtitle', e.target.value)}
                maxLength={28}
                placeholder="頂部副標"
                className="min-h-[34px] rounded-[4px] border border-[#D8DCE2]/[0.12] bg-[#0C0C0F] px-3 text-[11.5px] text-[#ECEFF4] placeholder-[#5D636E] focus:border-[#D8DCE2]/45 focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-1">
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
                      className={`min-h-[32px] rounded-[4px] px-2.5 text-[10.5px] transition-colors cursor-pointer ${
                        on
                          ? 'bg-[#D8DCE2] font-medium text-[#08080A]'
                          : 'border border-[#D8DCE2]/[0.10] bg-[#18191E] text-[#8F96A3] hover:text-[#D8DCE2]'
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
    </div>
  );
};
