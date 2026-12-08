import React, { useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { useTranslation } from 'react-i18next';
import './theme/fonts-base.css';
import './i18n';
import App from './App';
import { DensityProvider, useDensity } from './context/DensityContext';
import { createNexusTheme } from './theme/createNexusTheme';

const loadLocaleCjkFont = (lang: string) => {
  if (lang === 'ja') {
    return import('./theme/fonts-jp.css');
  }
  return import('./theme/fonts-tc.css');
};

const ThemedApp: React.FC = () => {
  const { i18n } = useTranslation();
  const { density } = useDensity();

  useEffect(() => {
    const lang = i18n.language || 'en';
    document.documentElement.lang = lang;
    void loadLocaleCjkFont(lang);
  }, [i18n.language]);

  const theme = useMemo(
    () => createNexusTheme({ density, locale: i18n.language || 'en' }),
    [density, i18n.language]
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
    <DensityProvider>
      <ThemedApp />
    </DensityProvider>
  </React.StrictMode>
);
