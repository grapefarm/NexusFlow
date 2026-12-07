using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.Domain.Entities;

namespace NexusFlow.Api.Infrastructure.Data;

public class NexusFlowDbContext : DbContext
{
    public NexusFlowDbContext(DbContextOptions<NexusFlowDbContext> options) : base(options)
    {
    }

    public bool IsAuditSuspended { get; private set; }

    /// <summary>
    /// Temporarily suspends automatic AuditSaveChangesInterceptor logging for multi-step internal writes.
    /// </summary>
    public IDisposable SuspendAudit()
    {
        var previous = IsAuditSuspended;
        IsAuditSuspended = true;
        return new AuditSuspensionScope(this, previous);
    }

    private sealed class AuditSuspensionScope(NexusFlowDbContext db, bool previous) : IDisposable
    {
        public void Dispose() => db.IsAuditSuspended = previous;
    }

    public DbSet<User> Users => Set<User>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<MenuItem> MenuItems => Set<MenuItem>();
    public DbSet<UserShortcut> UserShortcuts => Set<UserShortcut>();
    public DbSet<BomItem> BomItems => Set<BomItem>();
    public DbSet<BomComponent> BomComponents => Set<BomComponent>();
    public DbSet<WorkOrder> WorkOrders => Set<WorkOrder>();
    public DbSet<InventoryBalance> InventoryBalances => Set<InventoryBalance>();
    public DbSet<InventoryTransaction> InventoryTransactions => Set<InventoryTransaction>();
    public DbSet<LedgerAccount> LedgerAccounts => Set<LedgerAccount>();
    public DbSet<LedgerEntry> LedgerEntries => Set<LedgerEntry>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Role>(entity =>
        {
            entity.HasIndex(r => r.Code).IsUnique();
        });

        modelBuilder.Entity<User>(entity =>
        {
            entity.HasIndex(u => u.Username).IsUnique();
            entity.HasOne(u => u.Role)
                  .WithMany(r => r.Users)
                  .HasForeignKey(u => u.RoleId);
        });

        modelBuilder.Entity<MenuItem>(entity =>
        {
            entity.HasIndex(m => m.Code).IsUnique();
        });

        modelBuilder.Entity<UserShortcut>(entity =>
        {
            entity.HasOne(s => s.User)
                  .WithMany(u => u.Shortcuts)
                  .HasForeignKey(s => s.UserId)
                  .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BomItem>(entity =>
        {
            entity.HasIndex(i => i.ItemCode).IsUnique();
            entity.Property(i => i.StandardBatchSize).HasPrecision(18, 4);
            entity.Property(i => i.UnitCost).HasPrecision(18, 4);
        });

        modelBuilder.Entity<BomComponent>(entity =>
        {
            entity.HasOne(c => c.ParentItem)
                  .WithMany(i => i.ParentComponents)
                  .HasForeignKey(c => c.ParentItemId)
                  .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne(c => c.ChildItem)
                  .WithMany(i => i.UsedInParents)
                  .HasForeignKey(c => c.ChildItemId)
                  .OnDelete(DeleteBehavior.Restrict);

            entity.Property(c => c.QuantityPerBatch).HasPrecision(18, 4);
            entity.Property(c => c.ScrapRatePercent).HasPrecision(5, 2);
        });

        modelBuilder.Entity<WorkOrder>(entity =>
        {
            entity.HasIndex(w => w.OrderNo).IsUnique();
            entity.Property(w => w.PlannedQty).HasPrecision(18, 4);
            entity.Property(w => w.CompletedQty).HasPrecision(18, 4);
        });

        modelBuilder.Entity<InventoryBalance>(entity =>
        {
            entity.HasIndex(b => b.ItemId).IsUnique();
            entity.HasOne(b => b.Item)
                  .WithMany()
                  .HasForeignKey(b => b.ItemId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.Property(b => b.OnHandQty).HasPrecision(18, 4);
            entity.Property(b => b.Version).IsConcurrencyToken();
        });

        modelBuilder.Entity<InventoryTransaction>(entity =>
        {
            entity.HasIndex(t => new { t.ItemId, t.TxnDate });
            entity.HasOne(t => t.Item)
                  .WithMany()
                  .HasForeignKey(t => t.ItemId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne(t => t.WorkOrder)
                  .WithMany()
                  .HasForeignKey(t => t.WorkOrderId)
                  .OnDelete(DeleteBehavior.Restrict);
            entity.Property(t => t.Qty).HasPrecision(18, 4);
            entity.Property(t => t.BalanceAfter).HasPrecision(18, 4);
        });

        modelBuilder.Entity<LedgerAccount>(entity =>
        {
            entity.HasIndex(a => a.AccountNo).IsUnique();
            entity.Property(a => a.OpeningBalance).HasPrecision(18, 2);
        });

        modelBuilder.Entity<LedgerEntry>(entity =>
        {
            entity.HasIndex(e => new { e.AccountNo, e.VoucherDate });
            entity.Property(e => e.ForeignDebit).HasPrecision(18, 2);
            entity.Property(e => e.ForeignCredit).HasPrecision(18, 2);
            entity.Property(e => e.LocalDebit).HasPrecision(18, 2);
            entity.Property(e => e.LocalCredit).HasPrecision(18, 2);
        });
    }
}
