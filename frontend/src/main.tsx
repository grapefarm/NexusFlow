import React, { useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import { CssBaseline, ThemeProvider, createTheme } from '@mui/material';
import { enUS, jaJP, zhTW } from '@mui/material/locale';
import { useTranslation } from 'react-i18next';
import './i18n';
import App from './App';

const getMuiLocale = (lang: string) => {
  if (lang === 'zh-TW') return zhTW;
  if (lang === 'ja') return jaJP;
  return enUS;
};

const ThemedApp: React.FC = () => {
  const { i18n } = useTranslation();

  const theme = useMemo(
    () =>
      createTheme(
        {
          palette: {
            primary: { main: '#0284c7' },
            success: { main: '#059669' },
            background: { default: '#f8fafc' },
          },
          typography: {
            fontFamily: '"Inter", "Noto Sans TC", "Noto Sans JP", "Segoe UI", system-ui, -apple-system, sans-serif',
          },
        },
        getMuiLocale(i18n.language)
      ),
    [i18n.language]
  );

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <App />
    </ThemeProvider>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemedApp />
  </React.StrictMode>
);
