import React, {useEffect, useState} from 'react';
import {MoveHorizontal, Trash2, X} from 'lucide-react';
import {CapturedItem} from '../types/camera';

interface CaptureModalProps {
  items: CapturedItem[];
  activeItem: CapturedItem | null;
  onSelect: (item: CapturedItem) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}

export const CaptureModal: React.FC<CaptureModalProps> = ({
  items,
  activeItem,
  onSelect,
  onDelete,
  onClose,
}) => {
  const [comparePos, setComparePos] = useState(50);
  const [showCompare, setShowCompare] = useState(false);

  useEffect(() => {
    setShowCompare(false);
    setComparePos(50);
  }, [activeItem?.id]);

  if (!activeItem) return null;

  const canCompare = activeItem.type === 'photo' && !!activeItem.originalUrl;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#060608] pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      role="dialog"
      aria-modal="true"
      aria-label="作品預覽"
    >
      {/* Clean top bar: Close | Info | Delete (auto-saved on capture, no download button) */}
      <div className="flex shrink-0 items-center justify-between gap-3 px-4 py-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉預覽"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#16161C] text-white active:scale-95 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1 text-center">
          <div className="truncate text-sm font-semibold text-white">
            {activeItem.presetName}
          </div>
          <div className="font-mono-tabular text-[11px] text-[#8E8E9B]">
            {activeItem.width}×{activeItem.height}
            {activeItem.type === 'video'
              ? ` · ${activeItem.durationSec?.toFixed(1) ?? '0.0'}s`
              : ''}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDelete(activeItem.id)}
          aria-label="刪除此作品"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#16161C] text-[#D4D4DC] active:scale-95 hover:text-rose-400 cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* Main preview stage */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 py-2">
        {activeItem.type === 'video' ? (
          <video
            key={activeItem.id}
            src={activeItem.url}
            controls
            autoPlay
            loop
            playsInline
            className="max-h-full max-w-full rounded-md bg-black object-contain"
          />
        ) : showCompare && activeItem.originalUrl ? (
          <div className="relative inline-flex max-h-full max-w-full select-none items-center justify-center overflow-hidden rounded-md">
            <img
              src={activeItem.url}
              alt="濾鏡成片"
              className="block max-h-[70dvh] max-w-full object-contain"
              draggable={false}
            />
            <div
              className="pointer-events-none absolute inset-0 overflow-hidden"
              style={{clipPath: `inset(0 ${100 - comparePos}% 0 0)`}}
            >
              <img
                src={activeItem.originalUrl}
                alt="原始影像"
                className="h-full w-full object-cover"
                draggable={false}
              />
            </div>
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-white"
              style={{left: `${comparePos}%`}}
            />
            <input
              type="range"
              min={0}
              max={100}
              value={comparePos}
              onChange={(e) => setComparePos(Number(e.target.value))}
              aria-label="原圖與成片對比"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
        ) : (
          <img
            src={activeItem.url}
            alt={`${activeItem.presetName} 成片`}
            className="max-h-full max-w-full rounded-md object-contain"
          />
        )}
      </div>

      {/* Bottom area: optional compare button + thumbnail strip */}
      {(canCompare || items.length > 1) && (
        <div className="shrink-0 space-y-2.5 px-4 pt-2">
          {canCompare && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setShowCompare((v) => !v)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full px-4 text-xs font-medium cursor-pointer ${
                  showCompare
                    ? 'bg-white text-[#0A0A0C]'
                    : 'bg-[#16161C] text-[#E4E4EA]'
                }`}
              >
                <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>對比原圖</span>
              </button>
            </div>
          )}

          {items.length > 1 && (
            <div className="no-scrollbar flex items-center justify-center gap-2 overflow-x-auto pb-1">
              {items.map((item) => {
                const selected = item.id === activeItem.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item)}
                    className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-md border cursor-pointer ${
                      selected
                        ? 'border-white opacity-100'
                        : 'border-[#26262E] opacity-55'
                    }`}
                  >
                    <img
                      src={item.thumbUrl}
                      alt={item.presetName}
                      className="h-full w-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
