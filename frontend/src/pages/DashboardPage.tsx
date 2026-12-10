import React, { useCallback, useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { PageGrid } from '../components/PageGrid';
import { PageHeader } from '../components/PageHeader';
import { CardSkeleton } from '../components/feedback/CardSkeleton';
import { StatusPill } from '../components/data/StatusPill';
import { DataTable, type DataTableColumn } from '../components/data/DataTable';
import { EmptyState } from '../components/data/EmptyState';
import { OnboardingQuestCard } from '../components/onboarding/OnboardingQuestCard';
import { useOnboarding } from '../context/OnboardingContext';
import { formatNumber, getBusinessMonthRange } from '../utils/formatters';
import type { MenuItemDto, MrpShortageResponse, WorkOrder } from '../types/portal';

interface DashboardSummary {
  finishedItems: number | null;
  activeWorkOrders: number | null;
  ledgerEntries: number | null;
  auditEvents: number | null;
}

interface WorkOrderStatusCounts {
  Planned: number;
  Released: number;
  InProgress: number;
}

export const DashboardPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { hasQuestAccess, dismissed } = useOnboarding();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryError, setSummaryError] = useState(false);
  const [woCounts, setWoCounts] = useState<WorkOrderStatusCounts>({
    Planned: 0,
    Released: 0,
    InProgress: 0,
  });
  const [shortageCount, setShortageCount] = useState<number | null>(null);
  const [shortageError, setShortageError] = useState(false);

  const username = user?.username;
  const hasBomExplorer = Boolean(user?.allowedMenus.some((m) => m.code === 'BOM_EXPLORER'));

  const loadDashboard = useCallback(async (isActiveRef?: { current: boolean }) => {
    if (!username) return;
    setLoading(true);
    setSummaryError(false);
    setShortageError(false);

    try {
      const summaryPromise = api.get<DashboardSummary>('/dashboard/summary');
      const workOrdersPromise = hasBomExplorer
        ? api.get<WorkOrder[]>('/bom/work-orders')
        : Promise.resolve(null);

      const [summaryRes, woRes] = await Promise.all([summaryPromise, workOrdersPromise]);
      if (isActiveRef && !isActiveRef.current) return;

      setSummary(summaryRes.data);

      if (hasBomExplorer && woRes) {
        const orders = woRes.data;
        const counts: WorkOrderStatusCounts = { Planned: 0, Released: 0, InProgress: 0 };
        const activeIds: number[] = [];

        for (const wo of orders) {
          if (wo.status === 'Planned') {
            counts.Planned += 1;
            activeIds.push(wo.id);
          } else if (wo.status === 'Released') {
            counts.Released += 1;
            activeIds.push(wo.id);
          } else if (wo.status === 'InProgress') {
            counts.InProgress += 1;
            activeIds.push(wo.id);
          }
        }
        setWoCounts(counts);

        if (activeIds.length === 0) {
          setShortageCount(0);
        } else {
          try {
            const mrpRes = await api.post<MrpShortageResponse>(
              '/mrp/shortage',
              { workOrderIds: activeIds.slice(0, 50) },
              { meta: { handled: true } }
            );
            if (!isActiveRef || isActiveRef.current) {
              setShortageCount(mrpRes.data.shortageItemCount);
            }
          } catch {
            if (!isActiveRef || isActiveRef.current) {
              setShortageCount(null);
              setShortageError(true);
            }
          }
        }
      } else {
        setShortageCount(null);
      }
    } catch {
      if (!isActiveRef || isActiveRef.current) {
        setSummary(null);
        setSummaryError(true);
      }
    } finally {
      if (!isActiveRef || isActiveRef.current) {
        setLoading(false);
      }
    }
  }, [username, hasBomExplorer]);

  useEffect(() => {
    const activeRef = { current: true };
    loadDashboard(activeRef);
    return () => {
      activeRef.current = false;
    };
  }, [loadDashboard]);

  const shortcutMenus = (user?.shortcutCodes || [])
    .map((code) => user?.allowedMenus.find((m) => m.code === code))
    .filter((m): m is MenuItemDto => Boolean(m));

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

  const shortcutColumns: DataTableColumn<MenuItemDto>[] = [
    {
      key: 'title',
      header: t('dashboard.colModule'),
      render: (menu) => (
        <Typography variant="body2" sx={{ fontWeight: 500, color: 'text.primary' }}>
          {t(`menus.${menu.code}`, { defaultValue: menu.title })}
        </Typography>
      ),
    },
    {
      key: 'route',
      header: t('dashboard.colRoute'),
      code: true,
      render: (menu) => (
        <Typography variant="code" sx={{ color: 'text.secondary' }}>
          {menu.routePath}
        </Typography>
      ),
    },
    {
      key: 'actions',
      header: t('dashboard.colActions'),
      align: 'right',
      render: (menu, idx) => (
        <Stack direction="row" spacing={0.5} justifyContent="flex-end" alignItems="center">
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
      ),
    },
  ];

  const isShortageDanger = !shortageError && (shortageCount ?? 0) > 0;
  const hasAnyKpi =
    summary?.activeWorkOrders !== null ||
    hasBomExplorer ||
    summary?.ledgerEntries !== null ||
    summary?.auditEvents !== null;
  const isAllZeroData =
    Boolean(summary) &&
    (summary?.activeWorkOrders ?? 0) === 0 &&
    (shortageCount ?? 0) === 0 &&
    (summary?.ledgerEntries ?? 0) === 0 &&
    (summary?.auditEvents ?? 0) === 0;

  return (
    <Stack spacing={3}>
      <PageHeader
        title={t('dashboard.welcome', { name: user?.displayName })}
        subtitle={t('dashboard.deptRole', { department: user?.department, role: user?.roleName })}
      />

      <OnboardingQuestCard />

      {loading ? (
        <PageGrid columns={{ xs: 1, sm: 2, md: 4 }} gap={2}>
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
        </PageGrid>
      ) : summaryError ? (
        <Card data-testid="dashboard-error-state">
          <CardContent>
            <EmptyState
              icon={<ErrorOutlineIcon sx={{ color: 'semantic.danger.text' }} />}
              title={t('dashboard.errorTitle')}
              description={t('dashboard.errorDesc')}
              actionLabel={t('dashboard.retry')}
              onAction={() => loadDashboard()}
            />
          </CardContent>
        </Card>
      ) : !summary || !hasAnyKpi || isAllZeroData ? (
        <Card data-testid="dashboard-empty-state">
          <CardContent>
            <EmptyState
              title={t('empty.workOrdersTitle')}
              description={
                hasQuestAccess && !dismissed
                  ? t('dashboard.emptyWorkOrdersHint')
                  : t('dashboard.emptyWorkOrdersHintGeneric')
              }
            />
          </CardContent>
        </Card>
      ) : (
        <PageGrid columns={{ xs: 1, sm: 2, md: 4 }} gap={2}>
          {summary.activeWorkOrders !== null && (
            <Card data-testid="kpi-active-wo-card" data-tone="neutral">
              <CardActionArea onClick={() => navigate('/bom')} sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                    {t('dashboard.kpiActiveWorkOrders')}
                  </Typography>
                  <Box sx={{ mt: 0.5 }}>
                    <Typography
                      variant="numeric"
                      sx={{ fontSize: '1.75rem', fontWeight: 700, color: 'text.primary' }}
                    >
                      {formatNumber(summary.activeWorkOrders, i18n.language, 0)}
                    </Typography>
                  </Box>
                  {hasBomExplorer && (
                    <Stack direction="row" flexWrap="wrap" gap={0.5} sx={{ mt: 1.25 }}>
                      <StatusPill status="Planned" label={`${t('status.Planned')}: ${woCounts.Planned}`} />
                      <StatusPill status="Released" label={`${t('status.Released')}: ${woCounts.Released}`} />
                      <StatusPill status="InProgress" label={`${t('status.InProgress')}: ${woCounts.InProgress}`} />
                    </Stack>
                  )}
                </CardContent>
              </CardActionArea>
            </Card>
          )}

          {hasBomExplorer && (
            <Card
              data-testid="kpi-shortage-card"
              data-tone={isShortageDanger ? 'danger' : 'neutral'}
              sx={{
                borderColor: isShortageDanger ? 'semantic.danger.border' : 'divider',
                backgroundColor: isShortageDanger ? 'semantic.danger.bg' : 'background.paper',
              }}
            >
              <CardActionArea onClick={() => navigate('/bom#mrp')} sx={{ height: '100%' }}>
                <CardContent>
                  <Typography
                    variant="caption"
                    sx={{
                      color: isShortageDanger ? 'semantic.danger.text' : 'text.secondary',
                      fontWeight: 500,
                    }}
                  >
                    {t('dashboard.kpiMrpShortage')}
                  </Typography>
                  <Box sx={{ mt: 0.5 }}>
                    {shortageError ? (
                      <Tooltip title={t('dashboard.shortageErrorTooltip')}>
                        <Typography
                          variant="numeric"
                          sx={{ fontSize: '1.75rem', fontWeight: 700, color: 'text.secondary', display: 'inline-block' }}
                        >
                          —
                        </Typography>
                      </Tooltip>
                    ) : (
                      <Typography
                        variant="numeric"
                        sx={{
                          fontSize: '1.75rem',
                          fontWeight: 700,
                          color: isShortageDanger ? 'semantic.danger.text' : 'text.primary',
                        }}
                      >
                        {formatNumber(shortageCount ?? 0, i18n.language, 0)}
                      </Typography>
                    )}
                  </Box>
                </CardContent>
              </CardActionArea>
            </Card>
          )}

          {summary.ledgerEntries !== null && (
            <Card data-testid="kpi-ledger-card" data-tone="neutral">
              <CardActionArea
                onClick={() => {
                  const { dateFrom, dateTo } = getBusinessMonthRange();
                  navigate(`/ledger?dateFrom=${dateFrom}&dateTo=${dateTo}`);
                }}
                sx={{ height: '100%' }}
              >
                <CardContent>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                    {t('dashboard.kpiLedgerVouchers')}
                  </Typography>
                  <Box sx={{ mt: 0.5 }}>
                    <Typography
                      variant="numeric"
                      sx={{ fontSize: '1.75rem', fontWeight: 700, color: 'text.primary' }}
                    >
                      {formatNumber(summary.ledgerEntries, i18n.language, 0)}
                    </Typography>
                  </Box>
                </CardContent>
              </CardActionArea>
            </Card>
          )}

          {summary.auditEvents !== null && (
            <Card data-testid="kpi-audit-card" data-tone="neutral">
              <CardActionArea onClick={() => navigate('/audit')} sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 500 }}>
                    {t('dashboard.kpiAuditEvents')}
                  </Typography>
                  <Box sx={{ mt: 0.5 }}>
                    <Typography
                      variant="numeric"
                      sx={{ fontSize: '1.75rem', fontWeight: 700, color: 'text.primary' }}
                    >
                      {formatNumber(summary.auditEvents, i18n.language, 0)}
                    </Typography>
                  </Box>
                </CardContent>
              </CardActionArea>
            </Card>
          )}
        </PageGrid>
      )}

      <Card>
        <CardContent>
          <Typography variant="subtitle1" sx={{ mb: 2, color: 'text.primary' }}>
            {t('dashboard.pinnedShortcuts')}
          </Typography>
          <DataTable
            columns={shortcutColumns}
            rows={shortcutMenus}
            rowKey={(m) => m.code}
            emptyTitle={t('dashboard.emptyShortcutsHint')}
          />
        </CardContent>
      </Card>
    </Stack>
  );
};
