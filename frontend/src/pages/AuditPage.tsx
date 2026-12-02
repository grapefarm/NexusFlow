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
import { useTranslation } from 'react-i18next';
import { api } from '../services/api';
import type { AuditLogItem } from '../types/portal';
import { formatDateTime } from '../utils/formatters';

export const AuditPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [logs, setLogs] = useState<AuditLogItem[]>([]);

  useEffect(() => {
    api.get<AuditLogItem[]>('/audit-logs?limit=100').then((res) => setLogs(res.data));
  }, []);

  return (
    <Card elevation={0} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0' }}>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <div>
            <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
              {t('audit.title')}
            </Typography>
            <Typography variant="caption" sx={{ color: '#64748b' }}>
              {t('audit.subtitle')}
            </Typography>
          </div>
          <Chip size="small" label={t('audit.showingLatest', { count: logs.length })} variant="outlined" />
        </Stack>

        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#f8fafc' }}>
              <TableCell sx={{ fontWeight: 700 }}>{t('audit.timestampLocal')}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{t('audit.actor')}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{t('audit.action')}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{t('audit.entity')}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{t('audit.oldValues')}</TableCell>
              <TableCell sx={{ fontWeight: 700 }}>{t('audit.newValues')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {logs.map((log) => (
              <TableRow key={log.id}>
                <TableCell sx={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                  {formatDateTime(log.timestampUtc, i18n.language)}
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
