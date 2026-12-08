import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { DensityMode } from '../theme/tokens';

const DENSITY_STORAGE_KEY = 'nexusflow_density';

interface DensityContextValue {
  density: DensityMode;
  setDensity: (mode: DensityMode) => void;
  toggleDensity: () => void;
}

const DensityContext = createContext<DensityContextValue>({
  density: 'compact',
  setDensity: () => {},
  toggleDensity: () => {},
});

const readInitialDensity = (): DensityMode => {
  try {
    const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (saved === 'comfortable' || saved === 'compact') {
      return saved;
    }
  } catch {
    // ignore storage access errors
  }
  return 'compact';
};

export const DensityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [density, setDensityState] = useState<DensityMode>(readInitialDensity);

  const setDensity = useCallback((mode: DensityMode) => {
    setDensityState(mode);
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, mode);
    } catch {
      // ignore storage access errors
    }
  }, []);

  const toggleDensity = useCallback(() => {
    setDensity(density === 'compact' ? 'comfortable' : 'compact');
  }, [density, setDensity]);

  const value = useMemo(
    () => ({ density, setDensity, toggleDensity }),
    [density, setDensity, toggleDensity]
  );

  return (
    <DensityContext.Provider value={value}>
      {children}
    </DensityContext.Provider>
  );
};

export const useDensity = () => useContext(DensityContext);
