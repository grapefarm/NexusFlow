import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { AuthProvider } from '../context/AuthContext';
import { ToastProvider } from '../components/feedback/ToastProvider';
import { ConfirmProvider } from '../components/feedback/ConfirmProvider';
import { OnboardingProvider, getOnboardingStorageKey } from '../context/OnboardingContext';
import { OnboardingQuestCard } from '../components/onboarding/OnboardingQuestCard';
import { emitOnboardingStep } from '../onboarding/events';
import { server } from './setup';

const mockUser = (username: string, roleCode: string, menuCodes: string[]) => ({
  id: 1,
  username,
  displayName: username,
  department: 'Ops',
  email: `${username}@nexusflow.example`,
  roleCode,
  roleName: roleCode,
  allowedMenus: menuCodes.map((code, i) => ({
    id: i + 1,
    code,
    title: code,
    routePath: code === 'BOM_EXPLORER' ? '/bom' : '/ledger',
    icon: 'list',
    sortOrder: i + 1,
  })),
  shortcutCodes: [],
});

const renderOnboarding = async (username: string, roleCode: string, menuCodes: string[]) => {
  localStorage.setItem('nexusflow_token', `token-${username}`);
  server.use(
    http.get('/api/auth/me', () => HttpResponse.json(mockUser(username, roleCode, menuCodes)))
  );

  await i18n.changeLanguage('en');

  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={createNexusTheme({ density: 'compact', locale: 'en' })}>
        <ToastProvider>
          <ConfirmProvider>
            <AuthProvider>
              <OnboardingProvider>
                <MemoryRouter>
                  <OnboardingQuestCard />
                </MemoryRouter>
              </OnboardingProvider>
            </AuthProvider>
          </ConfirmProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nextProvider>
  );
};

describe('OnboardingContext & OnboardingQuestCard', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('updates progress in localStorage on events and supports out-of-order steps with Next highlight', async () => {
    await renderOnboarding('demo.admin', 'ADMIN', ['BOM_EXPLORER', 'LEDGER_REPORT']);

    expect(await screen.findByText('0/6 completed')).toBeInTheDocument();

    act(() => {
      emitOnboardingStep('create_wo');
    });

    expect(await screen.findByText('1/6 completed')).toBeInTheDocument();
    expect(screen.getByTestId('onboarding-step-create_wo')).toHaveAttribute('data-completed', 'true');
    expect(screen.getByTestId('onboarding-step-view_bom')).toHaveAttribute('data-completed', 'false');

    const stored = JSON.parse(localStorage.getItem(getOnboardingStorageKey('demo.admin'))!);
    expect(stored.completedSteps).toEqual(['create_wo']);
  });

  it('isolates onboarding progress between different user accounts', async () => {
    localStorage.setItem(
      getOnboardingStorageKey('demo.admin'),
      JSON.stringify({ completedSteps: ['view_bom', 'create_wo'], dismissed: false, collapsed: false })
    );

    await renderOnboarding('demo.planner', 'PLANNER', ['BOM_EXPLORER']);

    // Planner only has 5 steps (no LEDGER_REPORT) and starts at 0/5 regardless of demo.admin progress
    expect(await screen.findByText('0/5 completed')).toBeInTheDocument();
    expect(localStorage.getItem(getOnboardingStorageKey('demo.planner'))).toBeNull();
  });

  it('requires confirmation before resetting progress and only clears localStorage on confirm', async () => {
    localStorage.setItem(
      getOnboardingStorageKey('demo.admin'),
      JSON.stringify({ completedSteps: ['view_bom'], dismissed: false, collapsed: false })
    );

    const user = userEvent.setup();
    await renderOnboarding('demo.admin', 'ADMIN', ['BOM_EXPLORER', 'LEDGER_REPORT']);

    expect(await screen.findByText('1/6 completed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reset progress/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    // Cancel first -> progress must stay 1/6
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(screen.getByText('1/6 completed')).toBeInTheDocument();

    // Confirm reset -> progress resets to 0/6
    await user.click(screen.getByRole('button', { name: /reset progress/i }));
    await user.click(await screen.findByRole('button', { name: /^reset$/i }));

    await waitFor(() => {
      expect(screen.getByText('0/6 completed')).toBeInTheDocument();
    });
  });

  it('syncs progress across tabs via storage event', async () => {
    await renderOnboarding('demo.admin', 'ADMIN', ['BOM_EXPLORER', 'LEDGER_REPORT']);
    expect(await screen.findByText('0/6 completed')).toBeInTheDocument();

    const key = getOnboardingStorageKey('demo.admin');
    const nextValue = JSON.stringify({
      completedSteps: ['view_bom', 'create_wo', 'release_wo'],
      dismissed: false,
      collapsed: false,
    });
    localStorage.setItem(key, nextValue);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: nextValue }));
    });

    expect(await screen.findByText('3/6 completed')).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
