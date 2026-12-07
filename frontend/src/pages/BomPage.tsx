import React, { useEffect, useState, useCallback } from 'react';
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
  Grid,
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
        borderRadius: '8px',
        border: '1px solid #e2e8f0',
        backgroundColor: node.level === 0 ? '#eff6ff' : node.children.length > 0 ? '#f8fafc' : '#ffffff',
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
          sx={{ fontWeight: 700, height: 22, backgroundColor: '#e2e8f0', color: '#334155' }}
        />
        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
          {node.itemCode}
        </Typography>
        <Typography variant="body2" sx={{ fontWeight: 600, color: '#0f172a' }}>
          {node.itemName}
        </Typography>
        <Typography variant="caption" sx={{ color: '#64748b' }}>
          {node.specification}
        </Typography>
      </Stack>

      <Stack direction="row" alignItems="center" spacing={2}>
        {node.scrapRatePercent > 0 && (
          <Chip size="small" label={t('bom.scrap', { rate: node.scrapRatePercent })} variant="outlined" />
        )}
        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
          {node.requiredQty.toLocaleString(locale)} {node.unit}
        </Typography>
        <Typography variant="body2" sx={{ fontFamily: 'monospace', color: '#047857', fontWeight: 700 }}>
          {formatCurrency(node.estimatedCost, locale, BASE_CURRENCY)}
        </Typography>
      </Stack>
    </Box>
    {node.children.map((child) => renderTree(child, t, locale))}
  </Box>
);

export const BomPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<BomItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<number>(0);
  const [plannedQty, setPlannedQty] = useState<number>(120);
  const [explosion, setExplosion] = useState<BomExplosionResponse | null>(null);
  const [standardCostInfo, setStandardCostInfo] = useState<BomItemStandardCost | null>(null);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [notes, setNotes] = useState(() => t('bom.defaultNotes'));
  const [error, setError] = useState('');
  const [completeTarget, setCompleteTarget] = useState<WorkOrder | null>(null);
  const [completeQty, setCompleteQty] = useState<number>(0);
  const [selectedWoIds, setSelectedWoIds] = useState<number[]>([]);
  const [mrpResult, setMrpResult] = useState<MrpShortageResponse | null>(null);

  const loadExplosion = useCallback(async (itemId: number, qty: number) => {
    if (!itemId) return;
    const [expRes, costRes] = await Promise.all([
      api.get<BomExplosionResponse>(`/bom/explode/${itemId}?qty=${qty}`),
      api.get<BomItemStandardCost>(`/bom/items/${itemId}/standard-cost`),
    ]);
    setExplosion(expRes.data);
    setStandardCostInfo(costRes.data);
  }, []);

  const loadWorkOrders = useCallback(async () => {
    const { data } = await api.get<WorkOrder[]>('/bom/work-orders');
    setWorkOrders(data);
    const activeIds = new Set(
      data
        .filter((w) => w.status === 'Planned' || w.status === 'Released' || w.status === 'InProgress')
        .map((w) => w.id)
    );
    setSelectedWoIds((prev) => prev.filter((id) => activeIds.has(id)));
  }, []);

  useEffect(() => {
    api.get<BomItem[]>('/bom/items').then((res) => {
      setItems(res.data);
      if (res.data.length > 0) {
        setSelectedItemId(res.data[0].id);
        loadExplosion(res.data[0].id, 120);
      }
    });
    loadWorkOrders();
  }, [loadExplosion, loadWorkOrders]);

  const handleCreateWorkOrder = async () => {
    if (!selectedItemId || plannedQty <= 0) return;
    await api.post('/bom/work-orders', {
      bomItemId: selectedItemId,
      plannedQty,
      plannedDate: new Date().toISOString().slice(0, 10),
      notes,
    });
    await loadWorkOrders();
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

  const handleTransitionStatus = async (id: number, action: 'release' | 'cancel' | 'close') => {
    setError('');
    try {
      await api.patch(`/bom/work-orders/${id}/${action}`);
      await loadWorkOrders();
    } catch (err: unknown) {
      setError(formatWorkOrderError(err));
    }
  };

  const handleIssueMaterials = async (id: number) => {
    setError('');
    try {
      await api.post(`/bom/work-orders/${id}/issue`);
      await loadWorkOrders();
    } catch (err: unknown) {
      setError(formatWorkOrderError(err));
    }
  };

  const openCompleteDialog = (wo: WorkOrder) => {
    setError('');
    setCompleteTarget(wo);
    setCompleteQty(Math.max(1, wo.plannedQty - wo.completedQty));
  };

  const handleConfirmComplete = async () => {
    if (!completeTarget) return;
    setError('');
    try {
      await api.post(`/bom/work-orders/${completeTarget.id}/complete`, { qty: completeQty });
      setCompleteTarget(null);
      await loadWorkOrders();
    } catch (err: unknown) {
      setCompleteTarget(null);
      setError(formatWorkOrderError(err));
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
    setError('');
    try {
      const { data } = await api.post<MrpShortageResponse>('/mrp/shortage', {
        workOrderIds: selectedWoIds,
      });
      setMrpResult(data);
    } catch (err: unknown) {
      setError(formatWorkOrderError(err));
    }
  };

  const getStatusColor = (status: string): 'default' | 'primary' | 'warning' | 'success' | 'error' | 'info' => {
    switch (status) {
      case 'Released':
        return 'primary';
      case 'InProgress':
        return 'warning';
      case 'Completed':
        return 'success';
      case 'Cancelled':
        return 'error';
      case 'Closed':
        return 'info';
      default:
        return 'default';
    }
  };

  return (
    <Stack spacing={3}>
      {error && (
        <Alert severity="error" onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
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
                  loadExplosion(id, plannedQty);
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
              onClick={() => loadExplosion(selectedItemId, plannedQty)}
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
        <Grid container spacing={2.5}>
          <Grid item xs={12} lg={6}>
            <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0', height: '100%' }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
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
          </Grid>

          <Grid item xs={12} lg={6}>
            <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0', height: '100%' }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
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
                        sx={{ backgroundColor: '#eff6ff', color: '#1d4ed8', fontWeight: 700 }}
                      />
                    )}
                    <Chip
                      size="small"
                      label={t('bom.estCost', {
                        currency: BASE_CURRENCY,
                        amount: formatCurrency(explosion.totalEstimatedCost, i18n.language, BASE_CURRENCY),
                      })}
                      sx={{ backgroundColor: '#ecfdf5', color: '#047857', fontWeight: 700 }}
                    />
                  </Stack>
                </Stack>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ backgroundColor: '#f8fafc' }}>
                      <TableCell sx={{ fontWeight: 700 }}>{t('bom.material')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{t('bom.fullBatch')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{t('bom.tailBatch')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{t('bom.totalQty')}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>{t('bom.cost', { currency: BASE_CURRENCY })}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {explosion.flattenedMaterials.map((m) => (
                      <TableRow key={m.itemCode}>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                            {m.itemCode}
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#64748b' }}>
                            {m.itemName}
                          </Typography>
                        </TableCell>
                        <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{m.fullBatchQty.toLocaleString(i18n.language)}</TableCell>
                        <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{m.tailBatchQty.toLocaleString(i18n.language)}</TableCell>
                        <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                          {m.totalRequiredQty.toLocaleString(i18n.language)} {m.unit}
                        </TableCell>
                        <TableCell align="right" sx={{ fontFamily: 'monospace', color: '#047857', fontWeight: 700 }}>
                          {formatCurrency(m.totalCost, i18n.language, BASE_CURRENCY)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5} sx={{ mb: 1.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
              {t('bom.workOrdersTitle')}
            </Typography>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              startIcon={<PlaylistAddCheckIcon />}
              disabled={selectedWoIds.length === 0}
              onClick={handleCalculateMrp}
              sx={{ textTransform: 'none', fontWeight: 700 }}
            >
              {t('mrp.calculateBtn', { count: selectedWoIds.length })}
            </Button>
          </Stack>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#f8fafc' }}>
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    disabled={activeWorkOrders.length === 0}
                    checked={activeWorkOrders.length > 0 && selectedWoIds.length === activeWorkOrders.length}
                    indeterminate={selectedWoIds.length > 0 && selectedWoIds.length < activeWorkOrders.length}
                    onChange={toggleSelectAllActive}
                  />
                </TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t('bom.orderNo')}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t('bom.sku')}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>{t('bom.progressCol')}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t('bom.status')}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t('bom.notes')}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>{t('bom.action')}</TableCell>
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
                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{wo.orderNo}</TableCell>
                  <TableCell>{wo.itemCode} — {wo.itemName}</TableCell>
                  <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                    {wo.completedQty.toLocaleString(i18n.language)} / {wo.plannedQty.toLocaleString(i18n.language)}
                  </TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={t(`bom.statuses.${wo.status}`, { defaultValue: wo.status })}
                      color={getStatusColor(wo.status)}
                    />
                  </TableCell>
                  <TableCell>{wo.notes}</TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                      {wo.status === 'Planned' && (
                        <>
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => handleTransitionStatus(wo.id, 'release')}
                            sx={{ textTransform: 'none' }}
                          >
                            {t('bom.release')}
                          </Button>
                          <Button
                            size="small"
                            color="error"
                            onClick={() => handleTransitionStatus(wo.id, 'cancel')}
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
                            onClick={() => handleIssueMaterials(wo.id)}
                            sx={{ textTransform: 'none' }}
                          >
                            {t('bom.issue')}
                          </Button>
                          <Button
                            size="small"
                            color="error"
                            onClick={() => handleTransitionStatus(wo.id, 'cancel')}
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
                              onClick={() => handleIssueMaterials(wo.id)}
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
                          onClick={() => handleTransitionStatus(wo.id, 'close')}
                          sx={{ textTransform: 'none' }}
                        >
                          {t('bom.close')}
                        </Button>
                      )}
                      {(wo.status === 'Cancelled' || wo.status === 'Closed') ? (
                        <Typography variant="caption" sx={{ color: '#94a3b8' }}>—</Typography>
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

      {mrpResult && (
        <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <CardContent>
            <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5} sx={{ mb: 1.5 }}>
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                  {t('mrp.resultTitle')}
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748b' }}>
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

            <Table size="small">
              <TableHead>
                <TableRow sx={{ backgroundColor: '#f8fafc' }}>
                  <TableCell sx={{ fontWeight: 700 }}>{t('mrp.colItem')}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t('mrp.colType')}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{t('mrp.colGross')}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{t('mrp.colIssued')}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{t('mrp.colNet')}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{t('mrp.colOnHand')}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 700 }}>{t('mrp.colShortage')}</TableCell>
                  <TableCell sx={{ fontWeight: 700 }}>{t('mrp.colSources')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {mrpResult.items.map((item) => {
                  const hasShortage = item.shortage > 0;
                  return (
                    <TableRow key={item.itemId} sx={{ backgroundColor: hasShortage ? '#fef2f2' : 'inherit' }}>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                          {item.itemCode}
                        </Typography>
                        <Typography variant="caption" sx={{ color: '#64748b' }}>
                          {item.name} ({item.uom})
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={t(`inventory.types.${item.itemType}`, { defaultValue: item.itemType })}
                        />
                      </TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace' }}>
                        {item.grossRequirement.toLocaleString(i18n.language)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace', color: '#64748b' }}>
                        {item.alreadyIssued.toLocaleString(i18n.language)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 600 }}>
                        {item.netRequirement.toLocaleString(i18n.language)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace', color: '#047857' }}>
                        {item.onHand.toLocaleString(i18n.language)}
                      </TableCell>
                      <TableCell align="right">
                        {hasShortage ? (
                          <Chip
                            size="small"
                            color="error"
                            label={item.shortage.toLocaleString(i18n.language)}
                            sx={{ fontFamily: 'monospace', fontWeight: 800 }}
                          />
                        ) : (
                          <Typography variant="body2" sx={{ fontFamily: 'monospace', color: '#047857', fontWeight: 600 }}>
                            0
                          </Typography>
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

      <Dialog open={Boolean(completeTarget)} onClose={() => setCompleteTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>
          {t('bom.completeDialogTitle', { orderNo: completeTarget?.orderNo })}
        </DialogTitle>
        <DialogContent>
          {completeTarget && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="body2" sx={{ color: '#64748b' }}>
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
                onChange={(e) => setCompleteQty(Number(e.target.value))}
                inputProps={{ min: 0.0001, step: 'any' }}
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setCompleteTarget(null)} sx={{ textTransform: 'none' }}>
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
