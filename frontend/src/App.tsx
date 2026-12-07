import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { CircularProgress, Box } from '@mui/material';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppLayout } from './components/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { BomPage } from './pages/BomPage';
import { LedgerPage } from './pages/LedgerPage';
import { AuditPage } from './pages/AuditPage';
import { RbacPage } from './pages/RbacPage';
import { InventoryPage } from './pages/InventoryPage';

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
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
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
    </AuthProvider>
  );
}

export default App;
