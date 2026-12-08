import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from './AuthContext';
import { useConfirm } from '../components/feedback/ConfirmProvider';
import { ONBOARDING_EVENT, type OnboardingEventDetail, type StepId } from '../onboarding/events';

export interface OnboardingStepDef {
  id: StepId;
  requiredMenuCode: 'BOM_EXPLORER' | 'LEDGER_REPORT';
  route: string;
  titleKey: string;
  descKey: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStepDef[] = [
  {
    id: 'view_bom',
    requiredMenuCode: 'BOM_EXPLORER',
    route: '/bom',
    titleKey: 'onboarding.steps.view_bom.title',
    descKey: 'onboarding.steps.view_bom.desc',
  },
  {
    id: 'create_wo',
    requiredMenuCode: 'BOM_EXPLORER',
    route: '/bom',
    titleKey: 'onboarding.steps.create_wo.title',
    descKey: 'onboarding.steps.create_wo.desc',
  },
  {
    id: 'release_wo',
    requiredMenuCode: 'BOM_EXPLORER',
    route: '/bom',
    titleKey: 'onboarding.steps.release_wo.title',
    descKey: 'onboarding.steps.release_wo.desc',
  },
  {
    id: 'issue_wo',
    requiredMenuCode: 'BOM_EXPLORER',
    route: '/bom',
    titleKey: 'onboarding.steps.issue_wo.title',
    descKey: 'onboarding.steps.issue_wo.desc',
  },
  {
    id: 'complete_wo',
    requiredMenuCode: 'BOM_EXPLORER',
    route: '/bom',
    titleKey: 'onboarding.steps.complete_wo.title',
    descKey: 'onboarding.steps.complete_wo.desc',
  },
  {
    id: 'view_ledger_auto',
    requiredMenuCode: 'LEDGER_REPORT',
    route: '/ledger',
    titleKey: 'onboarding.steps.view_ledger_auto.title',
    descKey: 'onboarding.steps.view_ledger_auto.desc',
  },
] as const;

interface StoredOnboardingState {
  completedSteps: StepId[];
  dismissed: boolean;
  collapsed: boolean;
}

const DEFAULT_STATE: StoredOnboardingState = {
  completedSteps: [],
  dismissed: false,
  collapsed: false,
};

export const getOnboardingStorageKey = (username: string): string =>
  `nexusflow_onboarding_${username}`;

const readStoredState = (username: string | undefined): StoredOnboardingState => {
  if (!username || typeof window === 'undefined') return DEFAULT_STATE;
  try {
    const raw = localStorage.getItem(getOnboardingStorageKey(username));
    if (!raw) return DEFAULT_STATE;
    const parsed = JSON.parse(raw) as Partial<StoredOnboardingState>;
    return {
      completedSteps: Array.isArray(parsed.completedSteps) ? parsed.completedSteps : [],
      dismissed: Boolean(parsed.dismissed),
      collapsed: Boolean(parsed.collapsed),
    };
  } catch {
    return DEFAULT_STATE;
  }
};

const writeStoredState = (username: string | undefined, state: StoredOnboardingState): void => {
  if (!username || typeof window === 'undefined') return;
  try {
    localStorage.setItem(getOnboardingStorageKey(username), JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
};

interface OnboardingContextValue {
  visibleSteps: OnboardingStepDef[];
  completedSteps: StepId[];
  completedCount: number;
  totalCount: number;
  isAllCompleted: boolean;
  nextStepId: StepId | null;
  dismissed: boolean;
  collapsed: boolean;
  hasQuestAccess: boolean;
  dismiss: () => void;
  reopen: () => void;
  toggleCollapsed: () => void;
  resetProgress: () => Promise<void>;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export const OnboardingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { t } = useTranslation();
  const confirm = useConfirm();
  const username = user?.username;

  const [state, setState] = useState<StoredOnboardingState>(() => readStoredState(username));

  useEffect(() => {
    setState(readStoredState(username));
  }, [username]);

  const visibleSteps = useMemo(() => {
    if (!user) return [];
    const allowed = new Set(user.allowedMenus.map((m) => m.code));
    // Manufacturing onboarding requires BOM_EXPLORER access; finance-only roles hide the quest card.
    if (!allowed.has('BOM_EXPLORER')) return [];
    return ONBOARDING_STEPS.filter((step) => allowed.has(step.requiredMenuCode));
  }, [user]);

  const hasQuestAccess = visibleSteps.length > 0;

  const updateState = useCallback(
    (updater: (prev: StoredOnboardingState) => StoredOnboardingState) => {
      setState((prev) => {
        const next = updater(prev);
        writeStoredState(username, next);
        return next;
      });
    },
    [username]
  );

  useEffect(() => {
    if (!username) return;
    const onOnboardingEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<OnboardingEventDetail>).detail;
      if (!detail?.stepId) return;
      updateState((prev) => {
        if (prev.completedSteps.includes(detail.stepId)) return prev;
        return {
          ...prev,
          completedSteps: [...prev.completedSteps, detail.stepId],
        };
      });
    };

    const storageKey = getOnboardingStorageKey(username);
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === storageKey) {
        setState(readStoredState(username));
      }
    };

    window.addEventListener(ONBOARDING_EVENT, onOnboardingEvent);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(ONBOARDING_EVENT, onOnboardingEvent);
      window.removeEventListener('storage', onStorage);
    };
  }, [username, updateState]);

  const visibleCompletedCount = useMemo(() => {
    const completedSet = new Set(state.completedSteps);
    return visibleSteps.filter((s) => completedSet.has(s.id)).length;
  }, [state.completedSteps, visibleSteps]);

  const nextStepId = useMemo(() => {
    const completedSet = new Set(state.completedSteps);
    return visibleSteps.find((s) => !completedSet.has(s.id))?.id ?? null;
  }, [state.completedSteps, visibleSteps]);

  const dismiss = useCallback(() => {
    updateState((prev) => ({ ...prev, dismissed: true }));
  }, [updateState]);

  const reopen = useCallback(() => {
    updateState((prev) => ({ ...prev, dismissed: false, collapsed: false }));
  }, [updateState]);

  const toggleCollapsed = useCallback(() => {
    updateState((prev) => ({ ...prev, collapsed: !prev.collapsed }));
  }, [updateState]);

  const resetProgress = useCallback(async () => {
    const ok = await confirm({
      title: t('onboarding.resetTitle'),
      description: t('onboarding.resetDesc'),
      confirmLabel: t('onboarding.resetConfirm'),
      tone: 'default',
    });
    if (!ok) return;
    updateState((prev) => ({ ...prev, completedSteps: [], dismissed: false }));
  }, [confirm, t, updateState]);

  const value = useMemo<OnboardingContextValue>(
    () => ({
      visibleSteps,
      completedSteps: state.completedSteps,
      completedCount: visibleCompletedCount,
      totalCount: visibleSteps.length,
      isAllCompleted: visibleSteps.length > 0 && visibleCompletedCount === visibleSteps.length,
      nextStepId,
      dismissed: state.dismissed,
      collapsed: state.collapsed,
      hasQuestAccess,
      dismiss,
      reopen,
      toggleCollapsed,
      resetProgress,
    }),
    [
      visibleSteps,
      state.completedSteps,
      state.dismissed,
      state.collapsed,
      visibleCompletedCount,
      nextStepId,
      hasQuestAccess,
      dismiss,
      reopen,
      toggleCollapsed,
      resetProgress,
    ]
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
};

export const useOnboarding = (): OnboardingContextValue => {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error('useOnboarding must be used inside OnboardingProvider');
  return ctx;
};
