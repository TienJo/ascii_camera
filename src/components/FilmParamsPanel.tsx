import React from 'react';
import {RotateCcw} from 'lucide-react';
import {FILM_FOCAL_LENGTHS, getFilmStockById} from '../data/filmStocks';
import {FilmSettings} from '../types/camera';
import {PrecisionSlider} from './PrecisionSlider';

interface FilmParamsPanelProps {
  filmSettings: FilmSettings;
  onUpdate: <K extends keyof FilmSettings>(key: K, value: FilmSettings[K]) => void;
  onReset: () => void;
  onClose?: () => void;
}

export const FilmParamsPanel: React.FC<FilmParamsPanelProps> = ({
  filmSettings,
  onUpdate,
  onReset,
  onClose,
}) => {
  const stock = getFilmStockById(filmSettings.stockId);
  const dragStartYRef = React.useRef<number | null>(null);
  const swipedRef = React.useRef(false);

  const handleGrabDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragStartYRef.current = e.clientY;
    swipedRef.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const handleGrabMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragStartYRef.current === null || swipedRef.current) return;
    if (e.clientY - dragStartYRef.current > 18) {
      swipedRef.current = true;
      onClose?.();
    }
  };

  const handleGrabUp = () => {
    const swiped = swipedRef.current;
    dragStartYRef.current = null;
    swipedRef.current = false;
    if (!swiped) {
      onClose?.();
    }
  };

  return (
    <div className="darkroom-drawer rounded-t-[20px]">
      {/* Interactive top grab bar */}
      <button
        type="button"
        onPointerDown={handleGrabDown}
        onPointerMove={handleGrabMove}
        onPointerUp={handleGrabUp}
        onPointerCancel={handleGrabUp}
        aria-label="收合底片參數"
        className="group flex h-6 w-full touch-none items-center justify-center rounded-t-[20px] cursor-pointer"
      >
        <span className="h-[3px] w-9 rounded-full bg-[#D8DCE2]/[0.26] transition-all duration-150 group-hover:w-11 group-hover:bg-[#ECEFF4]/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.65)]" />
      </button>

      <div className="max-h-[36dvh] overflow-y-auto px-4 pt-0.5 pb-4 lg:px-6">
        <div className="mx-auto max-w-4xl space-y-3.5">
        {/* Clean Swiss stock metadata row + tactile anodized reset */}
        <div className="flex items-center justify-between gap-3 border-b border-[#D8DCE2]/[0.07] pb-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[12.5px] font-medium tracking-[0.03em] text-[#ECEFF4]">
              {stock.name}
            </span>
            <span className="text-[#4B515C]" aria-hidden="true">·</span>
            <span className="truncate font-mono-tabular text-[10px] tracking-[0.02em] text-[#838A96]">
              {stock.cameraLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="darkroom-btn inline-flex min-h-[30px] shrink-0 items-center gap-1.5 rounded-[6px] px-2.5 text-[10.5px] tracking-[0.03em] text-[#C8CFD9] transition-colors duration-150 hover:text-[#ECEFF4] active:scale-95 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
            <span>重設</span>
          </button>
        </div>

        {/* Recessed Fixed Focal Length Optical Rail */}
        <div className="no-scrollbar darkroom-well flex items-center gap-1 overflow-x-auto rounded-[9px] p-1">
          {FILM_FOCAL_LENGTHS.map((opt) => {
            const active = filmSettings.focalLength === opt.mm;
            return (
              <button
                key={opt.mm}
                type="button"
                onClick={() => onUpdate('focalLength', opt.mm)}
                className={`relative flex min-h-[32px] shrink-0 items-baseline gap-1.5 rounded-[6px] px-3 py-1.5 text-[11px] transition-all duration-150 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'darkroom-key-active'
                    : 'text-[#8F96A3] hover:bg-[#1A1C23] hover:text-[#D8DCE2]'
                }`}
              >
                <span className="font-mono-tabular font-semibold tracking-tight">
                  {opt.label}
                </span>
                <span
                  className={`text-[9.5px] tracking-[0.02em] ${
                    active ? 'text-[#2E333B]' : 'text-[#5A606C]'
                  }`}
                >
                  {opt.cameraRef}
                </span>
              </button>
            );
          })}
        </div>

        {/* Calibrated Emulsion & Optical Linear Faders */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 pt-0.5 sm:grid-cols-3">
          <PrecisionSlider
            label="曝光"
            value={filmSettings.exposure}
            displayValue={`${filmSettings.exposure > 0 ? '+' : ''}${filmSettings.exposure.toFixed(1)} EV`}
            min={-1.5}
            max={1.5}
            step={0.1}
            defaultValue={0}
            zeroValue={0}
            onChange={(v) => onUpdate('exposure', v)}
          />
          <PrecisionSlider
            label="對比"
            value={filmSettings.contrast}
            displayValue={`${Math.round(filmSettings.contrast * 100)}%`}
            min={0.5}
            max={1.6}
            step={0.05}
            defaultValue={1}
            zeroValue={1}
            onChange={(v) => onUpdate('contrast', v)}
          />
          <PrecisionSlider
            label="顆粒"
            value={filmSettings.grain}
            displayValue={`${Math.round(filmSettings.grain * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            defaultValue={stock.grainAmount}
            onChange={(v) => onUpdate('grain', v)}
          />
          <PrecisionSlider
            label="暗角"
            value={filmSettings.vignette}
            displayValue={`${Math.round(filmSettings.vignette * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            defaultValue={stock.vignette}
            onChange={(v) => onUpdate('vignette', v)}
          />
          <PrecisionSlider
            label="光暈"
            value={filmSettings.halation}
            displayValue={`${Math.round(filmSettings.halation * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            defaultValue={stock.halation}
            onChange={(v) => onUpdate('halation', v)}
          />
          <PrecisionSlider
            label="色溫"
            value={filmSettings.temperature}
            displayValue={`${filmSettings.temperature > 0 ? '+' : ''}${Math.round(filmSettings.temperature * 50)}`}
            min={-1}
            max={1}
            step={0.04}
            defaultValue={0}
            zeroValue={0}
            onChange={(v) => onUpdate('temperature', v)}
          />
          </div>
        </div>
      </div>
    </div>
  );
};
