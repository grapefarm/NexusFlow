import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Grid,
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
    api.get<DashboardSummary>('/dashboard/summary').then((res) => setSummary(res.data));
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
    await api.put('/dashboard/shortcuts', { menuCodes: next });
    await refreshUser();
  };

  const kpis = [
    { label: t('dashboard.kpiFinishedSkus'), value: summary?.finishedItems, color: '#0284c7' },
    { label: t('dashboard.kpiActiveWorkOrders'), value: summary?.activeWorkOrders, color: '#059669' },
    { label: t('dashboard.kpiLedgerVouchers'), value: summary?.ledgerEntries, color: '#7c3aed' },
    { label: t('dashboard.kpiAuditEvents'), value: summary?.auditEvents, color: '#d97706' },
  ].filter((kpi) => kpi.value !== null && kpi.value !== undefined);

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 800, color: '#0f172a' }}>
          {t('dashboard.welcome', { name: user?.displayName })}
        </Typography>
        <Typography variant="body2" sx={{ color: '#64748b' }}>
          {t('dashboard.deptRole', { department: user?.department, role: user?.roleName })}
        </Typography>
      </Box>

      <Grid container spacing={2}>
        {kpis.map((kpi) => (
          <Grid item xs={12} sm={6} md={3} key={kpi.label}>
            <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
              <CardContent>
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
                  {kpi.label}
                </Typography>
                <Typography
                  variant="h4"
                  sx={{ fontWeight: 800, color: kpi.color, fontFamily: 'monospace', mt: 0.5 }}
                >
                  {formatNumber(kpi.value, i18n.language, 0)}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        <CardContent>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 2, color: '#0f172a' }}>
            {t('dashboard.pinnedShortcuts')}
          </Typography>
          <Grid container spacing={2}>
            {shortcutMenus.map((menu, idx) => (
              <Grid item xs={12} sm={6} md={4} key={menu.code}>
                <Box
                  sx={{
                    p: 2,
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f8fafc',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#0f172a' }}>
                      {t(`menus.${menu.code}`, { defaultValue: menu.title })}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#64748b', fontFamily: 'monospace' }}>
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
                      sx={{ textTransform: 'none', fontWeight: 700 }}
                    >
                      {t('dashboard.open')}
                    </Button>
                  </Stack>
                </Box>
              </Grid>
            ))}
          </Grid>
        </CardContent>
      </Card>
    </Stack>
  );
};
