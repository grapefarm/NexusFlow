import React from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  type SxProps,
  type Theme,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { TableSkeleton } from '../feedback/TableSkeleton';
import { EmptyState } from './EmptyState';

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  width?: number | string;
  nowrap?: boolean;
  numeric?: boolean;
  code?: boolean;
  stickyRight?: boolean;
  cellSx?: SxProps<Theme>;
  render: (row: T, index: number) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string | number;
  loading?: boolean;
  skeletonRows?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  maxHeight?: number | string;
  onRowClick?: (row: T, index: number) => void;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  skeletonRows = 5,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  maxHeight,
  onRowClick,
}: DataTableProps<T>) {
  const { t } = useTranslation();
  const showEmpty = !loading && rows.length === 0;
  const resolvedEmptyTitle = emptyTitle ?? t('empty.noData');

  return (
    <TableContainer
      sx={{
        border: (th) => `1px solid ${th.palette.divider}`,
        borderRadius: 1,
        ...(maxHeight ? { maxHeight } : {}),
      }}
    >
      <Table stickyHeader>
        <TableHead>
          <TableRow>
            {columns.map((col) => (
              <TableCell
                key={col.key}
                align={col.numeric ? 'right' : col.align ?? 'left'}
                sx={[
                  {
                    width: col.width,
                    whiteSpace: col.nowrap || col.code || col.numeric ? 'nowrap' : undefined,
                    ...(col.stickyRight
                      ? {
                          position: 'sticky',
                          right: 0,
                          zIndex: 3,
                          backgroundColor: 'background.paper',
                          boxShadow: (th) => `-4px 0 8px -4px ${th.palette.divider}`,
                        }
                      : {}),
                  },
                  ...(Array.isArray(col.cellSx) ? col.cellSx : col.cellSx ? [col.cellSx] : []),
                ]}
              >
                {col.header}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>

        {loading ? (
          <TableSkeleton rows={skeletonRows} columns={columns.length} />
        ) : showEmpty ? (
          <TableBody>
            <TableRow>
              <TableCell colSpan={columns.length} sx={{ p: 0, borderBottom: 'none' }}>
                <EmptyState
                  title={resolvedEmptyTitle}
                  description={emptyDescription}
                  actionLabel={emptyActionLabel}
                  onAction={onEmptyAction}
                />
              </TableCell>
            </TableRow>
          </TableBody>
        ) : (
          <TableBody>
            {rows.map((row, idx) => {
              const key = rowKey(row, idx);
              return (
                <TableRow
                  key={key}
                  data-row-key={String(key)}
                  hover={Boolean(onRowClick)}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row, idx) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            onRowClick(row, idx);
                          }
                        }
                      : undefined
                  }
                  sx={{
                    cursor: onRowClick ? 'pointer' : 'default',
                    '&:focus-visible': {
                      outline: '2px solid',
                      outlineColor: 'accent.600',
                      outlineOffset: '-2px',
                    },
                  }}
                >
                {columns.map((col) => {
                  const content = col.render(row, idx);
                  const wrapped = col.numeric ? (
                    <Typography variant="numeric">{content}</Typography>
                  ) : col.code ? (
                    <Typography variant="code">{content}</Typography>
                  ) : (
                    content
                  );

                  return (
                    <TableCell
                      key={col.key}
                      align={col.numeric ? 'right' : col.align ?? 'left'}
                      sx={[
                        {
                          whiteSpace: col.nowrap || col.code || col.numeric ? 'nowrap' : undefined,
                          ...(col.stickyRight
                            ? {
                                position: 'sticky',
                                right: 0,
                                zIndex: 1,
                                backgroundColor: 'background.paper',
                                boxShadow: (th) => `-4px 0 8px -4px ${th.palette.divider}`,
                              }
                            : {}),
                        },
                        ...(Array.isArray(col.cellSx) ? col.cellSx : col.cellSx ? [col.cellSx] : []),
                      ]}
                    >
                      {wrapped}
                    </TableCell>
                  );
                })}
              </TableRow>
              );
            })}
          </TableBody>
        )}
      </Table>
    </TableContainer>
  );
}
