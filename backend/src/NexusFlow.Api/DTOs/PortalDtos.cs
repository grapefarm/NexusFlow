namespace NexusFlow.Api.DTOs;

public record LoginRequest(string Username, string Password);

public record MenuItemDto(int Id, string Code, string Title, string RoutePath, string IconName, int SortOrder);

public record UserProfileDto(
    int Id,
    string Username,
    string DisplayName,
    string Department,
    string Email,
    string RoleCode,
    string RoleName,
    List<MenuItemDto> AllowedMenus,
    List<string> ShortcutCodes
);

public record LoginResponse(string Token, UserProfileDto User);

public record UpdateShortcutsRequest(List<string> MenuCodes);

public record UpdateRoleMenusRequest(List<string> AllowedMenuCodes);

public record RoleDto(int Id, string Code, string Name, string Description, List<string> AllowedMenuCodes);

public record BomItemDto(
    int Id,
    string ItemCode,
    string ItemName,
    string Specification,
    string ItemType,
    string Unit,
    decimal StandardBatchSize,
    decimal UnitCost
);

public record BomTreeNodeDto(
    int ItemId,
    string ItemCode,
    string ItemName,
    string Specification,
    string ItemType,
    string Unit,
    decimal QuantityPerBatch,
    decimal ScrapRatePercent,
    decimal RequiredQty,
    decimal EstimatedCost,
    int Level,
    List<BomTreeNodeDto> Children
);

public record BatchRequirementDto(
    string ItemCode,
    string ItemName,
    string Unit,
    decimal FullBatchQty,
    decimal TailBatchQty,
    decimal TotalRequiredQty,
    decimal TotalCost
);

public record BomExplosionResponse(
    BomTreeNodeDto Tree,
    decimal PlannedQty,
    decimal StandardBatchSize,
    int FullBatches,
    decimal TailQty,
    decimal TailRatio,
    List<BatchRequirementDto> FlattenedMaterials,
    decimal TotalEstimatedCost
);

public record CreateWorkOrderRequest(int BomItemId, decimal PlannedQty, DateTime PlannedDate, string Notes);

public record CompleteWorkOrderRequest(decimal Qty);

public record WorkOrderDto(
    int Id,
    string OrderNo,
    int BomItemId,
    string ItemCode,
    string ItemName,
    decimal PlannedQty,
    decimal CompletedQty,
    string Status,
    DateTime PlannedDate,
    DateTime? ReleasedAt,
    DateTime? CompletedAt,
    string Notes,
    bool IsFullyIssued = false
);

public record StockShortageDetailDto(
    string ItemCode,
    decimal ShortQty,
    decimal RequiredQty,
    decimal OnHandQty
);

public record MrpShortageRequest(List<int>? WorkOrderIds);

public record MrpSelectionErrorDetailDto(
    int WorkOrderId,
    string? OrderNo,
    string? Status,
    string Reason
);

public record MrpSourceDto(
    string Type,
    int? WorkOrderId = null,
    string? OrderNo = null,
    decimal? RequiredQty = null,
    decimal? AlreadyIssuedQty = null,
    decimal? NetToIssueQty = null,
    string? ParentItemCode = null,
    decimal? Qty = null
);

public record MrpRequirementLineDto(
    int ItemId,
    string ItemCode,
    string Name,
    string ItemType,
    string Uom,
    decimal GrossRequirement,
    decimal AlreadyIssued,
    decimal NetRequirement,
    decimal OnHand,
    decimal Shortage,
    List<MrpSourceDto> Sources
);

public record MrpShortageResponse(
    DateTime CalculatedAt,
    int WorkOrderCount,
    int ShortageItemCount,
    List<MrpRequirementLineDto> Items
);

public record InventoryBalanceDto(
    int Id,
    int ItemId,
    string ItemCode,
    string ItemName,
    string ItemType,
    string Unit,
    decimal OnHandQty,
    int Version
);

public record InventoryTransactionDto(
    int Id,
    int ItemId,
    string TxnType,
    decimal Qty,
    decimal BalanceAfter,
    int? WorkOrderId,
    string RefNo,
    DateTime TxnDate,
    string CreatedBy
);

public record LedgerQueryRequest(
    string? AccountFrom,
    string? AccountTo,
    DateTime DateFrom,
    DateTime DateTo,
    bool IncludeForeignCurrency
);

public record LedgerRowDto(
    string RowType, // opening | detail | subtotal
    string AccountNo,
    string AccountName,
    string VoucherDate,
    string VoucherNo,
    string DeptCode,
    string DeptName,
    string CounterpartyCode,
    string CounterpartyName,
    string Summary,
    string Currency,
    decimal? ForeignDebit,
    decimal? ForeignCredit,
    decimal? ForeignBalance,
    decimal? LocalDebit,
    decimal? LocalCredit,
    decimal LocalBalance,
    string BalanceDirection,
    string CreatorName,
    string ConfirmerName
);

public record LedgerReportResponse(
    int TotalAccounts,
    int TotalDetailCount,
    decimal TotalLocalDebit,
    decimal TotalLocalCredit,
    bool IncludeForeignCurrency,
    List<LedgerRowDto> Rows
);

public record AuditLogDto(
    long Id,
    DateTime TimestampUtc,
    string ActorUsername,
    string Action,
    string EntityName,
    string EntityKey,
    string? OldValuesJson,
    string? NewValuesJson,
    string Summary
);
