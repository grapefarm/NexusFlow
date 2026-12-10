import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  TextField,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import CalculateIcon from '@mui/icons-material/Calculate';
import AddTaskIcon from '@mui/icons-material/AddTask';
import PlaylistAddCheckIcon from '@mui/icons-material/PlaylistAddCheck';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import { emitOnboardingStep } from '../onboarding/events';
import { PageGrid } from '../components/PageGrid';
import { DataTable, type DataTableColumn } from '../components/data/DataTable';
import { EmptyState } from '../components/data/EmptyState';
import { StatusPill } from '../components/data/StatusPill';
import { BomTreeTable } from '../components/bom/BomTreeTable';
import { WorkOrderActions } from '../components/bom/WorkOrderActions';
import { WorkOrderDetailDrawer } from '../components/bom/WorkOrderDetailDrawer';
import { useToast } from '../components/feedback/ToastProvider';
import { useConfirm } from '../components/feedback/ConfirmProvider';
import type {
  BomExplosionResponse,
  BomItem,
  BomItemStandardCost,
  MrpRequirementLine,
  MrpShortageResponse,
  StockShortageDetail,
  WorkOrder,
} from '../types/portal';
import { BASE_CURRENCY, formatCurrency, formatDateTime, formatQty, getBusinessTodayYmd } from '../utils/formatters';
import { getApiErrorMessage } from '../utils/errorHandling';

type StatusFilter = 'all' | 'Planned' | 'Released' | 'InProgress' | 'Completed';

export const BomPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const toast = useToast();
  const confirm = useConfirm();
  const isNarrowTable = useMediaQuery('(max-width: 1099.95px)');
  const isCardLayout = useMediaQuery('(max-width: 600px)');
  const mrpCardRef = useRef<HTMLDivElement | null>(null);
  const mrpAutoTriggeredRef = useRef(false);
  const plannedQtyInputRef = useRef<HTMLInputElement | null>(null);
  const lastOpenedWoIdRef = useRef<number | null>(null);
  const prevSelectedWoIdRef = useRef<number | null>(null);
  const explodeAbortRef = useRef<AbortController | null>(null);
  const itemsInitializedRef = useRef(false);

  const [mrpHighlighted, setMrpHighlighted] = useState(false);
  const [mrpAutoError, setMrpAutoError] = useState('');
  const [mrpCalculating, setMrpCalculating] = useState(false);
  const [treeRecalculating, setTreeRecalculating] = useState(false);
  const [items, setItems] = useState<BomItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<number>(0);
  const [plannedQty, setPlannedQty] = useState<number>(() => {
    const qParam = Number(searchParams.get('qty'));
    return Number.isInteger(qParam) && qParam > 0 ? qParam : 120;
  });
  const [treeSearch, setTreeSearch] = useState<string>(() => searchParams.get('q') ?? '');
  const [qtyError, setQtyError] = useState('');
  const [notesError, setNotesError] = useState('');
  const [explosion, setExplosion] = useState<BomExplosionResponse | null>(null);
  const [standardCostInfo, setStandardCostInfo] = useState<BomItemStandardCost | null>(null);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [workOrdersLoaded, setWorkOrdersLoaded] = useState(false);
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
    } else if (prevSelectedWoIdRef.current !== null && lastOpenedWoIdRef.current !== null) {
      const restoreId = lastOpenedWoIdRef.current;
      requestAnimationFrame(() => {
        const row = document.querySelector<HTMLElement>(`[data-row-key="${restoreId}"]`);
        row?.focus();
      });
    }
    prevSelectedWoIdRef.current = selectedWoId;
  }, [selectedWoId]);

  useEffect(() => {
    if (!workOrdersLoaded || selectedWoId === null) return;
    if (!drawerWorkOrder) {
      toast.error(t('bom.woNotFound'));
      const params = new URLSearchParams(searchParams);
      params.delete('wo');
      setSearchParams(params, { replace: true });
    }
  }, [workOrdersLoaded, selectedWoId, drawerWorkOrder, searchParams, setSearchParams, toast, t]);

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
        const row = document.querySelector<HTMLElement>(`[data-row-key="${restoreId}"]`);
        row?.focus();
      });
    }
  };

  const syncBomUrlParams = useCallback(
    (patch: { bomId?: number; qty?: number; q?: string }) => {
      const params = new URLSearchParams(searchParams);
      if (patch.bomId !== undefined) {
        if (patch.bomId > 0) params.set('bomId', String(patch.bomId));
        else params.delete('bomId');
      }
      if (patch.qty !== undefined) {
        if (Number.isInteger(patch.qty) && patch.qty > 0) params.set('qty', String(patch.qty));
      }
      if (patch.q !== undefined) {
        if (patch.q.trim()) params.set('q', patch.q);
        else params.delete('q');
      }
      setSearchParams(params, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const loadExplosion = useCallback(
    async (itemId: number, qty: number, userInitiated = false) => {
      if (!itemId || !Number.isInteger(qty) || qty <= 0) return;
      explodeAbortRef.current?.abort();
      const controller = new AbortController();
      explodeAbortRef.current = controller;
      setTreeRecalculating(true);
      try {
        const [expRes, costRes] = await Promise.all([
          api.get<BomExplosionResponse>(`/bom/explode/${itemId}?qty=${qty}`, {
            signal: controller.signal,
          }),
          api.get<BomItemStandardCost>(`/bom/items/${itemId}/standard-cost`, {
            signal: controller.signal,
          }),
        ]);
        if (controller.signal.aborted) return;
        setExplosion(expRes.data);
        setStandardCostInfo(costRes.data);
        if (userInitiated) {
          emitOnboardingStep('view_bom');
        }
      } catch (err: unknown) {
        if ((err as { name?: string; code?: string })?.name === 'CanceledError' ||
            (err as { code?: string })?.code === 'ERR_CANCELED') {
          return;
        }
        // Other errors handled by global API error interceptor
      } finally {
        if (explodeAbortRef.current === controller) {
          setTreeRecalculating(false);
        }
      }
    },
    []
  );

  const loadWorkOrders = useCallback(async () => {
    try {
      const { data } = await api.get<WorkOrder[]>('/bom/work-orders');
      setWorkOrders(data);
      setWorkOrdersLoaded(true);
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

  const searchParamsRef = useRef(searchParams);
  searchParamsRef.current = searchParams;
  const setSearchParamsRef = useRef(setSearchParams);
  setSearchParamsRef.current = setSearchParams;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    api
      .get<BomItem[]>('/bom/items')
      .then((res) => {
        setItems(res.data);
        if (res.data.length > 0 && !itemsInitializedRef.current) {
          itemsInitializedRef.current = true;
          const curParams = searchParamsRef.current;
          const bomIdParam = curParams.get('bomId');
          const parsedBomId = bomIdParam ? Number(bomIdParam) : null;
          let targetId = res.data[0].id;
          if (bomIdParam !== null) {
            if (parsedBomId && res.data.some((i) => i.id === parsedBomId)) {
              targetId = parsedBomId;
            } else {
              toastRef.current.error(tRef.current('bom.bomNotFound'));
              const nextParams = new URLSearchParams(curParams);
              nextParams.delete('bomId');
              setSearchParamsRef.current(nextParams, { replace: true });
            }
          }
          setSelectedItemId(targetId);
          const qParam = Number(curParams.get('qty'));
          const initialQty = Number.isInteger(qParam) && qParam > 0 ? qParam : 120;
          loadExplosion(targetId, initialQty);
        }
      })
      .catch(() => {});
    loadWorkOrders();
  }, [loadExplosion, loadWorkOrders]);

  // Debounced live recalculation when plannedQty changes
  const isFirstQtyRenderRef = useRef(true);
  useEffect(() => {
    if (isFirstQtyRenderRef.current) {
      isFirstQtyRenderRef.current = false;
      return;
    }
    if (!selectedItemId) return;
    if (!Number.isInteger(plannedQty) || plannedQty <= 0) {
      setQtyError(t('bom.qtyIntegerError'));
      return;
    }
    setQtyError('');
    const timer = setTimeout(() => {
      syncBomUrlParams({ qty: plannedQty });
      loadExplosion(selectedItemId, plannedQty, false);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plannedQty]);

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
          plannedDate: getBusinessTodayYmd(),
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
      const resp = (err as {
        response?: {
          status?: number;
          data?: {
            errors?: Record<string, string[]>;
          };
        };
      })?.response;
      const fieldErrors = resp?.data?.errors;
      if (resp?.status === 400 && fieldErrors) {
        const qtyKey = Object.keys(fieldErrors).find((k) => k.toLowerCase().includes('qty'));
        if (qtyKey && fieldErrors[qtyKey]?.length) {
          setCompleteFieldError(fieldErrors[qtyKey][0]);
          setCompleteError('');
          return;
        }
      }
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
    async (ids: number[], _handled = false) => {
      setMrpAutoError('');
      setMrpCalculating(true);
      try {
        const { data } = await api.post<MrpShortageResponse>(
          '/mrp/shortage',
          { workOrderIds: ids },
          { meta: { handled: true } }
        );
        setMrpResult(data);
      } catch (err: unknown) {
        setMrpAutoError(formatWorkOrderError(err));
      } finally {
        setMrpCalculating(false);
      }
    },
    [formatWorkOrderError]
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
        <Box>
          <Typography variant="code" sx={{ fontWeight: 500, color: 'accent.600', display: 'block' }}>
            {wo.orderNo}
          </Typography>
          {isNarrowTable && (
            <Box sx={{ mt: 0.5 }}>
              <StatusPill status={wo.status} />
            </Box>
          )}
        </Box>
      ),
    },
    {
      key: 'sku',
      header: t('bom.sku'),
      render: (wo) => (
        <Tooltip
          title={
            wo.notes
              ? `${wo.itemCode} — ${wo.itemName} · ${wo.notes}`
              : `${wo.itemCode} — ${wo.itemName}`
          }
        >
          <Box sx={{ maxWidth: isNarrowTable ? 96 : 130 }}>
            <Typography
              variant="code"
              sx={{ display: 'block', whiteSpace: 'nowrap', fontWeight: 500 }}
            >
              {wo.itemCode}
            </Typography>
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                color: 'text.secondary',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {wo.itemName}
            </Typography>
          </Box>
        </Tooltip>
      ),
    },
    {
      key: 'progress',
      header: t('bom.progressCol'),
      align: 'right',
      width: isNarrowTable ? 80 : 95,
      cellSx: isNarrowTable ? { whiteSpace: 'normal', maxWidth: 80 } : undefined,
      render: (wo) => (
        <Typography variant="numeric" sx={{ fontWeight: 500, whiteSpace: 'nowrap' }}>
          {wo.completedQty.toLocaleString(i18n.language)} / {wo.plannedQty.toLocaleString(i18n.language)}
        </Typography>
      ),
    },
    ...(!isNarrowTable
      ? ([
          {
            key: 'status',
            header: t('bom.status'),
            render: (wo) => <StatusPill status={wo.status} />,
          },
          {
            key: 'notes',
            header: t('bom.notes'),
            render: (wo) => (
              <Tooltip title={wo.notes || ''}>
                <Typography
                  variant="body2"
                  sx={{
                    maxWidth: 100,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {wo.notes}
                </Typography>
              </Tooltip>
            ),
          },
        ] as DataTableColumn<WorkOrder>[])
      : []),
    {
      key: 'action',
      header: t('bom.action'),
      align: 'right',
      nowrap: true,
      render: (wo) => (
        <WorkOrderActions
          wo={wo}
          compactActions={isNarrowTable}
          onTransitionStatus={handleTransitionStatus}
          onIssueMaterials={handleIssueMaterials}
          onOpenComplete={openCompleteDialog}
        />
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
                  syncBomUrlParams({ bomId: id });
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
        <PageGrid columns={{ xs: 1 }} gap={2.5}>
          <Card>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
                <Typography variant="subtitle1">{t('bom.multiLevelTree')}</Typography>
                <Stack direction="row" spacing={1}>
                  <Chip size="small" label={t('bom.fullBatches', { count: explosion.fullBatches })} color="primary" />
                  <Chip size="small" label={t('bom.tail', { qty: explosion.tailQty, ratio: explosion.tailRatio })} color="warning" />
                </Stack>
              </Stack>
              <BomTreeTable
                root={explosion.tree}
                searchQuery={treeSearch}
                onSearchQueryChange={(q) => {
                  setTreeSearch(q);
                  syncBomUrlParams({ q });
                }}
                recalculating={treeRecalculating}
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent>
              <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 1.5 }}>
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
              <DataTable
                rowKey={(m) => m.itemCode}
                rows={explosion.flattenedMaterials}
                columns={[
                  {
                    key: 'material',
                    header: t('bom.material'),
                    render: (m) => (
                      <Box>
                        <Typography variant="code" sx={{ fontWeight: 500, display: 'block', whiteSpace: 'nowrap' }}>
                          {m.itemCode}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {m.itemName}
                        </Typography>
                      </Box>
                    ),
                  },
                  {
                    key: 'fullBatch',
                    header: t('bom.fullBatch'),
                    numeric: true,
                    render: (m) => <Typography variant="numeric">{formatQty(m.fullBatchQty, i18n.language)}</Typography>,
                  },
                  {
                    key: 'tailBatch',
                    header: t('bom.tailBatch'),
                    numeric: true,
                    render: (m) => <Typography variant="numeric">{formatQty(m.tailBatchQty, i18n.language)}</Typography>,
                  },
                  {
                    key: 'totalQty',
                    header: t('bom.totalQty'),
                    numeric: true,
                    render: (m) => (
                      <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                        {formatQty(m.totalRequiredQty, i18n.language)} {m.unit}
                      </Typography>
                    ),
                  },
                  {
                    key: 'cost',
                    header: t('bom.cost', { currency: BASE_CURRENCY }),
                    numeric: true,
                    render: (m) => (
                      <Typography variant="numeric" sx={{ fontWeight: 500, color: 'semantic.success.text' }}>
                        {formatCurrency(m.totalCost, i18n.language, BASE_CURRENCY)}
                      </Typography>
                    ),
                  },
                ]}
              />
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
              startIcon={mrpCalculating ? <CircularProgress size={14} color="inherit" /> : <PlaylistAddCheckIcon />}
              disabled={mrpCalculating || selectedWoIds.length === 0 || selectedWoIds.length > 50}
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
          ) : isCardLayout ? (
            <Stack spacing={1.5} data-testid="work-orders-card-list">
              {filteredWorkOrders.map((wo) => {
                const isActive =
                  wo.status === 'Planned' || wo.status === 'Released' || wo.status === 'InProgress';
                const pct =
                  wo.plannedQty > 0
                    ? Math.min(100, Math.round((wo.completedQty / wo.plannedQty) * 100))
                    : 0;
                return (
                  <Card
                    key={wo.id}
                    variant="outlined"
                    data-row-key={String(wo.id)}
                    tabIndex={0}
                    onClick={() => openWorkOrderDrawer(wo)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        openWorkOrderDrawer(wo);
                      }
                    }}
                    sx={{
                      cursor: 'pointer',
                      '&:hover': { bgcolor: 'action.hover' },
                      '&:focus-visible': {
                        outline: '2px solid',
                        outlineColor: 'accent.600',
                        outlineOffset: -2,
                      },
                    }}
                  >
                    <CardContent sx={{ p: 1.5, '&:last-child': { pb: 1.5 } }}>
                      <Stack spacing={1}>
                        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                          <Stack direction="row" alignItems="center" gap={0.5} sx={{ minWidth: 0 }}>
                            <Checkbox
                              size="small"
                              checked={selectedWoIds.includes(wo.id)}
                              disabled={!isActive}
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                              onChange={() => toggleSelectWo(wo.id)}
                              inputProps={{ 'aria-label': `select ${wo.orderNo}` }}
                              sx={{ p: 0.5 }}
                            />
                            <Typography variant="code" sx={{ fontWeight: 500, color: 'accent.600' }}>
                              {wo.orderNo}
                            </Typography>
                          </Stack>
                          <StatusPill status={wo.status} />
                        </Stack>

                        <Box>
                          <Typography variant="code" sx={{ display: 'block', fontWeight: 500 }}>
                            {wo.itemCode}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {wo.itemName}
                          </Typography>
                        </Box>

                        <Box>
                          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.5 }}>
                            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                              {t('bom.progressCol')}
                            </Typography>
                            <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                              {wo.completedQty.toLocaleString(i18n.language)} / {wo.plannedQty.toLocaleString(i18n.language)}
                            </Typography>
                          </Stack>
                          <LinearProgress
                            variant="determinate"
                            value={pct}
                            aria-label={`${wo.orderNo} ${t('bom.progressCol')}`}
                            sx={{ height: 4, borderRadius: 2 }}
                          />
                        </Box>

                        <WorkOrderActions
                          wo={wo}
                          compactActions={true}
                          onTransitionStatus={handleTransitionStatus}
                          onIssueMaterials={handleIssueMaterials}
                          onOpenComplete={openCompleteDialog}
                        />
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          ) : (
            <DataTable
              columns={workOrderColumns}
              rows={filteredWorkOrders}
              rowKey={(wo) => wo.id}
              onRowClick={(wo) => openWorkOrderDrawer(wo)}
              tableSx={{ '& .MuiTableCell-root': { px: isNarrowTable ? 0.75 : 1.25 } }}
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

      {mrpResult && (() => {
        const sortedMrpItems = [...mrpResult.items].sort((a, b) => {
          const diff = b.shortage - a.shortage;
          return diff !== 0 ? diff : a.itemCode.localeCompare(b.itemCode);
        });
        const totalItems = sortedMrpItems.length;
        const readyCount = sortedMrpItems.filter((i) => i.shortage <= 0).length;
        const readinessPct = totalItems > 0 ? Math.round((readyCount / totalItems) * 100) : 100;
        const mrpColumns: DataTableColumn<MrpRequirementLine>[] = [
          {
            key: 'itemCode',
            header: t('mrp.colItem'),
            render: (item) => (
              <Box>
                <Typography variant="code" sx={{ fontWeight: 500, color: 'accent.600', display: 'block', whiteSpace: 'nowrap' }}>
                  {item.itemCode}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {item.name}
                </Typography>
              </Box>
            ),
          },
          {
            key: 'required',
            header: t('mrp.colNet'),
            numeric: true,
            render: (item) => (
              <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                {formatQty(item.netRequirement, i18n.language)}
              </Typography>
            ),
          },
          {
            key: 'onHand',
            header: t('mrp.colOnHand'),
            numeric: true,
            render: (item) => (
              <Typography variant="numeric" sx={{ color: 'semantic.success.text' }}>
                {formatQty(item.onHand, i18n.language)}
              </Typography>
            ),
          },
          {
            key: 'shortage',
            header: t('mrp.colShortage'),
            numeric: true,
            render: (item) => (
              <Typography
                variant="numeric"
                sx={{
                  fontWeight: 500,
                  color: item.shortage > 0 ? 'semantic.danger.text' : 'text.secondary',
                }}
              >
                {formatQty(item.shortage, i18n.language)}
              </Typography>
            ),
          },
          {
            key: 'uom',
            header: t('mrp.colUnit'),
            render: (item) => (
              <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                {item.uom}
              </Typography>
            ),
          },
          {
            key: 'status',
            header: t('mrp.colStatus'),
            render: (item) =>
              item.shortage > 0 ? (
                <StatusPill status="Shortage" />
              ) : (
                <StatusPill status="Ready" />
              ),
          },
        ];

        return (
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
                <Stack direction="row" spacing={1} alignItems="center">
                  <Chip size="small" label={t('mrp.selectedCount', { count: mrpResult.workOrderCount })} variant="outlined" />
                  <Button
                    size="small"
                    variant="outlined"
                    endIcon={<OpenInNewIcon fontSize="small" />}
                    onClick={() => navigate('/inventory')}
                    sx={{ whiteSpace: 'nowrap' }}
                  >
                    {t('mrp.goToInventory')}
                  </Button>
                </Stack>
              </Stack>

              <Box sx={{ mb: 2 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 0.75 }}>
                  <Typography variant="body2" data-testid="mrp-readiness-summary" sx={{ fontWeight: 500 }}>
                    {t('mrp.readinessSummary', { ready: readyCount, total: totalItems })}
                  </Typography>
                  <Typography variant="numeric" sx={{ color: 'text.secondary' }}>
                    {readinessPct}%
                  </Typography>
                </Stack>
                <LinearProgress
                  variant="determinate"
                  value={readinessPct}
                  aria-label={t('mrp.readinessAria', { ready: readyCount, total: totalItems })}
                  color={mrpResult.shortageItemCount > 0 ? 'warning' : 'success'}
                  sx={{ height: 6, borderRadius: 3 }}
                />
              </Box>

              {mrpResult.shortageItemCount === 0 && (
                <Box
                  data-testid="mrp-all-ready-banner"
                  sx={{
                    mb: 2,
                    p: 1.5,
                    borderRadius: 1.5,
                    border: '1px solid',
                    borderColor: 'semantic.success.border',
                    bgcolor: 'semantic.success.bg',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                  }}
                >
                  <CheckCircleOutlineIcon sx={{ color: 'semantic.success.text' }} />
                  <Box>
                    <Typography variant="body2" sx={{ fontWeight: 500, color: 'semantic.success.text' }}>
                      {t('mrp.allReadyTitle')}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {t('mrp.allReadyDesc')}
                    </Typography>
                  </Box>
                </Box>
              )}

              <DataTable
                rowKey={(item) => item.itemId}
                rows={sortedMrpItems}
                columns={mrpColumns}
              />
            </CardContent>
          </Card>
        );
      })()}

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
