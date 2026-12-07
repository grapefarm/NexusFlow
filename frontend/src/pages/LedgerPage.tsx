import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Slide,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import CloseIcon from '@mui/icons-material/Close';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import type { LedgerAccountOption, LedgerReport, LedgerRow } from '../types/portal';
import { formatCurrency, formatDate, formatNumber } from '../utils/formatters';

export const LedgerPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [accounts, setAccounts] = useState<LedgerAccountOption[]>([]);
  const [accountFrom, setAccountFrom] = useState('1102');
  const [accountTo, setAccountTo] = useState('6201');
  const [dateFrom, setDateFrom] = useState('2026-11-01');
  const [dateTo, setDateTo] = useState('2026-11-30');
  const [includeForeign, setIncludeForeign] = useState(true);
  const [report, setReport] = useState<LedgerReport | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const runQuery = useCallback(async () => {
    const { data } = await api.post<LedgerReport>('/ledger/query', {
      accountFrom,
      accountTo,
      dateFrom,
      dateTo,
      includeForeignCurrency: includeForeign,
    });
    setReport(data);
    setSelectedIdx(null);
  }, [accountFrom, accountTo, dateFrom, dateTo, includeForeign, i18n.language]);

  useEffect(() => {
    api.get<LedgerAccountOption[]>('/ledger/accounts').then((res) => setAccounts(res.data));
    runQuery();
  }, [runQuery]);

  const handleExport = async () => {
    const res = await api.post(
      '/ledger/export',
      { accountFrom, accountTo, dateFrom, dateTo, includeForeignCurrency: includeForeign },
      { responseType: 'blob' }
    );
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const a = document.createElement('a');
    a.href = url;
    a.download = `NexusFlow_Ledger_${dateFrom}_${dateTo}.xlsx`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const detailIndices = useMemo(() => {
    if (!report) return [];
    return report.rows.reduce<number[]>((acc, r, i) => {
      if (r.rowType === 'detail') acc.push(i);
      return acc;
    }, []);
  }, [report]);

  const selectedRow: LedgerRow | null =
    report && selectedIdx !== null && report.rows[selectedIdx]?.rowType === 'detail'
      ? report.rows[selectedIdx]
      : null;

  const detailPos = selectedIdx !== null ? detailIndices.indexOf(selectedIdx) : -1;

  useEffect(() => {
    if (!selectedRow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedIdx(null);
      if (e.key === 'ArrowLeft' && detailPos > 0) setSelectedIdx(detailIndices[detailPos - 1]);
      if (e.key === 'ArrowRight' && detailPos >= 0 && detailPos < detailIndices.length - 1) {
        setSelectedIdx(detailIndices[detailPos + 1]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedRow, detailPos, detailIndices]);

  return (
    <Stack spacing={2.5}>
      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        <CardContent>
          <Stack direction="row" flexWrap="wrap" gap={2} alignItems="center">
            <TextField
              select
              InputLabelProps={{ shrink: true }}
              size="small"
              label={t('ledger.accountFrom')}
              value={accountFrom}
              onChange={(e) => setAccountFrom(e.target.value)}
              sx={{ minWidth: 220 }}
            >
              {accounts.map((a) => (
                <MenuItem key={a.accountNo} value={a.accountNo}>
                  {a.accountNo} {a.accountName}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              select
              InputLabelProps={{ shrink: true }}
              size="small"
              label={t('ledger.accountTo')}
              value={accountTo}
              onChange={(e) => setAccountTo(e.target.value)}
              sx={{ minWidth: 220 }}
            >
              {accounts.map((a) => (
                <MenuItem key={a.accountNo} value={a.accountNo}>
                  {a.accountNo} {a.accountName}
                </MenuItem>
              ))}
            </TextField>

            <TextField
              size="small"
              type="date"
              label={t('ledger.dateFrom')}
              InputLabelProps={{ shrink: true }}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
            <TextField
              size="small"
              type="date"
              label={t('ledger.dateTo')}
              InputLabelProps={{ shrink: true }}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />

            <FormControlLabel
              control={<Checkbox checked={includeForeign} onChange={(e) => setIncludeForeign(e.target.checked)} />}
              label={t('ledger.foreignCurrency')}
            />

            <Button variant="contained" startIcon={<SearchIcon />} onClick={runQuery} sx={{ textTransform: 'none', fontWeight: 700 }}>
              {t('ledger.query')}
            </Button>
            <Button variant="outlined" color="success" startIcon={<FileDownloadIcon />} onClick={handleExport} sx={{ textTransform: 'none', fontWeight: 700 }}>
              {t('ledger.exportExcel')}
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        <CardContent>
          {report && (
            <Stack direction="row" spacing={1.5} sx={{ mb: 1.5 }} flexWrap="wrap">
              <Chip size="small" label={t('ledger.accountsVouchersChip', { accounts: report.totalAccounts, vouchers: report.totalDetailCount })} />
              <Chip size="small" label={t('ledger.totalDebitChip', { amount: formatNumber(report.totalLocalDebit, i18n.language) })} color="primary" variant="outlined" />
              <Chip size="small" label={t('ledger.totalCreditChip', { amount: formatNumber(report.totalLocalCredit, i18n.language) })} color="success" variant="outlined" />
              <Typography variant="caption" sx={{ color: '#64748b', alignSelf: 'center' }}>
                {t('ledger.tipInspector')}
              </Typography>
            </Stack>
          )}

          <TableContainer sx={{ maxHeight: '58vh', border: '1px solid #e2e8f0', borderRadius: '8px', pb: selectedRow ? '180px' : 0 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow sx={{ '& th': { backgroundColor: '#f8fafc', fontWeight: 800, whiteSpace: 'nowrap' } }}>
                  <TableCell sx={{ position: 'sticky', left: 0, zIndex: 4 }}>{t('ledger.colAccount')}</TableCell>
                  <TableCell sx={{ position: 'sticky', left: 85, zIndex: 4, borderRight: '1.5px solid #cbd5e1' }}>{t('ledger.colAccountName')}</TableCell>
                  <TableCell>{t('ledger.colDate')}</TableCell>
                  <TableCell>{t('ledger.colVoucherNo')}</TableCell>
                  <TableCell>{t('ledger.colDept')}</TableCell>
                  <TableCell>{t('ledger.colCounterparty')}</TableCell>
                  <TableCell>{t('ledger.colSummary')}</TableCell>
                  {report?.includeForeignCurrency && (
                    <>
                      <TableCell>{t('ledger.colCcy')}</TableCell>
                      <TableCell align="right">{t('ledger.colFgnDebit')}</TableCell>
                      <TableCell align="right">{t('ledger.colFgnCredit')}</TableCell>
                    </>
                  )}
                  <TableCell align="right">{t('ledger.colLocalDebit')}</TableCell>
                  <TableCell align="right">{t('ledger.colLocalCredit')}</TableCell>
                  <TableCell align="right">{t('ledger.colBalance')}</TableCell>
                  <TableCell align="center">{t('ledger.colDir')}</TableCell>
                  <TableCell>{t('ledger.colCreator')}</TableCell>
                  <TableCell>{t('ledger.colConfirmer')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {report?.rows.map((row, idx) => {
                  const isOpening = row.rowType === 'opening';
                  const isSubtotal = row.rowType === 'subtotal';
                  const isDetail = row.rowType === 'detail';
                  const isSelected = isDetail && selectedIdx === idx;
                  const bg = isSelected ? '#eff6ff' : isSubtotal ? '#f0fdf4' : isOpening ? '#f1f5f9' : '#ffffff';

                  return (
                    <TableRow
                      key={`${row.accountNo}_${row.rowType}_${row.voucherNo}_${idx}`}
                      hover={isDetail}
                      onClick={() => isDetail && setSelectedIdx(isSelected ? null : idx)}
                      sx={{
                        cursor: isDetail ? 'pointer' : 'default',
                        backgroundColor: bg,
                        '& td': { fontWeight: isOpening || isSubtotal ? 700 : 500, whiteSpace: 'nowrap' },
                      }}
                    >
                      <TableCell sx={{ position: 'sticky', left: 0, zIndex: 2, backgroundColor: bg, fontFamily: 'monospace' }}>
                        {row.accountNo}
                      </TableCell>
                      <TableCell sx={{ position: 'sticky', left: 85, zIndex: 2, backgroundColor: bg, borderRight: '1.5px solid #cbd5e1' }}>
                        {row.accountName}
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace' }}>{row.voucherDate ? formatDate(row.voucherDate, i18n.language) : ''}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', color: '#0284c7', fontWeight: 600 }}>
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <span>{row.voucherNo}</span>
                          {row.isAutoGenerated && (
                            <Chip
                              size="small"
                              label={row.sourceRefNo ? `${t('ledger.autoBadge')} · ${row.sourceRefNo}` : t('ledger.autoBadge')}
                              sx={{
                                height: 18,
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                backgroundColor: '#e0f2fe',
                                color: '#0369a1',
                              }}
                            />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>{row.deptName}</TableCell>
                      <TableCell>{row.counterpartyName}</TableCell>
                      <TableCell sx={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.summary}</TableCell>
                      {report.includeForeignCurrency && (
                        <>
                          <TableCell sx={{ fontFamily: 'monospace' }}>{row.currency}</TableCell>
                          <TableCell align="right" sx={{ fontFamily: 'monospace' }}>
                            {row.currency ? formatCurrency(row.foreignDebit, i18n.language, row.currency) : formatNumber(row.foreignDebit, i18n.language)}
                          </TableCell>
                          <TableCell align="right" sx={{ fontFamily: 'monospace' }}>
                            {row.currency ? formatCurrency(row.foreignCredit, i18n.language, row.currency) : formatNumber(row.foreignCredit, i18n.language)}
                          </TableCell>
                        </>
                      )}
                      <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{formatNumber(row.localDebit, i18n.language)}</TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{formatNumber(row.localCredit, i18n.language)}</TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{formatNumber(row.localBalance, i18n.language)}</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 700, color: row.balanceDirection === 'CR' ? '#dc2626' : '#0284c7' }}>
                        {row.balanceDirection}
                      </TableCell>
                      <TableCell>{row.creatorName}</TableCell>
                      <TableCell>{row.confirmerName}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>

      <Slide direction="up" in={Boolean(selectedRow)} mountOnEnter unmountOnExit>
        <Box sx={{ position: 'fixed', left: 248, right: 0, bottom: 0, zIndex: 1300, pointerEvents: 'none' }}>
          <Paper
            elevation={10}
            sx={{
              pointerEvents: 'auto',
              borderRadius: '16px 16px 0 0',
              border: '1px solid #cbd5e1',
              borderBottom: 'none',
              p: 2.5,
            }}
          >
            {selectedRow && (
              <Stack spacing={1.5}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Chip size="small" label={`${selectedRow.accountNo} ${selectedRow.accountName}`} color="primary" />
                    <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                      {selectedRow.voucherDate ? formatDate(selectedRow.voucherDate, i18n.language) : ''}
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontFamily: 'monospace', fontWeight: 800, color: '#0284c7' }}>
                      {selectedRow.voucherNo}
                    </Typography>
                    {selectedRow.isAutoGenerated && (
                      <Chip
                        size="small"
                        label={t('ledger.autoPostedSource', {
                          type: selectedRow.sourceType ?? '',
                          ref: selectedRow.sourceRefNo ?? '',
                        })}
                        sx={{ backgroundColor: '#e0f2fe', color: '#0369a1', fontWeight: 700 }}
                      />
                    )}
                  </Stack>
                  <Stack direction="row" alignItems="center" spacing={0.5}>
                    <Typography variant="caption" sx={{ color: '#64748b', mr: 1 }}>
                      {detailPos + 1} / {detailIndices.length}
                    </Typography>
                    <IconButton size="small" disabled={detailPos <= 0} onClick={() => setSelectedIdx(detailIndices[detailPos - 1])}>
                      <ChevronLeftIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" disabled={detailPos >= detailIndices.length - 1} onClick={() => setSelectedIdx(detailIndices[detailPos + 1])}>
                      <ChevronRightIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" onClick={() => setSelectedIdx(null)}>
                      <CloseIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Stack>

                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                  <Box sx={{ flex: 1, p: 1.5, borderRadius: '8px', backgroundColor: '#f8fafc' }}>
                    <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
                      {t('ledger.deptCounterparty')}
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      {selectedRow.deptCode} {selectedRow.deptName} · {selectedRow.counterpartyCode} {selectedRow.counterpartyName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#64748b' }}>
                      {t('ledger.creatorConfirmer', { creator: selectedRow.creatorName, confirmer: selectedRow.confirmerName })}
                    </Typography>
                  </Box>
                  <Box sx={{ flex: 1.2, p: 1.5, borderRadius: '8px', backgroundColor: '#f8fafc' }}>
                    <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
                      {t('ledger.fullVoucherSummary')}
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      {selectedRow.summary}
                    </Typography>
                  </Box>
                  <Box sx={{ flex: 1, p: 1.5, borderRadius: '8px', backgroundColor: '#f0f9ff' }}>
                    <Typography variant="caption" sx={{ color: '#0369a1', fontWeight: 700 }}>
                      {t('ledger.amountsBalance')}
                    </Typography>
                    <Typography variant="body2" sx={{ fontFamily: 'monospace', mt: 0.5 }}>
                      {t('ledger.debitCreditLine', {
                        debit: formatNumber(selectedRow.localDebit, i18n.language),
                        credit: formatNumber(selectedRow.localCredit, i18n.language),
                      })}
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontFamily: 'monospace', fontWeight: 800 }}>
                      {t('ledger.balanceLine', {
                        balance: formatNumber(selectedRow.localBalance, i18n.language),
                        dir: selectedRow.balanceDirection,
                      })}
                    </Typography>
                  </Box>
                </Stack>
              </Stack>
            )}
          </Paper>
        </Box>
      </Slide>
    </Stack>
  );
};
