import React, { useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { useTranslation } from 'react-i18next';
import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/noto-sans-tc/400.css';
import '@fontsource/noto-sans-tc/500.css';
import '@fontsource/noto-sans-tc/700.css';
import '@fontsource/noto-sans-jp/400.css';
import '@fontsource/noto-sans-jp/500.css';
import '@fontsource/noto-sans-jp/700.css';
import './i18n';
import App from './App';
import { DensityProvider, useDensity } from './context/DensityContext';
import { createNexusTheme } from './theme/createNexusTheme';

const ThemedApp: React.FC = () => {
  const { i18n } = useTranslation();
  const { density } = useDensity();

  useEffect(() => {
    document.documentElement.lang = i18n.language || 'en';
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
