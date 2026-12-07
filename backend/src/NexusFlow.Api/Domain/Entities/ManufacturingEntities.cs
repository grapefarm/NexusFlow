using NexusFlow.Api.Domain.Common;

namespace NexusFlow.Api.Domain.Entities;

public class BomItem : IAuditableEntity
{
    public int Id { get; set; }
    public string ItemCode { get; set; } = string.Empty;
    public string ItemName { get; set; } = string.Empty;
    public string Specification { get; set; } = string.Empty;
    public string ItemType { get; set; } = "Finished"; // Finished | SubAssembly | RawMaterial
    public string Unit { get; set; } = "PCS";
    public decimal StandardBatchSize { get; set; } = 100m;
    public decimal UnitCost { get; set; }
    public ICollection<BomComponent> ParentComponents { get; set; } = new List<BomComponent>();
    public ICollection<BomComponent> UsedInParents { get; set; } = new List<BomComponent>();
}

public class BomComponent : IAuditableEntity
{
    public int Id { get; set; }
    public int ParentItemId { get; set; }
    public BomItem ParentItem { get; set; } = null!;
    public int ChildItemId { get; set; }
    public BomItem ChildItem { get; set; } = null!;
    public decimal QuantityPerBatch { get; set; }
    public decimal ScrapRatePercent { get; set; }
    public int Sequence { get; set; }
}

public static class WorkOrderStatus
{
    public const string Planned = "Planned";
    public const string Released = "Released";
    public const string InProgress = "InProgress";
    public const string Completed = "Completed";
    public const string Cancelled = "Cancelled";
    public const string Closed = "Closed";

    public static readonly string[] Active = [Planned, Released, InProgress];
}

public static class InventoryTxnType
{
    public const string Opening = "Opening";
    public const string Issue = "Issue";
    public const string FgReceipt = "FgReceipt";
    public const string Adjust = "Adjust";
}

public static class DocumentDocType
{
    public const string WorkOrder = "WO";
    public const string MaterialIssue = "ISS";
    public const string FgReceipt = "RCV";
    public const string JournalVoucher = "JV";
}

public class DocumentSequence
{
    public int Id { get; set; }
    public string DocType { get; set; } = string.Empty;
    public string Period { get; set; } = string.Empty; // yyyyMM in company local timezone
    public string Prefix { get; set; } = string.Empty;
    public int NextValue { get; set; } = 1;
    public int Version { get; set; } = 1;
    public DateTime UpdatedAt { get; set; }
}

public class WorkOrder : IAuditableEntity
{
    public int Id { get; set; }
    public string OrderNo { get; set; } = string.Empty;
    public int BomItemId { get; set; }
    public BomItem BomItem { get; set; } = null!;
    public decimal PlannedQty { get; set; }
    public decimal CompletedQty { get; set; }
    public string Status { get; set; } = WorkOrderStatus.Planned;
    public DateTime PlannedDate { get; set; }
    public DateTime? ReleasedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public string Notes { get; set; } = string.Empty;
}

public class InventoryBalance
{
    public int Id { get; set; }
    public int ItemId { get; set; }
    public BomItem Item { get; set; } = null!;
    public decimal OnHandQty { get; set; }
    public int Version { get; set; } = 1;
}

public class InventoryTransaction
{
    public int Id { get; set; }
    public int ItemId { get; set; }
    public BomItem Item { get; set; } = null!;
    public string TxnType { get; set; } = InventoryTxnType.Opening;
    public decimal Qty { get; set; }
    public decimal BalanceAfter { get; set; }
    public int? WorkOrderId { get; set; }
    public WorkOrder? WorkOrder { get; set; }
    public string RefNo { get; set; } = string.Empty;
    public DateTime TxnDate { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
}
