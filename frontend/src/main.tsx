import React, { useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { useTranslation } from 'react-i18next';
import './theme/fonts-base.css';
import tcFontUrl from './theme/fonts-tc.css?url';
import jpFontUrl from './theme/fonts-jp.css?url';
import './i18n';
import App from './App';
import { DensityProvider, useDensity } from './context/DensityContext';
import { createNexusTheme } from './theme/createNexusTheme';

const syncLocaleFontLink = (lang: string) => {
  const href = lang === 'ja' ? jpFontUrl : tcFontUrl;
  let link = document.querySelector<HTMLLinkElement>('link[data-nx-font]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.setAttribute('data-nx-font', 'true');
    document.head.appendChild(link);
  }
  if (link.getAttribute('href') !== href) {
    link.setAttribute('href', href);
  }
};

const ThemedApp: React.FC = () => {
  const { i18n } = useTranslation();
  const { density } = useDensity();

  useEffect(() => {
    const lang = i18n.language || 'en';
    document.documentElement.lang = lang;
    syncLocaleFontLink(lang);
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
