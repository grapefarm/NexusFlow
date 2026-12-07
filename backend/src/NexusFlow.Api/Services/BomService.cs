using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Services;

public class BomService
{
    private readonly NexusFlowDbContext _db;
    private readonly IHttpContextAccessor? _httpContextAccessor;
    private readonly InventoryService _inventoryService;

    public BomService(
        NexusFlowDbContext db,
        IHttpContextAccessor? httpContextAccessor = null,
        InventoryService? inventoryService = null)
    {
        _db = db;
        _httpContextAccessor = httpContextAccessor;
        _inventoryService = inventoryService ?? new InventoryService(db);
    }

    public async Task<List<BomItemDto>> GetFinishedItemsAsync()
    {
        return await _db.BomItems
            .AsNoTracking()
            .Where(i => i.ItemType == "Finished")
            .OrderBy(i => i.ItemCode)
            .Select(i => new BomItemDto(
                i.Id,
                i.ItemCode,
                i.ItemName,
                i.Specification,
                i.ItemType,
                i.Unit,
                i.StandardBatchSize,
                i.UnitCost
            ))
            .ToListAsync();
    }

    public async Task<BomExplosionResponse?> ExplodeBomAsync(int rootItemId, decimal plannedQty)
    {
        if (plannedQty <= 0) plannedQty = 1;

        var items = await _db.BomItems.AsNoTracking().ToDictionaryAsync(i => i.Id);
        if (!items.TryGetValue(rootItemId, out var root))
            return null;

        var components = await _db.BomComponents
            .AsNoTracking()
            .OrderBy(c => c.Sequence)
            .ToListAsync();

        var childrenMap = components
            .GroupBy(c => c.ParentItemId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var stdBatch = root.StandardBatchSize <= 0 ? 1m : root.StandardBatchSize;
        var fullBatches = (int)Math.Floor(plannedQty / stdBatch);
        var tailQty = plannedQty - fullBatches * stdBatch;
        var tailRatio = tailQty / stdBatch;
        var totalBatchFactor = plannedQty / stdBatch;

        var materialAggregator = new Dictionary<string, (string Name, string Unit, decimal PerBatchWithScrap, decimal UnitCost)>();
        var visited = new HashSet<int>();

        BomTreeNodeDto BuildNode(BomItem current, decimal qtyPerBatch, decimal scrapPct, decimal factor, int level)
        {
            var effectivePerBatch = qtyPerBatch * (1m + scrapPct / 100m);
            var reqQty = Math.Round(effectivePerBatch * factor, 4);
            var childLinks = visited.Add(current.Id) && childrenMap.TryGetValue(current.Id, out var list)
                ? list
                : new List<BomComponent>();

            var childNodes = new List<BomTreeNodeDto>();
            foreach (var link in childLinks)
            {
                if (!items.TryGetValue(link.ChildItemId, out var childItem)) continue;
                var childBatchScale = current.StandardBatchSize <= 0 ? 1m : effectivePerBatch / current.StandardBatchSize;
                childNodes.Add(BuildNode(childItem, link.QuantityPerBatch * childBatchScale, link.ScrapRatePercent, factor, level + 1));
            }
            visited.Remove(current.Id);

            if (childNodes.Count == 0 && level > 0)
            {
                if (materialAggregator.TryGetValue(current.ItemCode, out var existing))
                {
                    materialAggregator[current.ItemCode] = (existing.Name, existing.Unit, existing.PerBatchWithScrap + effectivePerBatch, current.UnitCost);
                }
                else
                {
                    materialAggregator[current.ItemCode] = (current.ItemName, current.Unit, effectivePerBatch, current.UnitCost);
                }
            }

            var nodeCost = childNodes.Count > 0
                ? Math.Round(childNodes.Sum(c => c.EstimatedCost), 2)
                : Math.Round(reqQty * current.UnitCost, 2);

            return new BomTreeNodeDto(
                current.Id,
                current.ItemCode,
                current.ItemName,
                current.Specification,
                current.ItemType,
                current.Unit,
                Math.Round(qtyPerBatch, 4),
                scrapPct,
                level == 0 ? plannedQty : reqQty,
                nodeCost,
                level,
                childNodes
            );
        }

        var tree = BuildNode(root, stdBatch, 0m, totalBatchFactor, 0);

        var flattened = materialAggregator
            .OrderBy(kv => kv.Key)
            .Select(kv =>
            {
                var fullQty = Math.Round(kv.Value.PerBatchWithScrap * fullBatches, 4);
                var tailBatchQty = Math.Round(kv.Value.PerBatchWithScrap * tailRatio, 4);
                var totalQty = fullQty + tailBatchQty;
                var cost = Math.Round(totalQty * kv.Value.UnitCost, 2);
                return new BatchRequirementDto(kv.Key, kv.Value.Name, kv.Value.Unit, fullQty, tailBatchQty, totalQty, cost);
            })
            .ToList();

        return new BomExplosionResponse(
            tree,
            plannedQty,
            stdBatch,
            fullBatches,
            tailQty,
            Math.Round(tailRatio, 4),
            flattened,
            Math.Round(flattened.Sum(m => m.TotalCost), 2)
        );
    }

    private static readonly Dictionary<string, HashSet<string>> AllowedTransitions = new(StringComparer.Ordinal)
    {
        [WorkOrderStatus.Planned] = [WorkOrderStatus.Released, WorkOrderStatus.Cancelled],
        [WorkOrderStatus.Released] = [WorkOrderStatus.InProgress, WorkOrderStatus.Cancelled],
        [WorkOrderStatus.InProgress] = [WorkOrderStatus.Completed],
        [WorkOrderStatus.Completed] = [WorkOrderStatus.Closed],
        [WorkOrderStatus.Cancelled] = [],
        [WorkOrderStatus.Closed] = []
    };

    public sealed record WorkOrderActionResult(
        WorkOrderDto? WorkOrder,
        int StatusCode,
        string? ErrorCode = null,
        string? ErrorMessage = null,
        List<StockShortageDetailDto>? Details = null);

    private static WorkOrderDto ToWorkOrderDto(
        WorkOrder w,
        string itemCode,
        string itemName,
        bool isFullyIssued = false) => new(
        w.Id,
        w.OrderNo,
        w.BomItemId,
        itemCode,
        itemName,
        w.PlannedQty,
        w.CompletedQty,
        w.Status,
        w.PlannedDate,
        w.ReleasedAt,
        w.CompletedAt,
        w.Notes,
        isFullyIssued
    );

    public async Task<List<WorkOrderDto>> GetWorkOrdersAsync()
    {
        var workOrders = await _db.WorkOrders
            .AsNoTracking()
            .Include(w => w.BomItem)
            .OrderByDescending(w => w.Id)
            .ToListAsync();

        var inProgressIds = workOrders
            .Where(w => w.Status == WorkOrderStatus.InProgress)
            .Select(w => w.Id)
            .ToList();

        var issuedLookup = new Dictionary<(int WorkOrderId, int ItemId), decimal>();
        if (inProgressIds.Count > 0)
        {
            var issueRows = await _db.InventoryTransactions
                .AsNoTracking()
                .Where(t => t.WorkOrderId != null && inProgressIds.Contains(t.WorkOrderId.Value) && t.TxnType == InventoryTxnType.Issue)
                .Select(t => new { WorkOrderId = t.WorkOrderId!.Value, t.ItemId, t.Qty })
                .ToListAsync();

            foreach (var grp in issueRows.GroupBy(x => (x.WorkOrderId, x.ItemId)))
            {
                issuedLookup[grp.Key] = -grp.Sum(x => x.Qty);
            }
        }

        var explosionCache = new Dictionary<(int BomItemId, decimal PlannedQty), List<BomTreeNodeDto>>();
        var result = new List<WorkOrderDto>(workOrders.Count);

        foreach (var w in workOrders)
        {
            var isFullyIssued = false;
            if (w.Status == WorkOrderStatus.InProgress)
            {
                var cacheKey = (w.BomItemId, w.PlannedQty);
                if (!explosionCache.TryGetValue(cacheKey, out var l1Children))
                {
                    var exp = await ExplodeBomAsync(w.BomItemId, w.PlannedQty);
                    l1Children = exp?.Tree.Children ?? [];
                    explosionCache[cacheKey] = l1Children;
                }

                isFullyIssued = l1Children.Count > 0 && l1Children.All(c =>
                    issuedLookup.GetValueOrDefault((w.Id, c.ItemId), 0m) >= c.RequiredQty);
            }

            result.Add(ToWorkOrderDto(w, w.BomItem.ItemCode, w.BomItem.ItemName, isFullyIssued));
        }

        return result;
    }

    public async Task<WorkOrderDto> CreateWorkOrderAsync(CreateWorkOrderRequest req)
    {
        var item = await _db.BomItems.FindAsync(req.BomItemId)
            ?? throw new InvalidOperationException("Selected BOM item does not exist.");

        await using var tx = await _db.Database.BeginTransactionAsync();

        // Suspend automatic auditing during the two-step OrderNo assignment so no temporary placeholder
        // leaks into AuditLogs, then record a single clean Added audit entry with the final OrderNo.
        var entity = new WorkOrder
        {
            OrderNo = $"TMP-{Guid.NewGuid():N}"[..20],
            BomItemId = req.BomItemId,
            PlannedQty = req.PlannedQty,
            Status = "Planned",
            PlannedDate = DateTime.SpecifyKind(req.PlannedDate.Date, DateTimeKind.Utc),
            Notes = req.Notes.Trim()
        };

        using (_db.SuspendAudit())
        {
            _db.WorkOrders.Add(entity);
            await _db.SaveChangesAsync();

            entity.OrderNo = $"WO-{DateTime.UtcNow:yyyyMM}-{entity.Id:D4}";
            await _db.SaveChangesAsync();
        }

        var actor = AuditSaveChangesInterceptor.ResolveActor(_httpContextAccessor);
        _db.AuditLogs.Add(AuditSaveChangesInterceptor.CreateManualAddedLog(
            actor,
            nameof(WorkOrder),
            $"Id={entity.Id}",
            new Dictionary<string, object?>
            {
                [nameof(WorkOrder.OrderNo)] = entity.OrderNo,
                [nameof(WorkOrder.BomItemId)] = entity.BomItemId,
                [nameof(WorkOrder.PlannedQty)] = entity.PlannedQty,
                [nameof(WorkOrder.Status)] = entity.Status,
                [nameof(WorkOrder.PlannedDate)] = entity.PlannedDate,
                [nameof(WorkOrder.Notes)] = entity.Notes
            }));
        await _db.SaveChangesAsync();
        await tx.CommitAsync();

        return ToWorkOrderDto(entity, item.ItemCode, item.ItemName);
    }

    public async Task<(WorkOrderDto? WorkOrder, bool IsInvalidTransition, string? ErrorMessage)> TransitionWorkOrderStatusAsync(
        int id,
        string targetStatus)
    {
        var entity = await _db.WorkOrders.Include(w => w.BomItem).FirstOrDefaultAsync(w => w.Id == id);
        if (entity is null) return (null, false, null);

        if (!AllowedTransitions.TryGetValue(entity.Status, out var allowed) || !allowed.Contains(targetStatus))
        {
            return (null, true, $"Cannot transition work order from {entity.Status} to {targetStatus}.");
        }

        entity.Status = targetStatus;
        if (targetStatus == WorkOrderStatus.Released)
        {
            entity.ReleasedAt = DateTime.UtcNow;
        }
        await _db.SaveChangesAsync();

        return (ToWorkOrderDto(entity, entity.BomItem.ItemCode, entity.BomItem.ItemName), false, null);
    }

    public async Task<WorkOrderActionResult> IssueWorkOrderAsync(int id)
    {
        var entity = await _db.WorkOrders.Include(w => w.BomItem).FirstOrDefaultAsync(w => w.Id == id);
        if (entity is null)
            return new WorkOrderActionResult(null, 404);

        if (entity.Status is not (WorkOrderStatus.Released or WorkOrderStatus.InProgress))
        {
            return new WorkOrderActionResult(
                null,
                409,
                "WO_INVALID_TRANSITION",
                $"Work order in status {entity.Status} cannot be issued.");
        }

        var explosion = await ExplodeBomAsync(entity.BomItemId, entity.PlannedQty);
        if (explosion is null)
            return new WorkOrderActionResult(null, 404);

        // SQLite cannot translate decimal Sum() in SQL; load this work order's issue rows into memory first.
        var priorIssues = await _db.InventoryTransactions
            .AsNoTracking()
            .Where(t => t.WorkOrderId == entity.Id && t.TxnType == InventoryTxnType.Issue)
            .Select(t => new { t.ItemId, t.Qty })
            .ToListAsync();

        var issuedByItem = priorIssues
            .GroupBy(t => t.ItemId)
            .ToDictionary(g => g.Key, g => -g.Sum(x => x.Qty));

        var pendingIssues = explosion.Tree.Children
            .Select(c => new
            {
                c.ItemId,
                c.ItemCode,
                RemainingQty = c.RequiredQty - issuedByItem.GetValueOrDefault(c.ItemId, 0m)
            })
            .Where(x => x.RemainingQty > 0m)
            .ToList();

        if (pendingIssues.Count == 0)
        {
            return new WorkOrderActionResult(
                null,
                409,
                "WO_ALREADY_FULLY_ISSUED",
                $"Work order {entity.OrderNo} has already issued all required materials.");
        }

        var itemIds = pendingIssues.Select(x => x.ItemId).ToList();
        var balances = await _db.InventoryBalances
            .AsNoTracking()
            .Where(b => itemIds.Contains(b.ItemId))
            .ToDictionaryAsync(b => b.ItemId, b => b.OnHandQty);

        var shortages = new List<string>();
        var shortageDetails = new List<StockShortageDetailDto>();
        foreach (var req in pendingIssues)
        {
            var onHand = balances.GetValueOrDefault(req.ItemId, 0m);
            if (onHand < req.RemainingQty)
            {
                var shortQty = req.RemainingQty - onHand;
                shortages.Add($"{req.ItemCode} (short {shortQty:0.####}, need {req.RemainingQty:0.####}, on hand {onHand:0.####})");
                shortageDetails.Add(new StockShortageDetailDto(req.ItemCode, shortQty, req.RemainingQty, onHand));
            }
        }

        if (shortages.Count > 0)
        {
            return new WorkOrderActionResult(
                null,
                409,
                "INV_INSUFFICIENT_STOCK",
                $"Insufficient stock for: {string.Join("; ", shortages)}",
                shortageDetails);
        }

        var actor = AuditSaveChangesInterceptor.ResolveActor(_httpContextAccessor);
        var strategy = _db.Database.CreateExecutionStrategy();

        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();

                foreach (var req in pendingIssues)
                {
                    await _inventoryService.PostAsync(
                        req.ItemId,
                        InventoryTxnType.Issue,
                        -req.RemainingQty,
                        entity.Id,
                        entity.OrderNo,
                        actor);
                }

                if (entity.Status == WorkOrderStatus.Released)
                {
                    entity.Status = WorkOrderStatus.InProgress;
                    await _db.SaveChangesAsync();
                }

                await tx.CommitAsync();
                return new WorkOrderActionResult(
                    ToWorkOrderDto(entity, entity.BomItem.ItemCode, entity.BomItem.ItemName, isFullyIssued: true),
                    200);
            });
        }
        catch (DbUpdateConcurrencyException)
        {
            return new WorkOrderActionResult(
                null,
                409,
                "INV_CONCURRENCY_CONFLICT",
                "Inventory was modified concurrently. Please refresh and try again.");
        }
    }

    public async Task<WorkOrderActionResult> CompleteWorkOrderAsync(int id, decimal qty)
    {
        var entity = await _db.WorkOrders.Include(w => w.BomItem).FirstOrDefaultAsync(w => w.Id == id);
        if (entity is null)
            return new WorkOrderActionResult(null, 404);

        if (entity.Status != WorkOrderStatus.InProgress)
        {
            return new WorkOrderActionResult(
                null,
                409,
                "WO_INVALID_TRANSITION",
                $"Work order in status {entity.Status} cannot be completed.");
        }

        if (qty <= 0m)
        {
            return new WorkOrderActionResult(
                null,
                400,
                "INVALID_QTY",
                "Completion quantity must be greater than zero.");
        }

        if (entity.CompletedQty + qty > entity.PlannedQty)
        {
            var remaining = entity.PlannedQty - entity.CompletedQty;
            return new WorkOrderActionResult(
                null,
                409,
                "WO_OVER_COMPLETION",
                $"Completion quantity {qty:0.####} exceeds remaining planned quantity {remaining:0.####}.");
        }

        var actor = AuditSaveChangesInterceptor.ResolveActor(_httpContextAccessor);
        var strategy = _db.Database.CreateExecutionStrategy();

        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();

                await _inventoryService.PostAsync(
                    entity.BomItemId,
                    InventoryTxnType.FgReceipt,
                    qty,
                    entity.Id,
                    entity.OrderNo,
                    actor);

                entity.CompletedQty += qty;
                if (entity.CompletedQty == entity.PlannedQty)
                {
                    entity.Status = WorkOrderStatus.Completed;
                    entity.CompletedAt = DateTime.UtcNow;
                }

                await _db.SaveChangesAsync();
                await tx.CommitAsync();

                return new WorkOrderActionResult(
                    ToWorkOrderDto(entity, entity.BomItem.ItemCode, entity.BomItem.ItemName),
                    200);
            });
        }
        catch (DbUpdateConcurrencyException)
        {
            return new WorkOrderActionResult(
                null,
                409,
                "INV_CONCURRENCY_CONFLICT",
                "Inventory was modified concurrently. Please refresh and try again.");
        }
    }
}
