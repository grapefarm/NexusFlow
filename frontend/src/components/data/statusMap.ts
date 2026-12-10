export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export type StatusIconKey =
  | 'schedule'
  | 'play'
  | 'autorenew'
  | 'checkCircle'
  | 'lock'
  | 'block'
  | 'inventory'
  | 'arrowUp'
  | 'arrowDown'
  | 'category'
  | 'accountTree'
  | 'layers'
  | 'addCircle'
  | 'edit'
  | 'delete'
  | 'warningAmber'
  | 'autoAwesome'
  | 'info';

export interface StatusConfig {
  tone: StatusTone;
  icon: StatusIconKey;
  i18nKey: string;
  strikethrough?: boolean;
}

export const STATUS_MAP: Record<string, StatusConfig> = {
  // Work Orders
  Planned: { tone: 'warning', icon: 'schedule', i18nKey: 'bom.statuses.Planned' },
  Released: { tone: 'info', icon: 'play', i18nKey: 'bom.statuses.Released' },
  InProgress: { tone: 'info', icon: 'autorenew', i18nKey: 'bom.statuses.InProgress' },
  Completed: { tone: 'success', icon: 'checkCircle', i18nKey: 'bom.statuses.Completed' },
  Closed: { tone: 'neutral', icon: 'lock', i18nKey: 'bom.statuses.Closed' },
  Cancelled: { tone: 'neutral', icon: 'block', i18nKey: 'bom.statuses.Cancelled', strikethrough: true },

  // Inventory Transactions (all neutral + directional icon)
  OPENING: { tone: 'neutral', icon: 'inventory', i18nKey: 'status.OPENING' },
  ISSUE: { tone: 'neutral', icon: 'arrowUp', i18nKey: 'status.ISSUE' },
  FG_RECEIPT: { tone: 'neutral', icon: 'arrowDown', i18nKey: 'status.FG_RECEIPT' },

  // Item Types (all neutral + classification icon)
  Finished: { tone: 'neutral', icon: 'category', i18nKey: 'inventory.types.Finished' },
  SubAssembly: { tone: 'neutral', icon: 'accountTree', i18nKey: 'inventory.types.SubAssembly' },
  RawMaterial: { tone: 'neutral', icon: 'layers', i18nKey: 'inventory.types.RawMaterial' },

  // Audit Actions
  Added: { tone: 'success', icon: 'addCircle', i18nKey: 'audit.actions.Added' },
  Modified: { tone: 'info', icon: 'edit', i18nKey: 'audit.actions.Modified' },
  Deleted: { tone: 'danger', icon: 'delete', i18nKey: 'audit.actions.Deleted' },

  // MRP & Ledger
  Shortage: { tone: 'danger', icon: 'warningAmber', i18nKey: 'status.Shortage' },
  Sufficient: { tone: 'success', icon: 'checkCircle', i18nKey: 'status.Sufficient' },
  Ready: { tone: 'neutral', icon: 'checkCircle', i18nKey: 'status.Ready' },
  AutoPosted: { tone: 'info', icon: 'autoAwesome', i18nKey: 'ledger.autoBadge' },
};

export const getStatusConfig = (status: string): StatusConfig =>
  STATUS_MAP[status] ?? {
    tone: 'neutral',
    icon: 'info',
    i18nKey: status,
  };
