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
      <Card>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} sx={{ mb: 2 }}>
            <Box>
              <Typography variant="subtitle1">
                {t('inventory.title')}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {t('inventory.subtitle')}
              </Typography>
            </Box>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {t('inventory.tipDrawer')}
            </Typography>
          </Stack>

          <Table>
            <TableHead>
              <TableRow>
                <TableCell>{t('inventory.itemCode')}</TableCell>
                <TableCell>{t('inventory.itemName')}</TableCell>
                <TableCell>{t('inventory.itemType')}</TableCell>
                <TableCell align="right">{t('inventory.onHandQty')}</TableCell>
                <TableCell>{t('inventory.unit')}</TableCell>
                <TableCell align="right">{t('inventory.version')}</TableCell>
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
                  <TableCell>
                    <Typography variant="code" sx={{ fontWeight: 500, color: 'accent.600' }}>
                      {row.itemCode}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 500 }}>{row.itemName}</TableCell>
                  <TableCell>
                    <Chip
                      size="small"
                      label={t(`inventory.types.${row.itemType}`, { defaultValue: row.itemType })}
                      color={row.itemType === 'Finished' ? 'primary' : row.itemType === 'SubAssembly' ? 'secondary' : 'default'}
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell align="right">
                    <Typography variant="numeric" sx={{ fontWeight: 500, color: 'semantic.success.text' }}>
                      {formatNumber(row.onHandQty, i18n.language, 2)}
                    </Typography>
                  </TableCell>
                  <TableCell>{row.unit}</TableCell>
                  <TableCell align="right">
                    <Typography variant="numeric" sx={{ color: 'text.secondary' }}>
                      v{row.version}
                    </Typography>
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
                <Typography variant="subtitle1">
                  {t('inventory.drawerTitle', { code: selectedItem.itemCode })}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {selectedItem.itemName} · {t('inventory.onHandQty')}: {formatNumber(selectedItem.onHandQty, i18n.language, 2)} {selectedItem.unit}
                </Typography>
              </Box>
              <IconButton size="small" onClick={() => setSelectedItem(null)}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Stack>

            {transactions.length === 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {t('inventory.noTransactions')}
              </Typography>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>{t('inventory.txnDate')}</TableCell>
                    <TableCell>{t('inventory.txnType')}</TableCell>
                    <TableCell align="right">{t('inventory.qty')}</TableCell>
                    <TableCell align="right">{t('inventory.balanceAfter')}</TableCell>
                    <TableCell>{t('inventory.refNo')}</TableCell>
                    <TableCell>{t('inventory.createdBy')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {transactions.map((txn) => (
                    <TableRow key={txn.id}>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>
                        <Typography variant="numeric" sx={{ fontSize: '0.75rem' }}>
                          {formatDateTime(txn.txnDate, i18n.language)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={t(`inventory.txnTypes.${txn.txnType}`, { defaultValue: txn.txnType })}
                          color={txn.qty >= 0 ? 'success' : 'warning'}
                        />
                      </TableCell>
                      <TableCell align="right">
                        <Typography
                          variant="numeric"
                          sx={{ fontWeight: 500, color: txn.qty >= 0 ? 'semantic.success.text' : 'semantic.danger.text' }}
                        >
                          {txn.qty > 0 ? `+${formatNumber(txn.qty, i18n.language, 2)}` : formatNumber(txn.qty, i18n.language, 2)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                          {formatNumber(txn.balanceAfter, i18n.language, 2)}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="code" sx={{ fontSize: '0.75rem' }}>
                          {txn.refNo}
                        </Typography>
                      </TableCell>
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
