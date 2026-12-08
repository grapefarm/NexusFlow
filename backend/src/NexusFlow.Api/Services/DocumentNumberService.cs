using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.Infrastructure.Config;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Services;

public interface IDocumentNumberService
{
    Task<string> NextAsync(string docType, DateTime? utcNow = null, CancellationToken ct = default);
}

public sealed class DocumentNumberConflictException(string docType, string period)
    : Exception($"Failed to allocate document number for {docType} ({period}) due to concurrent updates.")
{
    public string DocType { get; } = docType;
    public string Period { get; } = period;
}

public class DocumentNumberService : IDocumentNumberService
{
    private const int MaxSqliteRetries = 3;

    private static readonly Dictionary<string, string> PrefixMap = new(StringComparer.OrdinalIgnoreCase)
    {
        [DocumentDocType.WorkOrder] = "WO",
        [DocumentDocType.MaterialIssue] = "ISS",
        [DocumentDocType.FgReceipt] = "RCV",
        [DocumentDocType.JournalVoucher] = "JV"
    };

    private readonly NexusFlowDbContext _db;
    private readonly TimeZoneInfo _companyTimeZone;
    private readonly TimeProvider _timeProvider;
    private readonly Func<Task>? _sqliteSaveFaultHook;

    public DocumentNumberService(
        NexusFlowDbContext db,
        IConfiguration? configuration = null,
        Func<Task>? sqliteSaveFaultHook = null,
        TimeProvider? timeProvider = null)
    {
        _db = db;
        _sqliteSaveFaultHook = sqliteSaveFaultHook;
        _timeProvider = timeProvider ?? TimeProvider.System;
        _companyTimeZone = CompanyTimeZoneProvider.Resolve(configuration);
    }

    public async Task<string> NextAsync(string docType, DateTime? utcNow = null, CancellationToken ct = default)
    {
        if (!PrefixMap.TryGetValue(docType, out var prefix))
            throw new ArgumentException($"Unsupported document type: {docType}", nameof(docType));

        var utc = utcNow ?? _timeProvider.GetUtcNow().UtcDateTime;
        if (utc.Kind != DateTimeKind.Utc)
            utc = DateTime.SpecifyKind(utc, DateTimeKind.Utc);

        var localTime = TimeZoneInfo.ConvertTimeFromUtc(utc, _companyTimeZone);
        var period = localTime.ToString("yyyyMM");

        var seqNum = _db.Database.IsNpgsql()
            ? await NextPostgresAsync(docType.ToUpperInvariant(), period, prefix, utc, ct)
            : await NextSqliteWithRetryAsync(docType.ToUpperInvariant(), period, prefix, utc, ct);

        return $"{prefix}-{period}-{seqNum:D4}";
    }

    /// <summary>
    /// PostgreSQL path: single atomic INSERT ... ON CONFLICT DO UPDATE ... RETURNING executing on EF Core's
    /// active connection and transaction, so outer rollbacks also roll back sequence allocation.
    /// </summary>
    private async Task<int> NextPostgresAsync(
        string docType,
        string period,
        string prefix,
        DateTime nowUtc,
        CancellationToken ct)
    {
        var conn = _db.Database.GetDbConnection();
        var shouldClose = conn.State != ConnectionState.Open;
        if (shouldClose) await conn.OpenAsync(ct);

        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.Transaction = _db.Database.CurrentTransaction?.GetDbTransaction();
            cmd.CommandText = """
                INSERT INTO "DocumentSequences" ("DocType", "Period", "Prefix", "NextValue", "Version", "UpdatedAt")
                VALUES (@docType, @period, @prefix, 2, 1, @updatedAt)
                ON CONFLICT ("DocType", "Period")
                DO UPDATE SET
                    "NextValue" = "DocumentSequences"."NextValue" + 1,
                    "Version" = "DocumentSequences"."Version" + 1,
                    "UpdatedAt" = @updatedAt
                RETURNING "NextValue" - 1;
                """;

            AddParam(cmd, "@docType", docType);
            AddParam(cmd, "@period", period);
            AddParam(cmd, "@prefix", prefix);
            AddParam(cmd, "@updatedAt", nowUtc);

            var result = await cmd.ExecuteScalarAsync(ct);
            return Convert.ToInt32(result);
        }
        finally
        {
            if (shouldClose) await conn.CloseAsync();
        }
    }

    /// <summary>
    /// SQLite path: allocates and saves only the DocumentSequence row with optimistic concurrency retries
    /// (up to 3 retries) without duplicating caller domain entities.
    /// </summary>
    private async Task<int> NextSqliteWithRetryAsync(
        string docType,
        string period,
        string prefix,
        DateTime nowUtc,
        CancellationToken ct)
    {
        for (var attempt = 1; attempt <= MaxSqliteRetries; attempt++)
        {
            DocumentSequence? seq = null;
            try
            {
                seq = await _db.DocumentSequences
                    .FirstOrDefaultAsync(d => d.DocType == docType && d.Period == period, ct);

                int allocated;
                if (seq is null)
                {
                    // Detach any stale tracked DocumentSequence entries (e.g., from a prior rolled-back
                    // transaction whose auto-increment Id may be reused by SQLite for a different DocType).
                    foreach (var stale in _db.ChangeTracker.Entries<DocumentSequence>().ToList())
                    {
                        stale.State = EntityState.Detached;
                    }

                    allocated = 1;
                    seq = new DocumentSequence
                    {
                        DocType = docType,
                        Period = period,
                        Prefix = prefix,
                        NextValue = 2,
                        Version = 1,
                        UpdatedAt = nowUtc
                    };
                    _db.DocumentSequences.Add(seq);
                }
                else
                {
                    allocated = seq.NextValue;
                    seq.NextValue += 1;
                    seq.Version += 1;
                    seq.UpdatedAt = nowUtc;
                }

                if (_sqliteSaveFaultHook is not null)
                    await _sqliteSaveFaultHook();

                await _db.SaveChangesAsync(ct);
                return allocated;
            }
            catch (DbUpdateConcurrencyException)
            {
                if (seq is not null)
                    _db.Entry(seq).State = EntityState.Detached;

                if (attempt == MaxSqliteRetries)
                    throw new DocumentNumberConflictException(docType, period);
            }
            catch (DbUpdateException ex) when (IsUniqueConstraintViolation(ex))
            {
                // Concurrent first-insert into a new (DocType, Period) triggers a unique index violation on SQLite;
                // detach the failed row and retry by reading the now-committed sequence row.
                if (seq is not null)
                    _db.Entry(seq).State = EntityState.Detached;

                if (attempt == MaxSqliteRetries)
                    throw new DocumentNumberConflictException(docType, period);
            }
        }

        throw new DocumentNumberConflictException(docType, period);
    }

    private static bool IsUniqueConstraintViolation(DbUpdateException ex)
        => ex.InnerException?.Message.Contains("UNIQUE", StringComparison.OrdinalIgnoreCase) == true;

    private static void AddParam(System.Data.Common.DbCommand cmd, string name, object value)
    {
        var p = cmd.CreateParameter();
        p.ParameterName = name;
        p.Value = value;
        cmd.Parameters.Add(p);
    }
}
