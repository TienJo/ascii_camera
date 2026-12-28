import React from 'react';
import {FilmBrand} from '../types/camera';

interface VerticalCanisterProps {
  brand: FilmBrand;
  size?: 'shelf' | 'drawer';
  count?: number;
  active?: boolean;
  open?: boolean;
}

const CYLINDER_H_SHADE =
  'linear-gradient(90deg, rgba(0,0,0,0.46) 0%, rgba(255,255,255,0.18) 30%, rgba(255,255,255,0.03) 56%, rgba(0,0,0,0.54) 100%)';

const CAP_H_METAL =
  'linear-gradient(90deg, #0D0D10 0%, #383840 32%, #1E1E24 70%, #0A0A0C 100%)';

const SPECTRUM_BARS = [
  '#D94136',
  '#E4862D',
  '#E5BC2B',
  '#3E9B5B',
  '#3678B5',
];

function BrandVerticalLivery({
  brand,
  compact,
  count,
}: {
  brand: FilmBrand;
  compact: boolean;
  count?: number;
}) {
  if (brand === 'fujifilm') {
    return (
      <div className="relative flex h-full w-full items-stretch bg-[#E5E8E4]">
        <div className="flex w-[56%] items-center justify-center bg-[#0E7449]">
          <span
            className={`font-display font-bold text-[#F4F5F2] leading-none ${
              compact ? 'text-[9.5px] tracking-[0.1em]' : 'text-[11px] tracking-[0.14em]'
            }`}
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            {compact ? 'FUJI' : 'FUJIFILM'}
          </span>
        </div>
        <div className="w-[2.5px] shrink-0 bg-[#C8372D]" />
        <div className="flex flex-1 flex-col items-center justify-between py-1">
          <span
            className="font-mono-tabular text-[5.5px] font-bold tracking-[0.08em] text-[#0E6B43]"
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            {compact ? 'PRO' : 'SUPERIA'}
          </span>
          <span className="font-mono-tabular text-[6px] font-bold text-[#3A403C]">
            {compact && count !== undefined ? count : '400'}
          </span>
        </div>
      </div>
    );
  }

  if (brand === 'kodak') {
    return (
      <div className="relative flex h-full w-full items-stretch bg-[#E6B31E]">
        <div className="flex w-[28%] flex-col items-center justify-between bg-[#181716] py-1">
          <span className="h-3 w-[2px] rounded-full bg-[#C63128]" />
          <span className="font-mono-tabular text-[5.5px] font-semibold text-[#E6B31E]">
            35
          </span>
        </div>
        <div className="flex flex-1 flex-col items-center justify-between py-1">
          <span
            className={`font-display font-bold text-[#171614] leading-none ${
              compact ? 'text-[9.5px] tracking-[0.08em]' : 'text-[12px] tracking-[0.12em]'
            }`}
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            KODAK
          </span>
          <span className="font-mono-tabular text-[6px] font-bold text-[#9C221B]">
            {compact && count !== undefined ? count : '200'}
          </span>
        </div>
      </div>
    );
  }

  if (brand === 'ilford') {
    return (
      <div className="relative flex h-full w-full items-stretch bg-[#EFEFE9]">
        <div className="flex w-[54%] items-center justify-center bg-[#161618]">
          <span
            className={`font-display font-bold text-[#F3F3EF] leading-none ${
              compact ? 'text-[9.5px] tracking-[0.1em]' : 'text-[11px] tracking-[0.14em]'
            }`}
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            ILFORD
          </span>
        </div>
        <div className="w-[1.5px] shrink-0 bg-[#9EA3AA]" />
        <div className="flex flex-1 flex-col items-center justify-between py-1">
          <span
            className="font-mono-tabular text-[5.5px] font-bold tracking-[0.06em] text-[#1D1D20]"
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            HP5+
          </span>
          <span className="font-mono-tabular text-[6px] font-bold text-[#44454A]">
            {compact && count !== undefined ? count : '400'}
          </span>
        </div>
      </div>
    );
  }

  if (brand === 'cinestill') {
    return (
      <div className="relative flex h-full w-full items-stretch bg-[#182636]">
        <div className="flex w-[34%] flex-col items-center justify-center bg-[#BC2F26]">
          <span
            className="font-mono-tabular text-[7.5px] font-bold tracking-[0.05em] text-[#F6EFE9] leading-none"
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            800T
          </span>
        </div>
        <div className="w-[2px] shrink-0 bg-[#DF902A]" />
        <div className="flex flex-1 flex-col items-center justify-between py-1">
          <span
            className={`font-display font-bold text-[#F1EDE4] leading-none ${
              compact ? 'text-[9px] tracking-[0.08em]' : 'text-[10.5px] tracking-[0.12em]'
            }`}
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            {compact ? 'CINE' : 'CINESTILL'}
          </span>
          <span className="font-mono-tabular text-[5.5px] font-semibold text-[#DF902A]">
            {compact && count !== undefined ? count : '3200'}
          </span>
        </div>
      </div>
    );
  }

  if (brand === 'lomo') {
    return (
      <div className="relative flex h-full w-full items-stretch bg-[#17161B]">
        <div className="flex w-[26%] flex-col items-stretch">
          <span className="flex-1 bg-[#B83B6E]" />
          <span className="flex-1 bg-[#7F4A9C]" />
          <span className="flex-1 bg-[#357A96]" />
        </div>
        <div className="flex flex-1 flex-col items-center justify-between py-1">
          <span
            className={`font-display font-bold text-[#F0ECE4] leading-none ${
              compact ? 'text-[9.5px] tracking-[0.1em]' : 'text-[11px] tracking-[0.14em]'
            }`}
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            {compact ? 'LOMO' : 'LOMOGRAPH'}
          </span>
          <span className="font-mono-tabular text-[6px] font-bold text-[#CE89D4]">
            {compact && count !== undefined ? count : '400'}
          </span>
        </div>
      </div>
    );
  }

  if (brand === 'agfa') {
    return (
      <div className="relative flex h-full w-full items-stretch bg-[#C63228]">
        <div className="flex w-[58%] items-center justify-center">
          <span
            className={`font-display font-bold text-[#F7F3EE] leading-none ${
              compact ? 'text-[10px] tracking-[0.1em]' : 'text-[12px] tracking-[0.14em]'
            }`}
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            AGFA
          </span>
        </div>
        <div className="w-[1.5px] shrink-0 bg-[#171719]" />
        <div className="flex flex-1 flex-col items-center justify-between bg-[#DFDFDA] py-1">
          <span
            className="font-mono-tabular text-[5.5px] font-bold tracking-[0.06em] text-[#B82A20]"
            style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
          >
            VISTA
          </span>
          <span className="font-mono-tabular text-[6px] font-bold text-[#222226]">
            {compact && count !== undefined ? count : '200'}
          </span>
        </div>
      </div>
    );
  }

  // Polaroid classic ivory + 5-stripe spectrum bar
  return (
    <div className="relative flex h-full w-full items-stretch bg-[#EAE6DC]">
      <div className="flex w-[54%] items-center justify-center">
        <span
          className={`font-display font-bold text-[#1A1A1D] leading-none ${
            compact ? 'text-[9px] tracking-[0.08em]' : 'text-[10.5px] tracking-[0.12em]'
          }`}
          style={{writingMode: 'vertical-rl', transform: 'rotate(180deg)'}}
        >
          {compact ? 'SX-70' : 'INSTANT'}
        </span>
      </div>
      <div className="flex w-[8px] shrink-0 flex-col">
        {SPECTRUM_BARS.map((color) => (
          <span
            key={color}
            className="w-full flex-1"
            style={{backgroundColor: color}}
          />
        ))}
      </div>
      <div className="flex flex-1 flex-col items-center justify-end bg-[#1A1A1D] pb-1">
        <span className="font-mono-tabular text-[5.5px] font-semibold text-[#DCD8CE]">
          {compact && count !== undefined ? count : 'SX'}
        </span>
      </div>
    </div>
  );
}

/**
 * Upright realistic 35mm film canister used both on the standing bottom brand shelf
 * (size="shelf") and as the left anchor of the pull-out film drawer (size="drawer").
 */
export const VerticalFilmCanister: React.FC<VerticalCanisterProps> = ({
  brand,
  size = 'drawer',
  count,
  active = false,
  open = false,
}) => {
  const isShelf = size === 'shelf';
  const acetateBase =
    brand === 'kodak' || brand === 'agfa'
      ? '#2B2017'
      : brand === 'fujifilm'
        ? '#1A201B'
        : '#18181C';

  return (
    <div
      className={`relative z-10 flex shrink-0 items-end transition-opacity duration-150 ${
        isShelf
          ? open || active
            ? 'h-[58px] opacity-100'
            : 'h-[58px] opacity-80 group-hover:opacity-100'
          : 'w-[48px] flex-col items-center'
      }`}
    >
      <div
        className={`relative z-10 flex h-full flex-col items-center ${
          isShelf ? 'w-[41px]' : 'w-full'
        }`}
      >
        {/* Protruding top spool spindle nub */}
        <span
          className={`rounded-t-[2px] border-x border-t border-white/[0.12] ${
            isShelf ? 'h-[4px] w-[15px]' : 'h-[5px] w-[18px]'
          }`}
          style={{background: CAP_H_METAL}}
          aria-hidden="true"
        />

        {/* Upright metal canister body */}
        <div
          className={`relative flex w-full flex-1 flex-col overflow-hidden rounded-[3px] border transition-colors duration-150 ${
            isShelf
              ? open
                ? 'border-[#EDEDEA]'
                : active
                  ? 'border-[#EDEDEA]/70'
                  : 'border-black/75 group-hover:border-white/35'
              : 'border-black/75'
          }`}
        >
          {/* Top crimped cap */}
          <span
            className={`w-full shrink-0 border-b border-black/70 ${
              isShelf ? 'h-[5px]' : 'h-[7px]'
            }`}
            style={{background: CAP_H_METAL}}
            aria-hidden="true"
          />

          {/* Brand livery wrapper */}
          <div className="relative flex flex-1 overflow-hidden">
            <BrandVerticalLivery brand={brand} compact={isShelf} count={count} />

            {/* Cylindrical metallic wrap shading */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{background: CYLINDER_H_SHADE}}
              aria-hidden="true"
            />

            {/* Right velvet light-trap exit slit */}
            <div
              className="pointer-events-none absolute inset-y-0 right-0 w-[3.5px] bg-[#060608] shadow-[inset_1px_0_0_rgba(255,255,255,0.08)]"
              aria-hidden="true"
            />
          </div>

          {/* Bottom crimped cap */}
          <span
            className={`w-full shrink-0 border-t border-black/70 ${
              isShelf ? 'h-[5px]' : 'h-[6px]'
            }`}
            style={{background: CAP_H_METAL}}
            aria-hidden="true"
          />
        </div>
      </div>

      {/* Tiny warm acetate leader tongue peeking out of the right side on the shelf */}
      {isShelf && (
        <span
          className={`relative z-0 -ml-[2px] mb-[12px] h-[22px] w-[6px] shrink-0 rounded-r-[2px] border-y border-r border-white/[0.14] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            open
              ? 'translate-x-[2.5px] opacity-100'
              : active
                ? 'translate-x-[1px] opacity-90'
                : '-translate-x-[2px] opacity-35 group-hover:translate-x-[1px] group-hover:opacity-75'
          }`}
          style={{backgroundColor: acetateBase}}
          aria-hidden="true"
        />
      )}
    </div>
  );
};
