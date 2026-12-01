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

public class WorkOrder : IAuditableEntity
{
    public int Id { get; set; }
    public string OrderNo { get; set; } = string.Empty;
    public int BomItemId { get; set; }
    public BomItem BomItem { get; set; } = null!;
    public decimal PlannedQty { get; set; }
    public string Status { get; set; } = "Planned"; // Planned | Released | Completed
    public DateTime PlannedDate { get; set; }
    public string Notes { get; set; } = string.Empty;
}
