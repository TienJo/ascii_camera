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
  <label className="block min-w-0 space-y-0.5">
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <span className="truncate text-[#C8C8D2]">{label}</span>
      <span className="font-mono-tabular shrink-0 text-[#9898A4]">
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
    <div className="max-h-[34dvh] overflow-y-auto border-t border-[#22222A] bg-[#0F0F13] px-4 py-3 lg:px-6">
      <div className="mx-auto max-w-5xl space-y-3">
        {/* Stock identity + reset */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="truncate text-xs font-semibold text-white">
              {stock.name}
            </span>
            <span className="ml-2 font-mono-tabular text-[10px] text-[#8E8E9B]">
              {stock.cameraLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-sm border border-[#2E2E3A] bg-[#17171E] px-2.5 text-[11px] text-[#D4D4DC] hover:border-white cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>重設</span>
          </button>
        </div>

        {/* Fixed Focal Length Selector */}
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          {FILM_FOCAL_LENGTHS.map((opt) => {
            const active = filmSettings.focalLength === opt.mm;
            return (
              <button
                key={opt.mm}
                type="button"
                onClick={() => onUpdate('focalLength', opt.mm)}
                className={`flex min-h-[32px] shrink-0 items-center gap-1.5 rounded-sm border px-2.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-white bg-white text-[#0A0A0C]'
                    : 'border-[#2A2A34] bg-[#15151B] text-[#C8C8D2] hover:border-[#4A4A58]'
                }`}
              >
                <span className="font-mono-tabular font-semibold">{opt.label}</span>
                <span
                  className={`text-[10px] ${
                    active ? 'text-[#3A3A44]' : 'text-[#80808D]'
                  }`}
                >
                  {opt.cameraRef}
                </span>
              </button>
            );
          })}
        </div>

        {/* Optical & Emulsion sliders */}
        <div className="grid grid-cols-2 gap-x-5 gap-y-2 border-t border-[#22222A] pt-2.5 sm:grid-cols-3">
          <FilmSlider
            label="曝光 EV"
            value={filmSettings.exposure}
            displayValue={`${filmSettings.exposure >= 0 ? '+' : ''}${filmSettings.exposure.toFixed(1)}`}
            min={-1.5}
            max={1.5}
            step={0.1}
            onChange={(v) => onUpdate('exposure', v)}
          />
          <FilmSlider
            label="對比 Contrast"
            value={filmSettings.contrast}
            displayValue={`${Math.round(filmSettings.contrast * 100)}%`}
            min={0.5}
            max={1.6}
            step={0.05}
            onChange={(v) => onUpdate('contrast', v)}
          />
          <FilmSlider
            label="顆粒 Grain"
            value={filmSettings.grain}
            displayValue={`${Math.round(filmSettings.grain * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdate('grain', v)}
          />
          <FilmSlider
            label="暗角 Vignette"
            value={filmSettings.vignette}
            displayValue={`${Math.round(filmSettings.vignette * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdate('vignette', v)}
          />
          <FilmSlider
            label="光暈 Halation"
            value={filmSettings.halation}
            displayValue={`${Math.round(filmSettings.halation * 100)}%`}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdate('halation', v)}
          />
          <FilmSlider
            label="色溫 Temp"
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
