export const tokens = {
  color: {
    neutral: {
      0: '#FFFFFF',
      50: '#FAFAFA',
      100: '#F5F5F5',
      200: '#EBEBEB',
      300: '#E0E0E0',
      400: '#C2C2C2',
      500: '#8F8F8F',
      600: '#666666',
      700: '#4D4D4D',
      800: '#2E2E2E',
      900: '#171717',
      950: '#0A0A0A',
    },
    accent: {
      50: '#EDF4FF',
      100: '#D6E6FF',
      500: '#2B7FFF',
      600: '#0B63E5',
      700: '#0A4FB8',
    },
    semantic: {
      success: {
        text: '#0F7A37',
        bg: '#E7F6EC',
        border: '#A7DDB8',
        solid: '#16803C',
      },
      warning: {
        text: '#8A4B00',
        bg: '#FFF3DC',
        border: '#F2CC8F',
        solid: '#D98200',
      },
      danger: {
        text: '#C0261C',
        bg: '#FDEBEA',
        border: '#F4B4B0',
        solid: '#D92D20',
      },
      info: {
        text: '#0A4FB8',
        bg: '#EDF4FF',
        border: '#B9D3FF',
        solid: '#0B63E5',
      },
    },
  },
  typography: {
    fontStack: {
      en: '"Inter Variable", "Inter", "Noto Sans TC", "Noto Sans JP", system-ui, -apple-system, "Segoe UI", sans-serif',
      'zh-TW': '"Inter Variable", "Inter", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, -apple-system, "Segoe UI", sans-serif',
      ja: '"Inter Variable", "Inter", "Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", "Meiryo", system-ui, -apple-system, "Segoe UI", sans-serif',
    },
    monoStack: '"JetBrains Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace',
    numericFeatures: '"tnum", "zero"',
    scale: {
      h1: { size: 24, lineHeight: 32, weight: 700 },
      h2: { size: 20, lineHeight: 28, weight: 700 },
      h3: { size: 16, lineHeight: 24, weight: 500 },
      subtitle1: { size: 16, lineHeight: 24, weight: 500 },
      h4: { size: 15, lineHeight: 22, weight: 500 },
      h5: { size: 14, lineHeight: 20, weight: 500 },
      h6: { size: 13, lineHeight: 18, weight: 500 },
      body1: { size: 14, lineHeight: 22, lineHeightJa: 24, weight: 400 },
      body2: { sizeCompact: 13, lineHeightCompact: 20, sizeComfortable: 14, lineHeightComfortable: 24, weight: 400 },
      caption: { size: 12, lineHeight: 16, weight: 400 },
      button: { weight: 500, textTransform: 'none' as const },
    },
  },
  spacing: {
    base: 4,
    muiSpacingUnit: 8,
  },
  radius: {
    sm: 4,
    md: 6,
    lg: 8,
    xl: 12,
  },
  elevation: {
    overlay: '0 8px 24px rgba(0,0,0,.12)',
  },
  layout: {
    sidebarExpanded: 224,
    sidebarCollapsed: 56,
    topBar: 48,
    contentMaxWidth: 1600,
  },
  density: {
    compact: {
      rowH: 32,
      headH: 32,
      cellPy: 6,
      cellPx: 12,
      control: 32,
      controlSm: 28,
      toolbar: 40,
      fontSize: 13,
      lineHeight: 20,
    },
    comfortable: {
      rowH: 44,
      headH: 40,
      cellPy: 10,
      cellPx: 16,
      control: 40,
      controlSm: 32,
      toolbar: 48,
      fontSize: 14,
      lineHeight: 24,
    },
    jaLineHeightBonus: 2,
  },
  motion: {
    duration: {
      instant: 100,
      fast: 160,
      base: 240,
      celebrate: 400,
    },
    easing: {
      standard: 'cubic-bezier(0.2, 0, 0, 1)',
    },
  },
} as const;

export type DensityMode = keyof typeof tokens.density & ('compact' | 'comfortable');
export type SemanticTone = keyof typeof tokens.color.semantic;
