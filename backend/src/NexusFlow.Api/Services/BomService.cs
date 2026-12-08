using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Config;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Services;

public sealed class BomCycleException(string itemCode)
    : InvalidOperationException($"BOM cycle detected at item '{itemCode}'.")
{
    public string ItemCode { get; } = itemCode;
}

public class BomService
{
    private readonly NexusFlowDbContext _db;
    private readonly IHttpContextAccessor? _httpContextAccessor;
    private readonly InventoryService _inventoryService;
    private readonly IDocumentNumberService _documentNumberService;
    private readonly ILedgerPostingService _ledgerPostingService;

    public BomService(
        NexusFlowDbContext db,
        IHttpContextAccessor? httpContextAccessor = null,
        InventoryService? inventoryService = null,
        IDocumentNumberService? documentNumberService = null,
        ILedgerPostingService? ledgerPostingService = null)
    {
        _db = db;
        _httpContextAccessor = httpContextAccessor;
        _inventoryService = inventoryService ?? new InventoryService(db);
        _documentNumberService = documentNumberService ?? new DocumentNumberService(db);
        _ledgerPostingService = ledgerPostingService
            ?? new LedgerPostingService(db, _documentNumberService, Options.Create(new AutoPostingAccountingOptions()));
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

        BomTreeNodeDto BuildNode(BomItem current, decimal qtyPerBatch, decimal scrapPct, decimal reqQty, int level)
        {
            var childLinks = visited.Add(current.Id) && childrenMap.TryGetValue(current.Id, out var list)
                ? list
                : new List<BomComponent>();

            var childNodes = new List<BomTreeNodeDto>();
            var scale = current.StandardBatchSize <= 0 ? 1m : (qtyPerBatch * (1m + scrapPct / 100m)) / current.StandardBatchSize;
            foreach (var item in ExplodeSingleLevel(current, childLinks, items, reqQty))
            {
                childNodes.Add(BuildNode(item.Child, item.Link.QuantityPerBatch * scale, item.Link.ScrapRatePercent, item.RequiredQty, level + 1));
            }
            visited.Remove(current.Id);

            if (childNodes.Count == 0 && level > 0)
            {
                var rootPerBatch = qtyPerBatch * (1m + scrapPct / 100m);
                if (materialAggregator.TryGetValue(current.ItemCode, out var existing))
                {
                    materialAggregator[current.ItemCode] = (existing.Name, existing.Unit, existing.PerBatchWithScrap + rootPerBatch, current.UnitCost);
                }
                else
                {
                    materialAggregator[current.ItemCode] = (current.ItemName, current.Unit, rootPerBatch, current.UnitCost);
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
                reqQty,
                nodeCost,
                level,
                childNodes
            );
        }

        var tree = BuildNode(root, stdBatch, 0m, plannedQty, 0);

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

    public async Task<BomItemStandardCostDto?> GetItemStandardCostAsync(int itemId)
    {
        var items = await _db.BomItems.AsNoTracking().ToDictionaryAsync(i => i.Id);
        if (!items.TryGetValue(itemId, out var item))
            return null;

        var components = await _db.BomComponents.AsNoTracking().ToListAsync();
        var byParent = components.ToLookup(c => c.ParentItemId);
        var (cost, isRolledUp) = ComputeStandardCost(itemId, items, byParent, new HashSet<int>());

        return new BomItemStandardCostDto(
            item.Id,
            item.ItemCode,
            item.ItemName,
            item.ItemType,
            item.Unit,
            Math.Round(cost, 4, MidpointRounding.AwayFromZero),
            item.UnitCost,
            isRolledUp
        );
    }

    private static (decimal Cost, bool IsRolledUp) ComputeStandardCost(
        int itemId,
        IReadOnlyDictionary<int, BomItem> items,
        ILookup<int, BomComponent> componentsByParent,
        HashSet<int> visiting)
    {
        if (!items.TryGetValue(itemId, out var item))
            throw new KeyNotFoundException($"BomItem {itemId} not found.");

        if (item.ItemType == "RawMaterial")
            return (item.UnitCost, false);

        var childLinks = componentsByParent[itemId].ToList();
        if (childLinks.Count == 0)
            return (item.UnitCost, false);

        if (!visiting.Add(itemId))
            throw new BomCycleException(item.ItemCode);

        decimal total = 0m;
        foreach (var (_, child, reqQtyPerUnit) in ExplodeSingleLevel(item, childLinks, items, 1m))
        {
            var (childCost, _) = ComputeStandardCost(child.Id, items, componentsByParent, visiting);
            total += reqQtyPerUnit * childCost;
        }

        visiting.Remove(itemId);
        return (total, true);
    }

    private static List<(BomComponent Link, BomItem Child, decimal RequiredQty)> ExplodeSingleLevel(
        BomItem parent,
        IReadOnlyList<BomComponent> childLinks,
        IReadOnlyDictionary<int, BomItem> items,
        decimal parentQty)
    {
        var stdBatch = parent.StandardBatchSize <= 0 ? 1m : parent.StandardBatchSize;
        var factor = parentQty / stdBatch;
        var results = new List<(BomComponent, BomItem, decimal)>(childLinks.Count);

        foreach (var link in childLinks)
        {
            if (!items.TryGetValue(link.ChildItemId, out var child)) continue;
            var effectivePerBatch = link.QuantityPerBatch * (1m + link.ScrapRatePercent / 100m);
            var reqQty = Math.Round(effectivePerBatch * factor, 4);
            results.Add((link, child, reqQty));
        }

        return results;
    }

    public sealed record MrpCalculationResult(
        MrpShortageResponse? Response,
        int StatusCode,
        string? ErrorCode = null,
        string? ErrorMessage = null,
        object? Details = null);

    private sealed class ItemDemandAccumulator
    {
        public decimal GrossRequirement { get; set; }
        public decimal AlreadyIssued { get; set; }
        public decimal NetRequirement { get; set; }
        public List<MrpSourceDto> Sources { get; } = [];
    }

    public async Task<MrpCalculationResult> CalculateMrpShortageAsync(List<int>? workOrderIds)
    {
        var distinctIds = (workOrderIds ?? [])
            .Distinct()
            .ToList();

        if (distinctIds.Count == 0)
        {
            return new MrpCalculationResult(
                null,
                400,
                "MRP_INVALID_SELECTION",
                "At least one work order must be selected.",
                Array.Empty<MrpSelectionErrorDetailDto>());
        }

        if (distinctIds.Count > 50)
        {
            return new MrpCalculationResult(
                null,
                400,
                "MRP_INVALID_SELECTION",
                "Cannot calculate MRP for more than 50 work orders at once.",
                Array.Empty<MrpSelectionErrorDetailDto>());
        }

        var workOrders = await _db.WorkOrders
            .AsNoTracking()
            .Where(w => distinctIds.Contains(w.Id))
            .ToListAsync();

        var woById = workOrders.ToDictionary(w => w.Id);
        var invalidDetails = new List<MrpSelectionErrorDetailDto>();

        foreach (var id in distinctIds)
        {
            if (!woById.TryGetValue(id, out var wo))
            {
                invalidDetails.Add(new MrpSelectionErrorDetailDto(id, null, null, "NOT_FOUND"));
            }
            else if (!WorkOrderStatus.Active.Contains(wo.Status))
            {
                invalidDetails.Add(new MrpSelectionErrorDetailDto(wo.Id, wo.OrderNo, wo.Status, "INVALID_STATUS"));
            }
        }

        if (invalidDetails.Count > 0)
        {
            return new MrpCalculationResult(
                null,
                400,
                "MRP_INVALID_SELECTION",
                "One or more selected work orders are missing or not in an active status.",
                invalidDetails);
        }

        var items = await _db.BomItems.AsNoTracking().ToDictionaryAsync(i => i.Id);
        var components = await _db.BomComponents.AsNoTracking().OrderBy(c => c.Sequence).ToListAsync();
        var childrenMap = components.GroupBy(c => c.ParentItemId).ToDictionary(g => g.Key, g => g.ToList());

        // Compute Low-Level Code (LLC) via Kahn's topological sort with cycle detection.
        var inDegree = items.Keys.ToDictionary(id => id, _ => 0);
        foreach (var c in components)
        {
            if (inDegree.ContainsKey(c.ChildItemId))
                inDegree[c.ChildItemId]++;
        }

        var llc = items.Keys.ToDictionary(id => id, _ => 0);
        var queue = new Queue<int>(inDegree.Where(kv => kv.Value == 0).Select(kv => kv.Key));
        var processed = 0;

        while (queue.Count > 0)
        {
            var parentId = queue.Dequeue();
            processed++;
            if (!childrenMap.TryGetValue(parentId, out var childLinks)) continue;

            foreach (var link in childLinks)
            {
                if (!llc.ContainsKey(link.ChildItemId)) continue;
                llc[link.ChildItemId] = Math.Max(llc[link.ChildItemId], llc[parentId] + 1);
                inDegree[link.ChildItemId]--;
                if (inDegree[link.ChildItemId] == 0)
                {
                    queue.Enqueue(link.ChildItemId);
                }
            }
        }

        if (processed < items.Count)
        {
            return new MrpCalculationResult(
                null,
                409,
                "BOM_CYCLE_DETECTED",
                "Cycle detected in BOM structure; MRP calculation aborted.");
        }

        // Load L1 Issue transactions for selected work orders into memory (SQLite decimal Sum workaround).
        var issueRows = await _db.InventoryTransactions
            .AsNoTracking()
            .Where(t => t.WorkOrderId != null && distinctIds.Contains(t.WorkOrderId.Value) && t.TxnType == InventoryTxnType.Issue)
            .Select(t => new { WorkOrderId = t.WorkOrderId!.Value, t.ItemId, t.Qty })
            .ToListAsync();

        var issuedLookup = issueRows
            .GroupBy(t => (t.WorkOrderId, t.ItemId))
            .ToDictionary(g => g.Key, g => -g.Sum(x => x.Qty));

        var onHandLookup = await _db.InventoryBalances
            .AsNoTracking()
            .ToDictionaryAsync(b => b.ItemId, b => b.OnHandQty);

        var demandBuckets = new Dictionary<int, ItemDemandAccumulator>();
        ItemDemandAccumulator GetBucket(int itemId)
        {
            if (!demandBuckets.TryGetValue(itemId, out var acc))
            {
                acc = new ItemDemandAccumulator();
                demandBuckets[itemId] = acc;
            }
            return acc;
        }

        // Seed Level-1 direct requirements per work order, clamping max(0, required - issued) per WO.
        foreach (var wo in workOrders)
        {
            if (!items.TryGetValue(wo.BomItemId, out var rootItem)) continue;
            var l1Links = childrenMap.GetValueOrDefault(wo.BomItemId) ?? [];
            foreach (var (_, child, reqQty) in ExplodeSingleLevel(rootItem, l1Links, items, wo.PlannedQty))
            {
                var issued = issuedLookup.GetValueOrDefault((wo.Id, child.Id), 0m);
                var netToIssue = Math.Max(0m, reqQty - issued);

                var bucket = GetBucket(child.Id);
                bucket.GrossRequirement += reqQty;
                bucket.AlreadyIssued += issued;
                bucket.NetRequirement += netToIssue;
                bucket.Sources.Add(new MrpSourceDto(
                    "WorkOrder",
                    WorkOrderId: wo.Id,
                    OrderNo: wo.OrderNo,
                    RequiredQty: reqQty,
                    AlreadyIssuedQty: issued,
                    NetToIssueQty: netToIssue));
            }
        }

        var maxLlc = llc.Values.DefaultIfEmpty(0).Max();
        var outputLines = new List<MrpRequirementLineDto>();

        // Process items strictly by their own Low-Level Code so shared items across depths are netted once.
        for (var level = 0; level <= maxLlc; level++)
        {
            var levelItemIds = demandBuckets.Keys
                .Where(id => llc.GetValueOrDefault(id, 0) == level)
                .ToList();

            foreach (var itemId in levelItemIds)
            {
                var item = items[itemId];
                var acc = demandBuckets[itemId];
                var onHand = onHandLookup.GetValueOrDefault(itemId, 0m);
                var shortage = Math.Max(0m, acc.NetRequirement - onHand);

                outputLines.Add(new MrpRequirementLineDto(
                    item.Id,
                    item.ItemCode,
                    item.ItemName,
                    item.ItemType,
                    item.Unit,
                    Math.Round(acc.GrossRequirement, 4),
                    Math.Round(acc.AlreadyIssued, 4),
                    Math.Round(acc.NetRequirement, 4),
                    onHand,
                    Math.Round(shortage, 4),
                    acc.Sources));

                if (shortage > 0m && childrenMap.TryGetValue(itemId, out var subLinks) && subLinks.Count > 0)
                {
                    foreach (var (_, child, childQty) in ExplodeSingleLevel(item, subLinks, items, shortage))
                    {
                        var childBucket = GetBucket(child.Id);
                        childBucket.GrossRequirement += childQty;
                        childBucket.NetRequirement += childQty;
                        childBucket.Sources.Add(new MrpSourceDto(
                            "ParentItem",
                            ParentItemCode: item.ItemCode,
                            Qty: childQty));
                    }
                }
            }
        }

        var sorted = outputLines
            .OrderByDescending(i => i.Shortage)
            .ThenBy(i => i.ItemCode, StringComparer.Ordinal)
            .ToList();

        return new MrpCalculationResult(
            new MrpShortageResponse(
                DateTime.UtcNow,
                distinctIds.Count,
                sorted.Count(i => i.Shortage > 0m),
                sorted),
            200);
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

        var strategy = _db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _db.Database.BeginTransactionAsync();

            var orderNo = await _documentNumberService.NextAsync(DocumentDocType.WorkOrder);
            var entity = new WorkOrder
            {
                OrderNo = orderNo,
                BomItemId = req.BomItemId,
                PlannedQty = req.PlannedQty,
                Status = WorkOrderStatus.Planned,
                PlannedDate = DateTime.SpecifyKind(req.PlannedDate.Date, DateTimeKind.Utc),
                Notes = req.Notes.Trim()
            };

            _db.WorkOrders.Add(entity);
            await _db.SaveChangesAsync();
            await tx.CommitAsync();

            return ToWorkOrderDto(entity, item.ItemCode, item.ItemName);
        });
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
        var itemsMap = await _db.BomItems.AsNoTracking().ToDictionaryAsync(i => i.Id);
        var componentsByParent = (await _db.BomComponents.AsNoTracking().ToListAsync()).ToLookup(c => c.ParentItemId);
        var strategy = _db.Database.CreateExecutionStrategy();

        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();

                var issueRefNo = await _documentNumberService.NextAsync(DocumentDocType.MaterialIssue);
                var costLines = new List<MaterialIssueCostLine>(pendingIssues.Count);
                foreach (var req in pendingIssues)
                {
                    await _inventoryService.PostAsync(
                        req.ItemId,
                        InventoryTxnType.Issue,
                        -req.RemainingQty,
                        entity.Id,
                        issueRefNo,
                        actor);

                    var childItem = itemsMap[req.ItemId];
                    var (stdCost, _) = ComputeStandardCost(req.ItemId, itemsMap, componentsByParent, new HashSet<int>());
                    costLines.Add(new MaterialIssueCostLine(childItem, req.RemainingQty, stdCost));
                }

                if (entity.Status == WorkOrderStatus.Released)
                {
                    entity.Status = WorkOrderStatus.InProgress;
                    await _db.SaveChangesAsync();
                }

                await _ledgerPostingService.PostMaterialIssueAsync(entity, issueRefNo, costLines, actor);

                await tx.CommitAsync();
                return new WorkOrderActionResult(
                    ToWorkOrderDto(entity, entity.BomItem.ItemCode, entity.BomItem.ItemName, isFullyIssued: true),
                    200);
            });
        }
        catch (BomCycleException ex)
        {
            return new WorkOrderActionResult(null, 409, "BOM_CYCLE_DETECTED", ex.Message);
        }
        catch (MissingStandardCostException ex)
        {
            return new WorkOrderActionResult(null, 409, "GL_COST_MISSING", ex.Message);
        }
        catch (LedgerPostingException ex)
        {
            return new WorkOrderActionResult(null, 409, ex.ErrorCode, ex.Message);
        }
        catch (DocumentNumberConflictException ex)
        {
            return new WorkOrderActionResult(null, 409, "DOC_NUMBER_CONFLICT", ex.Message);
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

        if (qty <= 0m || qty != Math.Truncate(qty))
        {
            return new WorkOrderActionResult(
                null,
                400,
                "INVALID_QTY",
                "Completion quantity must be a positive whole number.");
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
        var itemsMap = await _db.BomItems.AsNoTracking().ToDictionaryAsync(i => i.Id);
        var componentsByParent = (await _db.BomComponents.AsNoTracking().ToListAsync()).ToLookup(c => c.ParentItemId);
        var strategy = _db.Database.CreateExecutionStrategy();

        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                await using var tx = await _db.Database.BeginTransactionAsync();

                var receiptRefNo = await _documentNumberService.NextAsync(DocumentDocType.FgReceipt);
                await _inventoryService.PostAsync(
                    entity.BomItemId,
                    InventoryTxnType.FgReceipt,
                    qty,
                    entity.Id,
                    receiptRefNo,
                    actor);

                entity.CompletedQty += qty;
                if (entity.CompletedQty == entity.PlannedQty)
                {
                    entity.Status = WorkOrderStatus.Completed;
                    entity.CompletedAt = DateTime.UtcNow;
                }

                await _db.SaveChangesAsync();

                var (fgStdCost, _) = ComputeStandardCost(entity.BomItemId, itemsMap, componentsByParent, new HashSet<int>());
                await _ledgerPostingService.PostCompletionReceiptAsync(entity, receiptRefNo, qty, fgStdCost, actor);

                await tx.CommitAsync();

                return new WorkOrderActionResult(
                    ToWorkOrderDto(entity, entity.BomItem.ItemCode, entity.BomItem.ItemName),
                    200);
            });
        }
        catch (BomCycleException ex)
        {
            return new WorkOrderActionResult(null, 409, "BOM_CYCLE_DETECTED", ex.Message);
        }
        catch (MissingStandardCostException ex)
        {
            return new WorkOrderActionResult(null, 409, "GL_COST_MISSING", ex.Message);
        }
        catch (LedgerPostingException ex)
        {
            return new WorkOrderActionResult(null, 409, ex.ErrorCode, ex.Message);
        }
        catch (DocumentNumberConflictException ex)
        {
            return new WorkOrderActionResult(null, 409, "DOC_NUMBER_CONFLICT", ex.Message);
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
