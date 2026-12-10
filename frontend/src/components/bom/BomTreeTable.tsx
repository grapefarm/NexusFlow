import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  LinearProgress,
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
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown';
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight';
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore';
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess';
import SearchIcon from '@mui/icons-material/Search';
import ClearIcon from '@mui/icons-material/Clear';
import { useTranslation } from 'react-i18next';
import type { BomTreeNode } from '../../types/portal';
import { formatQty } from '../../utils/formatters';

interface FlatTreeRow {
  path: string;
  parentPath: string | null;
  node: BomTreeNode;
  level: number;
  posInSet: number;
  setSize: number;
  hasChildren: boolean;
  firstChildPath: string | null;
}

export interface BomTreeTableProps {
  root: BomTreeNode;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  recalculating?: boolean;
  onExpandStateChange?: (expandedCount: number) => void;
}

const buildAllPaths = (
  node: BomTreeNode,
  path: string,
  parentPath: string | null,
  posInSet: number,
  setSize: number,
  acc: FlatTreeRow[]
) => {
  const hasChildren = node.children.length > 0;
  const firstChildPath = hasChildren ? `${path}/0-${node.children[0].itemId}` : null;
  acc.push({
    path,
    parentPath,
    node,
    level: node.level,
    posInSet,
    setSize,
    hasChildren,
    firstChildPath,
  });
  node.children.forEach((child, idx) => {
    buildAllPaths(
      child,
      `${path}/${idx}-${child.itemId}`,
      path,
      idx + 1,
      node.children.length,
      acc
    );
  });
};

const collectAllParentPaths = (rows: FlatTreeRow[]): Set<string> => {
  const set = new Set<string>();
  for (const r of rows) {
    if (r.hasChildren) set.add(r.path);
  }
  return set;
};

const renderHighlightedText = (text: string, query: string): React.ReactNode => {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = trimmed.toLowerCase();
  const parts: React.ReactNode[] = [];
  let start = 0;
  let idx = lowerText.indexOf(lowerQuery, start);
  let keyIdx = 0;
  while (idx !== -1) {
    if (idx > start) {
      parts.push(text.slice(start, idx));
    }
    parts.push(
      <Box
        component="mark"
        key={keyIdx++}
        sx={{
          bgcolor: 'semantic.warning.bg',
          color: 'text.primary',
          px: 0.25,
          borderRadius: 0.5,
        }}
      >
        {text.slice(idx, idx + trimmed.length)}
      </Box>
    );
    start = idx + trimmed.length;
    idx = lowerText.indexOf(lowerQuery, start);
  }
  if (start < text.length) {
    parts.push(text.slice(start));
  }
  return parts.length > 0 ? parts : text;
};

export const BomTreeTable: React.FC<BomTreeTableProps> = ({
  root,
  searchQuery,
  onSearchQueryChange,
  recalculating = false,
}) => {
  const { t, i18n } = useTranslation();
  const rootPath = `0-${root.itemId}`;

  const allRows = useMemo(() => {
    const acc: FlatTreeRow[] = [];
    buildAllPaths(root, rootPath, null, 1, 1, acc);
    return acc;
  }, [root, rootPath]);

  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => collectAllParentPaths(allRows));
  const preSearchExpandedRef = useRef<Set<string> | null>(null);
  const prevRootPathRef = useRef<string>(rootPath);
  const [focusedPath, setFocusedPath] = useState<string>(rootPath);
  const rowRefs = useRef<Map<string, HTMLTableRowElement>>(new Map());

  // Reset expand state when switching to a different root BOM item
  useEffect(() => {
    if (prevRootPathRef.current !== rootPath) {
      prevRootPathRef.current = rootPath;
      const initial = collectAllParentPaths(allRows);
      setExpandedPaths(initial);
      preSearchExpandedRef.current = null;
      setFocusedPath(rootPath);
    }
  }, [rootPath, allRows]);

  const rowMap = useMemo(() => {
    const map = new Map<string, FlatTreeRow>();
    for (const r of allRows) map.set(r.path, r);
    return map;
  }, [allRows]);

  // Compute search matches and auto-expand ancestors (restoring prior state on clear)
  const trimmedQuery = searchQuery.trim().toLowerCase();
  const matchPaths = useMemo(() => {
    const set = new Set<string>();
    if (!trimmedQuery) return set;
    for (const row of allRows) {
      if (
        row.node.itemCode.toLowerCase().includes(trimmedQuery) ||
        row.node.itemName.toLowerCase().includes(trimmedQuery)
      ) {
        set.add(row.path);
      }
    }
    return set;
  }, [allRows, trimmedQuery]);

  useEffect(() => {
    if (trimmedQuery) {
      if (preSearchExpandedRef.current === null) {
        preSearchExpandedRef.current = new Set(expandedPaths);
      }
      const next = new Set(preSearchExpandedRef.current);
      for (const path of matchPaths) {
        let cur = rowMap.get(path)?.parentPath ?? null;
        while (cur) {
          next.add(cur);
          cur = rowMap.get(cur)?.parentPath ?? null;
        }
      }
      setExpandedPaths(next);
    } else if (preSearchExpandedRef.current !== null) {
      setExpandedPaths(preSearchExpandedRef.current);
      preSearchExpandedRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trimmedQuery, matchPaths, rowMap]);

  const visibleRows = useMemo(() => {
    const visible: FlatTreeRow[] = [];
    for (const row of allRows) {
      let ancestorPath = row.parentPath;
      let isVisible = true;
      while (ancestorPath) {
        if (!expandedPaths.has(ancestorPath)) {
          isVisible = false;
          break;
        }
        ancestorPath = rowMap.get(ancestorPath)?.parentPath ?? null;
      }
      if (isVisible) visible.push(row);
    }
    return visible;
  }, [allRows, expandedPaths, rowMap]);

  const activeFocusedPath = visibleRows.some((r) => r.path === focusedPath)
    ? focusedPath
    : (visibleRows[0]?.path ?? rootPath);

  const focusRow = (path: string) => {
    setFocusedPath(path);
    requestAnimationFrame(() => {
      rowRefs.current.get(path)?.focus();
    });
  };

  const toggleExpand = (path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedPaths(collectAllParentPaths(allRows));
  };

  const handleCollapseAll = () => {
    setExpandedPaths(new Set([rootPath]));
  };

  const handleRowKeyDown = (e: React.KeyboardEvent<HTMLTableRowElement>, row: FlatTreeRow, visibleIndex: number) => {
    const isExpanded = expandedPaths.has(row.path);
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        const next = visibleRows[visibleIndex + 1];
        if (next) focusRow(next.path);
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        const prev = visibleRows[visibleIndex - 1];
        if (prev) focusRow(prev.path);
        break;
      }
      case 'ArrowRight': {
        if (!row.hasChildren) return;
        e.preventDefault();
        if (!isExpanded) {
          toggleExpand(row.path);
          focusRow(row.path);
        } else if (row.firstChildPath) {
          focusRow(row.firstChildPath);
        }
        break;
      }
      case 'ArrowLeft': {
        e.preventDefault();
        if (row.hasChildren && isExpanded) {
          toggleExpand(row.path);
          focusRow(row.path);
        } else if (row.parentPath) {
          focusRow(row.parentPath);
        }
        break;
      }
      case 'Home': {
        e.preventDefault();
        if (visibleRows[0]) focusRow(visibleRows[0].path);
        break;
      }
      case 'End': {
        e.preventDefault();
        const last = visibleRows[visibleRows.length - 1];
        if (last) focusRow(last.path);
        break;
      }
      default:
        break;
    }
  };

  return (
    <Box>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        justifyContent="space-between"
        sx={{ mb: 1.5 }}
      >
        <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap', gap: 1 }}>
          <TextField
            size="small"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder={t('bom.treeSearchPlaceholder')}
            inputProps={{ 'aria-label': t('bom.treeSearchPlaceholder') }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
              endAdornment: searchQuery ? (
                <InputAdornment position="end">
                  <IconButton
                    size="small"
                    aria-label={t('bom.clearSearch')}
                    onClick={() => onSearchQueryChange('')}
                  >
                    <ClearIcon fontSize="small" />
                  </IconButton>
                </InputAdornment>
              ) : null,
            }}
            sx={{ minWidth: 220 }}
          />
          {trimmedQuery && (
            <Chip
              size="small"
              data-testid="bom-tree-match-count"
              label={t('bom.treeMatches', { count: matchPaths.size })}
              color={matchPaths.size > 0 ? 'primary' : 'default'}
              variant="outlined"
            />
          )}
        </Stack>

        <Stack direction="row" spacing={1}>
          <Button size="small" variant="text" startIcon={<UnfoldMoreIcon />} onClick={handleExpandAll}>
            {t('bom.expandAll')}
          </Button>
          <Button size="small" variant="text" startIcon={<UnfoldLessIcon />} onClick={handleCollapseAll}>
            {t('bom.collapseAll')}
          </Button>
        </Stack>
      </Stack>

      <Box sx={{ height: 3, mb: 0.5 }}>
        {recalculating && (
          <LinearProgress
            aria-label={t('bom.recalculating')}
            sx={{ height: 3, borderRadius: 1 }}
          />
        )}
      </Box>

      <TableContainer sx={{ overflowX: 'auto' }}>
        <Table
          size="small"
          role="treegrid"
          aria-label={t('bom.multiLevelTree')}
        >
          <TableHead>
            <TableRow>
              <TableCell>{t('bom.treeColItemCode')}</TableCell>
              <TableCell>{t('bom.treeColItemName')}</TableCell>
              <TableCell align="right">{t('bom.treeColQtyPerBatch')}</TableCell>
              <TableCell>{t('bom.treeColUnit')}</TableCell>
              <TableCell align="right">{t('bom.treeColRequiredQty')}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visibleRows.map((row, visibleIdx) => {
              const isExpanded = expandedPaths.has(row.path);
              const isMatch = matchPaths.has(row.path);
              const isFocused = row.path === activeFocusedPath;
              return (
                <TableRow
                  key={row.path}
                  ref={(el) => {
                    if (el) rowRefs.current.set(row.path, el);
                    else rowRefs.current.delete(row.path);
                  }}
                  role="row"
                  data-node-path={row.path}
                  data-matched={isMatch ? 'true' : 'false'}
                  tabIndex={isFocused ? 0 : -1}
                  aria-level={row.level + 1}
                  aria-posinset={row.posInSet}
                  aria-setsize={row.setSize}
                  aria-expanded={row.hasChildren ? isExpanded : undefined}
                  onClick={() => setFocusedPath(row.path)}
                  onKeyDown={(e) => handleRowKeyDown(e, row, visibleIdx)}
                  sx={{
                    bgcolor: isMatch ? 'accent.50' : undefined,
                    '&:hover': { bgcolor: 'action.hover' },
                    '&:focus-visible': {
                      outline: '2px solid',
                      outlineColor: 'accent.600',
                      outlineOffset: -2,
                    },
                  }}
                >
                  <TableCell>
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 0.75,
                        pl: row.level * 2.25,
                        borderLeft: row.level > 0 ? '1px solid' : undefined,
                        borderColor: 'divider',
                      }}
                    >
                      {row.hasChildren ? (
                        <IconButton
                          size="small"
                          tabIndex={-1}
                          aria-label={isExpanded ? t('bom.collapseNode') : t('bom.expandNode')}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleExpand(row.path);
                            focusRow(row.path);
                          }}
                        >
                          {isExpanded ? (
                            <KeyboardArrowDownIcon fontSize="small" />
                          ) : (
                            <KeyboardArrowRightIcon fontSize="small" />
                          )}
                        </IconButton>
                      ) : (
                        <Box sx={{ width: 28, flexShrink: 0 }} />
                      )}
                      <Chip
                        size="small"
                        label={`L${row.level}`}
                        variant="outlined"
                        sx={{ height: 20, '& .MuiChip-label': { px: 0.75 } }}
                      />
                      <Typography
                        variant="code"
                        sx={{
                          whiteSpace: 'nowrap',
                          color: row.level === 0 ? 'text.primary' : 'accent.600',
                          fontWeight: 500,
                        }}
                      >
                        {renderHighlightedText(row.node.itemCode, searchQuery)}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: row.level === 0 ? 500 : 400 }}>
                      {renderHighlightedText(row.node.itemName, searchQuery)}
                    </Typography>
                    {row.node.specification && (
                      <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                        {row.node.specification}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell align="right">
                    <Typography variant="numeric">
                      {formatQty(row.node.quantityPerBatch, i18n.language)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                      {row.node.unit}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Typography variant="numeric" sx={{ fontWeight: 500 }}>
                      {formatQty(row.node.requiredQty, i18n.language)}
                    </Typography>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};
