import React from 'react';
import {ASPECT_RATIO_OPTIONS} from '../data/presets';
import {AspectRatioMode} from '../types/camera';

interface AspectRatioDrawerProps {
  open: boolean;
  value: AspectRatioMode;
  onSelect: (ratio: AspectRatioMode) => void;
  onClose: () => void;
}

/**
 * Compact proportional wireframe frame dimensions inside a 20×13px optical box.
 */
export function getMiniFrameSize(ratio: number | null): {w: number; h: number} {
  if (ratio === null) {
    return {w: 13, h: 10};
  }
  const maxW = 20;
  const maxH = 13;
  if (ratio >= maxW / maxH) {
    return {w: maxW, h: Math.max(6, Math.round(maxW / ratio))};
  }
  return {w: Math.max(7, Math.round(maxH * ratio)), h: maxH};
}

export const AspectRatioDrawer: React.FC<AspectRatioDrawerProps> = ({
  open,
  value,
  onSelect,
  onClose,
}) => {
  return (
    <div
      role="radiogroup"
      aria-label="畫幅比例選項"
      aria-hidden={!open}
      onPointerDown={(e) => e.stopPropagation()}
      className={`no-scrollbar absolute top-[56px] right-3 z-30 flex max-h-[calc(100%-68px)] w-[44px] origin-top flex-col gap-3 overflow-y-auto overscroll-y-contain py-2 transition-all duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
        open
          ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
          : 'pointer-events-none -translate-y-1.5 scale-95 opacity-0'
      }`}
    >
      {ASPECT_RATIO_OPTIONS.map((opt) => {
        const active = opt.id === value;
        const dims = getMiniFrameSize(opt.ratio);
        return (
          <button
            key={opt.id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${opt.label} ${opt.subtitle}`}
            onClick={() => {
              onSelect(opt.id);
              onClose();
            }}
            className="group flex shrink-0 flex-col items-center justify-center gap-1 py-0.5 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] transition-all duration-120 active:scale-90 focus-visible:outline-none cursor-pointer"
          >
            <span
              className="flex h-[14px] w-[22px] items-center justify-center"
              aria-hidden="true"
            >
              <span
                className={`rounded-[1px] transition-colors ${
                  opt.ratio === null ? 'border-dashed' : 'border-solid'
                } ${
                  active
                    ? 'border-[2px] border-[#FFFFFF]'
                    : 'border border-[#ECEFF4]/60 group-hover:border-[#FFFFFF]/90'
                }`}
                style={{
                  width: `${dims.w}px`,
                  height: `${dims.h}px`,
                }}
              />
            </span>
            <span
              className={`font-mono-tabular text-[9.5px] leading-none tracking-tight whitespace-nowrap transition-colors ${
                active
                  ? 'font-bold text-[#FFFFFF]'
                  : 'font-normal text-[#ECEFF4]/60 group-hover:text-[#FFFFFF]'
              }`}
            >
              {opt.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};
