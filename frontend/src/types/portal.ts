export interface MenuItemDto {
  id: number;
  code: string;
  title: string;
  routePath: string;
  iconName: string;
  sortOrder: number;
}

export interface UserProfile {
  id: number;
  username: string;
  displayName: string;
  department: string;
  email: string;
  roleCode: string;
  roleName: string;
  allowedMenus: MenuItemDto[];
  shortcutCodes: string[];
}

export interface BomItem {
  id: number;
  itemCode: string;
  itemName: string;
  specification: string;
  itemType: string;
  unit: string;
  standardBatchSize: number;
  unitCost: number;
}

export interface BomTreeNode {
  itemId: number;
  itemCode: string;
  itemName: string;
  specification: string;
  itemType: string;
  unit: string;
  quantityPerBatch: number;
  scrapRatePercent: number;
  requiredQty: number;
  estimatedCost: number;
  level: number;
  children: BomTreeNode[];
}

export interface BatchRequirement {
  itemCode: string;
  itemName: string;
  unit: string;
  fullBatchQty: number;
  tailBatchQty: number;
  totalRequiredQty: number;
  totalCost: number;
}

export interface BomExplosionResponse {
  tree: BomTreeNode;
  plannedQty: number;
  standardBatchSize: number;
  fullBatches: number;
  tailQty: number;
  tailRatio: number;
  flattenedMaterials: BatchRequirement[];
  totalEstimatedCost: number;
}

export interface WorkOrder {
  id: number;
  orderNo: string;
  bomItemId: number;
  itemCode: string;
  itemName: string;
  plannedQty: number;
  completedQty: number;
  status: string;
  plannedDate: string;
  releasedAt?: string | null;
  completedAt?: string | null;
  notes: string;
  isFullyIssued?: boolean;
}

export interface StockShortageDetail {
  itemCode: string;
  shortQty: number;
  requiredQty: number;
  onHandQty: number;
}

export interface MrpSource {
  type: 'WorkOrder' | 'ParentItem';
  workOrderId?: number | null;
  orderNo?: string | null;
  requiredQty?: number | null;
  alreadyIssuedQty?: number | null;
  netToIssueQty?: number | null;
  parentItemCode?: string | null;
  qty?: number | null;
}

export interface MrpRequirementLine {
  itemId: number;
  itemCode: string;
  name: string;
  itemType: string;
  uom: string;
  grossRequirement: number;
  alreadyIssued: number;
  netRequirement: number;
  onHand: number;
  shortage: number;
  sources: MrpSource[];
}

export interface MrpShortageResponse {
  calculatedAt: string;
  workOrderCount: number;
  shortageItemCount: number;
  items: MrpRequirementLine[];
}

export interface InventoryBalanceItem {
  id: number;
  itemId: number;
  itemCode: string;
  itemName: string;
  itemType: string;
  unit: string;
  onHandQty: number;
  version: number;
}

export interface InventoryTransactionItem {
  id: number;
  itemId: number;
  txnType: string;
  qty: number;
  balanceAfter: number;
  workOrderId?: number | null;
  refNo: string;
  txnDate: string;
  createdBy: string;
}

export interface LedgerAccountOption {
  accountNo: string;
  accountName: string;
  category: string;
  normalSide: number;
}

export interface LedgerRow {
  rowType: 'opening' | 'detail' | 'subtotal';
  accountNo: string;
  accountName: string;
  voucherDate: string;
  voucherNo: string;
  deptCode: string;
  deptName: string;
  counterpartyCode: string;
  counterpartyName: string;
  summary: string;
  currency: string;
  foreignDebit?: number | null;
  foreignCredit?: number | null;
  foreignBalance?: number | null;
  localDebit?: number | null;
  localCredit?: number | null;
  localBalance: number;
  balanceDirection: string;
  creatorName: string;
  confirmerName: string;
}

export interface LedgerReport {
  totalAccounts: number;
  totalDetailCount: number;
  totalLocalDebit: number;
  totalLocalCredit: number;
  includeForeignCurrency: boolean;
  rows: LedgerRow[];
}

export interface AuditLogItem {
  id: number;
  timestampUtc: string;
  actorUsername: string;
  action: string;
  entityName: string;
  entityKey: string;
  oldValuesJson?: string | null;
  newValuesJson?: string | null;
  summary: string;
}

export interface RoleItem {
  id: number;
  code: string;
  name: string;
  description: string;
  allowedMenuCodes: string[];
}
