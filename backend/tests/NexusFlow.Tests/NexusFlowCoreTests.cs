using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Auth;
using NexusFlow.Api.Infrastructure.Data;
using NexusFlow.Api.Services;
using Xunit;

namespace NexusFlow.Tests;

public class NexusFlowCoreTests
{
    private static async Task<(NexusFlowDbContext Db, SqliteConnection Conn)> CreateSeededDbAsync()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        await conn.OpenAsync();

        var interceptor = new AuditSaveChangesInterceptor(new HttpContextAccessor());
        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseSqlite(conn)
            .AddInterceptors(interceptor)
            .Options;

        var db = new NexusFlowDbContext(options);
        await DataSeeder.SeedAsync(db);
        return (db, conn);
    }

    [Fact]
    public async Task BomExplosion_SplitsFullAndTailBatchesAccurately()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var service = new BomService(db);
        var speaker = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO");

        var result = await service.ExplodeBomAsync(speaker.Id, 120m);

        Assert.NotNull(result);
        Assert.Equal(2, result!.FullBatches);
        Assert.Equal(20m, result.TailQty);
        Assert.Equal(0.4m, result.TailRatio);
        Assert.True(result.Tree.Children.Count >= 3);
        Assert.NotEmpty(result.FlattenedMaterials);
        Assert.True(result.TotalEstimatedCost > 0m);
    }

    [Fact]
    public async Task LedgerQuery_ComputesOpeningRunningBalanceAndExportsExcel()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var service = new LedgerService(db);
        var req = new LedgerQueryRequest("1102", "1102", new DateTime(2026, 11, 1), new DateTime(2026, 11, 30), true);

        var report = await service.QueryLedgerAsync(req);

        Assert.Equal(1, report.TotalAccounts);
        Assert.Equal(3, report.TotalDetailCount);
        Assert.Equal("opening", report.Rows.First().RowType);
        Assert.Equal("subtotal", report.Rows.Last().RowType);
        Assert.Equal(400000m, report.TotalLocalDebit);
        Assert.Equal(133760m, report.TotalLocalCredit);
        Assert.Equal(1516240m, report.Rows.Last().LocalBalance);

        var xlsx = await service.ExportExcelAsync(req);
        Assert.True(xlsx.Length > 2000);
    }

    [Fact]
    public async Task AuditInterceptor_RecordsModificationsAutomatically()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var initialAuditCount = await db.AuditLogs.CountAsync();
        var role = await db.Roles.FirstAsync(r => r.Code == "PLANNER");
        role.Description = "Updated planner permissions";
        await db.SaveChangesAsync();

        var latestAudit = await db.AuditLogs.OrderByDescending(a => a.Id).FirstAsync();
        Assert.True(await db.AuditLogs.CountAsync() > initialAuditCount);
        Assert.Equal("Modified", latestAudit.Action);
        Assert.Equal("Role", latestAudit.EntityName);
        Assert.Contains("Updated planner permissions", latestAudit.NewValuesJson);
    }

    [Fact]
    public async Task AuditInterceptor_RecordsPasswordChangeWithoutExposingHash()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var user = await db.Users.FirstAsync(u => u.Username == "demo.planner");
        var newHash = PasswordHasher.Hash("NewSecret@2026");
        user.PasswordHash = newHash;
        await db.SaveChangesAsync();

        var latestAudit = await db.AuditLogs.OrderByDescending(a => a.Id).FirstAsync();
        Assert.Equal("Modified", latestAudit.Action);
        Assert.Equal("User", latestAudit.EntityName);
        Assert.Contains("密碼已變更", latestAudit.Summary);
        Assert.Contains("密碼已變更", latestAudit.NewValuesJson);
        Assert.DoesNotContain(newHash, latestAudit.NewValuesJson);
    }

    [Fact]
    public async Task RbacEnforcement_BlocksUnauthorizedRoles_AndAllowsAuthorizedRoles()
    {
        await using var factory = new WebApplicationFactory<Program>();
        using var client = factory.CreateClient();

        // 1. Planner login -> allowed BOM, blocked on Ledger & Audit
        var plannerLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.planner", "Demo@1234"));
        plannerLogin.EnsureSuccessStatusCode();
        var plannerAuth = await plannerLogin.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(plannerAuth);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", plannerAuth!.Token);
        var ledgerReq = new LedgerQueryRequest("1102", "6201", new DateTime(2026, 11, 1), new DateTime(2026, 11, 30), false);

        var plannerBomRes = await client.GetAsync("/api/bom/items");
        Assert.Equal(HttpStatusCode.OK, plannerBomRes.StatusCode);

        var plannerLedgerRes = await client.PostAsJsonAsync("/api/ledger/query", ledgerReq);
        Assert.Equal(HttpStatusCode.Forbidden, plannerLedgerRes.StatusCode);

        var plannerAuditRes = await client.GetAsync("/api/audit-logs");
        Assert.Equal(HttpStatusCode.Forbidden, plannerAuditRes.StatusCode);

        // 2. Admin login -> allowed on Ledger & Audit
        var adminLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.admin", "Demo@1234"));
        adminLogin.EnsureSuccessStatusCode();
        var adminAuth = await adminLogin.Content.ReadFromJsonAsync<LoginResponse>();
        Assert.NotNull(adminAuth);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminAuth!.Token);

        var adminLedgerRes = await client.PostAsJsonAsync("/api/ledger/query", ledgerReq);
        Assert.Equal(HttpStatusCode.OK, adminLedgerRes.StatusCode);

        var adminAuditRes = await client.GetAsync("/api/audit-logs");
        Assert.Equal(HttpStatusCode.OK, adminAuditRes.StatusCode);
    }
}
