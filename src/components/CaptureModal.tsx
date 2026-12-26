import React, {useState} from 'react';
import {Download, MoveHorizontal, Share2, Trash2, X} from 'lucide-react';
import {CapturedItem} from '../types/camera';
import {saveMediaBlob} from '../utils/saveMedia';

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

  if (!activeItem) return null;

  const canCompare = activeItem.type === 'photo' && !!activeItem.originalUrl;

  const handleDownload = async () => {
    const safePreset = activeItem.presetName.toLowerCase().replace(/\s+/g, '-');
    const fileName = `ou-ascii-${safePreset}-${activeItem.id}.${activeItem.extension}`;
    try {
      const resp = await fetch(activeItem.url);
      const blob = await resp.blob();
      await saveMediaBlob(blob, activeItem.mimeType, fileName);
    } catch {
      const a = document.createElement('a');
      a.href = activeItem.url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const canShareFile =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleShare = async () => {
    try {
      const resp = await fetch(activeItem.url);
      const blob = await resp.blob();
      const safePreset = activeItem.presetName.toLowerCase().replace(/\s+/g, '-');
      const file = new File(
        [blob],
        `ou-ascii-${safePreset}-${activeItem.id}.${activeItem.extension}`,
        {type: activeItem.mimeType}
      );
      if (navigator.canShare && navigator.canShare({files: [file]})) {
        await navigator.share({
          files: [file],
          title: activeItem.presetName,
        });
      } else {
        handleDownload();
      }
    } catch {
      // User cancelled share dialog
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#060608]/95 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="作品預覽"
    >
      {/* Top bar */}
      <div className="flex shrink-0 items-center justify-between gap-4 border-b border-[#22222A] px-4 py-3 md:px-6">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-[#F4F4F5]">
            {activeItem.presetName}
          </div>
          <div className="font-mono-tabular flex items-center gap-2 text-[11px] text-[#8E8E9B]">
            <span>
              {activeItem.width}×{activeItem.height}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {activeItem.type === 'video'
                ? `${activeItem.durationSec?.toFixed(1) ?? '0.0'}s 短片`
                : 'PNG 成片'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canCompare && (
            <button
              type="button"
              onClick={() => setShowCompare((v) => !v)}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                showCompare
                  ? 'border-[var(--accent)] bg-[#1A1A21] text-[var(--accent)]'
                  : 'border-[#2C2C36] bg-[#141418] text-[#E4E4EA] hover:border-[#4A4A58]'
              }`}
            >
              <MoveHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>對比原圖</span>
            </button>
          )}
          {canShareFile && (
            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[#2C2C36] bg-[#141418] px-3 text-xs font-medium text-[#E4E4EA] hover:border-[var(--accent)] whitespace-nowrap cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">分享／存圖</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 text-xs font-semibold text-[#0A0A0C] transition-opacity hover:opacity-90 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>下載</span>
          </button>
          <button
            type="button"
            onClick={() => onDelete(activeItem.id)}
            aria-label="刪除此作品"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-[#2C2C36] bg-[#141418] text-[#9898A4] hover:border-rose-500/60 hover:text-rose-400 cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉預覽"
            className="flex h-10 w-10 items-center justify-center rounded-md border border-[#2C2C36] bg-[#141418] text-[#E4E4EA] hover:bg-[#1E1E26] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main preview stage */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4 md:p-8">
        {activeItem.type === 'video' ? (
          <video
            key={activeItem.id}
            src={activeItem.url}
            controls
            autoPlay
            loop
            playsInline
            className="max-h-full max-w-full rounded-sm border border-[#26262E] bg-black"
          />
        ) : showCompare && activeItem.originalUrl ? (
          <div className="relative inline-flex max-h-full max-w-full select-none items-center justify-center overflow-hidden rounded-sm border border-[#26262E]">
            <img
              src={activeItem.url}
              alt="ASCII 濾鏡成片"
              className="block max-h-[72vh] max-w-full object-contain"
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
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[var(--accent)]"
              style={{left: `${comparePos}%`}}
            />
            <div className="pointer-events-none absolute top-3 left-3 bg-black/75 px-2 py-1 text-[11px] font-medium text-[#F4F4F5]">
              原圖
            </div>
            <div className="pointer-events-none absolute top-3 right-3 bg-black/75 px-2 py-1 text-[11px] font-medium text-[var(--accent)]">
              ASCII
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={comparePos}
              onChange={(e) => setComparePos(Number(e.target.value))}
              aria-label="原圖與 ASCII 對比滑桿"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
        ) : (
          <img
            src={activeItem.url}
            alt={`${activeItem.presetName} 成片`}
            className="max-h-full max-w-full rounded-sm border border-[#26262E] object-contain"
          />
        )}
      </div>

      {/* Filmstrip */}
      {items.length > 1 && (
        <div className="shrink-0 border-t border-[#22222A] bg-[#0B0B0F] px-4 py-3">
          <div className="no-scrollbar mx-auto flex max-w-4xl items-center gap-2 overflow-x-auto">
            {items.map((item) => {
              const selected = item.id === activeItem.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelect(item);
                    setShowCompare(false);
                  }}
                  className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-sm border transition-all cursor-pointer ${
                    selected
                      ? 'border-[var(--accent)] opacity-100'
                      : 'border-[#26262E] opacity-60 hover:opacity-90'
                  }`}
                >
                  <img
                    src={item.thumbUrl}
                    alt={item.presetName}
                    className="h-full w-full object-cover"
                  />
                  {item.type === 'video' && (
                    <span className="absolute right-0.5 bottom-0.5 bg-black/80 px-1 font-mono text-[9px] text-white">
                      {item.extension.toUpperCase()}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
