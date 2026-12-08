import React from 'react';
import { Box } from '@mui/material';

interface PageGridProps {
  columns?: {
    xs?: number;
    sm?: number;
    md?: number;
    lg?: number;
  };
  gap?: number;
  children: React.ReactNode;
}

export const PageGrid: React.FC<PageGridProps> = ({
  columns = { xs: 1, lg: 2 },
  gap = 2.5,
  children,
}) => (
  <Box
    sx={{
      display: 'grid',
      gap,
      gridTemplateColumns: {
        xs: `repeat(${columns.xs ?? 1}, minmax(0, 1fr))`,
        ...(columns.sm ? { sm: `repeat(${columns.sm}, minmax(0, 1fr))` } : {}),
        ...(columns.md ? { md: `repeat(${columns.md}, minmax(0, 1fr))` } : {}),
        ...(columns.lg ? { lg: `repeat(${columns.lg}, minmax(0, 1fr))` } : {}),
      },
      alignItems: 'stretch',
    }}
  >
    {children}
  </Box>
);
