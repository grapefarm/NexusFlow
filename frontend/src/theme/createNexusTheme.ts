import type React from 'react';
import { createTheme } from '@mui/material/styles';
import { enUS, jaJP, zhTW } from '@mui/material/locale';
import { tokens, type DensityMode } from './tokens';

declare module '@mui/material/styles' {
  interface Palette {
    neutral: typeof tokens.color.neutral;
    accent: typeof tokens.color.accent;
    semantic: typeof tokens.color.semantic;
  }
  interface PaletteOptions {
    neutral?: typeof tokens.color.neutral;
    accent?: typeof tokens.color.accent;
    semantic?: typeof tokens.color.semantic;
  }
  interface TypographyVariants {
    numeric: React.CSSProperties;
    code: React.CSSProperties;
  }
  interface TypographyVariantsOptions {
    numeric?: React.CSSProperties;
    code?: React.CSSProperties;
  }
}

declare module '@mui/material/Typography' {
  interface TypographyPropsVariantOverrides {
    numeric: true;
    code: true;
  }
}

const getMuiLocale = (lang: string) => {
  if (lang === 'zh-TW') return zhTW;
  if (lang === 'ja') return jaJP;
  return enUS;
};

const getFontFamily = (lang: string) => {
  if (lang === 'ja') return tokens.typography.fontStack.ja;
  if (lang === 'zh-TW') return tokens.typography.fontStack['zh-TW'];
  return tokens.typography.fontStack.en;
};

export interface CreateNexusThemeParams {
  density: DensityMode;
  locale: string;
}

export const createNexusTheme = ({ density, locale }: CreateNexusThemeParams) => {
  const d = tokens.density[density];
  const isJa = locale === 'ja';
  const cellLineHeight = d.lineHeight + (isJa ? tokens.density.jaLineHeightBonus : 0);
  const body2Size = density === 'compact'
    ? tokens.typography.scale.body2.sizeCompact
    : tokens.typography.scale.body2.sizeComfortable;
  const body2LineHeight = (density === 'compact'
    ? tokens.typography.scale.body2.lineHeightCompact
    : tokens.typography.scale.body2.lineHeightComfortable) + (isJa ? tokens.density.jaLineHeightBonus : 0);

  return createTheme(
    {
      palette: {
        mode: 'light',
        primary: {
          main: tokens.color.neutral[900],
          dark: tokens.color.neutral[950],
          light: tokens.color.neutral[700],
          contrastText: tokens.color.neutral[0],
        },
        secondary: {
          main: tokens.color.accent[600],
          dark: tokens.color.accent[700],
          light: tokens.color.accent[500],
          contrastText: tokens.color.neutral[0],
        },
        success: {
          main: tokens.color.semantic.success.solid,
          light: tokens.color.semantic.success.bg,
          dark: tokens.color.semantic.success.text,
          contrastText: tokens.color.neutral[0],
        },
        warning: {
          main: tokens.color.semantic.warning.solid,
          light: tokens.color.semantic.warning.bg,
          dark: tokens.color.semantic.warning.text,
          contrastText: tokens.color.neutral[0],
        },
        error: {
          main: tokens.color.semantic.danger.solid,
          light: tokens.color.semantic.danger.bg,
          dark: tokens.color.semantic.danger.text,
          contrastText: tokens.color.neutral[0],
        },
        info: {
          main: tokens.color.semantic.info.solid,
          light: tokens.color.semantic.info.bg,
          dark: tokens.color.semantic.info.text,
          contrastText: tokens.color.neutral[0],
        },
        background: {
          default: tokens.color.neutral[50],
          paper: tokens.color.neutral[0],
        },
        text: {
          primary: tokens.color.neutral[900],
          secondary: tokens.color.neutral[600],
          disabled: tokens.color.neutral[400],
        },
        divider: tokens.color.neutral[200],
        neutral: tokens.color.neutral,
        accent: tokens.color.accent,
        semantic: tokens.color.semantic,
      },
      shape: {
        borderRadius: tokens.radius.md,
      },
      typography: {
        fontFamily: getFontFamily(locale),
        h1: {
          fontSize: tokens.typography.scale.h1.size,
          lineHeight: `${tokens.typography.scale.h1.lineHeight}px`,
          fontWeight: tokens.typography.scale.h1.weight,
        },
        h2: {
          fontSize: tokens.typography.scale.h2.size,
          lineHeight: `${tokens.typography.scale.h2.lineHeight}px`,
          fontWeight: tokens.typography.scale.h2.weight,
        },
        h3: {
          fontSize: tokens.typography.scale.h3.size,
          lineHeight: `${tokens.typography.scale.h3.lineHeight}px`,
          fontWeight: tokens.typography.scale.h3.weight,
        },
        subtitle1: {
          fontSize: tokens.typography.scale.subtitle1.size,
          lineHeight: `${tokens.typography.scale.subtitle1.lineHeight}px`,
          fontWeight: tokens.typography.scale.subtitle1.weight,
        },
        h4: {
          fontSize: tokens.typography.scale.h4.size,
          lineHeight: `${tokens.typography.scale.h4.lineHeight}px`,
          fontWeight: tokens.typography.scale.h4.weight,
        },
        h5: {
          fontSize: tokens.typography.scale.h5.size,
          lineHeight: `${tokens.typography.scale.h5.lineHeight}px`,
          fontWeight: tokens.typography.scale.h5.weight,
        },
        h6: {
          fontSize: tokens.typography.scale.h6.size,
          lineHeight: `${tokens.typography.scale.h6.lineHeight}px`,
          fontWeight: tokens.typography.scale.h6.weight,
        },
        body1: {
          fontSize: tokens.typography.scale.body1.size,
          lineHeight: `${isJa ? tokens.typography.scale.body1.lineHeightJa : tokens.typography.scale.body1.lineHeight}px`,
          fontWeight: tokens.typography.scale.body1.weight,
        },
        body2: {
          fontSize: body2Size,
          lineHeight: `${body2LineHeight}px`,
          fontWeight: tokens.typography.scale.body2.weight,
        },
        caption: {
          fontSize: tokens.typography.scale.caption.size,
          lineHeight: `${tokens.typography.scale.caption.lineHeight}px`,
          fontWeight: tokens.typography.scale.caption.weight,
        },
        button: {
          fontWeight: tokens.typography.scale.button.weight,
          textTransform: tokens.typography.scale.button.textTransform,
        },
        numeric: {
          fontVariantNumeric: 'tabular-nums slashed-zero',
        },
        code: {
          fontFamily: tokens.typography.monoStack,
          fontVariantNumeric: 'tabular-nums',
        },
      },
      components: {
        MuiTypography: {
          defaultProps: {
            variantMapping: {
              numeric: 'span',
              code: 'span',
            },
          },
        },
        MuiPaper: {
          styleOverrides: {
            root: ({ ownerState }) =>
              ownerState.variant === 'outlined'
                ? {
                    border: `1px solid ${tokens.color.neutral[200]}`,
                    backgroundImage: 'none',
                  }
                : {
                    backgroundImage: 'none',
                  },
          },
        },
        MuiCard: {
          defaultProps: {
            elevation: 0,
          },
          styleOverrides: {
            root: {
              borderRadius: tokens.radius.lg,
              border: `1px solid ${tokens.color.neutral[200]}`,
            },
          },
        },
        MuiButton: {
          defaultProps: {
            disableElevation: true,
          },
          styleOverrides: {
            root: {
              textTransform: 'none',
              fontWeight: tokens.typography.scale.button.weight,
              borderRadius: tokens.radius.md,
              minHeight: d.control,
            },
            sizeSmall: {
              minHeight: d.controlSm,
              paddingTop: 2,
              paddingBottom: 2,
            },
            containedPrimary: {
              backgroundColor: tokens.color.neutral[900],
              color: tokens.color.neutral[0],
              '&:hover': {
                backgroundColor: tokens.color.neutral[800],
              },
            },
            containedInherit: {
              backgroundColor: tokens.color.neutral[900],
              color: tokens.color.neutral[0],
              '&:hover': {
                backgroundColor: tokens.color.neutral[800],
              },
            },
            outlinedPrimary: {
              borderColor: tokens.color.neutral[300],
              color: tokens.color.neutral[900],
              '&:hover': {
                borderColor: tokens.color.neutral[400],
                backgroundColor: tokens.color.neutral[50],
              },
            },
          },
        },
        MuiTextField: {
          defaultProps: {
            size: 'small',
          },
        },
        MuiOutlinedInput: {
          styleOverrides: {
            root: {
              borderRadius: tokens.radius.md,
              '& .MuiOutlinedInput-notchedOutline': {
                borderColor: tokens.color.neutral[300],
              },
              '&:hover .MuiOutlinedInput-notchedOutline': {
                borderColor: tokens.color.neutral[400],
              },
              '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                borderColor: tokens.color.accent[600],
                boxShadow: `0 0 0 3px ${tokens.color.accent[100]}`,
              },
            },
            inputSizeSmall: {
              paddingTop: density === 'compact' ? 5 : 8,
              paddingBottom: density === 'compact' ? 5 : 8,
            },
          },
        },
        MuiTable: {
          defaultProps: {
            size: 'small',
          },
        },
        MuiTableCell: {
          styleOverrides: {
            root: {
              height: d.rowH,
              padding: `${d.cellPy}px ${d.cellPx}px`,
              fontSize: d.fontSize,
              lineHeight: `${cellLineHeight}px`,
              borderColor: tokens.color.neutral[200],
            },
            head: {
              height: d.headH,
              backgroundColor: tokens.color.neutral[100],
              color: tokens.color.neutral[700],
              fontWeight: 500,
              whiteSpace: 'nowrap',
            },
          },
        },
        MuiChip: {
          styleOverrides: {
            root: {
              borderRadius: tokens.radius.sm,
              fontWeight: 500,
            },
          },
        },
        MuiAppBar: {
          defaultProps: {
            elevation: 0,
            color: 'inherit',
          },
          styleOverrides: {
            root: {
              height: tokens.layout.topBar,
              backgroundColor: tokens.color.neutral[0],
              color: tokens.color.neutral[900],
              borderBottom: `1px solid ${tokens.color.neutral[200]}`,
            },
          },
        },
        MuiDrawer: {
          styleOverrides: {
            paper: {
              backgroundColor: tokens.color.neutral[0],
              color: tokens.color.neutral[900],
              borderRight: `1px solid ${tokens.color.neutral[200]}`,
            },
          },
        },
      },
    },
    getMuiLocale(locale)
  );
};
