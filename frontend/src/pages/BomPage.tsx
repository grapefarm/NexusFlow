import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import CalculateIcon from '@mui/icons-material/Calculate';
import AddTaskIcon from '@mui/icons-material/AddTask';
import PlaylistAddCheckIcon from '@mui/icons-material/PlaylistAddCheck';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { api } from '../services/api';
import { emitOnboardingStep } from '../onboarding/events';
import { PageGrid } from '../components/PageGrid';
import { StatusPill } from '../components/data/StatusPill';
import { useToast } from '../components/feedback/ToastProvider';
import { useConfirm } from '../components/feedback/ConfirmProvider';
import type {
  BomExplosionResponse,
  BomItem,
  BomItemStandardCost,
  BomTreeNode,
  MrpShortageResponse,
  StockShortageDetail,
  WorkOrder,
} from '../types/portal';
import { BASE_CURRENCY, formatCurrency, formatDateTime } from '../utils/formatters';
import { getApiErrorMessage } from '../utils/errorHandling';

const renderTree = (node: BomTreeNode, t: TFunction, locale: string) => (
  <Box key={`${node.level}_${node.itemCode}`} sx={{ ml: node.level * 2.5, mt: 1 }}>
    <Box
      sx={{
        p: 1.25,
        borderRadius: 1,
        border: (th) => `1px solid ${th.palette.divider}`,
        backgroundColor: node.level === 0 ? 'accent.50' : node.children.length > 0 ? 'neutral.50' : 'neutral.0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 1,
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1}>
        <Chip
          size="small"
          label={`L${node.level}`}
          sx={{ fontWeight: 500, height: 22, backgroundColor: 'neutral.200', color: 'neutral.700' }}
        />
        <Typography variant="code" sx={{ fontWeight: 500, color: 'accent.600' }}>
          {node.itemCode}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 500, color: 'text.primary' }}>
          {node.itemName}
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {node.specification}
        </Typography>
      </Stack>

      <Stack direction="row" alignItems="center" spacing={2}>
        {node.scrapRatePercent > 0 && (
          <Chip size="small" label={t('bom.scrap', { rate: node.scrapRatePercent })} variant="outlined" />
        )}
        <Typography variant="numeric" sx={{ fontWeight: 500 }}>
          {node.requiredQty.toLocaleString(locale)} {node.unit}
        </Typography>
        <Typography variant="numeric" sx={{ color: 'semantic.success.text', fontWeight: 500 }}>
          {formatCurrency(node.estimatedCost, locale, BASE_CURRENCY)}
        </Typography>
      </Stack>
    </Box>
    {node.children.map((child) => renderTree(child, t, locale))}
  </Box>
);

export const BomPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const toast = useToast();
  const confirm = useConfirm();
  const mrpCardRef = useRef<HTMLDivElement | null>(null);
  const mrpAutoTriggeredRef = useRef(false);
  const [mrpHighlighted, setMrpHighlighted] = useState(false);
  const [mrpAutoError, setMrpAutoError] = useState('');
  const [items, setItems] = useState<BomItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<number>(0);
  const [plannedQty, setPlannedQty] = useState<number>(120);
  const [explosion, setExplosion] = useState<BomExplosionResponse | null>(null);
  const [standardCostInfo, setStandardCostInfo] = useState<BomItemStandardCost | null>(null);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [notes, setNotes] = useState(() => t('bom.defaultNotes'));
  const [completeTarget, setCompleteTarget] = useState<WorkOrder | null>(null);
  const [completeQty, setCompleteQty] = useState<number>(0);
  const [completeError, setCompleteError] = useState('');
  const [selectedWoIds, setSelectedWoIds] = useState<number[]>([]);
  const [mrpResult, setMrpResult] = useState<MrpShortageResponse | null>(null);

  const loadExplosion = useCallback(async (itemId: number, qty: number, userInitiated = false) => {
    if (!itemId) return;
    try {
      const [expRes, costRes] = await Promise.all([
        api.get<BomExplosionResponse>(`/bom/explode/${itemId}?qty=${qty}`),
        api.get<BomItemStandardCost>(`/bom/items/${itemId}/standard-cost`),
      ]);
      setExplosion(expRes.data);
      setStandardCostInfo(costRes.data);
      if (userInitiated) {
        emitOnboardingStep('view_bom');
      }
    } catch {
      // Handled by global API error interceptor
    }
  }, []);

  const loadWorkOrders = useCallback(async () => {
    try {
      const { data } = await api.get<WorkOrder[]>('/bom/work-orders');
      setWorkOrders(data);
      const activeIds = new Set(
        data
          .filter((w) => w.status === 'Planned' || w.status === 'Released' || w.status === 'InProgress')
          .map((w) => w.id)
      );
      setSelectedWoIds((prev) => prev.filter((id) => activeIds.has(id)));
    } catch {
      // Handled by global API error interceptor
    }
  }, []);

  useEffect(() => {
    api
      .get<BomItem[]>('/bom/items')
      .then((res) => {
        setItems(res.data);
        if (res.data.length > 0) {
          setSelectedItemId(res.data[0].id);
          loadExplosion(res.data[0].id, 120);
        }
      })
      .catch(() => {});
    loadWorkOrders();
  }, [loadExplosion, loadWorkOrders]);

  const handleCreateWorkOrder = async () => {
    if (!selectedItemId || plannedQty <= 0) return;
    try {
      const { data } = await api.post<WorkOrder>(
        '/bom/work-orders',
        {
          bomItemId: selectedItemId,
          plannedQty,
          plannedDate: new Date().toISOString().slice(0, 10),
          notes,
        },
        { meta: { handled: true } }
      );
      toast.success(t('toast.woCreated', { woNo: data.orderNo }));
      emitOnboardingStep('create_wo');
      await loadWorkOrders();
    } catch (err: unknown) {
      toast.error(formatWorkOrderError(err));
    }
  };

  const formatWorkOrderError = (err: unknown): string => {
    const data = (err as { response?: { data?: { code?: string; message?: string; details?: StockShortageDetail[] } } })
      ?.response?.data;
    const baseMsg = getApiErrorMessage(err, t);
    if (data?.code === 'INV_INSUFFICIENT_STOCK' && Array.isArray(data.details) && data.details.length > 0) {
      const detailText = data.details
        .map((d) =>
          t('errors.INV_INSUFFICIENT_STOCK_ITEM', {
            itemCode: d.itemCode,
            short: d.shortQty.toLocaleString(i18n.language),
            required: d.requiredQty.toLocaleString(i18n.language),
            onHand: d.onHandQty.toLocaleString(i18n.language),
          })
        )
        .join('; ');
      return `${baseMsg} ${detailText}`;
    }
    return baseMsg;
  };

  const handleTransitionStatus = async (wo: WorkOrder, action: 'release' | 'cancel' | 'close') => {
    if (action === 'cancel') {
      const ok = await confirm({
        title: t('confirm.cancelWoTitle', { woNo: wo.orderNo }),
        description: t('confirm.cancelWoDesc'),
        confirmLabel: t('confirm.cancelWoConfirm'),
        tone: 'danger',
      });
      if (!ok) return;
    } else if (action === 'close') {
      const ok = await confirm({
        title: t('confirm.closeWoTitle', { woNo: wo.orderNo }),
        description: t('confirm.closeWoDesc'),
        confirmLabel: t('confirm.closeWoConfirm'),
        tone: 'default',
      });
      if (!ok) return;
    }

    try {
      await api.patch(`/bom/work-orders/${wo.id}/${action}`, undefined, { meta: { handled: true } });
      const toastKey =
        action === 'release' ? 'toast.woReleased' : action === 'cancel' ? 'toast.woCancelled' : 'toast.woClosed';
      toast.success(t(toastKey, { woNo: wo.orderNo }));
      if (action === 'release') {
        emitOnboardingStep('release_wo');
      }
      await loadWorkOrders();
    } catch (err: unknown) {
      toast.error(formatWorkOrderError(err));
    }
  };

  const handleIssueMaterials = async (wo: WorkOrder) => {
    const ok = await confirm({
      title: t('confirm.issueWoTitle', { woNo: wo.orderNo }),
      description: t('confirm.issueWoDesc'),
      confirmLabel: t('confirm.issueWoConfirm'),
      tone: 'default',
    });
    if (!ok) return;

    try {
      await api.post(`/bom/work-orders/${wo.id}/issue`, undefined, { meta: { handled: true } });
      toast.success(t('toast.woIssued', { woNo: wo.orderNo }));
      emitOnboardingStep('issue_wo');
      await loadWorkOrders();
    } catch (err: unknown) {
      toast.error(formatWorkOrderError(err));
    }
  };

  const openCompleteDialog = (wo: WorkOrder) => {
    setCompleteError('');
    setCompleteTarget(wo);
    setCompleteQty(Math.max(1, wo.plannedQty - wo.completedQty));
  };

  const handleConfirmComplete = async () => {
    if (!completeTarget) return;
    setCompleteError('');
    const ok = await confirm({
      title: t('confirm.completeWoTitle', { woNo: completeTarget.orderNo }),
      description: t('confirm.completeWoDesc', { qty: completeQty.toLocaleString(i18n.language) }),
      confirmLabel: t('confirm.completeWoConfirm'),
      tone: 'default',
    });
    if (!ok) return;

    try {
      await api.post(
        `/bom/work-orders/${completeTarget.id}/complete`,
        { qty: completeQty },
        { meta: { handled: true } }
      );
      const completedOrderNo = completeTarget.orderNo;
      setCompleteTarget(null);
      setCompleteError('');
      toast.success(t('toast.woCompleted', { woNo: completedOrderNo }));
      emitOnboardingStep('complete_wo');
      await loadWorkOrders();
    } catch (err: unknown) {
      setCompleteError(formatWorkOrderError(err));
    }
  };

  const activeWorkOrders = workOrders.filter(
    (w) => w.status === 'Planned' || w.status === 'Released' || w.status === 'InProgress'
  );

  const toggleSelectWo = (id: number) => {
    setSelectedWoIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAllActive = () => {
    if (selectedWoIds.length === activeWorkOrders.length) {
      setSelectedWoIds([]);
    } else {
      setSelectedWoIds(activeWorkOrders.map((w) => w.id));
    }
  };

  const handleCalculateMrp = async () => {
    try {
      const { data } = await api.post<MrpShortageResponse>(
        '/mrp/shortage',
        { workOrderIds: selectedWoIds },
        { meta: { handled: true } }
      );
      setMrpResult(data);
    } catch (err: unknown) {
      toast.error(formatWorkOrderError(err));
    }
  };

  useEffect(() => {
    if (location.hash !== '#mrp' || mrpAutoTriggeredRef.current || mrpResult) return;
    const ids = activeWorkOrders.map((w) => w.id).slice(0, 50);
    if (ids.length === 0) return;
    mrpAutoTriggeredRef.current = true;
    setMrpAutoError('');
    setSelectedWoIds(ids);
    api
      .post<MrpShortageResponse>('/mrp/shortage', { workOrderIds: ids }, { meta: { handled: true } })
      .then((res) => setMrpResult(res.data))
      .catch((err: unknown) => {
        setMrpAutoError(formatWorkOrderError(err));
      });
  }, [location.hash, activeWorkOrders, mrpResult]);

  useEffect(() => {
    if (location.hash !== '#mrp' || !mrpResult || !mrpCardRef.current) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mrpCardRef.current.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    if (reducedMotion) return;
    setMrpHighlighted(true);
    const timer = setTimeout(() => setMrpHighlighted(false), 1000);
    return () => clearTimeout(timer);
  }, [location.hash, mrpResult]);

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack direction="row" flexWrap="wrap" gap={2} alignItems="center">
            <FormControl size="small" sx={{ minWidth: 280 }}>
              <InputLabel shrink>{t('bom.finishedSku')}</InputLabel>
              <Select
                notched
                label={t('bom.finishedSku')}
                value={selectedItemId || ''}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedItemId(id);
                  loadExplosion(id, plannedQty, true);
                }}
              >
                {items.map((item) => (
                  <MenuItem key={item.id} value={item.id}>
                    {t('bom.batchOption', {
                      code: item.itemCode,
                      name: item.itemName,
                      batch: item.standardBatchSize,
                    })}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              size="small"
              type="number"
              label={t('bom.plannedQty')}
              value={plannedQty}
              onChange={(e) => setPlannedQty(Math.max(1, Number(e.target.value)))}
              sx={{ width: 160 }}
            />

            <Button
              variant="contained"
              startIcon={<CalculateIcon />}
              onClick={() => loadExplosion(selectedItemId, plannedQty, true)}
              sx={{ textTransform: 'none', fontWeight: 700 }}
            >
              {t('bom.explodeBom')}
            </Button>

            <TextField
              size="small"
              label={t('bom.workOrderNotes')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              sx={{ minWidth: 220, flexGrow: 1 }}
            />

            <Button
              variant="outlined"
              color="success"
              startIcon={<AddTaskIcon />}
              onClick={handleCreateWorkOrder}
              sx={{ textTransform: 'none', fontWeight: 700 }}
            >
              {t('bom.createWorkOrder')}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      {explosion && (
        <PageGrid columns={{ xs: 1, lg: 2 }} gap={2.5}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="subtitle1">
                  {t('bom.multiLevelTree')}
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Chip size="small" label={t('bom.fullBatches', { count: explosion.fullBatches })} color="primary" />
                  <Chip size="small" label={t('bom.tail', { qty: explosion.tailQty, ratio: explosion.tailRatio })} color="warning" />
                </Stack>
              </Stack>
              {renderTree(explosion.tree, t, i18n.language)}
            </CardContent>
          </Card>

          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="subtitle1">
                  {t('bom.flattenedPlan')}
                </Typography>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                  {standardCostInfo && (
                    <Chip
                      size="small"
                      label={t('bom.unitStdCost', {
                        currency: BASE_CURRENCY,
                        amount: formatCurrency(standardCostInfo.standardCost, i18n.language, BASE_CURRENCY),
                      })}
                      sx={{ backgroundColor: 'accent.50', color: 'accent.700', fontWeight: 500 }}
                    />
                  )}
                  <Chip
                    size="small"
                    label={t('bom.estCost', {
                      currency: BASE_CURRENCY,
                      amount: formatCurrency(explosion.totalEstimatedCost, i18n.language, BASE_CURRENCY),
                    })}
                    sx={{ backgroundColor: 'semantic.success.bg', color: 'semantic.success.text', fontWeight: 500 }}
                  />
                </Stack>
              </Stack>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>{t('bom.material')}</TableCell>
                    <TableCell align="right">{t('bom.fullBatch')}</TableCell>
                    <TableCell align="right">{t('bom.tailBatch')}</TableCell>
                    <TableCell align="right">{t('bom.totalQty')}</TableCell>
                    <TableCell align="right">{t('bom.cost', { currency: BASE_CURRENCY })}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {explosion.flattenedMaterials.map((m) => (
                    <TableRow key={m.itemCode}>
                      <TableCell>
                        <Box>
                          <Typography variant="code" sx={{ fontWeight: 500 }}>
                            {m.itemCode}
                          </Typography>
                        </Box>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {m.itemName}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric">{m.fullBatchQty.toLocaleString(i18n.language)}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric">{m.tailBatchQty.toLocaleString(i18n.language)}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                          {m.totalRequiredQty.toLocaleString(i18n.language)} {m.unit}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric" sx={{ color: 'semantic.success.text', fontWeight: 500 }}>
                          {formatCurrency(m.totalCost, i18n.language, BASE_CURRENCY)}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </PageGrid>
      )}

      <Card>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5} sx={{ mb: 1.5 }}>
            <Typography variant="subtitle1">
              {t('bom.workOrdersTitle')}
            </Typography>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              startIcon={<PlaylistAddCheckIcon />}
              disabled={selectedWoIds.length === 0}
              onClick={handleCalculateMrp}
            >
              {t('mrp.calculateBtn', { count: selectedWoIds.length })}
            </Button>
          </Stack>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    disabled={activeWorkOrders.length === 0}
                    checked={activeWorkOrders.length > 0 && selectedWoIds.length === activeWorkOrders.length}
                    indeterminate={selectedWoIds.length > 0 && selectedWoIds.length < activeWorkOrders.length}
                    onChange={toggleSelectAllActive}
                  />
                </TableCell>
                <TableCell>{t('bom.orderNo')}</TableCell>
                <TableCell>{t('bom.sku')}</TableCell>
                <TableCell align="right">{t('bom.progressCol')}</TableCell>
                <TableCell>{t('bom.status')}</TableCell>
                <TableCell>{t('bom.notes')}</TableCell>
                <TableCell align="right">{t('bom.action')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {workOrders.map((wo) => {
                const isActiveWo = wo.status === 'Planned' || wo.status === 'Released' || wo.status === 'InProgress';
                return (
                <TableRow key={wo.id}>
                  <TableCell padding="checkbox">
                    <Checkbox
                      size="small"
                      disabled={!isActiveWo}
                      checked={selectedWoIds.includes(wo.id)}
                      onChange={() => toggleSelectWo(wo.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="code" sx={{ fontWeight: 500 }}>{wo.orderNo}</Typography>
                  </TableCell>
                  <TableCell>{wo.itemCode} — {wo.itemName}</TableCell>
                  <TableCell align="right">
                    <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                      {wo.completedQty.toLocaleString(i18n.language)} / {wo.plannedQty.toLocaleString(i18n.language)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <StatusPill status={wo.status} />
                  </TableCell>
                  <TableCell>{wo.notes}</TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      {wo.status === 'Planned' && (
                        <>
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => handleTransitionStatus(wo, 'release')}
                            sx={{ textTransform: 'none' }}
                          >
                            {t('bom.release')}
                          </Button>
                          <Button
                            size="small"
                            color="error"
                            onClick={() => handleTransitionStatus(wo, 'cancel')}
                            sx={{ textTransform: 'none' }}
                          >
                            {t('bom.cancel')}
                          </Button>
                        </>
                      )}
                      {wo.status === 'Released' && (
                        <>
                          <Button
                            size="small"
                            variant="contained"
                            onClick={() => handleIssueMaterials(wo)}
                            sx={{ textTransform: 'none' }}
                          >
                            {t('bom.issue')}
                          </Button>
                          <Button
                            size="small"
                            color="error"
                            onClick={() => handleTransitionStatus(wo, 'cancel')}
                            sx={{ textTransform: 'none' }}
                          >
                            {t('bom.cancel')}
                          </Button>
                        </>
                      )}
                      {wo.status === 'InProgress' && (
                        <>
                          {!wo.isFullyIssued && (
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => handleIssueMaterials(wo)}
                              sx={{ textTransform: 'none' }}
                            >
                              {t('bom.issue')}
                            </Button>
                          )}
                          <Button
                            size="small"
                            variant="contained"
                            color="success"
                            onClick={() => openCompleteDialog(wo)}
                            sx={{ textTransform: 'none' }}
                          >
                            {t('bom.completeReceipt')}
                          </Button>
                        </>
                      )}
                      {wo.status === 'Completed' && (
                        <Button
                          size="small"
                          variant="outlined"
                          color="info"
                          onClick={() => handleTransitionStatus(wo, 'close')}
                          sx={{ textTransform: 'none' }}
                        >
                          {t('bom.close')}
                        </Button>
                      )}
                      {(wo.status === 'Cancelled' || wo.status === 'Closed') ? (
                        <Typography variant="caption" sx={{ color: 'neutral.500' }}>—</Typography>
                      ) : null}
                    </Stack>
                  </TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {mrpAutoError && !mrpResult && (
        <Card id="mrp" ref={mrpCardRef}>
          <CardContent>
            <Alert severity="error" role="alert">
              {mrpAutoError}
            </Alert>
          </CardContent>
        </Card>
      )}

      {mrpResult && (
        <Card
          id="mrp"
          ref={mrpCardRef}
          sx={{
            borderColor: mrpHighlighted ? 'accent.600' : 'divider',
            boxShadow: mrpHighlighted ? (th) => `0 0 0 2px ${th.palette.accent[600]}` : undefined,
            transition: 'border-color 250ms ease, box-shadow 250ms ease',
            '@media (prefers-reduced-motion: reduce)': {
              transition: 'none',
            },
          }}
        >
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5} sx={{ mb: 1.5 }}>
              <Box>
                <Typography variant="subtitle1">
                  {t('mrp.resultTitle')}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {t('mrp.calculatedAt', { time: formatDateTime(mrpResult.calculatedAt, i18n.language) })}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1}>
                <Chip size="small" label={t('mrp.selectedCount', { count: mrpResult.workOrderCount })} variant="outlined" />
                <Chip
                  size="small"
                  color={mrpResult.shortageItemCount > 0 ? 'error' : 'success'}
                  label={t('mrp.shortageCount', { count: mrpResult.shortageItemCount })}
                />
              </Stack>
            </Stack>

            <Alert severity="info" sx={{ mb: 2 }}>
              {t('mrp.simulationNotice')}
            </Alert>

            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>{t('mrp.colItem')}</TableCell>
                  <TableCell>{t('mrp.colType')}</TableCell>
                  <TableCell align="right">{t('mrp.colGross')}</TableCell>
                  <TableCell align="right">{t('mrp.colIssued')}</TableCell>
                  <TableCell align="right">{t('mrp.colNet')}</TableCell>
                  <TableCell align="right">{t('mrp.colOnHand')}</TableCell>
                  <TableCell align="right">{t('mrp.colShortage')}</TableCell>
                  <TableCell>{t('mrp.colSources')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {mrpResult.items.map((item) => {
                  const hasShortage = item.shortage > 0;
                  return (
                    <TableRow key={item.itemId} sx={{ backgroundColor: hasShortage ? 'semantic.danger.bg' : 'inherit' }}>
                      <TableCell>
                        <Box>
                          <Typography variant="code" sx={{ fontWeight: 500, color: 'accent.600' }}>
                            {item.itemCode}
                          </Typography>
                        </Box>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {item.name} ({item.uom})
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <StatusPill status={item.itemType} />
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric">{item.grossRequirement.toLocaleString(i18n.language)}</Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric" sx={{ color: 'text.secondary' }}>
                          {item.alreadyIssued.toLocaleString(i18n.language)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                          {item.netRequirement.toLocaleString(i18n.language)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric" sx={{ color: 'semantic.success.text' }}>
                          {item.onHand.toLocaleString(i18n.language)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        {hasShortage ? (
                          <StatusPill
                            status="Shortage"
                            label={item.shortage.toLocaleString(i18n.language)}
                          />
                        ) : (
                          <StatusPill status="Sufficient" label="0" />
                        )}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" flexWrap="wrap" gap={0.5}>
                          {item.sources.map((src, idx) => (
                            <Chip
                              key={idx}
                              size="small"
                              variant="outlined"
                              label={
                                src.type === 'WorkOrder'
                                  ? t('mrp.sourceWo', {
                                      orderNo: src.orderNo,
                                      qty: (src.netToIssueQty ?? 0).toLocaleString(i18n.language),
                                    })
                                  : t('mrp.sourceParent', {
                                      parentCode: src.parentItemCode,
                                      qty: (src.qty ?? 0).toLocaleString(i18n.language),
                                    })
                              }
                            />
                          ))}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <Dialog open={Boolean(completeTarget)} onClose={() => { setCompleteTarget(null); setCompleteError(''); }} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>
          {t('bom.completeDialogTitle', { orderNo: completeTarget?.orderNo })}
        </DialogTitle>
        <DialogContent>
          {completeTarget && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {t('bom.completeDialogRemaining', {
                  completed: completeTarget.completedQty.toLocaleString(i18n.language),
                  planned: completeTarget.plannedQty.toLocaleString(i18n.language),
                })}
              </Typography>
              <TextField
                autoFocus
                fullWidth
                size="small"
                type="number"
                label={t('bom.completeDialogQty')}
                value={completeQty}
                onChange={(e) => {
                  setCompleteQty(Number(e.target.value));
                  if (completeError) setCompleteError('');
                }}
                inputProps={{ min: 0.0001, step: 'any' }}
              />
              {completeError && (
                <Alert severity="error" role="alert">
                  {completeError}
                </Alert>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => { setCompleteTarget(null); setCompleteError(''); }} sx={{ textTransform: 'none' }}>
            {t('bom.cancelDialog')}
          </Button>
          <Button variant="contained" color="success" onClick={handleConfirmComplete} sx={{ textTransform: 'none', fontWeight: 700 }}>
            {t('bom.confirmComplete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};
