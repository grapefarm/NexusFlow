import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, IconButton, Stack } from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';

export type ToastSeverity = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: number;
  message: string;
  severity: ToastSeverity;
  count: number;
}

interface ToastContextValue {
  showToast: (message: string, severity?: ToastSeverity) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
  dismiss: (id: number) => void;
}

const MAX_TOASTS = 3;
const AUTO_HIDE_MS = 4000;

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
  dismiss: () => {},
});

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimer = useCallback((id: number) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer]
  );

  const scheduleAutoHide = useCallback(
    (id: number, severity: ToastSeverity) => {
      clearTimer(id);
      if (severity === 'error') return;
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, AUTO_HIDE_MS);
      timersRef.current.set(id, timer);
    },
    [clearTimer]
  );

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const t of map.values()) {
        clearTimeout(t);
      }
      map.clear();
    };
  }, []);

  const showToast = useCallback(
    (message: string, severity: ToastSeverity = 'info') => {
      setToasts((prev) => {
        const existing = prev.find((t) => t.severity === severity && t.message === message);
        if (existing) {
          scheduleAutoHide(existing.id, severity);
          return prev.map((t) => (t.id === existing.id ? { ...t, count: t.count + 1 } : t));
        }
        const id = nextIdRef.current++;
        scheduleAutoHide(id, severity);
        const created: ToastItem = { id, message, severity, count: 1 };
        const next = [created, ...prev];
        if (next.length > MAX_TOASTS) {
          for (const dropped of next.slice(MAX_TOASTS)) {
            clearTimer(dropped.id);
          }
          return next.slice(0, MAX_TOASTS);
        }
        return next;
      });
    },
    [clearTimer, scheduleAutoHide]
  );

  const value = useMemo<ToastContextValue>(
    () => ({
      showToast,
      success: (msg) => showToast(msg, 'success'),
      error: (msg) => showToast(msg, 'error'),
      warning: (msg) => showToast(msg, 'warning'),
      info: (msg) => showToast(msg, 'info'),
      dismiss,
    }),
    [showToast, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Stack
        spacing={1}
        sx={{
          position: 'fixed',
          top: 60,
          right: 16,
          zIndex: (th) => th.zIndex.snackbar,
          width: { xs: 'calc(100vw - 32px)', sm: 380 },
          pointerEvents: 'none',
        }}
      >
        {toasts.map((item) => (
          <Alert
            key={item.id}
            severity={item.severity}
            variant="filled"
            role={item.severity === 'error' ? 'alert' : 'status'}
            aria-live={item.severity === 'error' ? 'assertive' : 'polite'}
            sx={{
              pointerEvents: 'auto',
              boxShadow: (th) => th.shadows[4],
              alignItems: 'center',
            }}
            action={
              <IconButton
                size="small"
                color="inherit"
                aria-label={t('toast.close')}
                onClick={() => dismiss(item.id)}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            }
          >
            {item.count > 1 ? `${item.message} (×${item.count})` : item.message}
          </Alert>
        ))}
      </Stack>
    </ToastContext.Provider>
  );
};

export const useToast = () => useContext(ToastContext);
