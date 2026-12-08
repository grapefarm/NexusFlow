import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { ToastProvider, useToast } from '../components/feedback/ToastProvider';

const Harness = () => {
  const toast = useToast();
  return (
    <div>
      <button type="button" onClick={() => toast.success('Saved A')}>
        Success A
      </button>
      <button type="button" onClick={() => toast.info('Info B')}>
        Info B
      </button>
      <button type="button" onClick={() => toast.warning('Warn C')}>
        Warn C
      </button>
      <button type="button" onClick={() => toast.success('Saved D')}>
        Success D
      </button>
      <button type="button" onClick={() => toast.error('Sticky Error')}>
        Error
      </button>
    </div>
  );
};

const renderToast = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={createNexusTheme({ density: 'compact', locale: 'en' })}>
        <ToastProvider>
          <Harness />
        </ToastProvider>
      </ThemeProvider>
    </I18nextProvider>
  );

describe('ToastProvider', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('caps stack at 3 toasts and deduplicates identical active messages with (×N)', () => {
    renderToast();

    fireEvent.click(screen.getByRole('button', { name: 'Success A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Success A' }));
    expect(screen.getByText('Saved A (×2)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Info B' }));
    fireEvent.click(screen.getByRole('button', { name: 'Warn C' }));
    fireEvent.click(screen.getByRole('button', { name: 'Success D' }));

    const statuses = screen.getAllByRole('status');
    expect(statuses).toHaveLength(3);
    expect(screen.getByText('Saved D')).toBeInTheDocument();
  });

  it('auto-hides non-error toasts after 4000ms while keeping error toasts sticky', () => {
    vi.useFakeTimers();
    renderToast();

    fireEvent.click(screen.getByRole('button', { name: 'Success A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Error' }));

    expect(screen.getByText('Saved A')).toBeInTheDocument();
    const errorAlert = screen.getByRole('alert');
    expect(errorAlert).toHaveTextContent('Sticky Error');
    expect(errorAlert).toHaveAttribute('aria-live', 'assertive');

    act(() => {
      vi.advanceTimersByTime(4050);
    });

    expect(screen.queryByText('Saved A')).not.toBeInTheDocument();
    expect(screen.getByText('Sticky Error')).toBeInTheDocument();
  });
});
