using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Diagnostics;
using NexusFlow.Api.Domain.Common;
using NexusFlow.Api.Domain.Entities;

namespace NexusFlow.Api.Infrastructure.Data;

/// <summary>
/// Intercepts EF Core SaveChanges calls to automatically persist field-level audit diffs
/// for all entities implementing <see cref="IAuditableEntity"/>.
/// </summary>
public class AuditSaveChangesInterceptor : SaveChangesInterceptor
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    private static readonly HashSet<string> SensitiveFields = new(StringComparer.OrdinalIgnoreCase)
    {
        "PasswordHash"
    };

    private readonly IHttpContextAccessor _httpContextAccessor;

    public AuditSaveChangesInterceptor(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        AppendAuditLogs(eventData.Context);
        return base.SavingChanges(eventData, result);
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        AppendAuditLogs(eventData.Context);
        return base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    public static string ResolveActor(IHttpContextAccessor? accessor)
        => accessor?.HttpContext?.User?.FindFirstValue(ClaimTypes.Name)
           ?? accessor?.HttpContext?.User?.Identity?.Name
           ?? "system";

    public static AuditLog CreateManualAddedLog(
        string actor,
        string entityName,
        string entityKey,
        Dictionary<string, object?> newValues)
    {
        return new AuditLog
        {
            TimestampUtc = DateTime.UtcNow,
            ActorUsername = actor,
            Action = "Added",
            EntityName = entityName,
            EntityKey = entityKey,
            OldValuesJson = null,
            NewValuesJson = JsonSerializer.Serialize(newValues, JsonOptions),
            Summary = $"{actor} added {entityName} ({entityKey})"
        };
    }

    private void AppendAuditLogs(DbContext? context)
    {
        if (context is null) return;
        if (context is NexusFlowDbContext nexusDb && nexusDb.IsAuditSuspended) return;

        var actor = ResolveActor(_httpContextAccessor);

        var entries = context.ChangeTracker
            .Entries<IAuditableEntity>()
            .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .ToList();

        if (entries.Count == 0) return;

        var auditLogs = new List<AuditLog>(entries.Count);
        var now = DateTime.UtcNow;

        foreach (var entry in entries)
        {
            var entityName = entry.Metadata.ClrType.Name;
            var key = BuildEntityKey(entry);
            var oldValues = new Dictionary<string, object?>();
            var newValues = new Dictionary<string, object?>();

            var passwordChanged = false;
            foreach (var prop in entry.Properties)
            {
                if (prop.Metadata.IsPrimaryKey())
                    continue;

                if (SensitiveFields.Contains(prop.Metadata.Name))
                {
                    if (entry.State == EntityState.Modified && prop.IsModified)
                    {
                        passwordChanged = true;
                        oldValues["Password"] = "[REDACTED]";
                        newValues["Password"] = "Password changed (masked)";
                    }
                    continue;
                }

                if (entry.State == EntityState.Added)
                {
                    newValues[prop.Metadata.Name] = prop.CurrentValue;
                }
                else if (entry.State == EntityState.Deleted)
                {
                    oldValues[prop.Metadata.Name] = prop.OriginalValue;
                }
                else if (entry.State == EntityState.Modified && prop.IsModified)
                {
                    oldValues[prop.Metadata.Name] = prop.OriginalValue;
                    newValues[prop.Metadata.Name] = prop.CurrentValue;
                }
            }

            if (entry.State == EntityState.Modified && newValues.Count == 0)
                continue;

            var action = entry.State.ToString();
            var summaryText = passwordChanged && newValues.Count == 1
                ? $"{actor} Password changed (masked) on {entityName} ({key})"
                : $"{actor} {action.ToLowerInvariant()} {entityName} ({key})";

            auditLogs.Add(new AuditLog
            {
                TimestampUtc = now,
                ActorUsername = actor,
                Action = action,
                EntityName = entityName,
                EntityKey = key,
                OldValuesJson = oldValues.Count > 0 ? JsonSerializer.Serialize(oldValues, JsonOptions) : null,
                NewValuesJson = newValues.Count > 0 ? JsonSerializer.Serialize(newValues, JsonOptions) : null,
                Summary = summaryText
            });
        }

        if (auditLogs.Count > 0)
        {
            context.Set<AuditLog>().AddRange(auditLogs);
        }
    }

    private static string BuildEntityKey(EntityEntry<IAuditableEntity> entry)
    {
        var pkProps = entry.Properties.Where(p => p.Metadata.IsPrimaryKey()).ToList();
        if (pkProps.Count == 0) return "N/A";
        return string.Join(",", pkProps.Select(p => $"{p.Metadata.Name}={p.CurrentValue ?? p.OriginalValue}"));
    }
}
