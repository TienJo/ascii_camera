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
  onDraggingChange?: (dragging: boolean) => void;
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
  onDraggingChange,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [showScale, setShowScale] = useState(false);
  const dragStartRef = useRef<{x: number; startNorm: number} | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const lastTapRef = useRef<number>(0);
  const pendingZoomRef = useRef<number | null>(null);
  const zoomRafRef = useRef<number | null>(null);
  const onChangeZoomRef = useRef(onChangeZoom);
  const onDraggingChangeRef = useRef(onDraggingChange);
  onChangeZoomRef.current = onChangeZoom;
  onDraggingChangeRef.current = onDraggingChange;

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

  const flushPendingZoom = useCallback(() => {
    if (zoomRafRef.current !== null) {
      window.cancelAnimationFrame(zoomRafRef.current);
      zoomRafRef.current = null;
    }
    if (pendingZoomRef.current !== null) {
      const next = pendingZoomRef.current;
      pendingZoomRef.current = null;
      onChangeZoomRef.current(next);
    }
  }, []);

  const queueZoomChange = useCallback((nextZoom: number) => {
    pendingZoomRef.current = nextZoom;
    if (zoomRafRef.current !== null) return;
    zoomRafRef.current = window.requestAnimationFrame(() => {
      zoomRafRef.current = null;
      if (pendingZoomRef.current !== null) {
        const next = pendingZoomRef.current;
        pendingZoomRef.current = null;
        onChangeZoomRef.current(next);
      }
    });
  }, []);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      if (zoomRafRef.current !== null) {
        window.cancelAnimationFrame(zoomRafRef.current);
        zoomRafRef.current = null;
      }
      onDraggingChangeRef.current?.(false);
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
    onDraggingChangeRef.current?.(true);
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
    queueZoomChange(normToZoom(nextNorm, safeMin, safeMax));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    e.stopPropagation();
    flushPendingZoom();
    dragStartRef.current = null;
    setIsDragging(false);
    onDraggingChangeRef.current?.(false);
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
    queueZoomChange(normToZoom(nextNorm, safeMin, safeMax));
    scheduleHide(1100);
  };

  const stopProp = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
  };

  return (
    <div
      className="pointer-events-none relative flex h-[126px] w-full select-none flex-col items-center justify-end"
    >
      {/* Seamless full-width darkroom gradient scrim (no left/right/top box edges) */}
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[168px] transition-opacity duration-200 ${
          showScale ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background:
            'linear-gradient(to top, rgba(5,5,7,0.62) 0%, rgba(5,5,7,0.34) 36%, rgba(5,5,7,0.10) 70%, rgba(5,5,7,0) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Interactive lens barrel touch zone constrained to comfortable thumb reach */}
      <div
        className={`relative flex h-full w-full max-w-[400px] touch-none flex-col items-center justify-end cursor-ew-resize ${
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
        {/* Rotating Scale Wheel (fixed center needle; ONLY ticks & labels rotate — no outer arc line) */}
        <svg
          viewBox="0 0 360 132"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-[132px] w-full overflow-hidden transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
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
                      ? 'rgba(236,239,244,0.92)'
                      : t.isMid
                        ? 'rgba(216,220,226,0.52)'
                        : 'rgba(216,220,226,0.24)'
                  }
                  strokeWidth={t.isMajor ? 1.5 : 1}
                  strokeLinecap="square"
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
                  fill={isClose ? '#ECEFF4' : 'rgba(216,220,226,0.52)'}
                  fontSize={isClose ? '12' : '10.5'}
                  fontWeight={isClose ? '600' : '400'}
                  fontFamily="'JetBrains Mono', monospace"
                  stroke="rgba(5,5,7,0.78)"
                  strokeWidth="2.5"
                  paintOrder="stroke"
                  transform={`rotate(${ang} ${cx} ${cy})`}
                >
                  {formatZoomLabel(val)}
                </text>
              );
            })}
          </g>
        </g>

        {/* Fixed center index mark (NEVER moves) — clean hairline + minimal inverted pointer */}
        <g>
          <polygon
            points={`${cx - 3},${cy - radius - 11} ${cx + 3},${cy - radius - 11} ${cx},${cy - radius - 6.5}`}
            fill="#ECEFF4"
            stroke="rgba(5,5,7,0.7)"
            strokeWidth="1.2"
            paintOrder="stroke"
          />
          <line
            x1={cx}
            y1={cy - radius - 4}
            x2={cx}
            y2={cy - radius + 16}
            stroke="#ECEFF4"
            strokeWidth="1.5"
            strokeLinecap="square"
          />
        </g>
      </svg>

      {/* Borderless physical lens quick-switch labels OR single center zoom readout */}
      <div className="pointer-events-none z-10 mb-2 flex flex-col items-center leading-none">
        {lenses.length > 1 && !showScale ? (
          <div className="pointer-events-auto flex items-center gap-4">
            {lenses.map((lens) => {
              const closestLens = lenses.reduce((best, cur) =>
                Math.abs(cur.approxMultiplier - zoom) <
                Math.abs(best.approxMultiplier - zoom)
                  ? cur
                  : best
              );
              const active =
                lens.deviceId === closestLens.deviceId ||
                (!closestLens.autoSwitchable && lens.deviceId === activeDeviceId);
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
                  className={`font-mono-tabular tracking-tight drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] transition-all duration-150 cursor-pointer ${
                    active
                      ? 'text-[14px] font-semibold text-[#ECEFF4] underline decoration-[#ECEFF4]/90 decoration-[1.5px] underline-offset-4'
                      : 'text-[12px] font-normal text-[#D8DCE2]/55 hover:text-[#ECEFF4]'
                  }`}
                  aria-label={`切換鏡頭 ${lens.label}`}
                >
                  {lens.shortLabel}
                </button>
              );
            })}
          </div>
        ) : (
          <>
            <span
              className={`font-mono-tabular font-medium tracking-tight text-[#ECEFF4] drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)] transition-all duration-150 ${
                isDragging || showScale ? 'text-[17px]' : 'text-[14px] opacity-85'
              }`}
            >
              {formatZoomLabel(zoom)}
            </span>
            <span
              className={`mt-0.5 font-mono-tabular text-[10px] text-[#D8DCE2]/65 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] transition-opacity duration-200 ${
                showScale ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {eqMm}mm
            </span>
          </>
        )}
      </div>
      </div>
    </div>
  );
};
