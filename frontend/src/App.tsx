import React, { Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { CircularProgress, Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { AuthProvider, useAuth } from './context/AuthContext';
import { OnboardingProvider } from './context/OnboardingContext';
import { ToastProvider, useToast } from './components/feedback/ToastProvider';
import { ConfirmProvider } from './components/feedback/ConfirmProvider';
import { registerApiErrorHandler, registerUnauthorizedHandler } from './services/api';
import { getApiErrorMessage } from './utils/errorHandling';
import { AppLayout } from './components/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { BomPage } from './pages/BomPage';
import { LedgerPage } from './pages/LedgerPage';
import { AuditPage } from './pages/AuditPage';
import { RbacPage } from './pages/RbacPage';
import { InventoryPage } from './pages/InventoryPage';

const DevUiShowcasePage = import.meta.env.DEV
  ? React.lazy(() => import('./pages/DevUiShowcasePage').then((m) => ({ default: m.DevUiShowcasePage })))
  : null;

const SessionWatcher: React.FC = () => {
  const { logout } = useAuth();
  const toast = useToast();
  const { t } = useTranslation();
  const navigate = useNavigate();

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      toast.error(t('errors.UNAUTHORIZED'));
      logout();
      navigate('/login', { replace: true });
    });
    registerApiErrorHandler((err) => {
      toast.error(getApiErrorMessage(err, t));
    });
    return () => {
      registerUnauthorizedHandler(null);
      registerApiErrorHandler(null);
    };
  }, [logout, navigate, t, toast]);

  return null;
};

const ProtectedRoute: React.FC<{ children: React.ReactNode; requiredMenuCode?: string }> = ({
  children,
  requiredMenuCode,
}) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (requiredMenuCode && !user.allowedMenus.some((m) => m.code === requiredMenuCode)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
};

export function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AuthProvider>
          <OnboardingProvider>
            <BrowserRouter>
            <SessionWatcher />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              {import.meta.env.DEV && DevUiShowcasePage && (
                <Route
                  path="/_ui"
                  element={
                    <Suspense
                      fallback={
                        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                          <CircularProgress />
                        </Box>
                      }
                    >
                      <DevUiShowcasePage />
                    </Suspense>
                  }
                />
              )}
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DashboardPage />} />
                <Route
                  path="bom"
                  element={
                    <ProtectedRoute requiredMenuCode="BOM_EXPLORER">
                      <BomPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="inventory"
                  element={
                    <ProtectedRoute requiredMenuCode="INVENTORY_INQUIRY">
                      <InventoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="ledger"
                  element={
                    <ProtectedRoute requiredMenuCode="LEDGER_REPORT">
                      <LedgerPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="audit"
                  element={
                    <ProtectedRoute requiredMenuCode="AUDIT_LOGS">
                      <AuditPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="rbac"
                  element={
                    <ProtectedRoute requiredMenuCode="RBAC_ADMIN">
                      <RbacPage />
                    </ProtectedRoute>
                  }
                />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </BrowserRouter>
          </OnboardingProvider>
        </AuthProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}

export default App;
