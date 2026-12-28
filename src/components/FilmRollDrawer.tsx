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
    brand === 'kodak' || brand === 'agfa'
      ? '#1E1813'
      : brand === 'fujifilm'
        ? '#161B18'
        : brand === 'cinestill'
          ? '#141920'
          : brand === 'lomo'
            ? '#1A161E'
            : brand === 'ilford'
              ? '#171719'
              : '#1A191C';

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-full overflow-hidden"
      aria-hidden={!open}
    >
      <div
        className={`transform border-t border-white/[0.08] bg-[#141418] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          open
            ? 'pointer-events-auto translate-y-0 opacity-100'
            : 'pointer-events-none translate-y-full opacity-0'
        }`}
      >
        {/* Minimal drawer header — clean unboxed metadata & close chevron */}
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 pt-2 pb-1.5">
          <div className="flex min-w-0 items-center gap-1.5 text-[11px] leading-none">
            <span className="truncate font-medium tracking-[0.02em] text-[#EDEDEA]">
              {activeInRoll ? activeInRoll.name : brandMeta.label}
            </span>
            <span className="text-[#565660]" aria-hidden="true">·</span>
            <span className="shrink-0 font-mono-tabular text-[10px] text-[#8E8E98]">
              {activeInRoll
                ? `${activeInRoll.focalLength}mm`
                : `${stocks.length} 卷底片`}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="收回底片抽屜"
            className="flex h-7 w-9 shrink-0 items-center justify-center text-[#8E8E98] transition-colors hover:text-[#EDEDEA] active:scale-95 cursor-pointer"
          >
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Physical 35mm film cassette + pulled-out negative strip */}
        <div className="mx-auto flex max-w-lg items-stretch pb-2.5 pl-3">
          <VerticalFilmCanister brand={brand} size="drawer" />

          {/* Right: Horizontally scrollable pulled-out 35mm film strip */}
          <div
            ref={stripScrollRef}
            className="no-scrollbar relative flex flex-1 items-stretch overflow-x-auto overscroll-x-contain pt-[5px] pr-3"
          >
            {/* Keyed by brand so changing brand physically retracts & pulls out a fresh strip */}
            <div
              key={brand}
              className={`flex items-stretch ${open ? 'animate-film-strip-pull' : ''}`}
            >
              {/* Short dark film bridge emerging right out of the velvet slit */}
              <div
                className="flex w-2.5 shrink-0 flex-col justify-between border-y border-white/[0.06] py-[3px]"
                style={{backgroundColor: stripBaseColor}}
              />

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
                    className="group relative flex w-[88px] shrink-0 flex-col border-y border-white/[0.07] px-1 py-[3px] text-left transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#EDEDEA] cursor-pointer"
                    style={{backgroundColor: stripBaseColor}}
                  >
                    {/* Top sprocket perforations */}
                    <div className="mb-[3px] flex items-center justify-around px-1" aria-hidden="true">
                      {Array.from({length: SPROCKET_COUNT}).map((_, sIdx) => (
                        <span
                          key={sIdx}
                          className="h-[5px] w-[10px] rounded-[1.5px] bg-[#0B0B0D] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.06)]"
                        />
                      ))}
                    </div>

                    {/* Exposed film frame window */}
                    <div
                      className={`relative flex h-[54px] w-full flex-col justify-end overflow-hidden rounded-[2px] transition-all duration-150 ${
                        active
                          ? 'ring-[1.5px] ring-[#EDEDEA]'
                          : 'ring-1 ring-white/[0.12] group-hover:ring-white/35'
                      }`}
                      style={{background: swatchBg}}
                    >
                      {/* Measured dark scrim so white frame typography stays >= 4.5:1 */}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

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
                          className={`truncate text-[10.5px] leading-tight tracking-[0.01em] ${
                            active
                              ? 'font-semibold text-[#EDEDEA]'
                              : 'font-medium text-[#EDEDEA]/90'
                          }`}
                        >
                          {stock.shortLabel}
                        </span>
                      </div>
                    </div>

                    {/* Bottom rebate edge markings + sprocket perforations */}
                    <div className="mt-[2px] flex items-center justify-between px-1" aria-hidden="true">
                      <span className="font-mono-tabular text-[7.5px] leading-none text-[#64646E]">
                        {frameNo}A
                      </span>
                      <span className="font-mono-tabular text-[7.5px] leading-none text-[#64646E]">
                        {stock.focalLength}
                      </span>
                    </div>
                    <div className="mt-[2px] flex items-center justify-around px-1" aria-hidden="true">
                      {Array.from({length: SPROCKET_COUNT}).map((_, sIdx) => (
                        <span
                          key={sIdx}
                          className="h-[5px] w-[10px] rounded-[1.5px] bg-[#0B0B0D] shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.06)]"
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
                    stroke="rgba(255,255,255,0.07)"
                    strokeWidth="1"
                  />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
