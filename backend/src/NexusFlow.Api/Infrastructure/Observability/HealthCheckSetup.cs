using System.Reflection;
using System.Text.Json;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Infrastructure.Observability;

public sealed class DatabaseHealthCheck(NexusFlowDbContext db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var canConnect = await db.Database.CanConnectAsync(cancellationToken);
            return canConnect
                ? HealthCheckResult.Healthy("Database connection succeeded.")
                : HealthCheckResult.Unhealthy("Database CanConnectAsync returned false.");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("Database health check failed.", ex);
        }
    }
}

public static class HealthMetadataProvider
{
    private static readonly DateTime StartedAtUtc = DateTime.UtcNow;

    public static string GetVersion()
    {
        var raw = Assembly.GetEntryAssembly()?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion
            ?? Assembly.GetEntryAssembly()?.GetName().Version?.ToString(3)
            ?? "1.0.0";
        var plusIdx = raw.IndexOf('+');
        return plusIdx >= 0 ? raw[..plusIdx] : raw;
    }

    public static string GetCommitShortSha()
    {
        var sha = Environment.GetEnvironmentVariable("APP_COMMIT_SHA");
        if (string.IsNullOrWhiteSpace(sha))
            sha = Environment.GetEnvironmentVariable("RENDER_GIT_COMMIT");

        if (string.IsNullOrWhiteSpace(sha))
        {
            var info = Assembly.GetEntryAssembly()?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion;
            if (!string.IsNullOrWhiteSpace(info))
            {
                var plusIdx = info.IndexOf('+');
                if (plusIdx >= 0 && plusIdx + 1 < info.Length)
                {
                    sha = info[(plusIdx + 1)..];
                }
            }
        }

        if (string.IsNullOrWhiteSpace(sha))
            return "dev";

        var trimmed = sha.Trim();
        return trimmed.Length > 7 ? trimmed[..7] : trimmed;
    }

    public static long GetUptimeSeconds()
        => Math.Max(0, (long)(DateTime.UtcNow - StartedAtUtc).TotalSeconds);

    public static Task WriteHealthResponseAsync(HttpContext ctx, HealthReport report)
    {
        ctx.Response.ContentType = "application/json; charset=utf-8";
        var payload = new
        {
            status = report.Status.ToString(),
            version = GetVersion(),
            commit = GetCommitShortSha(),
            uptimeSeconds = GetUptimeSeconds(),
            checks = report.Entries.Select(e => new
            {
                name = e.Key,
                status = e.Value.Status.ToString(),
                durationMs = Math.Round(e.Value.Duration.TotalMilliseconds, 2)
            })
        };
        return ctx.Response.WriteAsync(JsonSerializer.Serialize(payload));
    }
}
