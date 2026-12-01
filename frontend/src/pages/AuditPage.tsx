import React, { useEffect, useState } from 'react';
import {
  Card,
  CardContent,
  Chip,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { api } from '../services/api';
import type { AuditLogItem } from '../types/portal';

export const AuditPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);

  useEffect(() => {
    api.get<AuditLogItem[]>('/audit-logs?limit=100').then((res) => setLogs(res.data));
  }, []);

  return (
    <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <BoxTitle />
          <Chip size="small" label={`Showing latest ${logs.length} events`} variant="outlined" />
        </Stack>

        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#f8fafc' }}>
              <TableCell sx={{ fontWeight: 700 }}>UTC Timestamp</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Actor</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Action</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Entity</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>Old Values</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>New Values</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {logs.map((log) => (
              <TableRow key={log.id}>
                <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                  {new Date(log.timestampUtc).toLocaleString()}
                </TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{log.actorUsername}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={log.action}
                    color={log.action === 'Added' ? 'success' : log.action === 'Modified' ? 'primary' : 'error'}
                  />
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace' }}>
                  {log.entityName} ({log.entityKey})
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem', maxWidth: 280, wordBreak: 'break-all' }}>
                  {log.oldValuesJson || '-'}
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem', maxWidth: 280, wordBreak: 'break-all' }}>
                  {log.newValuesJson || '-'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};

const BoxTitle = () => (
  <div>
    <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
      Global EF Core Audit Trail (SaveChangesInterceptor)
    </Typography>
    <Typography variant="caption" sx={{ color: '#64748b' }}>
      Automatically captures field-level Old/New JSON diffs for every auditable domain entity
    </Typography>
  </div>
);
