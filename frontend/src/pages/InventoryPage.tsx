import React, { useEffect, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Drawer,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import type { InventoryBalanceItem, InventoryTransactionItem } from '../types/portal';
import { formatDateTime, formatNumber } from '../utils/formatters';

export const InventoryPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [balances, setBalances] = useState<InventoryBalanceItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<InventoryBalanceItem | null>(null);
  const [transactions, setTransactions] = useState<InventoryTransactionItem[]>([]);

  useEffect(() => {
    api.get<InventoryBalanceItem[]>('/inventory/balances').then((res) => setBalances(res.data));
  }, []);

  const handleSelectItem = async (item: InventoryBalanceItem) => {
    setSelectedItem(item);
    const { data } = await api.get<InventoryTransactionItem[]>(`/inventory/items/${item.itemId}/transactions`);
    setTransactions(data);
  };

  return (
    <Stack spacing={2.5}>
      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
            <Box>
              <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                {t('inventory.title')}
              </Typography>
              <Typography variant="caption" sx={{ color: '#64748b' }}>
                {t('inventory.subtitle')}
              </Typography>
            </Box>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              {t('inventory.tipDrawer')}
            </Typography>
          </Stack>

          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#f8fafc' }}>
                <TableCell sx={{ fontWeight: 700 }}>{t('inventory.itemCode')}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t('inventory.itemName')}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t('inventory.itemType')}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>{t('inventory.onHandQty')}</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>{t('inventory.unit')}</TableCell>
                <TableCell align="right" sx={{ fontWeight: 700 }}>{t('inventory.version')}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {balances.map((row) => (
                <TableRow
                  key={row.id}
                  hover
                  selected={selectedItem?.id === row.id}
                  onClick={() => handleSelectItem(row)}
                  sx={{ cursor: 'pointer' }}
                >
                  <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                    {row.itemCode}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>{row.itemName}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={t(`inventory.types.${row.itemType}`, { defaultValue: row.itemType })}
                      color={row.itemType === 'Finished' ? 'primary' : row.itemType === 'SubAssembly' ? 'secondary' : 'default'}
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#047857' }}>
                    {formatNumber(row.onHandQty, i18n.language, 2)}
                  </TableCell>
                  <TableCell>{row.unit}</TableCell>
                  <TableCell align="right" sx={{ fontFamily: 'monospace', color: '#64748b' }}>
                    v{row.version}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Drawer
        anchor="right"
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        PaperProps={{ sx: { width: { xs: '100%', sm: 580 }, p: 3 } }}
      >
        {selectedItem && (
          <Stack spacing={2}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Box>
                <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                  {t('inventory.drawerTitle', { code: selectedItem.itemCode })}
                </Typography>
                <Typography variant="caption" sx={{ color: '#64748b' }}>
                  {selectedItem.itemName} · {t('inventory.onHandQty')}: {formatNumber(selectedItem.onHandQty, i18n.language, 2)} {selectedItem.unit}
                </Typography>
              </Box>
              <IconButton size="small" onClick={() => setSelectedItem(null)}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Stack>

            {transactions.length === 0 ? (
              <Typography variant="body2" sx={{ color: '#64748b' }}>
                {t('inventory.noTransactions')}
              </Typography>
            ) : (
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ backgroundColor: '#f8fafc' }}>
                    <TableCell sx={{ fontWeight: 700 }}>{t('inventory.txnDate')}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{t('inventory.txnType')}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{t('inventory.qty')}</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700 }}>{t('inventory.balanceAfter')}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{t('inventory.refNo')}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{t('inventory.createdBy')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {transactions.map((txn) => (
                    <TableRow key={txn.id}>
                      <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap', fontSize: '0.75rem' }}>
                        {formatDateTime(txn.txnDate, i18n.language)}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={t(`inventory.txnTypes.${txn.txnType}`, { defaultValue: txn.txnType })}
                          color={txn.qty >= 0 ? 'success' : 'warning'}
                        />
                      </TableCell>
                      <TableCell
                        align="right"
                        sx={{ fontFamily: 'monospace', fontWeight: 700, color: txn.qty >= 0 ? '#047857' : '#dc2626' }}
                      >
                        {txn.qty > 0 ? `+${formatNumber(txn.qty, i18n.language, 2)}` : formatNumber(txn.qty, i18n.language, 2)}
                      </TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 600 }}>
                        {formatNumber(txn.balanceAfter, i18n.language, 2)}
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>{txn.refNo}</TableCell>
                      <TableCell>{txn.createdBy}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Stack>
        )}
      </Drawer>
    </Stack>
  );
};
