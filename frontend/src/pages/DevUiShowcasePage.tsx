import React, { useState } from 'react';
import { Box, Button, Card, CardContent, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useToast } from '../components/feedback/ToastProvider';
import { useConfirm } from '../components/feedback/ConfirmProvider';
import { CardSkeleton } from '../components/feedback/CardSkeleton';
import { StatusPill } from '../components/data/StatusPill';
import { STATUS_MAP } from '../components/data/statusMap';
import { EmptyState } from '../components/data/EmptyState';
import { DataTable, type DataTableColumn } from '../components/data/DataTable';
import { PageHeader } from '../components/PageHeader';
import { PageGrid } from '../components/PageGrid';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { useDensity } from '../context/DensityContext';

interface DemoRow {
  id: number;
  code: string;
  name: string;
  qty: number;
  status: string;
}

const DEMO_ROWS: DemoRow[] = [
  { id: 1, code: 'WO-202612-0004', name: 'Nexus Smart Speaker Pro', qty: 20, status: 'Released' },
  { id: 2, code: 'WO-202612-0003', name: 'Nexus Smart Speaker Pro', qty: 50, status: 'Completed' },
  { id: 3, code: 'WO-202611-0002', name: 'Nexus Edge IoT Hub Mini', qty: 250, status: 'Planned' },
  { id: 4, code: 'WO-202611-0000', name: 'Legacy Prototype', qty: 10, status: 'Cancelled' },
];

export const DevUiShowcasePage: React.FC = () => {
  const { t } = useTranslation();
  const toast = useToast();
  const confirm = useConfirm();
  const { density, toggleDensity } = useDensity();
  const [tableLoading, setTableLoading] = useState(false);
  const [tableEmpty, setTableEmpty] = useState(false);
  const [lastConfirm, setLastConfirm] = useState<string>('—');

  const columns: DataTableColumn<DemoRow>[] = [
    { key: 'code', header: t('bom.orderNo'), code: true, render: (r) => r.code },
    { key: 'name', header: t('bom.sku'), render: (r) => r.name },
    { key: 'qty', header: t('bom.plannedQty'), numeric: true, render: (r) => r.qty.toLocaleString() },
    { key: 'status', header: t('bom.status'), render: (r) => <StatusPill status={r.status} /> },
  ];

  return (
    <Box sx={{ p: 3, maxWidth: 1200, mx: 'auto' }}>
      <Stack spacing={3}>
        <PageHeader
          title="NexusFlow UI Component Showcase (DEV)"
          subtitle="R2 Feedback, StatusPill, EmptyState, Skeleton, DataTable"
          actions={
            <>
              <Button size="small" variant="outlined" onClick={toggleDensity}>
                {t('common.density')}: {density}
              </Button>
              <LanguageSwitcher />
            </>
          }
        />

        <PageGrid columns={{ xs: 1, md: 2 }} gap={2.5}>
          <Card>
            <CardContent>
              <Typography variant="subtitle1" sx={{ mb: 1.5 }}>
                Toast (max 3, dedup ×N, error sticky)
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button size="small" variant="contained" color="success" onClick={() => toast.success(t('toast.woCreated', { woNo: 'WO-202612-0005' }))}>
                  Success Toast
                </Button>
                <Button size="small" variant="contained" color="error" onClick={() => toast.error(t('errors.GL_COST_MISSING'))}>
                  Error Toast (Sticky)
                </Button>
                <Button size="small" variant="outlined" onClick={() => toast.warning(t('errors.INV_CONCURRENCY_CONFLICT'))}>
                  Warning Toast
                </Button>
                <Button size="small" variant="outlined" onClick={() => toast.info(t('mrp.simulationNotice'))}>
                  Info Toast
                </Button>
              </Stack>
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <Typography variant="subtitle1" sx={{ mb: 1.5 }}>
                Confirm Dialog (Default / Danger) · Last: {lastConfirm}
              </Typography>
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button
                  size="small"
                  variant="outlined"
                  onClick={async () => {
                    const ok = await confirm({
                      title: t('confirm.issueWoTitle', { woNo: 'WO-202612-0004' }),
                      description: t('confirm.issueWoDesc'),
                      confirmLabel: t('bom.issue'),
                      tone: 'default',
                    });
                    setLastConfirm(ok ? 'Confirmed (default)' : 'Cancelled (default)');
                  }}
                >
                  Default Confirm
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  color="error"
                  onClick={async () => {
                    const ok = await confirm({
                      title: t('confirm.cancelWoTitle', { woNo: 'WO-202612-0004' }),
                      description: t('confirm.cancelWoDesc'),
                      confirmLabel: t('bom.cancel'),
                      tone: 'danger',
                    });
                    setLastConfirm(ok ? 'Confirmed (danger)' : 'Cancelled (danger)');
                  }}
                >
                  Danger Confirm
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </PageGrid>

        <Card>
          <CardContent>
            <Typography variant="subtitle1" sx={{ mb: 1.5 }}>
              StatusPill (All Mapped Statuses with Icons)
            </Typography>
            <Stack direction="row" flexWrap="wrap" gap={1}>
              {Object.keys(STATUS_MAP).map((key) => (
                <StatusPill key={key} status={key} />
              ))}
            </Stack>
          </CardContent>
        </Card>

        <Card>
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
              <Typography variant="subtitle1">DataTable (Wrapper + Skeleton + EmptyState)</Typography>
              <Stack direction="row" spacing={1}>
                <Button size="small" variant="outlined" onClick={() => setTableLoading((v) => !v)}>
                  Toggle Loading ({String(tableLoading)})
                </Button>
                <Button size="small" variant="outlined" onClick={() => setTableEmpty((v) => !v)}>
                  Toggle Empty ({String(tableEmpty)})
                </Button>
              </Stack>
            </Stack>
            <DataTable
              columns={columns}
              rows={tableEmpty ? [] : DEMO_ROWS}
              rowKey={(r) => r.id}
              loading={tableLoading}
              emptyTitle={t('empty.workOrdersTitle')}
              emptyDescription={t('empty.workOrdersDesc')}
              emptyActionLabel={t('bom.createWorkOrder')}
              onEmptyAction={() => setTableEmpty(false)}
            />
          </CardContent>
        </Card>

        <PageGrid columns={{ xs: 1, md: 2 }} gap={2.5}>
          <CardSkeleton lines={3} />
          <Card>
            <CardContent>
              <EmptyState
                title={t('empty.mrpSufficientTitle')}
                description={t('empty.mrpSufficientDesc')}
              />
            </CardContent>
          </Card>
        </PageGrid>
      </Stack>
    </Box>
  );
};
