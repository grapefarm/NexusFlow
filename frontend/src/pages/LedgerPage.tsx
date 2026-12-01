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
import { api } from '../services/api';
import type { LedgerAccountOption, LedgerReport, LedgerRow } from '../types/portal';

const fmtMoney = (val?: number | null) => {
  if (val === null || val === undefined) return '';
  return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const LedgerPage: React.FC = () => {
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
  }, [accountFrom, accountTo, dateFrom, dateTo, includeForeign]);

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
              SelectProps={{ native: true }}
              size="small"
              label="Account From"
              value={accountFrom}
              onChange={(e) => setAccountFrom(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.accountNo} value={a.accountNo}>
                  {a.accountNo} {a.accountName}
                </option>
              ))}
            </TextField>

            <TextField
              select
              SelectProps={{ native: true }}
              size="small"
              label="Account To"
              value={accountTo}
              onChange={(e) => setAccountTo(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.accountNo} value={a.accountNo}>
                  {a.accountNo} {a.accountName}
                </option>
              ))}
            </TextField>

            <TextField
              size="small"
              type="date"
              label="Date From"
              InputLabelProps={{ shrink: true }}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
            />
            <TextField
              size="small"
              type="date"
              label="Date To"
              InputLabelProps={{ shrink: true }}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
            />

            <FormControlLabel
              control={<Checkbox checked={includeForeign} onChange={(e) => setIncludeForeign(e.target.checked)} />}
              label="Foreign Currency"
            />

            <Button variant="contained" startIcon={<SearchIcon />} onClick={runQuery} sx={{ textTransform: 'none', fontWeight: 700 }}>
              Query
            </Button>
            <Button variant="outlined" color="success" startIcon={<FileDownloadIcon />} onClick={handleExport} sx={{ textTransform: 'none', fontWeight: 700 }}>
              Export Excel
            </Button>
          </Stack>
        </CardContent>
      </Card>

      <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
        <CardContent>
          {report && (
            <Stack direction="row" spacing={1.5} sx={{ mb: 1.5 }} flexWrap="wrap">
              <Chip size="small" label={`Accounts: ${report.totalAccounts} | Vouchers: ${report.totalDetailCount}`} />
              <Chip size="small" label={`Total Debit: ${fmtMoney(report.totalLocalDebit)}`} color="primary" variant="outlined" />
              <Chip size="small" label={`Total Credit: ${fmtMoney(report.totalLocalCredit)}`} color="success" variant="outlined" />
              <Typography variant="caption" sx={{ color: '#64748b', alignSelf: 'center' }}>
                Tip: Click any voucher row to open the bottom inspector (← / → keys supported)
              </Typography>
            </Stack>
          )}

          <TableContainer sx={{ maxHeight: '58vh', border: '1px solid #e2e8f0', borderRadius: '8px', pb: selectedRow ? '180px' : 0 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow sx={{ '& th': { backgroundColor: '#f8fafc', fontWeight: 800, whiteSpace: 'nowrap' } }}>
                  <TableCell sx={{ position: 'sticky', left: 0, zIndex: 4 }}>Account</TableCell>
                  <TableCell sx={{ position: 'sticky', left: 85, zIndex: 4, borderRight: '1.5px solid #cbd5e1' }}>Account Name</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell>Voucher No</TableCell>
                  <TableCell>Dept</TableCell>
                  <TableCell>Counterparty</TableCell>
                  <TableCell>Summary</TableCell>
                  {report?.includeForeignCurrency && (
                    <>
                      <TableCell>CCY</TableCell>
                      <TableCell align="right">Fgn Debit</TableCell>
                      <TableCell align="right">Fgn Credit</TableCell>
                    </>
                  )}
                  <TableCell align="right">Local Debit</TableCell>
                  <TableCell align="right">Local Credit</TableCell>
                  <TableCell align="right">Balance</TableCell>
                  <TableCell align="center">Dir</TableCell>
                  <TableCell>Creator</TableCell>
                  <TableCell>Confirmer</TableCell>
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
                      <TableCell sx={{ fontFamily: 'monospace' }}>{row.voucherDate}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', color: '#0284c7', fontWeight: 600 }}>{row.voucherNo}</TableCell>
                      <TableCell>{row.deptName}</TableCell>
                      <TableCell>{row.counterpartyName}</TableCell>
                      <TableCell sx={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.summary}</TableCell>
                      {report.includeForeignCurrency && (
                        <>
                          <TableCell sx={{ fontFamily: 'monospace' }}>{row.currency}</TableCell>
                          <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{fmtMoney(row.foreignDebit)}</TableCell>
                          <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{fmtMoney(row.foreignCredit)}</TableCell>
                        </>
                      )}
                      <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{fmtMoney(row.localDebit)}</TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{fmtMoney(row.localCredit)}</TableCell>
                      <TableCell align="right" sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{fmtMoney(row.localBalance)}</TableCell>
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
                      {selectedRow.voucherDate}
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontFamily: 'monospace', fontWeight: 800, color: '#0284c7' }}>
                      {selectedRow.voucherNo}
                    </Typography>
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
                      Department & Counterparty
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      {selectedRow.deptCode} {selectedRow.deptName} · {selectedRow.counterpartyCode} {selectedRow.counterpartyName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: '#64748b' }}>
                      Creator: {selectedRow.creatorName} | Confirmer: {selectedRow.confirmerName}
                    </Typography>
                  </Box>
                  <Box sx={{ flex: 1.2, p: 1.5, borderRadius: '8px', backgroundColor: '#f8fafc' }}>
                    <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 700 }}>
                      Full Voucher Summary
                    </Typography>
                    <Typography variant="body2" sx={{ mt: 0.5 }}>
                      {selectedRow.summary}
                    </Typography>
                  </Box>
                  <Box sx={{ flex: 1, p: 1.5, borderRadius: '8px', backgroundColor: '#f0f9ff' }}>
                    <Typography variant="caption" sx={{ color: '#0369a1', fontWeight: 700 }}>
                      Amounts & Running Balance
                    </Typography>
                    <Typography variant="body2" sx={{ fontFamily: 'monospace', mt: 0.5 }}>
                      Debit: {fmtMoney(selectedRow.localDebit)} | Credit: {fmtMoney(selectedRow.localCredit)}
                    </Typography>
                    <Typography variant="subtitle1" sx={{ fontFamily: 'monospace', fontWeight: 800 }}>
                      Balance: {fmtMoney(selectedRow.localBalance)} ({selectedRow.balanceDirection})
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
