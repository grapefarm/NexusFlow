import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { PageGrid } from '../components/PageGrid';
import { PageHeader } from '../components/PageHeader';
import { formatNumber } from '../utils/formatters';

interface DashboardSummary {
  finishedItems: number | null;
  activeWorkOrders: number | null;
  ledgerEntries: number | null;
  auditEvents: number | null;
}

export const DashboardPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);

  useEffect(() => {
    api.get<DashboardSummary>('/dashboard/summary').then((res) => setSummary(res.data)).catch(() => {});
  }, []);

  const shortcutMenus = (user?.shortcutCodes || [])
    .map((code) => user?.allowedMenus.find((m) => m.code === code))
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  const moveShortcut = async (index: number, delta: number) => {
    if (!user) return;
    const next = [...user.shortcutCodes];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    try {
      await api.put('/dashboard/shortcuts', { menuCodes: next });
      await refreshUser();
    } catch {
      // Handled by global API error interceptor
    }
  };

  const kpis = [
    { label: t('dashboard.kpiFinishedSkus'), value: summary?.finishedItems, color: 'accent.600' },
    { label: t('dashboard.kpiActiveWorkOrders'), value: summary?.activeWorkOrders, color: 'semantic.success.solid' },
    { label: t('dashboard.kpiLedgerVouchers'), value: summary?.ledgerEntries, color: 'accent.700' },
    { label: t('dashboard.kpiAuditEvents'), value: summary?.auditEvents, color: 'semantic.warning.solid' },
  ].filter((kpi) => kpi.value !== null && kpi.value !== undefined);

  return (
    <Stack spacing={3}>
      <PageHeader
        title={t('dashboard.welcome', { name: user?.displayName })}
        subtitle={t('dashboard.deptRole', { department: user?.department, role: user?.roleName })}
      />

      <PageGrid columns={{ xs: 1, sm: 2, md: 4 }} gap={2}>
        {kpis.map((kpi) => (
          <Card key={kpi.label}>
            <CardContent>
              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                {kpi.label}
              </Typography>
              <Box sx={{ mt: 0.5 }}>
                <Typography
                  variant="numeric"
                  sx={{ fontSize: '1.75rem', fontWeight: 700, color: kpi.color }}
                >
                  {formatNumber(kpi.value, i18n.language, 0)}
                </Typography>
              </Box>
            </CardContent>
          </Card>
        ))}
      </PageGrid>

      <Card>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 2, color: 'text.primary' }}>
            {t('dashboard.pinnedShortcuts')}
          </Typography>
          <PageGrid columns={{ xs: 1, sm: 2, md: 3 }} gap={2}>
            {shortcutMenus.map((menu, idx) => (
              <Box
                key={menu.code}
                sx={{
                  p: 2,
                  borderRadius: 1.5,
                  border: (th) => `1px solid ${th.palette.divider}`,
                  backgroundColor: 'neutral.50',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 500, color: 'text.primary' }}>
                    {t(`menus.${menu.code}`, { defaultValue: menu.title })}
                  </Typography>
                  <Typography variant="code" sx={{ fontSize: '0.75rem', color: 'text.secondary' }}>
                    {menu.routePath}
                  </Typography>
                </Box>
                <Stack direction="row" alignItems="center">
                  <IconButton size="small" disabled={idx === 0} onClick={() => moveShortcut(idx, -1)}>
                    <ArrowUpwardIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    disabled={idx === shortcutMenus.length - 1}
                    onClick={() => moveShortcut(idx, 1)}
                  >
                    <ArrowDownwardIcon fontSize="small" />
                  </IconButton>
                  <Button
                    size="small"
                    endIcon={<OpenInNewIcon fontSize="small" />}
                    onClick={() => navigate(menu.routePath)}
                  >
                    {t('dashboard.open')}
                  </Button>
                </Stack>
              </Box>
            ))}
          </PageGrid>
        </CardContent>
      </Card>
    </Stack>
  );
};
