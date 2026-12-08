import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@mui/material';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { createNexusTheme } from '../theme/createNexusTheme';
import { AuthProvider } from '../context/AuthContext';
import { LoginPage } from '../pages/LoginPage';
import { server } from './setup';

const renderLogin = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={createNexusTheme({ density: 'compact', locale: 'en' })}>
        <AuthProvider>
          <MemoryRouter initialEntries={['/login']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/" element={<div data-testid="dashboard-home">Dashboard Home</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    </I18nextProvider>
  );

describe('LoginPage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows localized error message inside form on 401 failure', async () => {
    await i18n.changeLanguage('en');
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json(
          { code: 'INVALID_CREDENTIALS', message: 'Invalid username or password.' },
          { status: 401 }
        )
      )
    );

    const user = userEvent.setup();
    renderLogin();

    await user.type(screen.getByLabelText(/username/i), 'wrong');
    await user.type(screen.getByLabelText(/password/i), 'wrong');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid username or password/i);
    expect(screen.queryByTestId('dashboard-home')).not.toBeInTheDocument();
  });

  it('fills demo.admin credentials without auto-submitting when VITE_DEMO_MODE=true and navigates on submit', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'true');
    await i18n.changeLanguage('en');

    server.use(
      http.post('/api/auth/login', async ({ request }) => {
        const body = (await request.json()) as { username?: string; password?: string };
        if (body.username !== 'demo.admin' || body.password !== 'Demo@1234') {
          return HttpResponse.json({ code: 'INVALID_CREDENTIALS' }, { status: 401 });
        }
        return HttpResponse.json({
          token: 'test-jwt-token',
          user: {
            id: 1,
            username: 'demo.admin',
            displayName: 'Alex Chen',
            department: 'IT',
            email: 'alex@nexusflow.example',
            roleCode: 'ADMIN',
            roleName: 'Administrator',
            allowedMenus: [],
            shortcuts: [],
          },
        });
      })
    );

    const user = userEvent.setup();
    renderLogin();

    const fillBtn = screen.getByRole('button', { name: /fill demo admin/i });
    await user.click(fillBtn);

    // Must fill without auto-submitting
    expect(screen.getByLabelText(/username/i)).toHaveValue('demo.admin');
    expect(screen.getByLabelText(/password/i)).toHaveValue('Demo@1234');
    expect(screen.queryByTestId('dashboard-home')).not.toBeInTheDocument();

    // Now submit manually
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-home')).toBeInTheDocument();
    });
    expect(localStorage.getItem('nexusflow_token')).toBe('test-jwt-token');
  });

  it('hides demo section when VITE_DEMO_MODE is not true', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'false');
    await i18n.changeLanguage('en');

    renderLogin();

    expect(screen.queryByRole('button', { name: /fill demo admin/i })).not.toBeInTheDocument();
  });
});
