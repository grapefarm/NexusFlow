import React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Collapse,
  IconButton,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import CloseIcon from '@mui/icons-material/Close';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useOnboarding } from '../../context/OnboardingContext';

export const OnboardingQuestCard: React.FC = () => {
  const {
    visibleSteps,
    completedSteps,
    completedCount,
    totalCount,
    isAllCompleted,
    nextStepId,
    dismissed,
    collapsed,
    hasQuestAccess,
    dismiss,
    toggleCollapsed,
    resetProgress,
  } = useOnboarding();
  const { t } = useTranslation();
  const navigate = useNavigate();

  if (!hasQuestAccess || dismissed) {
    return null;
  }

  const completedSet = new Set(completedSteps);
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <Card
      data-testid="onboarding-quest-card"
      sx={{
        borderColor: isAllCompleted ? 'semantic.success.border' : 'divider',
        backgroundColor: isAllCompleted ? 'semantic.success.bg' : 'background.paper',
        transition: 'border-color 200ms ease, background-color 200ms ease',
        '@media (prefers-reduced-motion: reduce)': {
          transition: 'none',
        },
      }}
    >
      <CardContent sx={{ pb: collapsed ? 2 : 2.5 }}>
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
        >
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'text.primary' }}>
                {t('onboarding.title')}
              </Typography>
              <Chip
                size="small"
                label={t('onboarding.progress', { done: completedCount, total: totalCount })}
                sx={{
                  fontWeight: 500,
                  backgroundColor: isAllCompleted ? 'semantic.success.solid' : 'neutral.100',
                  color: isAllCompleted ? 'neutral.0' : 'text.primary',
                }}
              />
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}>
              {t('onboarding.subtitle')}
            </Typography>
          </Box>

          <Stack direction="row" spacing={0.5} alignItems="center">
            {!isAllCompleted && (
              <Button
                size="small"
                variant="text"
                startIcon={<RestartAltIcon fontSize="small" />}
                onClick={resetProgress}
                sx={{ color: 'text.secondary' }}
              >
                {t('onboarding.resetBtn')}
              </Button>
            )}
            <Tooltip title={collapsed ? t('onboarding.expand') : t('onboarding.collapse')}>
              <IconButton size="small" onClick={toggleCollapsed} aria-label={collapsed ? t('onboarding.expand') : t('onboarding.collapse')}>
                {collapsed ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}
              </IconButton>
            </Tooltip>
            <Tooltip title={t('onboarding.dismiss')}>
              <IconButton size="small" onClick={dismiss} aria-label={t('onboarding.dismiss')}>
                <CloseIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>

        <LinearProgress
          variant="determinate"
          value={progressPct}
          aria-label={t('onboarding.progressAria', { done: completedCount, total: totalCount })}
          sx={{
            mt: 1.5,
            height: 6,
            borderRadius: 1,
            backgroundColor: 'neutral.200',
            '& .MuiLinearProgress-bar': {
              backgroundColor: isAllCompleted ? 'semantic.success.solid' : 'accent.600',
              transition: 'transform 300ms ease',
              '@media (prefers-reduced-motion: reduce)': {
                transition: 'none',
              },
            },
          }}
        />

        <Collapse in={!collapsed} timeout="auto">
          {isAllCompleted ? (
            <Box
              data-testid="onboarding-complete-card"
              sx={{
                mt: 2,
                p: 2,
                borderRadius: 1.5,
                border: '1px solid',
                borderColor: 'semantic.success.border',
                backgroundColor: 'background.paper',
                display: 'flex',
                flexDirection: { xs: 'column', sm: 'row' },
                alignItems: { xs: 'flex-start', sm: 'center' },
                justifyContent: 'space-between',
                gap: 2,
              }}
            >
              <Stack direction="row" spacing={1.5} alignItems="center">
                <EmojiEventsOutlinedIcon sx={{ color: 'semantic.success.text', fontSize: 28 }} />
                <Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700, color: 'semantic.success.text' }}>
                    {t('onboarding.completeTitle', { total: totalCount })}
                  </Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {t('onboarding.completeDesc')}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.5 }}>
                    {t('onboarding.completeReplayHint')}
                  </Typography>
                </Box>
              </Stack>
              <Button
                size="small"
                variant="outlined"
                startIcon={<RestartAltIcon fontSize="small" />}
                onClick={resetProgress}
              >
                {t('onboarding.resetBtn')}
              </Button>
            </Box>
          ) : (
            <Stack spacing={1} sx={{ mt: 2 }}>
              {visibleSteps.map((step, index) => {
                const isDone = completedSet.has(step.id);
                const isNext = step.id === nextStepId;
                return (
                  <Box
                    key={step.id}
                    data-testid={`onboarding-step-${step.id}`}
                    data-completed={isDone ? 'true' : 'false'}
                    sx={{
                      px: 1.5,
                      py: 1,
                      borderRadius: 1.5,
                      border: '1px solid',
                      borderColor: isNext ? 'accent.600' : 'divider',
                      backgroundColor: isNext ? 'accent.50' : 'background.default',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1.5,
                      opacity: isDone ? 0.78 : 1,
                    }}
                  >
                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
                      {isDone ? (
                        <CheckCircleIcon sx={{ color: 'semantic.success.solid', fontSize: 20, flexShrink: 0 }} />
                      ) : (
                        <RadioButtonUncheckedIcon
                          sx={{ color: isNext ? 'accent.600' : 'neutral.400', fontSize: 20, flexShrink: 0 }}
                        />
                      )}
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: isNext ? 700 : 500,
                              color: 'text.primary',
                              textDecoration: isDone ? 'line-through' : 'none',
                            }}
                          >
                            {index + 1}. {t(step.titleKey)}
                          </Typography>
                          {isNext && (
                            <Chip
                              size="small"
                              label={t('onboarding.nextStep')}
                              sx={{
                                height: 20,
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                backgroundColor: 'accent.600',
                                color: 'neutral.0',
                              }}
                            />
                          )}
                        </Stack>
                        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
                          {t(step.descKey)}
                        </Typography>
                      </Box>
                    </Stack>

                    <Button
                      size="small"
                      variant={isNext ? 'contained' : 'text'}
                      color="primary"
                      endIcon={<ArrowForwardIcon fontSize="small" />}
                      onClick={() => navigate(step.route)}
                      sx={{ flexShrink: 0 }}
                    >
                      {t('onboarding.go')}
                    </Button>
                  </Box>
                );
              })}
            </Stack>
          )}
        </Collapse>
      </CardContent>
    </Card>
  );
};
