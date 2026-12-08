import React from 'react';
import { Chip } from '@mui/material';
import ScheduleIcon from '@mui/icons-material/Schedule';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import BlockIcon from '@mui/icons-material/Block';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import CategoryOutlinedIcon from '@mui/icons-material/CategoryOutlined';
import AccountTreeOutlinedIcon from '@mui/icons-material/AccountTreeOutlined';
import LayersOutlinedIcon from '@mui/icons-material/LayersOutlined';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useTranslation } from 'react-i18next';
import { getStatusConfig, type StatusIconKey, type StatusTone } from './statusMap';

interface StatusPillProps {
  status: string;
  label?: string;
}

const renderIcon = (icon: StatusIconKey): React.ReactElement => {
  const sx = { fontSize: 14 };
  switch (icon) {
    case 'schedule':
      return <ScheduleIcon sx={sx} />;
    case 'play':
      return <PlayArrowIcon sx={sx} />;
    case 'autorenew':
      return <AutorenewIcon sx={sx} />;
    case 'checkCircle':
      return <CheckCircleOutlineIcon sx={sx} />;
    case 'lock':
      return <LockOutlinedIcon sx={sx} />;
    case 'block':
      return <BlockIcon sx={sx} />;
    case 'inventory':
      return <Inventory2OutlinedIcon sx={sx} />;
    case 'arrowUp':
      return <ArrowUpwardIcon sx={sx} />;
    case 'arrowDown':
      return <ArrowDownwardIcon sx={sx} />;
    case 'category':
      return <CategoryOutlinedIcon sx={sx} />;
    case 'accountTree':
      return <AccountTreeOutlinedIcon sx={sx} />;
    case 'layers':
      return <LayersOutlinedIcon sx={sx} />;
    case 'addCircle':
      return <AddCircleOutlineIcon sx={sx} />;
    case 'edit':
      return <EditOutlinedIcon sx={sx} />;
    case 'delete':
      return <DeleteOutlineIcon sx={sx} />;
    case 'warningAmber':
      return <WarningAmberIcon sx={sx} />;
    case 'autoAwesome':
      return <AutoAwesomeIcon sx={sx} />;
    default:
      return <InfoOutlinedIcon sx={sx} />;
  }
};

const getToneStyles = (tone: StatusTone) => {
  if (tone === 'neutral') {
    return {
      backgroundColor: 'neutral.100',
      color: 'neutral.700',
      borderColor: 'neutral.300',
    };
  }
  return {
    backgroundColor: `semantic.${tone}.bg`,
    color: `semantic.${tone}.text`,
    borderColor: `semantic.${tone}.border`,
  };
};

export const StatusPill: React.FC<StatusPillProps> = ({ status, label }) => {
  const { t } = useTranslation();
  const cfg = getStatusConfig(status);
  const text = label ?? t(cfg.i18nKey, { defaultValue: status });
  const toneStyles = getToneStyles(cfg.tone);

  return (
    <Chip
      size="small"
      variant="outlined"
      icon={renderIcon(cfg.icon)}
      label={text}
      data-status-tone={cfg.tone}
      sx={{
        ...toneStyles,
        fontWeight: 500,
        height: 22,
        '& .MuiChip-icon': { color: 'inherit', ml: 0.5 },
        '& .MuiChip-label': {
          px: 0.75,
          textDecoration: cfg.strikethrough ? 'line-through' : 'none',
        },
      }}
    />
  );
};
