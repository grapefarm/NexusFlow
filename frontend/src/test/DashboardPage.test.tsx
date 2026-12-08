import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
import { OnboardingProvider } from '../context/OnboardingContext';
import { DashboardPage } from '../pages/DashboardPage';
import { server } from './setup';

const renderDashboard = async (roleCode: string, menuCodes: string[]) => {
  localStorage.setItem('nexusflow_token', `token-${roleCode}`);
  server.use(
    http.get('/api/auth/me', () =>
      HttpResponse.json({
        id: 1,
        username: `demo.${roleCode.toLowerCase()}`,
        displayName: roleCode,
        department: 'Dept',
        email: `${roleCode}@nexusflow.example`,
        roleCode,
        roleName: roleCode,
        allowedMenus: menuCodes.map((code, i) => ({
          id: i + 1,
          code,
          title: code,
          routePath: `/${code.toLowerCase()}`,
          icon: 'list',
          sortOrder: i + 1,
        })),
        shortcutCodes: [],
      })
    )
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
                  <DashboardPage />
                </MemoryRouter>
              </OnboardingProvider>
            </AuthProvider>
          </ConfirmProvider>
        </ToastProvider>
      </ThemeProvider>
    </I18nextProvider>
  );
};

describe('DashboardPage KPI & RBAC', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders shortage KPI card as danger when shortage > 0 and neutral when shortage === 0', async () => {
    server.use(
      http.get('/api/dashboard/summary', () =>
        HttpResponse.json({ finishedItems: 2, activeWorkOrders: 2, ledgerEntries: 8, auditEvents: 10 })
      ),
      http.get('/api/bom/work-orders', () =>
        HttpResponse.json([
          { id: 1, orderNo: 'WO-1', status: 'Planned' },
          { id: 2, orderNo: 'WO-2', status: 'InProgress' },
        ])
      ),
      http.post('/api/mrp/shortage', () =>
        HttpResponse.json({ calculatedAt: '2026-12-08T00:00:00Z', workOrderCount: 2, shortageItemCount: 3, items: [] })
      )
    );

    const { unmount } = await renderDashboard('ADMIN', ['DASHBOARD', 'BOM_EXPLORER', 'LEDGER_REPORT', 'AUDIT_LOGS']);
    const dangerCard = await screen.findByTestId('kpi-shortage-card');
    expect(dangerCard).toHaveAttribute('data-tone', 'danger');
    unmount();

    server.use(
      http.post('/api/mrp/shortage', () =>
        HttpResponse.json({ calculatedAt: '2026-12-08T00:00:00Z', workOrderCount: 2, shortageItemCount: 0, items: [] })
      )
    );

    await renderDashboard('ADMIN', ['DASHBOARD', 'BOM_EXPLORER', 'LEDGER_REPORT', 'AUDIT_LOGS']);
    const neutralCard = await screen.findByTestId('kpi-shortage-card');
    expect(neutralCard).toHaveAttribute('data-tone', 'neutral');
  });

  it('shows — without global toast when /mrp/shortage fails', async () => {
    server.use(
      http.get('/api/dashboard/summary', () =>
        HttpResponse.json({ finishedItems: 2, activeWorkOrders: 1, ledgerEntries: 8, auditEvents: 10 })
      ),
      http.get('/api/bom/work-orders', () =>
        HttpResponse.json([{ id: 1, orderNo: 'WO-1', status: 'Released' }])
      ),
      http.post('/api/mrp/shortage', () => HttpResponse.json({ message: 'fail' }, { status: 500 }))
    );

    await renderDashboard('ADMIN', ['DASHBOARD', 'BOM_EXPLORER', 'LEDGER_REPORT', 'AUDIT_LOGS']);
    const shortageCard = await screen.findByTestId('kpi-shortage-card');
    expect(shortageCard).toHaveTextContent('—');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('hides both onboarding quest card and shortage KPI card for finance role', async () => {
    server.use(
      http.get('/api/dashboard/summary', () =>
        HttpResponse.json({ finishedItems: null, activeWorkOrders: null, ledgerEntries: 8, auditEvents: null })
      )
    );

    await renderDashboard('FINANCE', ['DASHBOARD', 'LEDGER_REPORT', 'INVENTORY_INQUIRY']);

    await waitFor(() => {
      expect(screen.getByTestId('kpi-ledger-card')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('onboarding-quest-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('kpi-shortage-card')).not.toBeInTheDocument();
  });

  it('shows error state with retry button when /dashboard/summary fails and empty state when all KPIs are 0', async () => {
    server.use(
      http.get('/api/dashboard/summary', () => HttpResponse.json({ message: 'Server error' }, { status: 500 })),
      http.get('/api/bom/work-orders', () => HttpResponse.json([]))
    );

    const user = userEvent.setup();
    await renderDashboard('ADMIN', ['DASHBOARD', 'BOM_EXPLORER', 'LEDGER_REPORT', 'AUDIT_LOGS']);

    expect(await screen.findByTestId('dashboard-error-state')).toBeInTheDocument();
    expect(screen.queryByTestId('dashboard-empty-state')).not.toBeInTheDocument();

    // Retry recovers into genuine zero-data empty state
    server.use(
      http.get('/api/dashboard/summary', () =>
        HttpResponse.json({ finishedItems: 2, activeWorkOrders: 0, ledgerEntries: 0, auditEvents: 0 })
      )
    );

    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect(await screen.findByTestId('dashboard-empty-state')).toBeInTheDocument();
  });
});
