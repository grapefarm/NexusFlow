import React from 'react';
import { Card, CardContent, Skeleton, Stack } from '@mui/material';

interface CardSkeletonProps {
  lines?: number;
}

export const CardSkeleton: React.FC<CardSkeletonProps> = ({ lines = 3 }) => (
  <Card>
    <CardContent>
      <Stack spacing={1.25}>
        <Skeleton variant="text" width="40%" height={24} />
        {Array.from({ length: lines }).map((_, idx) => (
          <Skeleton key={idx} variant="text" width={idx === lines - 1 ? '65%' : '100%'} height={18} />
        ))}
      </Stack>
    </CardContent>
  </Card>
);
