import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { ConfirmProvider, useConfirm } from '../components/feedback/ConfirmProvider';

const Harness = () => {
  const confirm = useConfirm();
  const [result, setResult] = useState<string>('idle');

  return (
    <div>
      <button
        type="button"
        onClick={async () => {
          const ok = await confirm({
            title: 'Cancel Work Order?',
            description: 'Cannot be undone.',
            confirmLabel: 'Confirm Cancel',
            cancelLabel: 'Keep',
            tone: 'danger',
          });
          setResult(ok ? 'confirmed' : 'cancelled');
        }}
      >
        Open Danger
      </button>
      <span data-testid="confirm-result">{result}</span>
    </div>
  );
};

const renderWithProviders = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={createNexusTheme({ density: 'compact', locale: 'en' })}>
        <ConfirmProvider>
          <Harness />
        </ConfirmProvider>
      </ThemeProvider>
    </I18nextProvider>
  );

describe('ConfirmProvider', () => {
  it('resolves false when cancel button is clicked', async () => {
    const user = userEvent.setup();
    renderWithProviders();

    await user.click(screen.getByRole('button', { name: 'Open Danger' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await waitFor(() => {
      expect(screen.getByTestId('confirm-result')).toHaveTextContent('cancelled');
    });
  });

  it('resolves true when confirm button is clicked', async () => {
    const user = userEvent.setup();
    renderWithProviders();

    await user.click(screen.getByRole('button', { name: 'Open Danger' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Confirm Cancel' }));
    await waitFor(() => {
      expect(screen.getByTestId('confirm-result')).toHaveTextContent('confirmed');
    });
  });

  it('resolves false when Escape is pressed', async () => {
    const user = userEvent.setup();
    renderWithProviders();

    await user.click(screen.getByRole('button', { name: 'Open Danger' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.getByTestId('confirm-result')).toHaveTextContent('cancelled');
    });
  });
});
