import React, {useState} from 'react';
import {Download, X} from 'lucide-react';
import {useOnlineStatus, usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[38px] items-center gap-2 rounded-md border border-[#2C2C36] bg-[#141418] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>安裝到手機</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-md border border-[#2C2C36] bg-[#141418] px-3 py-1.5 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[var(--accent)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>加入主畫面</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            role="dialog"
            aria-modal="true"
            aria-label="加入主畫面教學"
          >
            <div className="w-full max-w-sm rounded-lg border border-[#26262E] bg-[#141418] p-6">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-base font-semibold text-[#F4F4F5]">
                  安裝至 iPhone / iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-md text-[#9898A4] hover:bg-[#1C1C22] hover:text-[#F4F4F5]"
                  aria-label="關閉"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-2 text-sm leading-relaxed text-[#C4C4CE]">
                <li>1. 點擊 Safari 下方工具列的「分享」按鈕。</li>
                <li>2. 向下滑動並選擇「加入主畫面」。</li>
                <li>3. 開啟即可享有全螢幕即時 ASCII 相機體驗。</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-md bg-[var(--accent)] py-2.5 text-sm font-semibold text-[#0A0A0C] transition-opacity hover:opacity-90"
              >
                知道了
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 rounded-md border border-amber-500/40 bg-[#1A1610] px-3 py-2 text-xs font-medium text-amber-300 shadow-lg">
      離線模式 · 本機濾鏡與相機功能仍可正常使用
    </div>
  );
};
