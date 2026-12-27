import React from 'react';
import {RotateCcw} from 'lucide-react';
import {FILM_FOCAL_LENGTHS, getFilmStockById} from '../data/filmStocks';
import {FilmSettings} from '../types/camera';

interface FilmParamsPanelProps {
  filmSettings: FilmSettings;
  onUpdate: <K extends keyof FilmSettings>(key: K, value: FilmSettings[K]) => void;
  onReset: () => void;
}

interface FilmSliderProps {
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}

const FilmSlider: React.FC<FilmSliderProps> = ({
  label,
  value,
  displayValue,
  min,
  max,
  step,
  onChange,
}) => (
  <label className="block min-w-0">
    <div className="flex items-baseline justify-between gap-2 text-[11px] leading-tight">
      <span className="truncate text-[#C4C4CC] tracking-wide">{label}</span>
      <span className="font-mono-tabular shrink-0 text-[10px] text-[#8E8E98]">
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

export const FilmParamsPanel: React.FC<FilmParamsPanelProps> = ({
  filmSettings,
  onUpdate,
  onReset,
}) => {
  const stock = getFilmStockById(filmSettings.stockId);

  return (
    <div className="max-h-[36dvh] overflow-y-auto border-t border-white/[0.08] bg-[#141418] px-4 pt-2 pb-3.5 lg:px-6">
      {/* Minimalist tactile handle */}
      <div className="mx-auto mb-2.5 h-[2px] w-8 rounded-full bg-white/15" aria-hidden="true" />

      <div className="mx-auto max-w-4xl space-y-3">
        {/* Quiet stock identity + reset */}
        <div className="flex items-baseline justify-between gap-3">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-[13px] font-medium tracking-wide text-[#EDEDEA]">
              {stock.name}
            </span>
            <span className="text-[#565660]" aria-hidden="true">·</span>
            <span className="truncate font-mono-tabular text-[10px] text-[#8E8E98]">
              {stock.cameraLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex min-h-[28px] shrink-0 items-center gap-1.5 rounded-[5px] bg-white/[0.06] px-2.5 text-[11px] text-[#D0D0D6] transition-colors hover:bg-white/[0.11] cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>重設</span>
          </button>
        </div>

        {/* Fixed Focal Length Optical Rail */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {FILM_FOCAL_LENGTHS.map((opt) => {
            const active = filmSettings.focalLength === opt.mm;
            return (
              <button
                key={opt.mm}
                type="button"
                onClick={() => onUpdate('focalLength', opt.mm)}
                className={`flex min-h-[34px] shrink-0 items-baseline gap-1.5 rounded-[5px] px-3 py-1.5 text-[11px] transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EDEDEA] text-[#0D0D0F]'
                    : 'bg-white/[0.05] text-[#B8B8C2] hover:bg-white/[0.1]'
                }`}
              >
                <span className="font-mono-tabular font-semibold">{opt.label}</span>
                <span
                  className={`text-[10px] ${
                    active ? 'text-[#3A3A44]' : 'text-[#72727E]'
                  }`}
                >
                  {opt.cameraRef}
                </span>
              </button>
            );
          })}
        </div>

        {/* Emulsion & Optical Linear Faders */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 border-t border-white/[0.07] pt-3 sm:grid-cols-3">
          <FilmSlider
            label="曝光"
            value={filmSettings.exposure}
            displayValue={`${filmSettings.exposure >= 0 ? '+' : ''}${filmSettings.exposure.toFixed(1)}`}
            min={-1.5}
            max={1.5}
            step={0.1}
            onChange={(v) => onUpdate('exposure', v)}
          />
          <FilmSlider
            label="對比"
            value={filmSettings.contrast}
            displayValue={`${Math.round(filmSettings.contrast * 100)}%`}
            min={0.5}
            max={1.6}
            step={0.05}
            onChange={(v) => onUpdate('contrast', v)}
          />
          <FilmSlider
            label="顆粒"
            value={filmSettings.grain}
            displayValue={`${Math.round(filmSettings.grain * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdate('grain', v)}
          />
          <FilmSlider
            label="暗角"
            value={filmSettings.vignette}
            displayValue={`${Math.round(filmSettings.vignette * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdate('vignette', v)}
          />
          <FilmSlider
            label="光暈"
            value={filmSettings.halation}
            displayValue={`${Math.round(filmSettings.halation * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdate('halation', v)}
          />
          <FilmSlider
            label="色溫"
            value={filmSettings.temperature}
            displayValue={`${filmSettings.temperature >= 0 ? '+' : ''}${Math.round(filmSettings.temperature * 50)}`}
            min={-1}
            max={1}
            step={0.04}
            onChange={(v) => onUpdate('temperature', v)}
          />
        </div>
      </div>
    </div>
  );
};
