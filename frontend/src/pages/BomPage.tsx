import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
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
import { DataTable, type DataTableColumn } from '../components/data/DataTable';
import { EmptyState } from '../components/data/EmptyState';
import { StatusPill } from '../components/data/StatusPill';
import { WorkOrderDetailDrawer } from '../components/bom/WorkOrderDetailDrawer';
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

type StatusFilter = 'all' | 'Planned' | 'Released' | 'InProgress' | 'Completed';

const renderTree = (node: BomTreeNode, t: TFunction, locale: string) => (
  <Box key={`${node.level}_${node.itemCode}`} sx={{ ml: node.level * 2.5, mt: 1 }}>
    <Box
      sx={{
        p: 1.25,
        borderRadius: 1.5,
        border: '1px solid',
        borderColor: node.level === 0 ? 'accent.600' : 'divider',
        backgroundColor: node.level === 0 ? 'accent.50' : 'background.paper',
      }}
    >
      <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
        <Chip size="small" label={`L${node.level}`} sx={{ fontWeight: 700 }} />
        <Typography variant="code" sx={{ fontWeight: 700, color: 'accent.600' }}>
          {node.itemCode}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {node.itemName}
        </Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {node.specification}
        </Typography>
      </Stack>
      <Stack direction="row" spacing={2} sx={{ mt: 0.75, pl: 0.5 }} alignItems="center">
        {node.scrapRatePercent > 0 && (
          <Chip size="small" variant="outlined" label={t('bom.scrap', { rate: node.scrapRatePercent })} />
        )}
        <Typography variant="numeric" sx={{ fontWeight: 500 }}>
          {node.requiredQty.toLocaleString(locale)} {node.unit}
        </Typography>
        <Typography variant="numeric" sx={{ fontWeight: 500, color: 'semantic.success.text' }}>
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
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();
  const mrpCardRef = useRef<HTMLDivElement | null>(null);
  const mrpAutoTriggeredRef = useRef(false);
  const plannedQtyInputRef = useRef<HTMLInputElement | null>(null);
  const lastOpenedWoIdRef = useRef<number | null>(null);

  const [mrpHighlighted, setMrpHighlighted] = useState(false);
  const [mrpAutoError, setMrpAutoError] = useState('');
  const [items, setItems] = useState<BomItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<number>(0);
  const [plannedQty, setPlannedQty] = useState<number>(120);
  const [qtyError, setQtyError] = useState('');
  const [notesError, setNotesError] = useState('');
  const [explosion, setExplosion] = useState<BomExplosionResponse | null>(null);
  const [standardCostInfo, setStandardCostInfo] = useState<BomItemStandardCost | null>(null);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [notes, setNotes] = useState(() => t('bom.defaultNotes'));
  const [completeTarget, setCompleteTarget] = useState<WorkOrder | null>(null);
  const [completeQty, setCompleteQty] = useState<number>(0);
  const [completeError, setCompleteError] = useState('');
  const [completeFieldError, setCompleteFieldError] = useState('');
  const [selectedWoIds, setSelectedWoIds] = useState<number[]>([]);
  const [mrpResult, setMrpResult] = useState<MrpShortageResponse | null>(null);

  const rawStatusParam = searchParams.get('status') ?? 'all';
  const statusFilter: StatusFilter = (
    ['all', 'Planned', 'Released', 'InProgress', 'Completed'].includes(rawStatusParam)
      ? rawStatusParam
      : 'all'
  ) as StatusFilter;

  const woParam = searchParams.get('wo');
  const selectedWoId = woParam ? Number(woParam) : null;
  const drawerWorkOrder = useMemo(
    () => (selectedWoId ? workOrders.find((w) => w.id === selectedWoId) ?? null : null),
    [selectedWoId, workOrders]
  );

  useEffect(() => {
    if (selectedWoId) {
      lastOpenedWoIdRef.current = selectedWoId;
    }
  }, [selectedWoId]);

  const setStatusFilterParam = (next: StatusFilter) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'all') {
      params.delete('status');
    } else {
      params.set('status', next);
    }
    setSearchParams(params);
  };

  const openWorkOrderDrawer = (wo: WorkOrder) => {
    lastOpenedWoIdRef.current = wo.id;
    const params = new URLSearchParams(searchParams);
    params.set('wo', String(wo.id));
    setSearchParams(params);
  };

  const closeWorkOrderDrawer = () => {
    const restoreId = lastOpenedWoIdRef.current;
    const params = new URLSearchParams(searchParams);
    params.delete('wo');
    setSearchParams(params);
    if (restoreId !== null) {
      requestAnimationFrame(() => {
        const row = document.querySelector<HTMLElement>(`tr[data-row-key="${restoreId}"]`);
        row?.focus();
      });
    }
  };

  const loadExplosion = useCallback(async (itemId: number, qty: number, userInitiated = false) => {
    if (!itemId || !Number.isFinite(qty) || qty <= 0) return;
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

  const formatWorkOrderError = useCallback(
    (err: unknown): string => {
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
    },
    [t, i18n.language]
  );

  const handleCreateWorkOrder = async () => {
    setQtyError('');
    setNotesError('');

    if (!Number.isInteger(plannedQty) || plannedQty <= 0) {
      setQtyError(t('bom.qtyIntegerError'));
      return;
    }
    if (!selectedItemId) return;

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
      const resp = (err as {
        response?: {
          status?: number;
          data?: {
            code?: string;
            message?: string;
            errors?: Record<string, string[]>;
          };
        };
      })?.response;
      const fieldErrors = resp?.data?.errors;
      if (resp?.status === 400) {
        if (fieldErrors) {
          const qtyKey = Object.keys(fieldErrors).find((k) => k.toLowerCase().includes('qty'));
          const notesKey = Object.keys(fieldErrors).find((k) => k.toLowerCase().includes('note'));
          if (qtyKey && fieldErrors[qtyKey]?.length) {
            setQtyError(fieldErrors[qtyKey][0]);
            return;
          }
          if (notesKey && fieldErrors[notesKey]?.length) {
            setNotesError(fieldErrors[notesKey][0]);
            return;
          }
        }
        setQtyError(formatWorkOrderError(err));
        return;
      }
      toast.error(formatWorkOrderError(err));
    }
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
    let materialDetailsNode: React.ReactNode = null;
    try {
      const expRes = await api.get<BomExplosionResponse>(
        `/bom/explode/${wo.bomItemId}?qty=${wo.plannedQty}`,
        { meta: { handled: true } }
      );
      const l1Children = expRes.data.tree.children;
      materialDetailsNode = (
        <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 1, backgroundColor: 'background.default', border: '1px solid', borderColor: 'divider' }}>
          <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 0.75, color: 'text.primary' }}>
            {t('bom.issueSummaryItems', { count: l1Children.length })}
          </Typography>
          <Stack spacing={0.5}>
            {l1Children.map((child) => (
              <Stack key={child.itemCode} direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="code" sx={{ fontSize: '0.75rem', color: 'accent.600' }}>
                  {child.itemCode}
                </Typography>
                <Typography variant="numeric" sx={{ fontSize: '0.75rem', fontWeight: 500 }}>
                  {child.requiredQty.toLocaleString(i18n.language)} {child.unit}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
      );
    } catch {
      materialDetailsNode = (
        <Typography variant="caption" sx={{ display: 'block', mt: 1.25, color: 'text.secondary' }}>
          {t('bom.issueDetailsUnavailable')}
        </Typography>
      );
    }

    const baseDesc = t('confirm.issueWoDesc');
    const description =
      wo.status === 'Released' ? `${baseDesc} ${t('bom.issueFirstTransitionNote')}` : baseDesc;

    const ok = await confirm({
      title: t('confirm.issueWoTitle', { woNo: wo.orderNo }),
      description,
      details: materialDetailsNode,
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
    setCompleteFieldError('');
    setCompleteTarget(wo);
    setCompleteQty(Math.max(1, wo.plannedQty - wo.completedQty));
  };

  const handleConfirmComplete = async () => {
    if (!completeTarget) return;
    setCompleteError('');
    setCompleteFieldError('');

    const remaining = completeTarget.plannedQty - completeTarget.completedQty;
    if (!Number.isInteger(completeQty) || completeQty <= 0 || completeQty > remaining) {
      setCompleteFieldError(
        t('bom.receiptQtyRangeError', { remaining: remaining.toLocaleString(i18n.language) })
      );
      return;
    }

    const isPartial = completeQty < remaining;
    const formattedQty = completeQty.toLocaleString(i18n.language);

    const ok = await confirm({
      title: isPartial
        ? t('confirm.receivePartialTitle', { qty: formattedQty, woNo: completeTarget.orderNo })
        : t('confirm.completeWoTitle', { woNo: completeTarget.orderNo }),
      description: t('bom.completeConfirmRatio', {
        completed: completeTarget.completedQty.toLocaleString(i18n.language),
        planned: completeTarget.plannedQty.toLocaleString(i18n.language),
        qty: formattedQty,
      }),
      confirmLabel: isPartial
        ? t('confirm.receivePartialConfirm', { qty: formattedQty })
        : t('confirm.completeWoConfirm'),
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
      setCompleteFieldError('');
      toast.success(
        isPartial
          ? t('toast.woReceivedPartial', { qty: formattedQty, woNo: completedOrderNo })
          : t('toast.woCompleted', { woNo: completedOrderNo })
      );
      emitOnboardingStep('complete_wo');
      await loadWorkOrders();
    } catch (err: unknown) {
      setCompleteError(formatWorkOrderError(err));
    }
  };

  const activeWorkOrders = useMemo(
    () => workOrders.filter((w) => w.status === 'Planned' || w.status === 'Released' || w.status === 'InProgress'),
    [workOrders]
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

  const runMrpForIds = useCallback(
    async (ids: number[], handled = false) => {
      setMrpAutoError('');
      try {
        const { data } = await api.post<MrpShortageResponse>(
          '/mrp/shortage',
          { workOrderIds: ids },
          { meta: { handled: true } }
        );
        setMrpResult(data);
      } catch (err: unknown) {
        if (handled) {
          setMrpAutoError(formatWorkOrderError(err));
        } else {
          toast.error(formatWorkOrderError(err));
        }
      }
    },
    [formatWorkOrderError, toast]
  );

  const handleCalculateMrp = async () => {
    await runMrpForIds(selectedWoIds, false);
  };

  useEffect(() => {
    if (location.hash !== '#mrp' || mrpAutoTriggeredRef.current || mrpResult) return;
    const ids = activeWorkOrders.map((w) => w.id).slice(0, 50);
    if (ids.length === 0) return;
    mrpAutoTriggeredRef.current = true;
    setSelectedWoIds(ids);
    runMrpForIds(ids, true);
  }, [location.hash, activeWorkOrders, mrpResult, runMrpForIds]);

  useEffect(() => {
    if (location.hash !== '#mrp' || (!mrpResult && !mrpAutoError) || !mrpCardRef.current) return;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mrpCardRef.current.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    if (reducedMotion || !mrpResult) return;
    setMrpHighlighted(true);
    const timer = setTimeout(() => setMrpHighlighted(false), 1000);
    return () => clearTimeout(timer);
  }, [location.hash, mrpResult, mrpAutoError]);

  const filterCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: workOrders.length,
      Planned: 0,
      Released: 0,
      InProgress: 0,
      Completed: 0,
    };
    for (const wo of workOrders) {
      if (wo.status === 'Planned') counts.Planned += 1;
      else if (wo.status === 'Released') counts.Released += 1;
      else if (wo.status === 'InProgress') counts.InProgress += 1;
      else if (wo.status === 'Completed' || wo.status === 'Closed') counts.Completed += 1;
    }
    return counts;
  }, [workOrders]);

  const filteredWorkOrders = useMemo(() => {
    if (statusFilter === 'all') return workOrders;
    if (statusFilter === 'Completed') {
      return workOrders.filter((w) => w.status === 'Completed' || w.status === 'Closed');
    }
    return workOrders.filter((w) => w.status === statusFilter);
  }, [workOrders, statusFilter]);

  const workOrderColumns: DataTableColumn<WorkOrder>[] = [
    {
      key: 'select',
      header: (
        <Checkbox
          size="small"
          indeterminate={selectedWoIds.length > 0 && selectedWoIds.length < activeWorkOrders.length}
          checked={activeWorkOrders.length > 0 && selectedWoIds.length === activeWorkOrders.length}
          disabled={activeWorkOrders.length === 0}
          onChange={toggleSelectAllActive}
          inputProps={{ 'aria-label': 'select all active work orders' }}
        />
      ),
      width: 44,
      render: (wo) => {
        const isActive = wo.status === 'Planned' || wo.status === 'Released' || wo.status === 'InProgress';
        return (
          <Checkbox
            size="small"
            checked={selectedWoIds.includes(wo.id)}
            disabled={!isActive}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
            onChange={() => toggleSelectWo(wo.id)}
            inputProps={{ 'aria-label': `select ${wo.orderNo}` }}
          />
        );
      },
    },
    {
      key: 'orderNo',
      header: t('bom.orderNo'),
      code: true,
      render: (wo) => (
        <Typography variant="code" sx={{ fontWeight: 500, color: 'accent.600' }}>
          {wo.orderNo}
        </Typography>
      ),
    },
    {
      key: 'sku',
      header: t('bom.sku'),
      render: (wo) => (
        <Typography variant="body2">
          {wo.itemCode} — {wo.itemName}
        </Typography>
      ),
    },
    {
      key: 'progress',
      header: t('bom.progressCol'),
      numeric: true,
      render: (wo) => (
        <Typography variant="numeric" sx={{ fontWeight: 500 }}>
          {wo.completedQty.toLocaleString(i18n.language)} / {wo.plannedQty.toLocaleString(i18n.language)}
        </Typography>
      ),
    },
    {
      key: 'status',
      header: t('bom.status'),
      render: (wo) => <StatusPill status={wo.status} />,
    },
    {
      key: 'notes',
      header: t('bom.notes'),
      render: (wo) => wo.notes,
    },
    {
      key: 'action',
      header: t('bom.action'),
      align: 'right',
      nowrap: true,
      render: (wo) => (
        <Stack
          direction="row"
          spacing={0.5}
          justifyContent="flex-end"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {wo.status === 'Planned' && (
            <>
              <Button
                size="small"
                variant="contained"
                onClick={() => handleTransitionStatus(wo, 'release')}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.release')}
              </Button>
              <Button
                size="small"
                variant="text"
                color="error"
                onClick={() => handleTransitionStatus(wo, 'cancel')}
                sx={{ whiteSpace: 'nowrap' }}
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
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.issue')}
              </Button>
              <Button
                size="small"
                variant="text"
                color="error"
                onClick={() => handleTransitionStatus(wo, 'cancel')}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.cancel')}
              </Button>
            </>
          )}
          {wo.status === 'InProgress' && !wo.isFullyIssued && (
            <>
              <Button
                size="small"
                variant="contained"
                onClick={() => handleIssueMaterials(wo)}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.issue')}
              </Button>
              <Button
                size="small"
                variant="outlined"
                onClick={() => openCompleteDialog(wo)}
                sx={{ whiteSpace: 'nowrap' }}
              >
                {t('bom.completeReceipt')}
              </Button>
            </>
          )}
          {wo.status === 'InProgress' && wo.isFullyIssued && (
            <Button
              size="small"
              variant="contained"
              onClick={() => openCompleteDialog(wo)}
              sx={{ whiteSpace: 'nowrap' }}
            >
              {t('bom.completeReceipt')}
            </Button>
          )}
          {wo.status === 'Completed' && (
            <Button
              size="small"
              variant="contained"
              onClick={() => handleTransitionStatus(wo, 'close')}
              sx={{ whiteSpace: 'nowrap' }}
            >
              {t('bom.close')}
            </Button>
          )}
          {(wo.status === 'Cancelled' || wo.status === 'Closed') && (
            <Typography variant="caption" sx={{ color: 'neutral.500' }}>
              —
            </Typography>
          )}
        </Stack>
      ),
    },
  ];

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack direction="row" flexWrap="wrap" gap={2} alignItems="flex-start">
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
              inputRef={plannedQtyInputRef}
              size="small"
              type="number"
              label={t('bom.plannedQty')}
              value={Number.isNaN(plannedQty) ? '' : plannedQty}
              error={Boolean(qtyError)}
              helperText={qtyError || undefined}
              onChange={(e) => {
                setPlannedQty(Number(e.target.value));
                if (qtyError) setQtyError('');
              }}
              sx={{ width: 180 }}
            />

            <Button
              variant="contained"
              startIcon={<CalculateIcon />}
              onClick={() => loadExplosion(selectedItemId, plannedQty, true)}
              sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
            >
              {t('bom.explodeBom')}
            </Button>

            <TextField
              size="small"
              label={t('bom.workOrderNotes')}
              value={notes}
              error={Boolean(notesError)}
              helperText={notesError || undefined}
              onChange={(e) => {
                setNotes(e.target.value);
                if (notesError) setNotesError('');
              }}
              sx={{ minWidth: 220, flexGrow: 1 }}
            />

            <Button
              variant="outlined"
              color="success"
              startIcon={<AddTaskIcon />}
              onClick={handleCreateWorkOrder}
              sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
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
                <Typography variant="subtitle1">{t('bom.multiLevelTree')}</Typography>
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
                <Typography variant="subtitle1">{t('bom.flattenedPlan')}</Typography>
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
                        <Typography variant="numeric" sx={{ fontWeight: 500, color: 'semantic.success.text' }}>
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
          <Stack
            direction={{ xs: 'column', sm: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', sm: 'center' }}
            spacing={1.5}
            sx={{ mb: 1.5 }}
          >
            <Typography variant="subtitle1">{t('bom.workOrdersTitle')}</Typography>
            <Button
              size="small"
              variant="contained"
              startIcon={<PlaylistAddCheckIcon />}
              disabled={selectedWoIds.length === 0 || selectedWoIds.length > 50}
              onClick={handleCalculateMrp}
              sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
            >
              {t('mrp.calculateBtn', { count: selectedWoIds.length })}
            </Button>
          </Stack>

          <Stack direction="row" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
            {(
              [
                { key: 'all', label: t('bom.filterAll', { count: filterCounts.all }) },
                { key: 'Planned', label: t('bom.filterChip', { label: t('bom.statuses.Planned'), count: filterCounts.Planned }) },
                { key: 'Released', label: t('bom.filterChip', { label: t('bom.statuses.Released'), count: filterCounts.Released }) },
                { key: 'InProgress', label: t('bom.filterChip', { label: t('bom.statuses.InProgress'), count: filterCounts.InProgress }) },
                { key: 'Completed', label: t('bom.filterChip', { label: t('bom.statuses.Completed'), count: filterCounts.Completed }) },
              ] as const
            ).map((chip) => {
              const selected = statusFilter === chip.key;
              return (
                <Chip
                  key={chip.key}
                  size="small"
                  clickable
                  label={chip.label}
                  variant={selected ? 'filled' : 'outlined'}
                  color={selected ? 'primary' : 'default'}
                  onClick={() => setStatusFilterParam(chip.key)}
                />
              );
            })}
          </Stack>

          {workOrders.length === 0 ? (
            <EmptyState
              title={t('bom.emptyNoWorkOrders')}
              description={t('bom.emptyNoWorkOrdersDesc')}
              actionLabel={t('bom.createFirstWorkOrder')}
              onAction={() => plannedQtyInputRef.current?.focus()}
            />
          ) : filteredWorkOrders.length === 0 ? (
            <EmptyState
              title={t('bom.emptyFiltered')}
              description={t('bom.emptyFilteredDesc')}
              actionLabel={t('bom.clearFilter')}
              onAction={() => setStatusFilterParam('all')}
            />
          ) : (
            <DataTable
              columns={workOrderColumns}
              rows={filteredWorkOrders}
              rowKey={(wo) => wo.id}
              onRowClick={(wo) => openWorkOrderDrawer(wo)}
            />
          )}
        </CardContent>
      </Card>

      {mrpAutoError && !mrpResult && (
        <Card id="mrp" ref={mrpCardRef}>
          <CardContent>
            <Alert
              severity="error"
              role="alert"
              action={
                <Button
                  size="small"
                  color="inherit"
                  onClick={() => runMrpForIds(activeWorkOrders.map((w) => w.id).slice(0, 50), true)}
                >
                  {t('dashboard.retry')}
                </Button>
              }
            >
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
                <Typography variant="subtitle1">{t('mrp.resultTitle')}</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {t('mrp.calculatedAt', { time: formatDateTime(mrpResult.calculatedAt, i18n.language) })} · {t('mrp.simulationNotice')}
                </Typography>
              </Box>
              <Stack direction="row" spacing={1}>
                <Chip size="small" label={t('mrp.selectedCount', { count: mrpResult.workOrderCount })} variant="outlined" />
                <Chip
                  size="small"
                  label={t('mrp.shortageCount', { count: mrpResult.shortageItemCount })}
                  color={mrpResult.shortageItemCount > 0 ? 'error' : 'success'}
                />
              </Stack>
            </Stack>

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
                    <TableRow
                      key={item.itemId}
                      sx={hasShortage ? { backgroundColor: 'semantic.danger.bg' } : undefined}
                    >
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
                          <StatusPill status="Shortage" label={item.shortage.toLocaleString(i18n.language)} />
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

      <WorkOrderDetailDrawer
        workOrder={drawerWorkOrder}
        onClose={closeWorkOrderDrawer}
        onTransitionStatus={handleTransitionStatus}
        onIssueMaterials={handleIssueMaterials}
        onOpenComplete={openCompleteDialog}
      />

      <Dialog
        open={Boolean(completeTarget)}
        onClose={() => {
          setCompleteTarget(null);
          setCompleteError('');
        }}
        maxWidth="xs"
        fullWidth
      >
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
                value={Number.isNaN(completeQty) ? '' : completeQty}
                error={Boolean(completeFieldError)}
                helperText={completeFieldError || undefined}
                onChange={(e) => {
                  setCompleteQty(Number(e.target.value));
                  if (completeFieldError) setCompleteFieldError('');
                  if (completeError) setCompleteError('');
                }}
                inputProps={{
                  min: 1,
                  step: 1,
                  'aria-invalid': Boolean(completeFieldError),
                }}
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
          <Button
            onClick={() => {
              setCompleteTarget(null);
              setCompleteError('');
            }}
          >
            {t('bom.cancelDialog')}
          </Button>
          <Button variant="contained" onClick={handleConfirmComplete} sx={{ fontWeight: 700 }}>
            {t('bom.confirmComplete')}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};
