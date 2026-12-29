import React from 'react';

interface PrecisionSliderProps {
  label: string;
  value: number;
  displayValue: string;
  min: number;
  max: number;
  step: number;
  /** Optional neutral value for double-tap reset and active-state highlighting */
  defaultValue?: number;
  /** When set, draws a center tick and fills outward from this zero reference */
  zeroValue?: number;
  onChange: (value: number) => void;
}

function clampPct(v: number): number {
  return Math.max(0, Math.min(100, v));
}

/**
 * Swiss Darkroom calibrated linear fader:
 * - Thin frosted cool-silver track with live active fill bar
 * - Optional bipolar zero-reference fill & center tick mark
 * - Double-click/double-tap label or readout resets parameter to defaultValue
 */
export const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  displayValue,
  min,
  max,
  step,
  defaultValue,
  zeroValue,
  onChange,
}) => {
  const span = Math.max(0.0001, max - min);
  const valPct = clampPct(((value - min) / span) * 100);
  const hasZero = zeroValue !== undefined && zeroValue > min && zeroValue < max;
  const zeroPct = hasZero ? clampPct(((zeroValue - min) / span) * 100) : 0;

  const fillLeft = hasZero ? Math.min(zeroPct, valPct) : 0;
  const fillWidth = hasZero ? Math.abs(valPct - zeroPct) : valPct;

  const isNeutral =
    defaultValue !== undefined && Math.abs(value - defaultValue) < step * 0.45;

  const handleReset = () => {
    if (defaultValue !== undefined) {
      onChange(defaultValue);
    }
  };

  return (
    <div className="min-w-0 select-none">
      <div
        className={`flex items-baseline justify-between gap-2 text-[11px] leading-tight ${
          defaultValue !== undefined ? 'cursor-pointer' : ''
        }`}
        onDoubleClick={handleReset}
        title={defaultValue !== undefined ? '雙擊重設數值' : undefined}
      >
        <span className="truncate font-normal tracking-[0.04em] text-[#9FA6B2]">
          {label}
        </span>
        <span
          className={`font-mono-tabular shrink-0 text-[10.5px] tracking-tight transition-colors duration-150 ${
            defaultValue !== undefined && !isNeutral
              ? 'font-medium text-[#ECEFF4]'
              : 'text-[#6C7380]'
          }`}
        >
          {displayValue}
        </span>
      </div>

      <div className="relative flex h-[28px] items-center">
        {/* Base cool-silver hairline track */}
        <div
          className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-[#D8DCE2]/[0.14]"
          aria-hidden="true"
        />

        {/* Active calibrated fill bar */}
        <div
          className="pointer-events-none absolute top-1/2 h-[1.5px] -translate-y-1/2 bg-[#D8DCE2]/85"
          style={{
            left: `${fillLeft}%`,
            width: `${fillWidth}%`,
          }}
          aria-hidden="true"
        />

        {/* Subtle end-stop micro ticks */}
        <span
          className="pointer-events-none absolute left-0 top-1/2 h-[5px] w-px -translate-y-1/2 bg-[#D8DCE2]/25"
          aria-hidden="true"
        />
        <span
          className="pointer-events-none absolute right-0 top-1/2 h-[5px] w-px -translate-y-1/2 bg-[#D8DCE2]/25"
          aria-hidden="true"
        />

        {/* Center zero calibration mark for bipolar controls */}
        {hasZero && (
          <span
            className="pointer-events-none absolute top-1/2 h-[8px] w-px -translate-x-1/2 -translate-y-1/2 bg-[#D8DCE2]/45"
            style={{left: `${zeroPct}%`}}
            aria-hidden="true"
          />
        )}

        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          aria-label={label}
          className="studio-slider"
        />
      </div>
    </div>
  );
};
