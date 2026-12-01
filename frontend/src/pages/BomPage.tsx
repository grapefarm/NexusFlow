import React, { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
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
import { api } from '../services/api';
import type { BomExplosionResponse, BomItem, BomTreeNode, WorkOrder } from '../types/portal';

const renderTree = (node: BomTreeNode) => (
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
          <Chip size="small" label={`Scrap ${node.scrapRatePercent}%`} variant="outlined" />
        )}
        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
          {node.requiredQty.toLocaleString()} {node.unit}
        </Typography>
        <Typography variant="body2" sx={{ fontFamily: 'monospace', color: '#047857', fontWeight: 700 }}>
          ${node.estimatedCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </Typography>
      </Stack>
    </Box>
    {node.children.map((child) => renderTree(child))}
  </Box>
);

export const BomPage: React.FC = () => {
  const [items, setItems] = useState<BomItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<number>(0);
  const [plannedQty, setPlannedQty] = useState<number>(120);
  const [explosion, setExplosion] = useState<BomExplosionResponse | null>(null);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [notes, setNotes] = useState('Batch production run');

  const loadExplosion = useCallback(async (itemId: number, qty: number) => {
    if (!itemId) return;
    const { data } = await api.get<BomExplosionResponse>(`/bom/explode/${itemId}?qty=${qty}`);
    setExplosion(data);
  }, []);

  const loadWorkOrders = useCallback(async () => {
    const { data } = await api.get<WorkOrder[]>('/bom/work-orders');
    setWorkOrders(data);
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

  const handleAdvanceStatus = async (id: number) => {
    await api.patch(`/bom/work-orders/${id}/advance`);
    await loadWorkOrders();
  };

  return (
    <Stack spacing={3}>
      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        <CardContent>
          <Stack direction="row" flexWrap="wrap" gap={2} alignItems="center">
            <FormControl size="small" sx={{ minWidth: 280 }}>
              <InputLabel>Finished SKU</InputLabel>
              <Select
                label="Finished SKU"
                value={selectedItemId || ''}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedItemId(id);
                  loadExplosion(id, plannedQty);
                }}
              >
                {items.map((item) => (
                  <MenuItem key={item.id} value={item.id}>
                    {item.itemCode} — {item.itemName} (Batch: {item.standardBatchSize})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField
              size="small"
              type="number"
              label="Planned Quantity"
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
              Explode BOM
            </Button>

            <TextField
              size="small"
              label="Work Order Notes"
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
              Create Work Order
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
                    Multi-Level BOM Tree
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Chip size="small" label={`Full Batches: ${explosion.fullBatches}`} color="primary" />
                    <Chip size="small" label={`Tail: ${explosion.tailQty} (${explosion.tailRatio}x)`} color="warning" />
                  </Stack>
                </Stack>
                {renderTree(explosion.tree)}
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} lg={6}>
            <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0', height: '100%' }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                    Flattened Raw Material Batch Plan
                  </Typography>
                  <Chip
                    size="small"
                    label={`Est. Cost: $${explosion.totalEstimatedCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}`}
                    sx={{ backgroundColor: '#ecfdf5', color: '#047857', fontWeight: 700 }}
                  />
                </Stack>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ backgroundColor: '#f8fafc' }}>
                      <TableCell sx={{ fontWeight: 700 }}>Material</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Full Batch</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Tail Batch</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Total Qty</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 700 }}>Cost</TableCell>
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
                        <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{m.fullBatchQty}</TableCell>
                        <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{m.tailBatchQty}</TableCell>
                        <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                          {m.totalRequiredQty} {m.unit}
                        </TableCell>
                        <TableCell align="right" sx={{ fontFamily: 'monospace', color: '#047857', fontWeight: 700 }}>
                          ${m.totalCost.toLocaleString(undefined, { minimumFractionDigits: 2 })}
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
          <Typography variant="subtitle1" sx={{ fontWeight: 800, mb: 1.5 }}>
            Work Orders (Live Audit-Tracked)
          </Typography>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 700 }}>Order No</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>SKU</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>Planned Qty</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Notes</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {workOrders.map((wo) => (
                <TableRow key={wo.id}>
                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{wo.orderNo}</TableCell>
                  <TableCell>{wo.itemCode} — {wo.itemName}</TableCell>
                  <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{wo.plannedQty}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={wo.status}
                      color={wo.status === 'Completed' ? 'success' : wo.status === 'Released' ? 'primary' : 'default'}
                    />
                  </TableCell>
                  <TableCell>{wo.notes}</TableCell>
                  <TableCell align="right">
                    <Button
                      size="small"
                      disabled={wo.status === 'Completed'}
                      onClick={() => handleAdvanceStatus(wo.id)}
                      sx={{ textTransform: 'none' }}
                    >
                      {wo.status === 'Completed' ? 'Completed' : 'Advance Status'}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </Stack>
  );
};
