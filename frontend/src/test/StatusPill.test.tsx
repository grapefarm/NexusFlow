import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { StatusPill } from '../components/data/StatusPill';
import { STATUS_MAP } from '../components/data/statusMap';

const theme = createNexusTheme({ density: 'compact', locale: 'en' });

describe('StatusPill', () => {
  it('renders every STATUS_MAP entry with an icon and expected tone', () => {
    for (const [status, config] of Object.entries(STATUS_MAP)) {
      const { container, unmount } = render(
        <I18nextProvider i18n={i18n}>
          <ThemeProvider theme={theme}>
            <StatusPill status={status} />
          </ThemeProvider>
        </I18nextProvider>
      );

      const pill = container.querySelector('[data-status-tone]');
      expect(pill).toHaveAttribute('data-status-tone', config.tone);

      const icon = container.querySelector('svg');
      expect(icon).not.toBeNull();

      const labelEl = container.querySelector('.MuiChip-label');
      expect(labelEl).not.toBeNull();
      if (config.strikethrough) {
        expect(getComputedStyle(labelEl!).textDecorationLine).toBe('line-through');
      } else {
        expect(getComputedStyle(labelEl!).textDecorationLine).not.toBe('line-through');
      }

      unmount();
    }
  });

  it('enforces neutral tone for inventory transactions and item types and distinct icons for Released vs InProgress', () => {
    for (const key of ['OPENING', 'ISSUE', 'FG_RECEIPT', 'Finished', 'SubAssembly', 'RawMaterial']) {
      expect(STATUS_MAP[key].tone).toBe('neutral');
    }
    expect(STATUS_MAP.Released.icon).not.toBe(STATUS_MAP.InProgress.icon);
    expect(STATUS_MAP.Closed.tone).toBe('neutral');
    expect(STATUS_MAP.Cancelled.tone).toBe('neutral');
    expect(STATUS_MAP.Cancelled.strikethrough).toBe(true);
  });
});
