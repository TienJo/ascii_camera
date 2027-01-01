import React, {useEffect, useMemo, useRef} from 'react';
import {ChevronDown} from 'lucide-react';
import {
  getFilmBrandMeta,
  getFilmStocksByBrand,
} from '../data/filmStocks';
import {FilmBrand, FilmStockConfig} from '../types/camera';
import {VerticalFilmCanister} from './FilmCanister';

interface FilmRollDrawerProps {
  open: boolean;
  brand: FilmBrand;
  activeStockId: string;
  onSelectStock: (stockId: string) => void;
  onClose: () => void;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function rgb(r: number, g: number, b: number): string {
  return `rgb(${clampByte(r * 255)}, ${clampByte(g * 255)}, ${clampByte(b * 255)})`;
}

/**
 * Generates an accurate 3-stop tonal emulsion preview directly from each film
 * stock's real shader parameters (shadows -> midtones -> highlights).
 */
function buildEmulsionGradient(stock: FilmStockConfig): string {
  if (stock.monochrome) {
    const ms = stock.monoShadow ?? [0.02, 0.02, 0.02];
    const mh = stock.monoHighlight ?? [0.95, 0.95, 0.95];
    const s = rgb(
      ms[0] + stock.blackPoint * 0.4,
      ms[1] + stock.blackPoint * 0.4,
      ms[2] + stock.blackPoint * 0.4
    );
    const m = rgb(
      (ms[0] + mh[0]) * 0.44,
      (ms[1] + mh[1]) * 0.44,
      (ms[2] + mh[2]) * 0.44
    );
    const h = rgb(mh[0] * 0.92, mh[1] * 0.92, mh[2] * 0.92);
    return `linear-gradient(135deg, ${s} 0%, ${m} 52%, ${h} 100%)`;
  }

  // Infrared false color distinct foliage-crimson & slate-sky swatch
  if ((stock.irShift ?? 0) > 0.3) {
    return 'linear-gradient(135deg, #1E243B 0%, #8C2F4C 52%, #E27A6E 100%)';
  }
  if (stock.id === 'lomochrome-purple') {
    return 'linear-gradient(135deg, #21162E 0%, #7C3C94 52%, #D492C8 100%)';
  }

  const bp = stock.blackPoint * 0.65;
  const wp = stock.whitePoint;
  const sh: [number, number, number] = [
    Math.max(0.05, 0.14 + bp + stock.shadowTint[0] * 1.15 - stock.blueShift * 0.04),
    Math.max(0.05, 0.16 + bp + stock.shadowTint[1] * 1.15 + stock.blueShift * 0.04),
    Math.max(0.05, 0.20 + bp + stock.shadowTint[2] * 1.15 + stock.blueShift * 0.06),
  ];
  const midBase = 0.46 + stock.exposure * 0.22;
  const mid: [number, number, number] = [
    midBase + stock.warmShift * 0.14 + stock.greenShift * 0.09 + (stock.highlightTint[0] + stock.shadowTint[0]) * 0.45,
    midBase + stock.warmShift * 0.03 - stock.greenShift * 0.06 + (stock.highlightTint[1] + stock.shadowTint[1]) * 0.45,
    midBase - stock.warmShift * 0.13 + stock.blueShift * 0.08 + (stock.highlightTint[2] + stock.shadowTint[2]) * 0.45,
  ];
  const hi: [number, number, number] = [
    wp * 0.88 + stock.highlightTint[0] * 1.2 + stock.warmShift * 0.05,
    wp * 0.86 + stock.highlightTint[1] * 1.2,
    wp * 0.82 + stock.highlightTint[2] * 1.2 - stock.warmShift * 0.06,
  ];

  // Apply saturation pull/push subtly so Eterna looks muted and Velvia looks vivid
  const mixSat = (c: [number, number, number]): [number, number, number] => {
    const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    const k = Math.min(1.35, Math.max(0.32, stock.saturation));
    return [l + (c[0] - l) * k, l + (c[1] - l) * k, l + (c[2] - l) * k];
  };

  return `linear-gradient(135deg, ${rgb(...mixSat(sh))} 0%, ${rgb(...mixSat(mid))} 52%, ${rgb(...mixSat(hi))} 100%)`;
}

const SPROCKET_COUNT = 3;

export const FilmRollDrawer: React.FC<FilmRollDrawerProps> = ({
  open,
  brand,
  activeStockId,
  onSelectStock,
  onClose,
}) => {
  const stripScrollRef = useRef<HTMLDivElement | null>(null);
  const activeFrameRef = useRef<HTMLButtonElement | null>(null);

  const brandMeta = useMemo(() => getFilmBrandMeta(brand), [brand]);
  const stocks = useMemo(() => getFilmStocksByBrand(brand), [brand]);
  const activeInRoll = useMemo(
    () => stocks.find((s) => s.id === activeStockId) ?? null,
    [stocks, activeStockId]
  );

  // Reset horizontal scroll position when opening a different brand's roll,
  // or gently center the active frame if it lives on this roll.
  useEffect(() => {
    if (!open) return;
    const scroller = stripScrollRef.current;
    if (!scroller) return;
    const frameEl = activeFrameRef.current;
    if (frameEl && activeInRoll) {
      const targetLeft = Math.max(
        0,
        frameEl.offsetLeft - (scroller.clientWidth - frameEl.offsetWidth) * 0.35
      );
      scroller.scrollTo({left: targetLeft, behavior: 'smooth'});
    } else {
      scroller.scrollTo({left: 0, behavior: 'auto'});
    }
  }, [open, brand, activeInRoll]);

  const stripBaseColor =
    brand === 'kodak' || brand === 'agfa' || brand === 'harman'
      ? '#1E1813'
      : brand === 'fujifilm' || brand === 'orwo'
        ? '#151C19'
        : brand === 'cinestill' || brand === 'konica'
          ? '#131922'
          : brand === 'lomo'
            ? '#1A161E'
            : brand === 'ferrania'
              ? '#1C1416'
              : brand === 'ilford' || brand === 'rollei' || brand === 'foma'
                ? '#161719'
                : '#19181C';

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-full overflow-hidden"
      aria-hidden={!open}
    >
      <div
        className={`darkroom-drawer transform rounded-t-[20px] transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
          open
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-full opacity-0'
        }`}
      >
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
              onClose();
            }
          }}
          onPointerUp={(e) => {
            const swiped = e.currentTarget.dataset.swiped === '1';
            delete e.currentTarget.dataset.startY;
            delete e.currentTarget.dataset.swiped;
            if (!swiped) onClose();
          }}
          onPointerCancel={(e) => {
            delete e.currentTarget.dataset.startY;
            delete e.currentTarget.dataset.swiped;
          }}
          aria-label="收合底片膠捲"
          className="group flex h-6 w-full touch-none items-center justify-center rounded-t-[20px] cursor-pointer"
        >
          <span className="h-[3px] w-9 rounded-full bg-[#D8DCE2]/[0.26] transition-all duration-150 group-hover:w-11 group-hover:bg-[#ECEFF4]/50 shadow-[inset_0_1px_1px_rgba(0,0,0,0.65)]" />
        </button>

        {/* Minimal Swiss header — brand accent hairline, stock metadata & tactile close target */}
        <div className="mx-auto flex max-w-lg items-center justify-between border-b border-[#D8DCE2]/[0.07] px-4 pt-1 pb-1.5">
          <div className="flex min-w-0 items-center gap-2 text-[11.5px] leading-none">
            <span
              className="h-3 w-[2px] shrink-0 rounded-full"
              style={{backgroundColor: brandMeta.stripeColor}}
              aria-hidden="true"
            />
            <span className="truncate font-medium tracking-[0.03em] text-[#ECEFF4]">
              {activeInRoll ? activeInRoll.name : brandMeta.label}
            </span>
            <span className="text-[#4E5460]" aria-hidden="true">·</span>
            <span className="shrink-0 font-mono-tabular text-[10px] tracking-[0.04em] text-[#8F96A3]">
              {activeInRoll
                ? `${activeInRoll.focalLength}mm`
                : `${stocks.length} 卷`}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="收回底片抽屜"
            className="flex h-8 w-8 -mr-1 shrink-0 items-center justify-center rounded-full text-[#8F96A3] transition-colors hover:bg-[#D8DCE2]/[0.08] hover:text-[#ECEFF4] active:scale-95 cursor-pointer"
          >
            <ChevronDown className="h-4 w-4" strokeWidth={1.6} aria-hidden="true" />
          </button>
        </div>

        {/* Physical 35mm film cassette + pulled-out negative strip sitting inside a recessed film-gate bed */}
        <div className="mx-auto max-w-lg px-2.5 pt-2 pb-3">
          <div className="darkroom-well flex items-center rounded-[12px] py-2 pl-1.5 pr-1">
            <div className="relative z-10 shrink-0 drop-shadow-[0_6px_12px_rgba(0,0,0,0.75)]">
              <VerticalFilmCanister brand={brand} size="drawer" />
            </div>

            {/* Right: Horizontally scrollable pulled-out 35mm film strip */}
            <div
              ref={stripScrollRef}
              className="no-scrollbar relative -ml-0.5 flex flex-1 items-stretch overflow-x-auto overscroll-x-contain py-1 pr-3"
              style={{
                WebkitMaskImage:
                  'linear-gradient(90deg, black 0%, black calc(100% - 20px), transparent 100%)',
                maskImage:
                  'linear-gradient(90deg, black 0%, black calc(100% - 20px), transparent 100%)',
              }}
            >
              {/* Keyed by brand so changing brand physically retracts & pulls out a fresh strip */}
              <div
                key={brand}
                className={`flex items-stretch drop-shadow-[0_6px_14px_rgba(0,0,0,0.85)] ${open ? 'animate-film-strip-pull' : ''}`}
              >
                {/* Short dark film bridge emerging right out of the velvet light-trap slit */}
                <div
                  className="relative flex w-3.5 shrink-0 flex-col justify-between border-y border-[#D8DCE2]/[0.10] py-[3px]"
                  style={{backgroundColor: stripBaseColor}}
                >
                  <span
                    className="pointer-events-none absolute inset-y-0 left-0 w-3 bg-gradient-to-r from-black/85 via-black/45 to-transparent"
                    aria-hidden="true"
                  />
                </div>

                {stocks.map((stock, idx) => {
                  const active = stock.id === activeStockId;
                  const frameNo = String(idx + 1).padStart(2, '0');
                  const swatchBg = buildEmulsionGradient(stock);
                  return (
                    <button
                      key={stock.id}
                      ref={active ? activeFrameRef : undefined}
                      type="button"
                      onClick={() => onSelectStock(stock.id)}
                      aria-pressed={active}
                      aria-label={`${stock.name} ${stock.focalLength}mm`}
                      className={`group relative flex w-[92px] shrink-0 flex-col border-y border-[#D8DCE2]/[0.10] px-[5px] py-[4px] text-left transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#ECEFF4] cursor-pointer ${
                        active ? 'opacity-100' : 'opacity-82 hover:opacity-100'
                      }`}
                      style={{backgroundColor: stripBaseColor}}
                    >
                      {/* Top sprocket perforations with recessed bevel */}
                      <div className="mb-[3.5px] flex items-center justify-around px-1" aria-hidden="true">
                        {Array.from({length: SPROCKET_COUNT}).map((_, sIdx) => (
                          <span
                            key={sIdx}
                            className="h-[5px] w-[10.5px] rounded-[1.5px] bg-[#060608] shadow-[inset_0_1px_1.5px_rgba(0,0,0,0.9),0_0.5px_0_rgba(236,239,244,0.12)]"
                          />
                        ))}
                      </div>

                      {/* Exposed film frame window with subtle acetate sheen */}
                      <div
                        className={`relative flex h-[56px] w-full flex-col justify-end overflow-hidden rounded-[2px] transition-all duration-150 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                          active
                            ? '-translate-y-[1.5px] ring-[1.5px] ring-[#ECEFF4] shadow-[0_3px_10px_rgba(0,0,0,0.65)]'
                            : 'ring-1 ring-[#D8DCE2]/[0.16] group-hover:ring-[#D8DCE2]/45'
                        }`}
                        style={{background: swatchBg}}
                      >
                        {/* Glossy light-table acetate reflection */}
                        <div
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(155deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.03) 34%, rgba(0,0,0,0) 56%, rgba(6,6,8,0.82) 100%)',
                          }}
                        />

                        {/* Subtle top hairline brand stripe on the loaded frame */}
                        {active && (
                          <span
                            className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                            style={{backgroundColor: brandMeta.stripeColor}}
                            aria-hidden="true"
                          />
                        )}

                        <div className="relative flex items-baseline justify-between gap-1 px-1.5 pb-1">
                          <span
                            className={`truncate text-[10.5px] leading-tight tracking-[0.02em] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] ${
                              active
                                ? 'font-semibold text-[#F4F6FA]'
                                : 'font-medium text-[#D8DCE2]'
                            }`}
                          >
                            {stock.shortLabel}
                          </span>
                        </div>
                      </div>

                      {/* Bottom rebate edge markings + sprocket perforations */}
                      <div className="mt-[3px] flex items-center justify-between px-1" aria-hidden="true">
                        <span
                          className={`font-mono-tabular text-[7.5px] leading-none tracking-[0.04em] ${
                            active ? 'text-[#C8CFD9]' : 'text-[#6C7380]'
                          }`}
                        >
                          {frameNo}A
                        </span>
                        <span
                          className={`font-mono-tabular text-[7.5px] leading-none tracking-[0.04em] ${
                            active ? 'text-[#C8CFD9]' : 'text-[#6C7380]'
                          }`}
                        >
                          {stock.focalLength}mm
                        </span>
                      </div>
                      <div className="mt-[3px] flex items-center justify-around px-1" aria-hidden="true">
                        {Array.from({length: SPROCKET_COUNT}).map((_, sIdx) => (
                          <span
                            key={sIdx}
                            className="h-[5px] w-[10.5px] rounded-[1.5px] bg-[#060608] shadow-[inset_0_1px_1.5px_rgba(0,0,0,0.9),0_0.5px_0_rgba(236,239,244,0.12)]"
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}

                {/* Tapered 35mm film leader tongue closing off the tail of the roll */}
                <div
                  className="relative flex w-7 shrink-0 items-center justify-center overflow-hidden"
                  aria-hidden="true"
                >
                  <svg
                    viewBox="0 0 28 84"
                    className="h-full w-full"
                    preserveAspectRatio="none"
                  >
                    <path
                      d="M0,0 L12,0 Q20,0 22,12 L26,46 Q27,54 20,58 L10,60 Q4,62 4,72 L4,84 L0,84 Z"
                      fill={stripBaseColor}
                    />
                    <path
                      d="M0,0.5 L12,0.5 Q19.5,0.5 21.5,12 L25.5,46 Q26.5,53.5 20,57.5 L10,59.5 Q3.5,61.5 3.5,72 L3.5,83.5 L0,83.5"
                      fill="none"
                      stroke="rgba(216,220,226,0.12)"
                      strokeWidth="1"
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
