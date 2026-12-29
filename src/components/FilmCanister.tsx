import React from 'react';
import {FilmBrand} from '../types/camera';

interface VerticalCanisterProps {
  brand: FilmBrand;
  size?: 'shelf' | 'drawer';
  count?: number;
  active?: boolean;
  open?: boolean;
}

const CANISTER_IMAGES: Record<FilmBrand, string> = {
  fujifilm: '/assets/films/fujifilm.webp',
  kodak: '/assets/films/kodak.webp',
  ilford: '/assets/films/ilford.webp',
  cinestill: '/assets/films/cinestill.webp',
  lomo: '/assets/films/lomo.webp',
  agfa: '/assets/films/agfa.webp',
  harman: '/assets/films/harman.webp',
  foma: '/assets/films/foma.webp',
  rollei: '/assets/films/rollei.webp',
  konica: '/assets/films/konica.webp',
  ferrania: '/assets/films/ferrania.webp',
  orwo: '/assets/films/orwo.webp',
  alt: '/assets/films/alt.webp',
};

const CANISTER_LABELS: Record<FilmBrand, string> = {
  fujifilm: 'Fujifilm Superia 400 膠捲',
  kodak: 'Kodak Gold 200 膠捲',
  ilford: 'Ilford HP5 Plus 400 膠捲',
  cinestill: 'CineStill 800T 膠捲',
  lomo: 'Lomography 400 膠捲',
  agfa: 'Agfa Vista 200 膠捲',
  harman: 'Harman Phoenix 200 膠捲',
  foma: 'Fomapan 400 膠捲',
  rollei: 'Rollei Retro 80S 膠捲',
  konica: 'Konica Centuria 200 膠捲',
  ferrania: 'Ferrania P30 Alpha 膠捲',
  orwo: 'ORWO Wolfen NC500 膠捲',
  alt: 'Polaroid SX-70 膠捲',
};

/**
 * Photorealistic upright 35mm film canister photo used both on the standing bottom
 * brand shelf (size="shelf") and as the left anchor of the pull-out film drawer (size="drawer").
 */
export const VerticalFilmCanister: React.FC<VerticalCanisterProps> = ({
  brand,
  size = 'drawer',
  active = false,
  open = false,
}) => {
  const isShelf = size === 'shelf';
  const acetateBase =
    brand === 'kodak' || brand === 'agfa' || brand === 'harman'
      ? '#2E2116'
      : brand === 'fujifilm' || brand === 'orwo'
        ? '#1A231C'
        : brand === 'konica'
          ? '#161D2A'
          : brand === 'ferrania'
            ? '#24181A'
            : '#18181D';

  return (
    <div
      className={`relative z-10 flex shrink-0 select-none items-end ${
        isShelf ? 'h-[66px]' : 'h-[98px] w-[54px] -mr-[2px] justify-center self-center'
      }`}
    >
      <div
        className={`relative z-10 flex h-full items-end justify-center ${
          isShelf ? 'w-[38px]' : 'w-full'
        }`}
      >
        {/* Grounded contact shadow resting directly beneath standing shelf canisters */}
        {isShelf && (
          <span
            className={`pointer-events-none absolute -bottom-[2px] left-1/2 h-[4px] w-[34px] -translate-x-1/2 rounded-full bg-black/85 transition-opacity duration-150 ${
              open ? 'opacity-40' : 'opacity-90'
            }`}
            aria-hidden="true"
          />
        )}

        <img
          src={CANISTER_IMAGES[brand]}
          alt={CANISTER_LABELS[brand]}
          referrerPolicy="no-referrer"
          draggable={false}
          className={`pointer-events-none relative z-10 h-full w-auto max-w-none object-contain transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isShelf
              ? open
                ? 'opacity-100 brightness-[1.06] contrast-[1.04] drop-shadow-[0_6px_12px_rgba(0,0,0,0.65)]'
                : active
                  ? 'opacity-100 brightness-[1.02] drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]'
                  : 'opacity-80 brightness-[0.9] saturate-[0.92] group-hover:opacity-100 group-hover:brightness-[1.0]'
              : 'opacity-100 brightness-[1.02] drop-shadow-[3px_0_8px_rgba(0,0,0,0.65)]'
          }`}
        />
      </div>

      {/* Subtle real acetate film leader tongue peeking from the right velvet slit on the shelf */}
      {isShelf && (
        <span
          className={`relative z-0 -ml-[3px] mb-[13px] h-[25px] w-[6px] shrink-0 rounded-r-[1.5px] border-y border-r border-[#D8DCE2]/[0.18] transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            open
              ? 'translate-x-[3px] opacity-100'
              : active
                ? 'translate-x-[1.5px] opacity-90'
                : '-translate-x-[2px] opacity-30 group-hover:translate-x-[1.5px] group-hover:opacity-75'
          }`}
          style={{backgroundColor: acetateBase}}
          aria-hidden="true"
        />
      )}
    </div>
  );
};
