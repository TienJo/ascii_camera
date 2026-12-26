import {
  AspectRatioMode,
  DitherFilterType,
  EngineMode,
  FilterPreset,
  FilterSettings,
  FrameSettings,
  LayerConfig,
  PcbLayerConfig,
  SampleScene,
  StrokeLayerConfig,
} from '../types/camera';

export const ENGINE_MODES: {id: EngineMode; label: string; shortLabel: string}[] = [
  {id: 'char', label: '文字', shortLabel: '文字'},
  {id: 'pixel', label: '像素', shortLabel: '像素'},
  {id: 'threshold', label: '閾值', shortLabel: '閾值'},
  {id: 'dither', label: '點陣', shortLabel: '點陣'},
  {id: 'jitter', label: '流體', shortLabel: '流體'},
  {id: 'strokes', label: '描邊', shortLabel: '描邊'},
  {id: 'pcb', label: '電路', shortLabel: '電路'},
  {id: 'pbn', label: '填色', shortLabel: '填色'},
];

export const DITHER_STYLE_OPTIONS: {id: DitherFilterType; label: string}[] = [
  {id: 'custom', label: '樣例原色（紫灰點陣）'},
  {id: 'retro8', label: '經典 8-Bit（復古色彩）'},
  {id: 'adaptive', label: '智慧適應（全彩點陣）'},
  {id: 'grayscale', label: '黑白影像（灰階點陣）'},
  {id: 'waveform', label: '波形干擾（動態扭曲）'},
  {id: 'rgbsplit', label: '色散效果（RGB Split）'},
  {id: 'scanline', label: '虛擬螢幕（掃描線）'},
  {id: 'emerald', label: '翡翠電子（GameBoy）'},
];

export const SAMPLE_SCENES: SampleScene[] = [
  {
    id: 'runner',
    label: '跑者肖像',
    src: '/src/assets/images/sample_runner_portrait_1798271934886.jpg',
    location: '35.6580°N 139.7016°E',
  },
  {
    id: 'monolith',
    label: '粗獷廊道',
    src: '/src/assets/images/sample_concrete_monolith_1798271931838.jpg',
    location: '25.0330°N 121.5654°E',
  },
  {
    id: 'overpass',
    label: '雨夜高架',
    src: '/src/assets/images/sample_mech_street_1798271934209.jpg',
    location: '22.6273°N 120.3014°E',
  },
];

export const DEFAULT_CHARS = ['@', '%', '#', '*', '+', '=', '-', '.'];

export const DEFAULT_LAYER_COLORS: {text: string; bg: string}[] = [
  {text: '#FF007F', bg: '#1A1A1A'},
  {text: '#00A0E9', bg: '#2D2D2D'},
  {text: '#00C853', bg: '#404040'},
  {text: '#FFD700', bg: '#555555'},
  {text: '#FFFFFF', bg: '#888888'},
  {text: '#333333', bg: '#AAAAAA'},
  {text: '#1A1A1A', bg: '#CCCCCC'},
  {text: '#000000', bg: '#E0E0E0'},
];

export function createDefaultPatterns(): number[][] {
  return [
    Array(25).fill(1),
    Array.from({length: 25}, (_, i) => i % 2),
    Array.from({length: 25}, (_, i) => {
      const r = Math.floor(i / 5);
      const c = i % 5;
      return r === 0 || r === 4 || c === 0 || c === 4 ? 1 : 0;
    }),
    Array.from({length: 25}, (_, i) =>
      i % 5 === 2 || Math.floor(i / 5) === 2 ? 1 : 0
    ),
    Array.from({length: 25}, (_, i) => {
      const r = Math.floor(i / 5);
      const c = i % 5;
      return r === c || r + c === 4 ? 1 : 0;
    }),
    Array.from({length: 25}, (_, i) =>
      i === 6 || i === 8 || i === 12 || i === 16 || i === 18 ? 1 : 0
    ),
    Array.from({length: 25}, (_, i) => (i === 12 ? 1 : 0)),
    Array(25).fill(0),
  ];
}

export function createDefaultLayers(): LayerConfig[] {
  const patterns = createDefaultPatterns();
  return Array.from({length: 8}, (_, i) => ({
    char: DEFAULT_CHARS[i],
    textColor: DEFAULT_LAYER_COLORS[i].text,
    bgColor: DEFAULT_LAYER_COLORS[i].bg,
    pattern: patterns[i],
  }));
}

export function cloneLayers(layers: LayerConfig[]): LayerConfig[] {
  return layers.map((l) => ({
    ...l,
    pattern: [...l.pattern],
  }));
}

const PCB_DEFAULT_COLORS = [
  '#ffffff',
  '#cccccc',
  '#999999',
  '#666666',
  '#444444',
  '#222222',
];
const PCB_DEFAULT_WIDTHS = [8, 6, 4, 3, 2, 1];

export function createDefaultStrokeLayers(count = 3): StrokeLayerConfig[] {
  const safeCount = Math.max(1, Math.min(10, Math.round(count)));
  return Array.from({length: safeCount}, (_, i) => {
    const threshold = Math.floor((255 / safeCount) * (i + 1));
    const fill =
      i === 0
        ? '#1a1a1a'
        : i === safeCount - 1
          ? '#ffffff'
          : '#5a5a68';
    return {
      threshold,
      fill,
      stroke: '#ff3300',
    };
  });
}

export function createDefaultPcbLayers(count = 4): PcbLayerConfig[] {
  const safeCount = Math.max(2, Math.min(6, Math.round(count)));
  const step = Math.floor(255 / (safeCount + 1));
  return Array.from({length: safeCount}, (_, i) => ({
    color: PCB_DEFAULT_COLORS[i % PCB_DEFAULT_COLORS.length],
    width: PCB_DEFAULT_WIDTHS[i % PCB_DEFAULT_WIDTHS.length],
    threshold: 255 - (i + 1) * step,
  }));
}

export function cloneFilterSettings(settings: FilterSettings): FilterSettings {
  return {
    mode: settings.mode,
    asciiPixel: {
      ...settings.asciiPixel,
      layers: cloneLayers(settings.asciiPixel.layers),
    },
    threshold: {...settings.threshold},
    dither: {...settings.dither},
    jitter: {...settings.jitter},
    strokes: {
      ...settings.strokes,
      layers: settings.strokes.layers.map((l) => ({...l})),
    },
    pcb: {
      ...settings.pcb,
      layers: settings.pcb.layers.map((l) => ({...l})),
    },
    pbn: {
      ...settings.pbn,
      layerOverrides: settings.pbn.layerOverrides.map((o) => ({...o})),
    },
  };
}

export function getRandomHexColor(): string {
  return '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');
}

export const DEFAULT_FILTER_SETTINGS: FilterSettings = {
  mode: 'char',
  asciiPixel: {
    unitSize: 8,
    contrast: 0,
    levels: 8,
    layers: createDefaultLayers(),
  },
  threshold: {
    exposure: 1.3,
    contrast: 0,
    noise: 38,
    threshold: 107,
    lightColor: '#ff2200',
    darkColor: '#000000',
  },
  dither: {
    pixelSize: 3,
    ditherAmount: 1.0,
    contrast: 1.2,
    filterType: 'custom',
    seqStart: 2.0,
    seqEnd: 0.0,
    seqFrames: 12,
  },
  jitter: {
    style: 'circle',
    customChars: '.:-=+*#%@',
    size: 3,
    density: 0.74,
    unitScale: 1.2,
    textColor: '#CBEBFF',
    bgColor: '#0A1D5E',
    positionJitter: 0.1,
    dithering: 0.16,
  },
  strokes: {
    layerCount: 3,
    lineWidth: 2,
    layers: createDefaultStrokeLayers(3),
  },
  pcb: {
    unitSize: 14,
    padScale: 0.7,
    boardColor: '#0a0a0a',
    layerCount: 4,
    layers: createDefaultPcbLayers(4),
  },
  pbn: {
    colors: 8,
    minArea: 200,
    strokeWidth: 1,
    strokeColor: '#333333',
    font: 'Helvetica, Arial, sans-serif',
    textScale: 2.1,
    textColor: '#333333',
    bgColor: '#ffffff',
    fillAll: true,
    layerOverrides: [],
  },
};

export const DEFAULT_FRAME_SETTINGS: FrameSettings = {
  enabled: false,
  aspectRatio: '4:5',
  title: 'OU / PROCESS',
  subtitle: 'REALTIME CAPTURE',
  showCoordinates: true,
  showSwatches: true,
  showCrosshairs: true,
  showTimestamp: true,
};

export const ASPECT_RATIO_OPTIONS: {
  id: AspectRatioMode;
  label: string;
  ratio: number | null;
}[] = [
  {id: '9:16', label: '9:16', ratio: 9 / 16},
  {id: '4:5', label: '4:5', ratio: 4 / 5},
  {id: '1:1', label: '1:1', ratio: 1},
  {id: '16:9', label: '16:9', ratio: 16 / 9},
  {id: 'auto', label: '原始', ratio: null},
];

function makeLayersWithColors(
  chars: string[],
  colors: {text: string; bg: string}[]
): LayerConfig[] {
  const patterns = createDefaultPatterns();
  return Array.from({length: 8}, (_, i) => ({
    char: chars[i] ?? DEFAULT_CHARS[i],
    textColor: colors[i]?.text ?? '#ffffff',
    bgColor: colors[i]?.bg ?? '#000000',
    pattern: patterns[i],
  }));
}

export function getActiveAccentColor(settings: FilterSettings): string {
  if (settings.mode === 'threshold') {
    return settings.threshold.lightColor || '#ff2200';
  }
  if (settings.mode === 'dither') {
    switch (settings.dither.filterType) {
      case 'emerald':
        return '#8BAC0F';
      case 'retro8':
        return '#FF2A85';
      case 'custom':
        return '#A070B0';
      case 'grayscale':
        return '#F4F4F5';
      default:
        return '#E67E22';
    }
  }
  if (settings.mode === 'jitter') {
    return settings.jitter.textColor || '#CBEBFF';
  }
  if (settings.mode === 'strokes') {
    return settings.strokes.layers[0]?.stroke || '#ff3300';
  }
  if (settings.mode === 'pcb') {
    return settings.pcb.layers[0]?.color || '#00ffcc';
  }
  if (settings.mode === 'pbn') {
    return settings.pbn.strokeColor || '#333333';
  }
  return settings.asciiPixel.layers[0]?.textColor || '#C5F82A';
}

export function getActiveSwatches(
  settings: FilterSettings
): [string, string, string, string] {
  if (settings.mode === 'threshold') {
    return [
      settings.threshold.lightColor,
      settings.threshold.darkColor,
      '#F4F4F5',
      '#18181D',
    ];
  }
  if (settings.mode === 'dither') {
    if (settings.dither.filterType === 'emerald') {
      return ['#9BBC0F', '#8BAC0F', '#306230', '#0F380F'];
    }
    if (settings.dither.filterType === 'custom') {
      return ['#A070B0', '#E6BCAC', '#394759', '#000000'];
    }
    if (settings.dither.filterType === 'retro8') {
      return ['#FF0000', '#00FFFF', '#FFFF00', '#000000'];
    }
    return ['#E67E22', '#F4F4F5', '#55555E', '#121216'];
  }
  if (settings.mode === 'jitter') {
    return [
      settings.jitter.textColor,
      settings.jitter.bgColor,
      '#F4F4F5',
      '#09090B',
    ];
  }
  if (settings.mode === 'strokes') {
    return [
      settings.strokes.layers[0]?.fill ?? '#1a1a1a',
      settings.strokes.layers[0]?.stroke ?? '#ff3300',
      settings.strokes.layers[settings.strokes.layers.length - 1]?.fill ?? '#ffffff',
      '#121216',
    ];
  }
  if (settings.mode === 'pcb') {
    return [
      settings.pcb.layers[0]?.color ?? '#ffffff',
      settings.pcb.layers[1]?.color ?? '#cccccc',
      settings.pcb.layers[2]?.color ?? '#666666',
      settings.pcb.boardColor,
    ];
  }
  if (settings.mode === 'pbn') {
    return [
      settings.pbn.strokeColor,
      settings.pbn.textColor,
      settings.pbn.bgColor,
      '#E6007E',
    ];
  }
  const layers = settings.asciiPixel.layers;
  const count = Math.max(1, settings.asciiPixel.levels);
  return [
    layers[0]?.textColor ?? '#FF007F',
    layers[Math.min(1, count - 1)]?.textColor ?? '#00A0E9',
    layers[Math.min(2, count - 1)]?.textColor ?? '#00C853',
    layers[count - 1]?.bgColor ?? '#1A1A1A',
  ];
}

export const BUILTIN_PRESETS: FilterPreset[] = [
  {
    id: 'retro-char-default',
    name: '原始文字 8 層',
    subtitle: 'ACSII_5',
    accent: '#FF007F',
    settings: cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
  },
  {
    id: 'retro-pixel-default',
    name: '原始像素 5×5',
    subtitle: 'ACSII_5 像素',
    accent: '#FFD700',
    settings: {
      ...cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
      mode: 'pixel',
      asciiPixel: {
        unitSize: 10,
        contrast: 15,
        levels: 8,
        layers: createDefaultLayers(),
      },
    },
  },
  {
    id: 'ou-threshold-red',
    name: 'OU 紅黑閾值',
    subtitle: '2_color_trans',
    accent: '#ff2200',
    settings: {
      ...cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
      mode: 'threshold',
      threshold: {
        exposure: 1.3,
        contrast: 0,
        noise: 38,
        threshold: 107,
        lightColor: '#ff2200',
        darkColor: '#000000',
      },
    },
  },
  {
    id: 'dither-purple-default',
    name: '紫灰點陣抖動',
    subtitle: 'dither_2 原色',
    accent: '#A070B0',
    settings: {
      ...cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
      mode: 'dither',
      dither: {
        pixelSize: 3,
        ditherAmount: 1.0,
        contrast: 1.2,
        filterType: 'custom',
        seqStart: 2.0,
        seqEnd: 0.0,
        seqFrames: 12,
      },
    },
  },
  {
    id: 'dither-emerald-gb',
    name: '翡翠電子點陣',
    subtitle: 'GameBoy 4色',
    accent: '#8BAC0F',
    settings: {
      ...cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
      mode: 'dither',
      dither: {
        pixelSize: 3,
        ditherAmount: 1.1,
        contrast: 1.3,
        filterType: 'emerald',
        seqStart: 2.0,
        seqEnd: 0.0,
        seqFrames: 12,
      },
    },
  },
  {
    id: 'jitter-cobalt-blueprint',
    name: '深藍噪波流體',
    subtitle: 'fluid_jitter',
    accent: '#CBEBFF',
    settings: {
      ...cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
      mode: 'jitter',
      jitter: {
        style: 'circle',
        customChars: '.:-=+*#%@',
        size: 3,
        density: 0.74,
        unitScale: 1.2,
        textColor: '#CBEBFF',
        bgColor: '#0A1D5E',
        positionJitter: 0.1,
        dithering: 0.16,
      },
    },
  },
  {
    id: 'acid-lime-char',
    name: '酸性螢光綠',
    subtitle: '文字 8 層',
    accent: '#C5F82A',
    settings: {
      ...cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
      mode: 'char',
      asciiPixel: {
        unitSize: 8,
        contrast: 22,
        levels: 8,
        layers: makeLayersWithColors(
          ['@', '%', '#', '*', '+', '=', '-', '.'],
          [
            {text: '#C5F82A', bg: '#050706'},
            {text: '#B0E022', bg: '#0B1209'},
            {text: '#88C419', bg: '#101C0C'},
            {text: '#619C14', bg: '#162611'},
            {text: '#C5F82A', bg: '#1D3316'},
            {text: '#F4F4F5', bg: '#0A0D09'},
            {text: '#101C0C', bg: '#95CC20'},
            {text: '#050706', bg: '#C5F82A'},
          ]
        ),
      },
    },
  },
  {
    id: 'industrial-grain',
    name: '工業橘白顆粒',
    subtitle: '閾值 + 噪點',
    accent: '#FF4D00',
    settings: {
      ...cloneFilterSettings(DEFAULT_FILTER_SETTINGS),
      mode: 'threshold',
      threshold: {
        exposure: 1.1,
        contrast: 25,
        noise: 42,
        threshold: 120,
        lightColor: '#FF4D00',
        darkColor: '#0E0E11',
      },
    },
  },
];
