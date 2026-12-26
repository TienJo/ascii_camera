import {useCallback, useEffect, useState} from 'react';
import {cloneFilterSettings, getActiveAccentColor} from '../data/presets';
import {FilterPreset, FilterSettings, FrameSettings} from '../types/camera';

// v3 schema supports char, pixel, threshold, dither, and jitter modes
const STORAGE_KEY = 'tau_ascii_custom_presets_v3';

function isValidV3Preset(item: unknown): item is FilterPreset {
  if (!item || typeof item !== 'object') return false;
  const p = item as FilterPreset;
  return Boolean(
    p.id &&
      p.name &&
      p.settings &&
      ['char', 'pixel', 'threshold', 'dither', 'jitter', 'strokes', 'pcb', 'pbn'].includes(
        p.settings.mode
      ) &&
      p.settings.asciiPixel &&
      Array.isArray(p.settings.asciiPixel.layers) &&
      p.settings.threshold &&
      p.settings.dither &&
      p.settings.jitter
  );
}

const MODE_LABELS: Record<FilterSettings['mode'], string> = {
  char: '文字自訂',
  pixel: '像素自訂',
  threshold: '閾值自訂',
  dither: '點陣自訂',
  jitter: '流體自訂',
  strokes: '描邊自訂',
  pcb: '電路自訂',
  pbn: '填色自訂',
};

export function usePresetsStorage() {
  const [customPresets, setCustomPresets] = useState<FilterPreset[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(isValidV3Preset) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(customPresets));
    } catch {
      // Ignore quota errors gracefully
    }
  }, [customPresets]);

  const savePreset = useCallback(
    (name: string, settings: FilterSettings, frame?: Partial<FrameSettings>) => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      const preset: FilterPreset = {
        id: `custom-${Date.now()}`,
        name: trimmed,
        subtitle: MODE_LABELS[settings.mode] ?? '自訂配方',
        accent: getActiveAccentColor(settings),
        isCustom: true,
        settings: cloneFilterSettings(settings),
        frame: frame ? {...frame} : undefined,
      };
      setCustomPresets((prev) => [preset, ...prev]);
      return preset;
    },
    []
  );

  const deletePreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return {
    customPresets,
    savePreset,
    deletePreset,
  };
}
