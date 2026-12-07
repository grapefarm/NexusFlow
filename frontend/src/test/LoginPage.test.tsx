import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../i18n';
import { AuthProvider } from '../context/AuthContext';
import { LoginPage } from '../pages/LoginPage';
import { server } from './setup';

const renderLogin = () =>
  render(
    <I18nextProvider i18n={i18n}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div data-testid="dashboard-home">Dashboard Home</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </I18nextProvider>
  );

describe('LoginPage', () => {
  it('shows localized error message on 401 failure', async () => {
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

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /invalid credentials/i
    );
    expect(screen.queryByTestId('dashboard-home')).not.toBeInTheDocument();
  });

  it('stores token and navigates to / on successful login', async () => {
    await i18n.changeLanguage('en');
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({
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
        })
      )
    );

    const user = userEvent.setup();
    renderLogin();

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByTestId('dashboard-home')).toBeInTheDocument();
    });
    expect(localStorage.getItem('nexusflow_token')).toBe('test-jwt-token');
  });
});
