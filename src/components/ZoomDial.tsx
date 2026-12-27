import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {CameraLensInfo} from '../types/camera';

interface ZoomDialProps {
  zoom: number;
  minZoom: number;
  maxZoom: number;
  lenses: CameraLensInfo[];
  activeDeviceId: string | null;
  hidden?: boolean;
  onChangeZoom: (nextZoom: number) => void;
  onSelectLens: (deviceId: string) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Logarithmic mapping so 0.5x -> 1x -> 2x -> 4x feel evenly spaced like a real lens barrel.
 */
function zoomToNorm(zoom: number, minZoom: number, maxZoom: number): number {
  const safeMin = Math.max(0.4, minZoom);
  const safeMax = Math.max(safeMin + 0.1, maxZoom);
  const safeZ = clamp(zoom, safeMin, safeMax);
  return Math.log(safeZ / safeMin) / Math.log(safeMax / safeMin);
}

function normToZoom(norm: number, minZoom: number, maxZoom: number): number {
  const safeMin = Math.max(0.4, minZoom);
  const safeMax = Math.max(safeMin + 0.1, maxZoom);
  const n = clamp(norm, 0, 1);
  const raw = safeMin * Math.pow(safeMax / safeMin, n);
  return Math.round(raw * 20) / 20; // 0.05x precision
}

function formatZoomLabel(value: number): string {
  if (Math.abs(value - Math.round(value)) < 0.03) {
    return `${Math.round(value)}×`;
  }
  return `${value.toFixed(1)}×`;
}

export const ZoomDial: React.FC<ZoomDialProps> = ({
  zoom,
  minZoom,
  maxZoom,
  lenses,
  activeDeviceId,
  hidden = false,
  onChangeZoom,
  onSelectLens,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [showScale, setShowScale] = useState(false);
  const dragStartRef = useRef<{x: number; startNorm: number} | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);

  const safeMin = Math.min(minZoom, zoom);
  const safeMax = Math.max(maxZoom, Math.max(4, zoom));
  const norm = zoomToNorm(zoom, safeMin, safeMax);
  const eqMm = Math.round(24 * zoom);

  // Authentic rotating lens barrel:
  // Center white indicator needle is FIXED at 0° (top center).
  // ONLY the tick marks and focal labels rotate around (cx, cy).
  // Wide-angle stops sit to the left (lower angle) and telephoto stops sit to the right (higher angle).
  // Dragging moves the wheel 1:1 with your finger under the fixed center needle.
  const cx = 180;
  const cy = 286;
  const radius = 232;
  const totalSweepDeg = 82;
  const dialRotationDeg = -norm * totalSweepDeg;
  // Convert horizontal px drag to arc angle degrees at top of wheel for 1:1 thumb tracking
  const pxPerFullSweep = (radius * totalSweepDeg * Math.PI) / 180;

  const scheduleHide = useCallback((delayMs = 950) => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setShowScale(false);
      hideTimerRef.current = null;
    }, delayMs);
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  const stops = useMemo(() => {
    const candidates = [0.5, 0.6, 1, 1.5, 2, 3, 4, 5, 6, 8, 10];
    const filtered = candidates.filter(
      (v) => v >= safeMin - 0.01 && v <= safeMax + 0.01
    );
    const spaced: number[] = [];
    for (const val of filtered) {
      const n = zoomToNorm(val, safeMin, safeMax);
      if (
        spaced.length === 0 ||
        Math.abs(n - zoomToNorm(spaced[spaced.length - 1], safeMin, safeMax)) >=
          0.11
      ) {
        spaced.push(val);
      }
    }
    return spaced;
  }, [safeMin, safeMax]);

  const ticks = useMemo(() => {
    const count = 60;
    const arr: {angle: number; isMajor: boolean; isMid: boolean}[] = [];
    for (let i = 0; i <= count; i++) {
      const n = i / count;
      arr.push({
        angle: n * totalSweepDeg,
        isMajor: i % 10 === 0,
        isMid: i % 5 === 0 && i % 10 !== 0,
      });
    }
    return arr;
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }

    // Quick double-tap resets smoothly to 1x
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      onChangeZoom(clamp(1, safeMin, safeMax));
      setShowScale(true);
      scheduleHide(850);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;

    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDragging(true);
    setShowScale(true);
    dragStartRef.current = {
      x: e.clientX,
      startNorm: zoomToNorm(zoom, safeMin, safeMax),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    e.stopPropagation();
    const dx = e.clientX - dragStartRef.current.x;
    // 1:1 physical wheel rotation: pulling left rotates tele stops into the fixed center line;
    // pulling right rotates wide-angle stops into the fixed center line.
    const nextNorm = clamp(
      dragStartRef.current.startNorm - dx / pxPerFullSweep,
      0,
      1
    );
    onChangeZoom(normToZoom(nextNorm, safeMin, safeMax));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    e.stopPropagation();
    dragStartRef.current = null;
    setIsDragging(false);
    scheduleHide(950);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setShowScale(true);
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const nextNorm = clamp(norm + delta / 420, 0, 1);
    onChangeZoom(normToZoom(nextNorm, safeMin, safeMax));
    scheduleHide(1100);
  };

  const stopProp = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className={`relative flex h-[126px] w-full max-w-[400px] touch-none select-none flex-col items-center justify-end cursor-ew-resize ${
        hidden ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      onClick={stopProp}
      aria-label="變焦轉盤"
    >
      {/* Subtle bottom fade only while scale is active so white ticks remain crisp on bright scenes */}
      <div
        className={`pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent transition-opacity duration-200 ${
          showScale ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Rotating Scale Wheel (fixed center needle; ONLY ticks & labels rotate — no outer arc line) */}
      <svg
        viewBox="0 0 360 132"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[132px] w-full overflow-hidden transition-all duration-200 ${
          showScale
            ? 'translate-y-0 opacity-100'
            : 'translate-y-1.5 opacity-0'
        }`}
        aria-hidden={!showScale}
      >
        <defs>
          <linearGradient id="zoom-dial-edge-fade" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="16%" stopColor="white" stopOpacity="1" />
            <stop offset="84%" stopColor="white" stopOpacity="1" />
            <stop offset="100%" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="zoom-dial-mask">
            <rect x="0" y="0" width="360" height="132" fill="url(#zoom-dial-edge-fade)" />
          </mask>
        </defs>

        {/* Rotating barrel group: all ticks and numeric stops turn together */}
        <g mask="url(#zoom-dial-mask)">
          <g transform={`rotate(${dialRotationDeg} ${cx} ${cy})`}>
            {ticks.map((t, idx) => {
              const tickTop = cy - radius;
              const len = t.isMajor ? 15 : t.isMid ? 10 : 6;
              return (
                <line
                  key={idx}
                  x1={cx}
                  y1={tickTop}
                  x2={cx}
                  y2={tickTop + len}
                  stroke={
                    t.isMajor
                      ? 'rgba(237,237,234,0.92)'
                      : t.isMid
                        ? 'rgba(237,237,234,0.52)'
                        : 'rgba(237,237,234,0.26)'
                  }
                  strokeWidth={t.isMajor ? 1.6 : 1}
                  strokeLinecap="round"
                  transform={`rotate(${t.angle} ${cx} ${cy})`}
                />
              );
            })}

            {stops.map((val) => {
              const sn = zoomToNorm(val, safeMin, safeMax);
              const ang = sn * totalSweepDeg;
              const isClose = Math.abs(zoom - val) < 0.08;
              return (
                <text
                  key={val}
                  x={cx}
                  y={cy - radius + 31}
                  textAnchor="middle"
                  fill={isClose ? '#EDEDEA' : 'rgba(237,237,234,0.55)'}
                  fontSize={isClose ? '12' : '10.5'}
                  fontWeight={isClose ? '600' : '400'}
                  fontFamily="'JetBrains Mono', monospace"
                  style={{filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.8))'}}
                  transform={`rotate(${ang} ${cx} ${cy})`}
                >
                  {formatZoomLabel(val)}
                </text>
              );
            })}
          </g>
        </g>

        {/* Fixed center index mark (NEVER moves) — clean hairline + minimal inverted pointer */}
        <g style={{filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.85))'}}>
          <polygon
            points={`${cx - 3},${cy - radius - 11} ${cx + 3},${cy - radius - 11} ${cx},${cy - radius - 6.5}`}
            fill="#EDEDEA"
          />
          <line
            x1={cx}
            y1={cy - radius - 4}
            x2={cx}
            y2={cy - radius + 16}
            stroke="#EDEDEA"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </g>
      </svg>

      {/* Subtle borderless physical lens quick-switch labels (only shown if multiple lenses detected & while adjusting) */}
      {lenses.length > 1 && (
        <div
          className={`absolute top-1 z-10 flex items-center gap-4 transition-opacity duration-200 ${
            showScale ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          {lenses.map((lens) => {
            const active = lens.deviceId === activeDeviceId;
            return (
              <button
                key={lens.deviceId}
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLens(lens.deviceId);
                  setShowScale(true);
                  scheduleHide(950);
                }}
                className={`font-mono-tabular text-[11px] font-medium tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] transition-colors cursor-pointer ${
                  active ? 'text-[#EDEDEA] underline underline-offset-4' : 'text-[#EDEDEA]/50 hover:text-[#EDEDEA]'
                }`}
                aria-label={`切換鏡頭 ${lens.label}`}
              >
                {lens.shortLabel}
              </button>
            );
          })}
        </div>
      )}

      {/* Always-visible minimal center zoom readout (only "1×" shown at idle, zero box/button chrome) */}
      <div className="pointer-events-none z-10 mb-2 flex flex-col items-center leading-none">
        <span
          className={`font-mono-tabular font-medium tracking-tight text-[#EDEDEA] drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)] transition-all duration-150 ${
            isDragging || showScale ? 'text-[17px]' : 'text-[14px] opacity-85'
          }`}
        >
          {formatZoomLabel(zoom)}
        </span>
        <span
          className={`mt-0.5 font-mono-tabular text-[10px] text-[#EDEDEA]/65 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)] transition-opacity duration-200 ${
            showScale ? 'opacity-100' : 'opacity-0'
          }`}
        >
          {eqMm}mm
        </span>
      </div>
    </div>
  );
};
