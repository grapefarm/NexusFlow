import React, { useState } from 'react';
import { Button, IconButton, Menu, MenuItem, Stack, Typography } from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { useTranslation } from 'react-i18next';
import type { WorkOrder } from '../../types/portal';

export interface WorkOrderActionsProps {
  wo: WorkOrder;
  compactActions: boolean;
  onTransitionStatus: (wo: WorkOrder, action: 'release' | 'cancel' | 'close') => void;
  onIssueMaterials: (wo: WorkOrder) => void;
  onOpenComplete: (wo: WorkOrder) => void;
}

interface SecondaryAction {
  key: string;
  label: string;
  color?: 'error' | 'inherit';
  onClick: () => void;
}

export const WorkOrderActions: React.FC<WorkOrderActionsProps> = ({
  wo,
  compactActions,
  onTransitionStatus,
  onIssueMaterials,
  onOpenComplete,
}) => {
  const { t } = useTranslation();
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);

  let primaryBtn: React.ReactNode = null;
  const secondaryActions: SecondaryAction[] = [];

  if (wo.status === 'Planned') {
    primaryBtn = (
      <Button
        size="small"
        variant="contained"
        onClick={() => onTransitionStatus(wo, 'release')}
        sx={{ whiteSpace: 'nowrap' }}
      >
        {t('bom.release')}
      </Button>
    );
    secondaryActions.push({
      key: 'cancel',
      label: t('bom.cancel'),
      color: 'error',
      onClick: () => onTransitionStatus(wo, 'cancel'),
    });
  } else if (wo.status === 'Released') {
    primaryBtn = (
      <Button
        size="small"
        variant="contained"
        onClick={() => onIssueMaterials(wo)}
        sx={{ whiteSpace: 'nowrap' }}
      >
        {t('bom.issue')}
      </Button>
    );
    secondaryActions.push({
      key: 'cancel',
      label: t('bom.cancel'),
      color: 'error',
      onClick: () => onTransitionStatus(wo, 'cancel'),
    });
  } else if (wo.status === 'InProgress' && !wo.isFullyIssued) {
    primaryBtn = (
      <Button
        size="small"
        variant="contained"
        onClick={() => onIssueMaterials(wo)}
        sx={{ whiteSpace: 'nowrap' }}
      >
        {t('bom.issue')}
      </Button>
    );
    secondaryActions.push({
      key: 'complete',
      label: t('bom.completeReceipt'),
      onClick: () => onOpenComplete(wo),
    });
  } else if (wo.status === 'InProgress' && wo.isFullyIssued) {
    primaryBtn = (
      <Button
        size="small"
        variant="contained"
        onClick={() => onOpenComplete(wo)}
        sx={{ whiteSpace: 'nowrap' }}
      >
        {t('bom.completeReceipt')}
      </Button>
    );
  } else if (wo.status === 'Completed') {
    primaryBtn = (
      <Button
        size="small"
        variant="contained"
        onClick={() => onTransitionStatus(wo, 'close')}
        sx={{ whiteSpace: 'nowrap' }}
      >
        {t('bom.close')}
      </Button>
    );
  } else if (wo.status === 'Cancelled' || wo.status === 'Closed') {
    primaryBtn = (
      <Typography variant="caption" sx={{ color: 'neutral.500' }}>
        —
      </Typography>
    );
  }

  return (
    <Stack
      direction="row"
      spacing={0.5}
      alignItems="center"
      justifyContent="flex-end"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      {primaryBtn}
      {!compactActions &&
        secondaryActions.map((act) => (
          <Button
            key={act.key}
            size="small"
            variant={act.color === 'error' ? 'text' : 'outlined'}
            color={act.color === 'error' ? 'error' : 'primary'}
            onClick={act.onClick}
            sx={{ whiteSpace: 'nowrap' }}
          >
            {act.label}
          </Button>
        ))}
      {compactActions && secondaryActions.length > 0 && (
        <>
          <IconButton
            size="small"
            aria-label={t('bom.moreActions')}
            aria-haspopup="menu"
            aria-expanded={Boolean(menuAnchor)}
            onClick={(e) => {
              e.stopPropagation();
              setMenuAnchor(e.currentTarget);
            }}
          >
            <MoreVertIcon fontSize="small" />
          </IconButton>
          <Menu
            anchorEl={menuAnchor}
            open={Boolean(menuAnchor)}
            onClose={() => setMenuAnchor(null)}
          >
            {secondaryActions.map((act) => (
              <MenuItem
                key={act.key}
                onClick={() => {
                  setMenuAnchor(null);
                  act.onClick();
                }}
                sx={act.color === 'error' ? { color: 'semantic.danger.text' } : undefined}
              >
                {act.label}
              </MenuItem>
            ))}
          </Menu>
        </>
      )}
    </Stack>
  );
};
