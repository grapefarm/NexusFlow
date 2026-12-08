import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from '@mui/material';
import { useTranslation } from 'react-i18next';

export interface ConfirmOptions {
  title: string;
  description: string;
  details?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setOptions(null);
    resolve?.(confirmed);
  }, []);

  const confirm = useCallback<ConfirmFn>(
    (opts) => {
      if (resolverRef.current) {
        resolverRef.current(false);
        resolverRef.current = null;
      }
      setOptions(opts);
      return new Promise<boolean>((resolve) => {
        resolverRef.current = resolve;
      });
    },
    []
  );

  const value = useMemo(() => confirm, [confirm]);
  const isDanger = options?.tone === 'danger';

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(options)}
        onClose={() => settle(false)}
        maxWidth="xs"
        fullWidth
        aria-labelledby="nx-confirm-title"
        aria-describedby="nx-confirm-desc"
      >
        <DialogTitle id="nx-confirm-title" sx={{ fontWeight: 700 }}>
          {options?.title}
        </DialogTitle>
        <DialogContent>
          <DialogContentText id="nx-confirm-desc" sx={{ color: 'text.secondary' }}>
            {options?.description}
          </DialogContentText>
          {options?.details}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button autoFocus variant="outlined" onClick={() => settle(false)}>
            {options?.cancelLabel ?? t('confirm.cancel')}
          </Button>
          <Button
            variant="contained"
            color={isDanger ? 'error' : 'primary'}
            onClick={() => settle(true)}
          >
            {options?.confirmLabel ?? t('confirm.confirm')}
          </Button>
        </DialogActions>
      </Dialog>
    </ConfirmContext.Provider>
  );
};

export const useConfirm = () => useContext(ConfirmContext);
