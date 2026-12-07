using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Services;

public class InventoryService
{
    private readonly NexusFlowDbContext _db;

    public InventoryService(NexusFlowDbContext db)
    {
        _db = db;
    }

    public async Task<List<InventoryBalanceDto>> GetBalancesAsync()
    {
        return await _db.InventoryBalances
            .AsNoTracking()
            .Include(b => b.Item)
            .OrderBy(b => b.Item.ItemType)
            .ThenBy(b => b.Item.ItemCode)
            .Select(b => new InventoryBalanceDto(
                b.Id,
                b.ItemId,
                b.Item.ItemCode,
                b.Item.ItemName,
                b.Item.ItemType,
                b.Item.Unit,
                b.OnHandQty,
                b.Version
            ))
            .ToListAsync();
    }

    public async Task<List<InventoryTransactionDto>> GetTransactionsByItemAsync(int itemId)
    {
        return await _db.InventoryTransactions
            .AsNoTracking()
            .Where(t => t.ItemId == itemId)
            .OrderByDescending(t => t.TxnDate)
            .ThenByDescending(t => t.Id)
            .Select(t => new InventoryTransactionDto(
                t.Id,
                t.ItemId,
                t.TxnType,
                t.Qty,
                t.BalanceAfter,
                t.WorkOrderId,
                t.RefNo,
                t.TxnDate,
                t.CreatedBy
            ))
            .ToListAsync();
    }

    /// <summary>
    /// Atomically updates InventoryBalance (with optimistic concurrency Version + 1) and appends
    /// an immutable InventoryTransaction. Reuses an outer transaction if present, or opens its own
    /// inside EF Core's ExecutionStrategy for Npgsql retry safety.
    /// </summary>
    public async Task<InventoryTransaction> PostAsync(
        int itemId,
        string txnType,
        decimal qty,
        int? workOrderId,
        string refNo,
        string? createdBy = null)
    {
        if (_db.Database.CurrentTransaction is not null)
        {
            return await ExecutePostCoreAsync(itemId, txnType, qty, workOrderId, refNo, createdBy);
        }

        var strategy = _db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using var tx = await _db.Database.BeginTransactionAsync();
            var txn = await ExecutePostCoreAsync(itemId, txnType, qty, workOrderId, refNo, createdBy);
            await tx.CommitAsync();
            return txn;
        });
    }

    private async Task<InventoryTransaction> ExecutePostCoreAsync(
        int itemId,
        string txnType,
        decimal qty,
        int? workOrderId,
        string refNo,
        string? createdBy)
    {
        var balance = await _db.InventoryBalances.FirstOrDefaultAsync(b => b.ItemId == itemId);
        if (balance is null)
        {
            balance = new InventoryBalance
            {
                ItemId = itemId,
                OnHandQty = qty,
                Version = 1
            };
            _db.InventoryBalances.Add(balance);
        }
        else
        {
            balance.OnHandQty += qty;
            balance.Version += 1;
        }

        var txn = new InventoryTransaction
        {
            ItemId = itemId,
            TxnType = txnType,
            Qty = qty,
            BalanceAfter = balance.OnHandQty,
            WorkOrderId = workOrderId,
            RefNo = refNo,
            TxnDate = DateTime.UtcNow,
            CreatedBy = string.IsNullOrWhiteSpace(createdBy) ? "system" : createdBy
        };
        _db.InventoryTransactions.Add(txn);
        await _db.SaveChangesAsync();
        return txn;
    }
}
