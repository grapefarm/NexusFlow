using Microsoft.EntityFrameworkCore;

namespace NexusFlow.Api.Infrastructure.Data;

/// <summary>
/// Centralizes schema initialization so startup and tests share the same provider-aware path
/// (PostgreSQL uses EF Core Migrations; SQLite uses EnsureCreated for zero-setup dev/tests).
/// </summary>
public static class DatabaseInitializer
{
    public static async Task EnsureSchemaAsync(NexusFlowDbContext db)
    {
        if (db.Database.IsNpgsql())
        {
            await db.Database.MigrateAsync();
        }
        else
        {
            await db.Database.EnsureCreatedAsync();
        }
    }
}
