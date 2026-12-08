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
    <Card>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <div>
            <Typography variant="subtitle1">
              {t('audit.title')}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {t('audit.subtitle')}
            </Typography>
          </div>
          <Chip size="small" label={t('audit.showingLatest', { count: logs.length })} variant="outlined" />
        </Stack>

        <Table>
          <TableHead>
            <TableRow>
              <TableCell>{t('audit.timestampLocal')}</TableCell>
              <TableCell>{t('audit.actor')}</TableCell>
              <TableCell>{t('audit.action')}</TableCell>
              <TableCell>{t('audit.entity')}</TableCell>
              <TableCell>{t('audit.oldValues')}</TableCell>
              <TableCell>{t('audit.newValues')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {logs.map((log) => (
              <TableRow key={log.id}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Typography variant="numeric">
                    {formatDateTime(log.timestampUtc, i18n.language)}
                  </Typography>
                </TableCell>
                <TableCell sx={{ fontWeight: 500 }}>{log.actorUsername}</TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    label={log.action}
                    color={log.action === 'Added' ? 'success' : log.action === 'Modified' ? 'primary' : 'error'}
                  />
                </TableCell>
                <TableCell>
                  <Typography variant="code">
                    {log.entityName} ({log.entityKey})
                  </Typography>
                </TableCell>
                <TableCell sx={{ maxWidth: 280, wordBreak: 'break-all' }}>
                  <Typography variant="code" sx={{ fontSize: '0.75rem' }}>
                    {log.oldValuesJson || '-'}
                  </Typography>
                </TableCell>
                <TableCell sx={{ maxWidth: 280, wordBreak: 'break-all' }}>
                  <Typography variant="code" sx={{ fontSize: '0.75rem' }}>
                    {log.newValuesJson || '-'}
                  </Typography>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
};
