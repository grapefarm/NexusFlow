import React from 'react';
import {
  Box,
  Button,
  Divider,
  Drawer,
  IconButton,
  LinearProgress,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';
import { StatusPill } from '../data/StatusPill';
import type { WorkOrder } from '../../types/portal';

interface WorkOrderDetailDrawerProps {
  workOrder: WorkOrder | null;
  onClose: () => void;
  onTransitionStatus: (wo: WorkOrder, action: 'release' | 'cancel' | 'close') => void;
  onIssueMaterials: (wo: WorkOrder) => void;
  onOpenComplete: (wo: WorkOrder) => void;
}

const STANDARD_STEPS = ['Planned', 'Released', 'InProgress', 'Completed'] as const;

const getActiveStepIndex = (status: string): number => {
  switch (status) {
    case 'Planned':
      return 0;
    case 'Released':
      return 1;
    case 'InProgress':
      return 2;
    case 'Completed':
      return 3;
    case 'Closed':
      return 4;
    default:
      return 0;
  }
};

export const WorkOrderDetailDrawer: React.FC<WorkOrderDetailDrawerProps> = ({
  workOrder,
  onClose,
  onTransitionStatus,
  onIssueMaterials,
  onOpenComplete,
}) => {
  const { t, i18n } = useTranslation();

  if (!workOrder) {
    return <Drawer anchor="right" open={false} onClose={onClose} />;
  }

  const isCancelled = workOrder.status === 'Cancelled';
  const isClosed = workOrder.status === 'Closed';
  const isCompletedOrClosed = workOrder.status === 'Completed' || isClosed;
  const activeStep = getActiveStepIndex(workOrder.status);

  const isFullyIssuedDisplay = Boolean(workOrder.isFullyIssued) || isCompletedOrClosed;
  const isIndeterminateIssue = workOrder.status === 'InProgress' && !workOrder.isFullyIssued;
  const issueProgressPct = isFullyIssuedDisplay ? 100 : 0;

  const receiptProgressPct =
    workOrder.plannedQty > 0
      ? Math.min(100, Math.round((workOrder.completedQty / workOrder.plannedQty) * 100))
      : 0;

  const issuedLabel = isFullyIssuedDisplay
    ? t('bom.issuedStatusFull')
    : isIndeterminateIssue
      ? t('bom.issuedStatusPartial')
      : t('bom.issuedStatusPending');

  return (
    <Drawer
      anchor="right"
      open={Boolean(workOrder)}
      onClose={onClose}
      PaperProps={{ sx: { width: { xs: '100%', sm: 520 }, p: 3 } }}
    >
      <Stack spacing={2.5} data-testid="wo-detail-drawer">
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                {t('bom.detailTitle', { orderNo: workOrder.orderNo })}
              </Typography>
              <StatusPill status={workOrder.status} />
            </Stack>
            <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
              {workOrder.itemCode} — {workOrder.itemName}
            </Typography>
          </Box>
          <IconButton size="small" onClick={onClose} aria-label={t('bom.closePanel')}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </Stack>

        <Box sx={{ p: 2, borderRadius: 1.5, border: '1px solid', borderColor: 'divider' }}>
          <Stepper activeStep={isCancelled ? 0 : activeStep} alternativeLabel>
            {STANDARD_STEPS.map((stepStatus) => (
              <Step key={stepStatus} completed={!isCancelled && getActiveStepIndex(stepStatus) < activeStep}>
                <StepLabel>{t(`bom.statuses.${stepStatus}`)}</StepLabel>
              </Step>
            ))}
            {isClosed && (
              <Step completed>
                <StepLabel>{t('bom.statuses.Closed')}</StepLabel>
              </Step>
            )}
            {isCancelled && (
              <Step active>
                <StepLabel error>{t('bom.statuses.Cancelled')}</StepLabel>
              </Step>
            )}
          </Stepper>
        </Box>

        <Stack spacing={2}>
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 500, color: 'text.secondary' }}>
                {t('bom.issueProgressLabel')}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.primary', fontWeight: 500 }}>
                {issuedLabel}
              </Typography>
            </Stack>
            <LinearProgress
              variant={isIndeterminateIssue ? 'indeterminate' : 'determinate'}
              value={isIndeterminateIssue ? undefined : issueProgressPct}
              aria-label={t('bom.issueProgressAria', { orderNo: workOrder.orderNo })}
              sx={{ height: 6, borderRadius: 1 }}
            />
          </Box>

          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
              <Typography variant="caption" sx={{ fontWeight: 500, color: 'text.secondary' }}>
                {t('bom.receiptProgressLabel')}
              </Typography>
              <Typography variant="numeric" sx={{ fontSize: '0.75rem', fontWeight: 500, color: 'text.primary' }}>
                {t('bom.receiptRatio', {
                  completed: workOrder.completedQty.toLocaleString(i18n.language),
                  planned: workOrder.plannedQty.toLocaleString(i18n.language),
                })}
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={receiptProgressPct}
              aria-label={t('bom.receiptProgressAria', { orderNo: workOrder.orderNo })}
              sx={{ height: 6, borderRadius: 1 }}
            />
          </Box>
        </Stack>

        {workOrder.notes && (
          <Box sx={{ p: 1.5, borderRadius: 1, backgroundColor: 'background.default' }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
              {t('bom.notes')}
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.primary' }}>
              {workOrder.notes}
            </Typography>
          </Box>
        )}

        <Divider />

        <Stack direction="row" spacing={1} justifyContent="flex-end" flexWrap="wrap" gap={1}>
          {workOrder.status === 'Planned' && (
            <>
              <Button
                variant="outlined"
                color="error"
                onClick={() => onTransitionStatus(workOrder, 'cancel')}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.cancel')}
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={() => onTransitionStatus(workOrder, 'release')}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.release')}
              </Button>
            </>
          )}

          {workOrder.status === 'Released' && (
            <>
              <Button
                variant="outlined"
                color="error"
                onClick={() => onTransitionStatus(workOrder, 'cancel')}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.cancel')}
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={() => onIssueMaterials(workOrder)}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.issue')}
              </Button>
            </>
          )}

          {workOrder.status === 'InProgress' && !workOrder.isFullyIssued && (
            <>
              <Button
                variant="outlined"
                color="primary"
                onClick={() => onOpenComplete(workOrder)}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.completeReceipt')}
              </Button>
              <Button
                variant="contained"
                color="primary"
                onClick={() => onIssueMaterials(workOrder)}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.issue')}
              </Button>
            </>
          )}

          {workOrder.status === 'InProgress' && workOrder.isFullyIssued && (
            <Button
              variant="contained"
              color="primary"
              onClick={() => onOpenComplete(workOrder)}
              sx={{ whiteSpace: 'nowrap' }}
            >
              {t('bom.completeReceipt')}
            </Button>
          )}

          {workOrder.status === 'Completed' && (
            <Button
              variant="contained"
              color="primary"
              onClick={() => onTransitionStatus(workOrder, 'close')}
              sx={{ whiteSpace: 'nowrap' }}
            >
              {t('bom.close')}
            </Button>
          )}
        </Stack>
      </Stack>
    </Drawer>
  );
};
