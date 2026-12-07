using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace NexusFlow.Api.Infrastructure.Data;

/// <summary>
/// Centralizes schema initialization so startup and tests share the same provider-aware path
/// (PostgreSQL uses EF Core Migrations; SQLite uses EnsureCreated with PRAGMA user_version tracking).
/// </summary>
public static class DatabaseInitializer
{
    // Bump this constant whenever the SQLite schema changes in a new phase.
    public const int SqliteSchemaVersion = 2;

    public static async Task EnsureSchemaAsync(
        NexusFlowDbContext db,
        bool allowRecreateSqlite = false,
        ILogger? logger = null)
    {
        if (db.Database.IsNpgsql())
        {
            await db.Database.MigrateAsync();
            return;
        }

        var created = await db.Database.EnsureCreatedAsync();
        if (created)
        {
            await SetSqliteUserVersionAsync(db, SqliteSchemaVersion);
            return;
        }

        var currentVersion = await ReadSqliteUserVersionAsync(db);
        if (currentVersion == SqliteSchemaVersion)
        {
            return;
        }

        if (allowRecreateSqlite)
        {
            logger?.LogWarning(
                "SQLite schema version mismatch (found {CurrentVersion}, expected {ExpectedVersion}). Recreating local demo database.",
                currentVersion,
                SqliteSchemaVersion);

            await db.Database.EnsureDeletedAsync();
            await db.Database.EnsureCreatedAsync();
            await SetSqliteUserVersionAsync(db, SqliteSchemaVersion);
            return;
        }

        var message =
            $"SQLite schema version mismatch (found {currentVersion}, expected {SqliteSchemaVersion}). " +
            "Delete nexusflow.db or set Database:RecreateSqliteOnSchemaMismatch=true to recreate the database.";
        logger?.LogError("{Message}", message);
        throw new InvalidOperationException(message);
    }

    private static async Task<int> ReadSqliteUserVersionAsync(NexusFlowDbContext db)
    {
        var conn = db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose) await conn.OpenAsync();
        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = "PRAGMA user_version;";
            var scalar = await cmd.ExecuteScalarAsync();
            return Convert.ToInt32(scalar);
        }
        finally
        {
            if (shouldClose) await conn.CloseAsync();
        }
    }

    private static async Task SetSqliteUserVersionAsync(NexusFlowDbContext db, int version)
    {
        var conn = db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose) await conn.OpenAsync();
        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = $"PRAGMA user_version = {version};";
            await cmd.ExecuteNonQueryAsync();
        }
        finally
        {
            if (shouldClose) await conn.CloseAsync();
        }
    }
}
