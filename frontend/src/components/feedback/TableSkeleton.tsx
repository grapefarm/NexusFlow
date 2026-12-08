import React from 'react';
import { Skeleton, TableBody, TableCell, TableRow } from '@mui/material';
import { useDensity } from '../../context/DensityContext';
import { tokens } from '../../theme/tokens';

interface TableSkeletonProps {
  rows?: number;
  columns?: number;
}

export const TableSkeleton: React.FC<TableSkeletonProps> = ({ rows = 5, columns = 5 }) => {
  const { density } = useDensity();
  const rowH = tokens.density[density].rowH;

  return (
    <TableBody>
      {Array.from({ length: rows }).map((_, rIdx) => (
        <TableRow key={rIdx} sx={{ height: rowH }}>
          {Array.from({ length: columns }).map((__, cIdx) => (
            <TableCell key={cIdx}>
              <Skeleton variant="text" width={cIdx === 0 ? '60%' : '80%'} height={18} />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </TableBody>
  );
};
