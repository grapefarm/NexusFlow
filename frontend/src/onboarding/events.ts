export type StepId =
  | 'view_bom'
  | 'create_wo'
  | 'release_wo'
  | 'issue_wo'
  | 'complete_wo'
  | 'view_ledger_auto';

export const ONBOARDING_EVENT = 'nexus:onboarding';

export interface OnboardingEventDetail {
  stepId: StepId;
}

export const emitOnboardingStep = (stepId: StepId): void => {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<OnboardingEventDetail>(ONBOARDING_EVENT, {
      detail: { stepId },
    })
  );
};
