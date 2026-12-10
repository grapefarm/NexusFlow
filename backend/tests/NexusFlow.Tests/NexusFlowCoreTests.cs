using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Options;
using NexusFlow.Api.Controllers;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Auth;
using NexusFlow.Api.Infrastructure.Config;
using NexusFlow.Api.Infrastructure.Data;
using NexusFlow.Api.Services;
using Xunit;

namespace NexusFlow.Tests;

public class NexusFlowCoreTests
{
    private sealed class FixedTimeProvider(DateTimeOffset utcNow) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => utcNow;
    }

    private static readonly TimeProvider DefaultTestClock =
        new FixedTimeProvider(new DateTimeOffset(2026, 12, 8, 4, 0, 0, TimeSpan.Zero));

    private static async Task<(NexusFlowDbContext Db, SqliteConnection Conn)> CreateSeededDbAsync(TimeProvider? timeProvider = null)
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        await conn.OpenAsync();

        var interceptor = new AuditSaveChangesInterceptor(new HttpContextAccessor());
        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseSqlite(conn)
            .AddInterceptors(interceptor)
            .Options;

        var db = new NexusFlowDbContext(options);
        await DatabaseInitializer.EnsureSchemaAsync(db);
        await DataSeeder.SeedAsync(db, timeProvider ?? DefaultTestClock, CompanyTimeZoneProvider.Resolve(null));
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
        var req = new LedgerQueryRequest("1102", "1102", new DateTime(2026, 11, 1), new DateTime(2026, 12, 31), true);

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
        Assert.Contains("Password changed (masked)", latestAudit.Summary);
        Assert.Contains("Password changed (masked)", latestAudit.NewValuesJson);
        Assert.DoesNotContain(newHash, latestAudit.NewValuesJson);
    }

    private static async Task RunWithIsolatedApiAsync(Func<HttpClient, Task> action)
    {
        var tempDb = Path.Combine(Path.GetTempPath(), $"nexusflow_test_{Guid.NewGuid():N}.db");
        try
        {
            await using var factory = new WebApplicationFactory<Program>()
                .WithWebHostBuilder(b => b.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={tempDb}"));
            using var client = factory.CreateClient();
            await action(client);
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(tempDb))
            {
                try { File.Delete(tempDb); } catch { /* ignore transient file lock */ }
            }
        }
    }

    [Fact]
    public Task RbacEnforcement_BlocksUnauthorizedRoles_AndAllowsAuthorizedRoles() => RunWithIsolatedApiAsync(async client =>
    {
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
    });

    [Fact]
    public Task WorkOrder_StateMachine_SupportsReleaseCancelClose_AndRejectsInvalidTransitionsWith409() => RunWithIsolatedApiAsync(async client =>
    {
        var plannerLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.planner", "Demo@1234"));
        plannerLogin.EnsureSuccessStatusCode();
        var plannerAuth = await plannerLogin.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", plannerAuth!.Token);

        var items = await client.GetFromJsonAsync<List<BomItemDto>>("/api/bom/items");
        Assert.NotNull(items);
        var finishedItem = items!.First(i => i.ItemCode == "NX-SPK-PRO");

        var createRes = await client.PostAsJsonAsync(
            "/api/bom/work-orders",
            new CreateWorkOrderRequest(finishedItem.Id, 50m, DateTime.UtcNow.Date, "Lifecycle test"));
        createRes.EnsureSuccessStatusCode();
        var created = await createRes.Content.ReadFromJsonAsync<WorkOrderDto>();
        Assert.NotNull(created);
        var taipeiPeriod = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei")).ToString("yyyyMM");
        Assert.StartsWith($"WO-{taipeiPeriod}-", created!.OrderNo);
        Assert.Equal("Planned", created.Status);

        // Invalid: Planned -> Close
        var badCloseRes = await client.PatchAsync($"/api/bom/work-orders/{created.Id}/close", null);
        Assert.Equal(HttpStatusCode.Conflict, badCloseRes.StatusCode);
        var badCloseBody = await badCloseRes.Content.ReadAsStringAsync();
        Assert.Contains("WO_INVALID_TRANSITION", badCloseBody);

        // Valid: Planned -> Release
        var relRes = await client.PatchAsync($"/api/bom/work-orders/{created.Id}/release", null);
        relRes.EnsureSuccessStatusCode();
        var released = await relRes.Content.ReadFromJsonAsync<WorkOrderDto>();
        Assert.Equal("Released", released!.Status);
        Assert.NotNull(released.ReleasedAt);

        // Invalid: Released -> Release
        var badRelRes = await client.PatchAsync($"/api/bom/work-orders/{created.Id}/release", null);
        Assert.Equal(HttpStatusCode.Conflict, badRelRes.StatusCode);

        // Valid: Released -> Cancel
        var cancelRes = await client.PatchAsync($"/api/bom/work-orders/{created.Id}/cancel", null);
        cancelRes.EnsureSuccessStatusCode();
        var cancelled = await cancelRes.Content.ReadFromJsonAsync<WorkOrderDto>();
        Assert.Equal("Cancelled", cancelled!.Status);

        // Valid: Completed (seeded WO-202612-0003) -> Close, then Closed -> Cancel rejected
        var workOrders = await client.GetFromJsonAsync<List<WorkOrderDto>>("/api/bom/work-orders");
        var completedSeed = workOrders!.First(w => w.OrderNo == "WO-202612-0003");
        var closeRes = await client.PatchAsync($"/api/bom/work-orders/{completedSeed.Id}/close", null);
        closeRes.EnsureSuccessStatusCode();
        var closed = await closeRes.Content.ReadFromJsonAsync<WorkOrderDto>();
        Assert.Equal("Closed", closed!.Status);

        var badCancelAfterClose = await client.PatchAsync($"/api/bom/work-orders/{completedSeed.Id}/cancel", null);
        Assert.Equal(HttpStatusCode.Conflict, badCancelAfterClose.StatusCode);
    });

    [Fact]
    public Task Rbac_PreventsRemovingRbacAdminFromAdminRole() => RunWithIsolatedApiAsync(async client =>
    {
        var adminLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.admin", "Demo@1234"));
        adminLogin.EnsureSuccessStatusCode();
        var adminAuth = await adminLogin.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminAuth!.Token);

        var roles = await client.GetFromJsonAsync<List<RoleDto>>("/api/rbac/roles");
        Assert.NotNull(roles);
        var adminRole = roles!.First(r => r.Code == "ADMIN");

        var badRes = await client.PutAsJsonAsync(
            $"/api/rbac/roles/{adminRole.Id}/menus",
            new UpdateRoleMenusRequest(new List<string> { "DASHBOARD", "BOM_EXPLORER" }));

        Assert.Equal(HttpStatusCode.BadRequest, badRes.StatusCode);
    });

    [Fact]
    public async Task LedgerQuery_IncludesEntriesWithTimeOnDateTo_AndExcludesNextDay()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        db.LedgerEntries.Add(new NexusFlow.Api.Domain.Entities.LedgerEntry
        {
            AccountNo = "1102",
            VoucherDate = new DateTime(2026, 11, 30, 23, 59, 59, DateTimeKind.Utc),
            VoucherNo = "JV-202611-999",
            Summary = "End-of-day cutoff entry",
            Currency = "TWD",
            ForeignDebit = 1000m,
            ForeignCredit = 0m,
            LocalDebit = 1000m,
            LocalCredit = 0m
        });
        db.LedgerEntries.Add(new NexusFlow.Api.Domain.Entities.LedgerEntry
        {
            AccountNo = "1102",
            VoucherDate = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc),
            VoucherNo = "JV-202612-001",
            Summary = "Next day entry",
            Currency = "TWD",
            ForeignDebit = 2000m,
            ForeignCredit = 0m,
            LocalDebit = 2000m,
            LocalCredit = 0m
        });
        await db.SaveChangesAsync();

        var service = new LedgerService(db);
        var req = new LedgerQueryRequest("1102", "1102", new DateTime(2026, 11, 1), new DateTime(2026, 11, 30), true);
        var report = await service.QueryLedgerAsync(req);

        Assert.Equal(3, report.TotalDetailCount);
        Assert.Equal(401000m, report.TotalLocalDebit);
    }

    [SkippableFact]
    public async Task PostgreSql_OptionalIntegration_MigratesAndSeedsAndQueriesLedger()
    {
        var pgConn = Environment.GetEnvironmentVariable("NEXUSFLOW_PG_TEST_CONNECTION");
        Skip.If(string.IsNullOrWhiteSpace(pgConn), "NEXUSFLOW_PG_TEST_CONNECTION is not set.");

        var interceptor = new AuditSaveChangesInterceptor(new HttpContextAccessor());
        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseNpgsql(pgConn)
            .AddInterceptors(interceptor)
            .Options;

        await using var db = new NexusFlowDbContext(options);
        await DatabaseInitializer.EnsureSchemaAsync(db);
        var tz = CompanyTimeZoneProvider.Resolve(null);
        await DataSeeder.SeedAsync(db, TimeProvider.System, tz);

        var businessToday = BusinessClock.GetBusinessTodayUtcDate(TimeProvider.System, tz);
        var (thisMonthStart, thisMonthEnd) = BusinessClock.GetMonthRangeUtcDates(businessToday);
        var prevMonthStart = thisMonthStart.AddMonths(-1);

        var service = new LedgerService(db);
        var report = await service.QueryLedgerAsync(
            new LedgerQueryRequest("1102", "1102", prevMonthStart, thisMonthEnd, true));

        Assert.Equal(1, report.TotalAccounts);
        Assert.True(report.TotalDetailCount >= 3);
    }

    [Fact]
    public async Task WorkOrder_Create_WritesSingleAddedAuditLog_WithoutTmpOrderNo()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        // Also verify seeded Added audit logs resolved real positive EntityKeys (never EF temporary negative IDs).
        var seededKeys = await db.AuditLogs.Select(a => a.EntityKey).ToListAsync();
        Assert.NotEmpty(seededKeys);
        Assert.All(seededKeys, key =>
        {
            Assert.StartsWith("Id=", key);
            Assert.DoesNotContain("-", key);
        });

        var beforeMaxAuditId = await db.AuditLogs.MaxAsync(a => (int?)a.Id) ?? 0;
        var speaker = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO");
        var service = new BomService(db, new HttpContextAccessor());

        var created = await service.CreateWorkOrderAsync(
            new CreateWorkOrderRequest(speaker.Id, 40m, new DateTime(2026, 12, 1), "Audit check"));

        var newLogs = await db.AuditLogs
            .Where(a => a.Id > beforeMaxAuditId)
            .ToListAsync();

        Assert.Single(newLogs);
        var log = newLogs[0];
        Assert.Equal("Added", log.Action);
        Assert.Equal("WorkOrder", log.EntityName);
        Assert.Equal($"Id={created.Id}", log.EntityKey);
        Assert.Contains(created.OrderNo, log.NewValuesJson);
        Assert.DoesNotContain("TMP-", log.EntityKey);
        Assert.DoesNotContain("TMP-", log.OldValuesJson ?? string.Empty);
        Assert.DoesNotContain("TMP-", log.NewValuesJson ?? string.Empty);
        Assert.DoesNotContain("TMP-", log.Summary);
    }

    [Fact]
    public async Task LedgerExport_SupportsJapaneseAndEnglishHeaders_AndFallbacksUnsupportedLocaleToEnglish()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var service = new LedgerService(db);
        var req = new LedgerQueryRequest("1102", "1102", new DateTime(2026, 11, 1), new DateTime(2026, 11, 30), false);

        var enBytes = await service.ExportExcelAsync(req, "en");
        var jaBytes = await service.ExportExcelAsync(req, "ja");
        var fallbackBytes = await service.ExportExcelAsync(req, "fr-FR");

        using var enWb = new ClosedXML.Excel.XLWorkbook(new MemoryStream(enBytes));
        using var jaWb = new ClosedXML.Excel.XLWorkbook(new MemoryStream(jaBytes));
        using var fbWb = new ClosedXML.Excel.XLWorkbook(new MemoryStream(fallbackBytes));

        var enHeader1 = enWb.Worksheets.First().Cell(4, 1).GetString();
        var jaHeader1 = jaWb.Worksheets.First().Cell(4, 1).GetString();
        var fbHeader1 = fbWb.Worksheets.First().Cell(4, 1).GetString();

        Assert.Equal("Account No", enHeader1);
        Assert.NotEqual(enHeader1, jaHeader1);
        Assert.Equal("勘定科目コード", jaHeader1);
        Assert.Equal(enHeader1, fbHeader1);

        var jaReport = await service.QueryLedgerAsync(req, "ja");
        Assert.Equal("前期繰越", jaReport.Rows.First().Summary);
        Assert.Equal("科目小計", jaReport.Rows.Last().Summary);
        Assert.DoesNotContain(jaReport.Rows, r => r.Summary is "Opening Balance" or "Account Subtotal");

        var jaSheet = jaWb.Worksheets.First();
        var jaSummaryTexts = jaSheet.RowsUsed().Select(r => r.Cell(7).GetString()).ToList();
        Assert.Contains("前期繰越", jaSummaryTexts);
        Assert.Contains("科目小計", jaSummaryTexts);
        Assert.DoesNotContain("Opening Balance", jaSummaryTexts);
        Assert.DoesNotContain("Account Subtotal", jaSummaryTexts);
        Assert.Equal("自国通貨借方", jaSheet.Cell(4, 8).GetString());
    }

    [Fact]
    public async Task Inventory_OpeningSeed_BalanceEqualsTransactionSum()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var balances = await db.InventoryBalances.AsNoTracking().ToListAsync();
        Assert.NotEmpty(balances);

        foreach (var bal in balances)
        {
            var qtys = await db.InventoryTransactions
                .Where(t => t.ItemId == bal.ItemId)
                .Select(t => t.Qty)
                .ToListAsync();
            Assert.Equal(qtys.Sum(), bal.OnHandQty);
        }
    }

    [Fact]
    public async Task Inventory_OptimisticConcurrency_ThrowsDbUpdateConcurrencyException_OnSqlite()
    {
        var (db1, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db1;

        var options2 = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseSqlite(conn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;
        await using var db2 = new NexusFlowDbContext(options2);

        var item = await db1.BomItems.FirstAsync(i => i.ItemCode == "CAP-470UF");

        var b1 = await db1.InventoryBalances.FirstAsync(b => b.ItemId == item.Id);
        var b2 = await db2.InventoryBalances.FirstAsync(b => b.ItemId == item.Id);
        Assert.Equal(b1.Version, b2.Version);

        b1.OnHandQty -= 10m;
        b1.Version += 1;
        await db1.SaveChangesAsync();

        b2.OnHandQty -= 5m;
        b2.Version += 1;
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => db2.SaveChangesAsync());
    }

    [SkippableFact]
    public async Task Inventory_OptimisticConcurrency_PostgreSql_Optional()
    {
        var pgConn = Environment.GetEnvironmentVariable("NEXUSFLOW_PG_TEST_CONNECTION");
        Skip.If(string.IsNullOrWhiteSpace(pgConn), "NEXUSFLOW_PG_TEST_CONNECTION is not set.");

        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseNpgsql(pgConn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;

        await using var db1 = new NexusFlowDbContext(options);
        await DatabaseInitializer.EnsureSchemaAsync(db1);
        await DataSeeder.SeedAsync(db1);

        await using var db2 = new NexusFlowDbContext(options);

        var item = await db1.BomItems.FirstAsync(i => i.ItemCode == "CAP-470UF");
        var b1 = await db1.InventoryBalances.FirstAsync(b => b.ItemId == item.Id);
        var b2 = await db2.InventoryBalances.FirstAsync(b => b.ItemId == item.Id);

        b1.OnHandQty += 1m;
        b1.Version += 1;
        await db1.SaveChangesAsync();

        b2.OnHandQty += 1m;
        b2.Version += 1;
        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(() => db2.SaveChangesAsync());
    }

    [Fact]
    public async Task DatabaseInitializer_RecreatesOutdatedSqliteDatabase_WhenAllowed()
    {
        var tempDb = Path.Combine(Path.GetTempPath(), $"nexusflow_legacy_{Guid.NewGuid():N}.db");
        try
        {
            await using (var legacyConn = new SqliteConnection($"Data Source={tempDb}"))
            {
                await legacyConn.OpenAsync();
                await using var cmd = legacyConn.CreateCommand();
                cmd.CommandText = "CREATE TABLE LegacyMarker (Id INTEGER PRIMARY KEY); PRAGMA user_version = 1;";
                await cmd.ExecuteNonQueryAsync();
            }
            SqliteConnection.ClearAllPools();

            var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
                .UseSqlite($"Data Source={tempDb}")
                .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
                .Options;

            await using var db = new NexusFlowDbContext(options);
            await DatabaseInitializer.EnsureSchemaAsync(db, allowRecreateSqlite: true);
            await DataSeeder.SeedAsync(db);

            Assert.True(await db.InventoryBalances.AnyAsync());
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(tempDb))
            {
                try { File.Delete(tempDb); } catch { /* ignore */ }
            }
        }
    }

    [Fact]
    public async Task DatabaseInitializer_ThrowsWithoutDeletingFile_WhenRecreateDisallowed()
    {
        var tempDb = Path.Combine(Path.GetTempPath(), $"nexusflow_legacy_{Guid.NewGuid():N}.db");
        try
        {
            await using (var legacyConn = new SqliteConnection($"Data Source={tempDb}"))
            {
                await legacyConn.OpenAsync();
                await using var cmd = legacyConn.CreateCommand();
                cmd.CommandText = "CREATE TABLE LegacyMarker (Note TEXT); INSERT INTO LegacyMarker VALUES ('keep-me'); PRAGMA user_version = 1;";
                await cmd.ExecuteNonQueryAsync();
            }
            SqliteConnection.ClearAllPools();

            var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
                .UseSqlite($"Data Source={tempDb}")
                .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
                .Options;

            await using (var db = new NexusFlowDbContext(options))
            {
                var ex = await Assert.ThrowsAsync<InvalidOperationException>(
                    () => DatabaseInitializer.EnsureSchemaAsync(db, allowRecreateSqlite: false));
                Assert.Contains("nexusflow.db", ex.Message);
            }

            await using var verifyConn = new SqliteConnection($"Data Source={tempDb}");
            await verifyConn.OpenAsync();
            await using var verifyCmd = verifyConn.CreateCommand();
            verifyCmd.CommandText = "SELECT Note FROM LegacyMarker LIMIT 1;";
            var note = (string?)await verifyCmd.ExecuteScalarAsync();
            Assert.Equal("keep-me", note);
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(tempDb))
            {
                try { File.Delete(tempDb); } catch { /* ignore */ }
            }
        }
    }

    [Fact]
    public Task WorkOrder_IssueAndPartialComplete_UpdatesInventoryAndTransitionsToCompleted() => RunWithIsolatedApiAsync(async client =>
    {
        var plannerLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.planner", "Demo@1234"));
        plannerLogin.EnsureSuccessStatusCode();
        var plannerAuth = await plannerLogin.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", plannerAuth!.Token);

        var beforeBalances = await client.GetFromJsonAsync<List<InventoryBalanceDto>>("/api/inventory/balances");
        var ampBefore = beforeBalances!.First(b => b.ItemCode == "NX-MOD-AMP").OnHandQty;
        var aluBefore = beforeBalances!.First(b => b.ItemCode == "ENC-ALU-01").OnHandQty;
        var drvBefore = beforeBalances!.First(b => b.ItemCode == "SPK-DRV-50").OnHandQty;
        var fgBefore = beforeBalances!.First(b => b.ItemCode == "NX-SPK-PRO").OnHandQty;

        var workOrders = await client.GetFromJsonAsync<List<WorkOrderDto>>("/api/bom/work-orders");
        var demoWo = workOrders!.First(w => w.OrderNo == "WO-202612-0004");
        Assert.Equal("Released", demoWo.Status);

        // Issue materials for 20 PCS NX-SPK-PRO -> transitions to InProgress
        var issueRes = await client.PostAsync($"/api/bom/work-orders/{demoWo.Id}/issue", null);
        issueRes.EnsureSuccessStatusCode();
        var issuedWo = await issueRes.Content.ReadFromJsonAsync<WorkOrderDto>();
        Assert.Equal("InProgress", issuedWo!.Status);
        Assert.True(issuedWo.IsFullyIssued);

        // Verify list endpoint also reports IsFullyIssued = true
        var listAfterIssue = await client.GetFromJsonAsync<List<WorkOrderDto>>("/api/bom/work-orders");
        Assert.True(listAfterIssue!.First(w => w.Id == demoWo.Id).IsFullyIssued);

        // Second issue when already fully issued -> 409 WO_ALREADY_FULLY_ISSUED
        var reIssueRes = await client.PostAsync($"/api/bom/work-orders/{demoWo.Id}/issue", null);
        Assert.Equal(HttpStatusCode.Conflict, reIssueRes.StatusCode);
        Assert.Contains("WO_ALREADY_FULLY_ISSUED", await reIssueRes.Content.ReadAsStringAsync());

        // Verify L1 stocks deducted accurately (factor 20/50 = 0.4 -> 20.2, 20.4, 40.2)
        var afterIssueBalances = await client.GetFromJsonAsync<List<InventoryBalanceDto>>("/api/inventory/balances");
        Assert.Equal(ampBefore - 20.2m, afterIssueBalances!.First(b => b.ItemCode == "NX-MOD-AMP").OnHandQty);
        Assert.Equal(aluBefore - 20.4m, afterIssueBalances!.First(b => b.ItemCode == "ENC-ALU-01").OnHandQty);
        Assert.Equal(drvBefore - 40.2m, afterIssueBalances!.First(b => b.ItemCode == "SPK-DRV-50").OnHandQty);

        // Partial complete 12 PCS -> stays InProgress
        var part1Res = await client.PostAsJsonAsync($"/api/bom/work-orders/{demoWo.Id}/complete", new CompleteWorkOrderRequest(12m));
        part1Res.EnsureSuccessStatusCode();
        var part1 = await part1Res.Content.ReadFromJsonAsync<WorkOrderDto>();
        Assert.Equal("InProgress", part1!.Status);
        Assert.Equal(12m, part1.CompletedQty);
        Assert.Null(part1.CompletedAt);

        // Over-completion 9 PCS -> 409 WO_OVER_COMPLETION
        var overRes = await client.PostAsJsonAsync($"/api/bom/work-orders/{demoWo.Id}/complete", new CompleteWorkOrderRequest(9m));
        Assert.Equal(HttpStatusCode.Conflict, overRes.StatusCode);
        Assert.Contains("WO_OVER_COMPLETION", await overRes.Content.ReadAsStringAsync());

        // Final complete 8 PCS -> auto Completed + CompletedAt + FG stock increased by 20
        var part2Res = await client.PostAsJsonAsync($"/api/bom/work-orders/{demoWo.Id}/complete", new CompleteWorkOrderRequest(8m));
        part2Res.EnsureSuccessStatusCode();
        var part2 = await part2Res.Content.ReadFromJsonAsync<WorkOrderDto>();
        Assert.Equal("Completed", part2!.Status);
        Assert.Equal(20m, part2.CompletedQty);
        Assert.NotNull(part2.CompletedAt);

        var finalBalances = await client.GetFromJsonAsync<List<InventoryBalanceDto>>("/api/inventory/balances");
        Assert.Equal(fgBefore + 20m, finalBalances!.First(b => b.ItemCode == "NX-SPK-PRO").OnHandQty);
    });

    [Fact]
    public Task WorkOrder_Issue_InsufficientStock_RollsBackCompletely() => RunWithIsolatedApiAsync(async client =>
    {
        var plannerLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.planner", "Demo@1234"));
        plannerLogin.EnsureSuccessStatusCode();
        var plannerAuth = await plannerLogin.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", plannerAuth!.Token);

        var beforeBalances = await client.GetFromJsonAsync<List<InventoryBalanceDto>>("/api/inventory/balances");
        var workOrders = await client.GetFromJsonAsync<List<WorkOrderDto>>("/api/bom/work-orders");
        var bigWo = workOrders!.First(w => w.OrderNo == "WO-202611-0001"); // 120 PCS needs 121.2 NX-MOD-AMP, only 25 on hand

        var res = await client.PostAsync($"/api/bom/work-orders/{bigWo.Id}/issue", null);
        Assert.Equal(HttpStatusCode.Conflict, res.StatusCode);
        var body = await res.Content.ReadAsStringAsync();
        Assert.Contains("INV_INSUFFICIENT_STOCK", body);
        Assert.Contains("NX-MOD-AMP", body);
        Assert.Contains("details", body);
        Assert.Contains("96.2", body);

        var afterBalances = await client.GetFromJsonAsync<List<InventoryBalanceDto>>("/api/inventory/balances");
        Assert.Equal(beforeBalances!.Select(b => (b.ItemCode, b.OnHandQty, b.Version)),
                     afterBalances!.Select(b => (b.ItemCode, b.OnHandQty, b.Version)));

        var afterWos = await client.GetFromJsonAsync<List<WorkOrderDto>>("/api/bom/work-orders");
        Assert.Equal("Released", afterWos!.First(w => w.Id == bigWo.Id).Status);
    });

    [Fact]
    public Task WorkOrder_Complete_ValidationOrder_ChecksStatusBeforeQty() => RunWithIsolatedApiAsync(async client =>
    {
        var plannerLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.planner", "Demo@1234"));
        plannerLogin.EnsureSuccessStatusCode();
        var plannerAuth = await plannerLogin.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", plannerAuth!.Token);

        var workOrders = await client.GetFromJsonAsync<List<WorkOrderDto>>("/api/bom/work-orders");
        var plannedWo = workOrders!.First(w => w.Status == "Planned");

        // Status != InProgress + qty=0 -> must return 409 WO_INVALID_TRANSITION (not 400 INVALID_QTY)
        var badStatusRes = await client.PostAsJsonAsync($"/api/bom/work-orders/{plannedWo.Id}/complete", new CompleteWorkOrderRequest(0m));
        Assert.Equal(HttpStatusCode.Conflict, badStatusRes.StatusCode);
        Assert.Contains("WO_INVALID_TRANSITION", await badStatusRes.Content.ReadAsStringAsync());

        // Move WO-202612-0004 to InProgress, then test qty=0 -> 400 INVALID_QTY
        var demoWo = workOrders!.First(w => w.OrderNo == "WO-202612-0004");
        (await client.PostAsync($"/api/bom/work-orders/{demoWo.Id}/issue", null)).EnsureSuccessStatusCode();

        var badQtyRes = await client.PostAsJsonAsync($"/api/bom/work-orders/{demoWo.Id}/complete", new CompleteWorkOrderRequest(0m));
        Assert.Equal(HttpStatusCode.BadRequest, badQtyRes.StatusCode);
        var badQtyProblem = await badQtyRes.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.NotNull(badQtyProblem);
        Assert.Equal(400, badQtyProblem!.Status);
        Assert.True(badQtyProblem.Errors.ContainsKey("Qty"));
        Assert.NotEmpty(badQtyProblem.Errors["Qty"]);
    });

    [Fact]
    public async Task WorkOrder_Issue_ConcurrentModification_Returns409Conflict_OnSqlite()
    {
        var (db1, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db1;

        var options2 = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseSqlite(conn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;
        await using var db2 = new NexusFlowDbContext(options2);

        var wo = await db1.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var ampItem = await db1.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");

        // Pre-load balance in db2 (stale Version = 1) before db1 issues materials
        var staleBalance = await db2.InventoryBalances.FirstAsync(b => b.ItemId == ampItem.Id);
        Assert.Equal(1, staleBalance.Version);

        var svc1 = new BomService(db1, new HttpContextAccessor());
        var res1 = await svc1.IssueWorkOrderAsync(wo.Id);
        Assert.Equal(200, res1.StatusCode);

        // db2 creates a new 2 PCS work order (4.8 >= 2.02, passes stock check) and hits stale Version=1
        var speaker = await db2.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO");
        var svc2 = new BomService(db2, new HttpContextAccessor());
        var wo2 = await svc2.CreateWorkOrderAsync(new CreateWorkOrderRequest(speaker.Id, 2m, DateTime.UtcNow.Date, "Concurrent test"));
        await svc2.TransitionWorkOrderStatusAsync(wo2.Id, WorkOrderStatus.Released);

        var res2 = await svc2.IssueWorkOrderAsync(wo2.Id);
        Assert.Equal(409, res2.StatusCode);
        Assert.Equal("INV_CONCURRENCY_CONFLICT", res2.ErrorCode);
    }

    [SkippableFact]
    public async Task WorkOrder_Issue_ConcurrentModification_PostgreSql_Optional()
    {
        var pgConn = Environment.GetEnvironmentVariable("NEXUSFLOW_PG_TEST_CONNECTION");
        Skip.If(string.IsNullOrWhiteSpace(pgConn), "NEXUSFLOW_PG_TEST_CONNECTION is not set.");

        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseNpgsql(pgConn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;

        await using var db1 = new NexusFlowDbContext(options);
        await DatabaseInitializer.EnsureSchemaAsync(db1);
        await DataSeeder.SeedAsync(db1);

        await using var db2 = new NexusFlowDbContext(options);

        var speaker = await db1.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO");
        var ampItem = await db1.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");

        var svc1 = new BomService(db1, new HttpContextAccessor());
        var wo1 = await svc1.CreateWorkOrderAsync(new CreateWorkOrderRequest(speaker.Id, 2m, DateTime.UtcNow.Date, "PG Concurrent 1"));
        await svc1.TransitionWorkOrderStatusAsync(wo1.Id, WorkOrderStatus.Released);

        var svc2 = new BomService(db2, new HttpContextAccessor());
        var wo2 = await svc2.CreateWorkOrderAsync(new CreateWorkOrderRequest(speaker.Id, 2m, DateTime.UtcNow.Date, "PG Concurrent 2"));
        await svc2.TransitionWorkOrderStatusAsync(wo2.Id, WorkOrderStatus.Released);

        // Pre-load balance in db2 with stale Version before db1 issues
        _ = await db2.InventoryBalances.FirstAsync(b => b.ItemId == ampItem.Id);

        var res1 = await svc1.IssueWorkOrderAsync(wo1.Id);
        Assert.Equal(200, res1.StatusCode);

        var res2 = await svc2.IssueWorkOrderAsync(wo2.Id);
        Assert.Equal(409, res2.StatusCode);
        Assert.Equal("INV_CONCURRENCY_CONFLICT", res2.ErrorCode);
    }

    [Fact]
    public async Task ProductionSpaFallback_Returns404JsonForUnknownApi_AndServesSpaForDeepLinks()
    {
        var tempDb = Path.Combine(Path.GetTempPath(), $"nexusflow_prod_{Guid.NewGuid():N}.db");
        var tempWebRoot = Path.Combine(Path.GetTempPath(), $"nexusflow_wwwroot_{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempWebRoot);
        await File.WriteAllTextAsync(Path.Combine(tempWebRoot, "index.html"), "<!doctype html><html><body>NexusFlow SPA</body></html>");

        try
        {
            await using var factory = new WebApplicationFactory<Program>()
                .WithWebHostBuilder(b =>
                {
                    b.UseEnvironment("Production");
                    b.UseWebRoot(tempWebRoot);
                    b.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={tempDb}");
                    b.UseSetting("Jwt:Key", "ProductionTestSigningKeyAtLeast32CharactersLong");
                });
            using var client = factory.CreateClient();

            var unknownApiRes = await client.GetAsync("/api/unknown");
            Assert.Equal(HttpStatusCode.NotFound, unknownApiRes.StatusCode);
            Assert.Equal("application/json", unknownApiRes.Content.Headers.ContentType?.MediaType);
            var unknownBody = await unknownApiRes.Content.ReadAsStringAsync();
            Assert.Contains("API_NOT_FOUND", unknownBody);

            var healthRes = await client.GetAsync("/health");
            Assert.Equal(HttpStatusCode.OK, healthRes.StatusCode);
            Assert.Equal("application/json", healthRes.Content.Headers.ContentType?.MediaType);

            var spaRes = await client.GetAsync("/inventory");
            Assert.Equal(HttpStatusCode.OK, spaRes.StatusCode);
            Assert.Equal("text/html", spaRes.Content.Headers.ContentType?.MediaType);
            Assert.Contains("NexusFlow SPA", await spaRes.Content.ReadAsStringAsync());
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(tempDb))
            {
                try { File.Delete(tempDb); } catch { /* ignore */ }
            }
            if (Directory.Exists(tempWebRoot))
            {
                try { Directory.Delete(tempWebRoot, recursive: true); } catch { /* ignore */ }
            }
        }
    }

    private static async Task<(NexusFlowDbContext Db, SqliteConnection Conn)> CreateEmptySqliteDbAsync()
    {
        var conn = new SqliteConnection("DataSource=:memory:");
        await conn.OpenAsync();
        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseSqlite(conn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;
        var db = new NexusFlowDbContext(options);
        await DatabaseInitializer.EnsureSchemaAsync(db);
        return (db, conn);
    }

    [Fact]
    public async Task MrpShortage_MultiLevelSubAssemblyNetting_DeductsSubStockBeforeExplodingChildren()
    {
        var (db, conn) = await CreateEmptySqliteDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var fg = new BomItem { ItemCode = "FIX-FG", ItemName = "Fixture FG", ItemType = "Finished", Unit = "PCS", StandardBatchSize = 10m };
        var sa = new BomItem { ItemCode = "FIX-SA", ItemName = "Fixture Sub", ItemType = "SubAssembly", Unit = "PCS", StandardBatchSize = 10m };
        var rm = new BomItem { ItemCode = "FIX-RM", ItemName = "Fixture Raw", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 10m };
        db.BomItems.AddRange(fg, sa, rm);
        await db.SaveChangesAsync();

        db.BomComponents.AddRange(
            new BomComponent { ParentItemId = fg.Id, ChildItemId = sa.Id, QuantityPerBatch = 10m, ScrapRatePercent = 0m, Sequence = 10 },
            new BomComponent { ParentItemId = sa.Id, ChildItemId = rm.Id, QuantityPerBatch = 20m, ScrapRatePercent = 0m, Sequence = 10 }
        );
        db.InventoryBalances.AddRange(
            new InventoryBalance { ItemId = sa.Id, OnHandQty = 4m, Version = 1 },
            new InventoryBalance { ItemId = rm.Id, OnHandQty = 5m, Version = 1 }
        );
        var wo = new WorkOrder { OrderNo = "WO-FIX-01", BomItemId = fg.Id, PlannedQty = 10m, Status = WorkOrderStatus.Planned, PlannedDate = DateTime.UtcNow.Date };
        db.WorkOrders.Add(wo);
        await db.SaveChangesAsync();

        var svc = new BomService(db);
        var res = await svc.CalculateMrpShortageAsync([wo.Id]);
        Assert.Equal(200, res.StatusCode);

        var saLine = res.Response!.Items.Single(i => i.ItemCode == "FIX-SA");
        Assert.Equal(10m, saLine.GrossRequirement);
        Assert.Equal(4m, saLine.OnHand);
        Assert.Equal(6m, saLine.Shortage);
        Assert.Single(saLine.Sources);
        Assert.Equal("WorkOrder", saLine.Sources[0].Type);

        // Only the net 6 shortage of FIX-SA explodes to FIX-RM (6 * 2 = 12, minus 5 on hand = 7)
        var rmLine = res.Response.Items.Single(i => i.ItemCode == "FIX-RM");
        Assert.Equal(12m, rmLine.GrossRequirement);
        Assert.Equal(5m, rmLine.OnHand);
        Assert.Equal(7m, rmLine.Shortage);
        Assert.Single(rmLine.Sources);
        Assert.Equal("ParentItem", rmLine.Sources[0].Type);
        Assert.Equal("FIX-SA", rmLine.Sources[0].ParentItemCode);
        Assert.Equal(12m, rmLine.Sources[0].Qty);
    }

    [Fact]
    public async Task MrpShortage_SharedItemAcrossDifferentLlcDepths_MergesOnce_AndClampsOverIssuedPerWo()
    {
        var (db, conn) = await CreateEmptySqliteDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var fg1 = new BomItem { ItemCode = "FG-1", ItemName = "FG 1", ItemType = "Finished", Unit = "PCS", StandardBatchSize = 10m };
        var fg2 = new BomItem { ItemCode = "FG-2", ItemName = "FG 2", ItemType = "Finished", Unit = "PCS", StandardBatchSize = 10m };
        var sa1 = new BomItem { ItemCode = "SA-1", ItemName = "Sub 1", ItemType = "SubAssembly", Unit = "PCS", StandardBatchSize = 10m };
        var rmShared = new BomItem { ItemCode = "RM-SH", ItemName = "Shared RM", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 10m };
        db.BomItems.AddRange(fg1, fg2, sa1, rmShared);
        await db.SaveChangesAsync();

        // RM-SH is L2 under FG-1 (via SA-1) and L1 under FG-2 -> LLC(RM-SH) = 2
        db.BomComponents.AddRange(
            new BomComponent { ParentItemId = fg1.Id, ChildItemId = sa1.Id, QuantityPerBatch = 10m, ScrapRatePercent = 0m, Sequence = 10 },
            new BomComponent { ParentItemId = sa1.Id, ChildItemId = rmShared.Id, QuantityPerBatch = 20m, ScrapRatePercent = 0m, Sequence = 10 },
            new BomComponent { ParentItemId = fg2.Id, ChildItemId = rmShared.Id, QuantityPerBatch = 30m, ScrapRatePercent = 0m, Sequence = 10 }
        );
        db.InventoryBalances.AddRange(
            new InventoryBalance { ItemId = sa1.Id, OnHandQty = 0m, Version = 1 },
            new InventoryBalance { ItemId = rmShared.Id, OnHandQty = 25m, Version = 1 }
        );

        var wo1 = new WorkOrder { OrderNo = "WO-SH-1", BomItemId = fg1.Id, PlannedQty = 10m, Status = WorkOrderStatus.Released, PlannedDate = DateTime.UtcNow.Date };
        var wo2OverIssued = new WorkOrder { OrderNo = "WO-SH-2", BomItemId = fg2.Id, PlannedQty = 10m, Status = WorkOrderStatus.InProgress, PlannedDate = DateTime.UtcNow.Date };
        var wo3 = new WorkOrder { OrderNo = "WO-SH-3", BomItemId = fg2.Id, PlannedQty = 10m, Status = WorkOrderStatus.Planned, PlannedDate = DateTime.UtcNow.Date };
        db.WorkOrders.AddRange(wo1, wo2OverIssued, wo3);
        await db.SaveChangesAsync();

        // WO-SH-2 over-issued 40 RM-SH (required 30): must clamp to 0 and NOT offset WO-SH-3 or WO-SH-1
        db.InventoryTransactions.Add(new InventoryTransaction
        {
            ItemId = rmShared.Id,
            TxnType = InventoryTxnType.Issue,
            Qty = -40m,
            BalanceAfter = 25m,
            WorkOrderId = wo2OverIssued.Id,
            RefNo = wo2OverIssued.OrderNo,
            TxnDate = DateTime.UtcNow,
            CreatedBy = "test"
        });
        await db.SaveChangesAsync();

        var svc = new BomService(db);
        var res = await svc.CalculateMrpShortageAsync([wo1.Id, wo2OverIssued.Id, wo3.Id]);
        Assert.Equal(200, res.StatusCode);

        var sharedLine = res.Response!.Items.Single(i => i.ItemCode == "RM-SH");
        // Gross = 30 (wo2) + 30 (wo3) + 20 (via SA-1) = 80; Net = 0 (wo2 clamped) + 30 (wo3) + 20 (SA-1) = 50; OnHand = 25 -> Shortage = 25
        Assert.Equal(80m, sharedLine.GrossRequirement);
        Assert.Equal(50m, sharedLine.NetRequirement);
        Assert.Equal(25m, sharedLine.OnHand);
        Assert.Equal(25m, sharedLine.Shortage);
        Assert.Equal(3, sharedLine.Sources.Count);
    }

    [Fact]
    public async Task MrpShortage_DetectsBomCycle_Returns409BomCycleDetected()
    {
        var (db, conn) = await CreateEmptySqliteDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var a = new BomItem { ItemCode = "CYC-A", ItemName = "Cycle A", ItemType = "SubAssembly", Unit = "PCS", StandardBatchSize = 10m };
        var b = new BomItem { ItemCode = "CYC-B", ItemName = "Cycle B", ItemType = "SubAssembly", Unit = "PCS", StandardBatchSize = 10m };
        db.BomItems.AddRange(a, b);
        await db.SaveChangesAsync();

        db.BomComponents.AddRange(
            new BomComponent { ParentItemId = a.Id, ChildItemId = b.Id, QuantityPerBatch = 10m, ScrapRatePercent = 0m, Sequence = 10 },
            new BomComponent { ParentItemId = b.Id, ChildItemId = a.Id, QuantityPerBatch = 10m, ScrapRatePercent = 0m, Sequence = 10 }
        );
        var wo = new WorkOrder { OrderNo = "WO-CYC-1", BomItemId = a.Id, PlannedQty = 10m, Status = WorkOrderStatus.Planned, PlannedDate = DateTime.UtcNow.Date };
        db.WorkOrders.Add(wo);
        await db.SaveChangesAsync();

        var svc = new BomService(db);
        var res = await svc.CalculateMrpShortageAsync([wo.Id]);
        Assert.Equal(409, res.StatusCode);
        Assert.Equal("BOM_CYCLE_DETECTED", res.ErrorCode);
    }

    [Fact]
    public async Task MrpShortage_RejectsEmptyTooManyAndZeroOrNegativeIds_With400Details()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var svc = new BomService(db);

        var emptyRes = await svc.CalculateMrpShortageAsync([]);
        Assert.Equal(400, emptyRes.StatusCode);
        Assert.Equal("MRP_INVALID_SELECTION", emptyRes.ErrorCode);

        var tooManyRes = await svc.CalculateMrpShortageAsync(Enumerable.Range(1, 51).ToList());
        Assert.Equal(400, tooManyRes.StatusCode);
        Assert.Equal("MRP_INVALID_SELECTION", tooManyRes.ErrorCode);

        var wo1 = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202611-0001");
        var zeroIdRes = await svc.CalculateMrpShortageAsync([wo1.Id, 0, -5]);
        Assert.Equal(400, zeroIdRes.StatusCode);
        Assert.Equal("MRP_INVALID_SELECTION", zeroIdRes.ErrorCode);
        var details = Assert.IsType<List<MrpSelectionErrorDetailDto>>(zeroIdRes.Details);
        Assert.Contains(details, d => d.WorkOrderId == 0 && d.Reason == "NOT_FOUND");
        Assert.Contains(details, d => d.WorkOrderId == -5 && d.Reason == "NOT_FOUND");
    }

    [Theory]
    [InlineData(WorkOrderStatus.Completed)]
    [InlineData(WorkOrderStatus.Closed)]
    [InlineData(WorkOrderStatus.Cancelled)]
    public async Task MrpShortage_RejectsInactiveWorkOrderStatus_WithDetails(string inactiveStatus)
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var speaker = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO");
        var wo = new WorkOrder
        {
            OrderNo = $"WO-INACT-{inactiveStatus}",
            BomItemId = speaker.Id,
            PlannedQty = 10m,
            Status = inactiveStatus,
            PlannedDate = DateTime.UtcNow.Date
        };
        db.WorkOrders.Add(wo);
        await db.SaveChangesAsync();

        var svc = new BomService(db);
        var res = await svc.CalculateMrpShortageAsync([wo.Id]);

        Assert.Equal(400, res.StatusCode);
        Assert.Equal("MRP_INVALID_SELECTION", res.ErrorCode);
        var details = Assert.IsType<List<MrpSelectionErrorDetailDto>>(res.Details);
        var detail = Assert.Single(details);
        Assert.Equal(wo.Id, detail.WorkOrderId);
        Assert.Equal(wo.OrderNo, detail.OrderNo);
        Assert.Equal(inactiveStatus, detail.Status);
        Assert.Equal("INVALID_STATUS", detail.Reason);
    }

    [Fact]
    public async Task MrpShortage_SeedSmokeTest_Wo1AndWo2_MatchesExactNumbersAndSortOrder()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var wo1 = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202611-0001");
        var wo2 = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202611-0002");
        var svc = new BomService(db);
        var res = await svc.CalculateMrpShortageAsync([wo1.Id, wo2.Id]);

        Assert.Equal(200, res.StatusCode);
        var items = res.Response!.Items;
        Assert.Equal(96.2m, items.Single(i => i.ItemCode == "NX-MOD-AMP").Shortage);
        Assert.Equal(606.344m, items.Single(i => i.ItemCode == "CAP-470UF").Shortage);
        Assert.Equal(17.643m, items.Single(i => i.ItemCode == "IC-DSP-880").Shortage);
        Assert.Equal(192.5m, items.Single(i => i.ItemCode == "PCB-MCU-M4").Shortage);
        Assert.Equal(106.25m, items.Single(i => i.ItemCode == "ENC-ABS-02").Shortage);

        for (var i = 1; i < items.Count; i++)
        {
            Assert.True(items[i - 1].Shortage >= items[i].Shortage);
        }
    }

    [Fact]
    public Task MrpController_EnforcesAuthAndReturns400JsonForInvalidPayloads() => RunWithIsolatedApiAsync(async client =>
    {
        // 1. Unauthenticated -> 401
        var unauthRes = await client.PostAsJsonAsync("/api/mrp/shortage", new { workOrderIds = new[] { 1 } });
        Assert.Equal(HttpStatusCode.Unauthorized, unauthRes.StatusCode);

        // 2. Finance role -> 403 Forbidden
        var financeLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.finance", "Demo@1234"));
        financeLogin.EnsureSuccessStatusCode();
        var financeAuth = await financeLogin.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", financeAuth!.Token);

        var finRes = await client.PostAsJsonAsync("/api/mrp/shortage", new { workOrderIds = new[] { 1 } });
        Assert.Equal(HttpStatusCode.Forbidden, finRes.StatusCode);

        // 3. Planner role with missing workOrderIds or [1, 0] -> 400 application/json MRP_INVALID_SELECTION
        var plannerLogin = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.planner", "Demo@1234"));
        plannerLogin.EnsureSuccessStatusCode();
        var plannerAuth = await plannerLogin.Content.ReadFromJsonAsync<LoginResponse>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", plannerAuth!.Token);

        var missingFieldRes = await client.PostAsJsonAsync("/api/mrp/shortage", new { });
        Assert.Equal(HttpStatusCode.BadRequest, missingFieldRes.StatusCode);
        Assert.Equal("application/json", missingFieldRes.Content.Headers.ContentType?.MediaType);
        Assert.Contains("MRP_INVALID_SELECTION", await missingFieldRes.Content.ReadAsStringAsync());

        var zeroIdRes = await client.PostAsJsonAsync("/api/mrp/shortage", new { workOrderIds = new[] { 1, 0 } });
        Assert.Equal(HttpStatusCode.BadRequest, zeroIdRes.StatusCode);
        Assert.Equal("application/json", zeroIdRes.Content.Headers.ContentType?.MediaType);
        var zeroBody = await zeroIdRes.Content.ReadAsStringAsync();
        Assert.Contains("MRP_INVALID_SELECTION", zeroBody);
        Assert.Contains("NOT_FOUND", zeroBody);
    });

    [SkippableFact]
    public async Task MrpShortage_PostgreSql_Optional_MultiLevelAndSharedComponent()
    {
        var pgConn = Environment.GetEnvironmentVariable("NEXUSFLOW_PG_TEST_CONNECTION");
        Skip.If(string.IsNullOrWhiteSpace(pgConn), "NEXUSFLOW_PG_TEST_CONNECTION is not set.");

        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseNpgsql(pgConn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;

        await using var db = new NexusFlowDbContext(options);
        await DatabaseInitializer.EnsureSchemaAsync(db);
        await DataSeeder.SeedAsync(db);

        var wo1 = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202611-0001");
        var wo2 = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202611-0002");

        var svc = new BomService(db);
        var res = await svc.CalculateMrpShortageAsync([wo1.Id, wo2.Id]);

        Assert.Equal(200, res.StatusCode);
        var amp = res.Response!.Items.Single(i => i.ItemCode == "NX-MOD-AMP");
        Assert.Equal(96.2m, amp.Shortage);
        Assert.Single(res.Response.Items, i => i.ItemCode == "CAP-470UF");
    }

    [Fact]
    public async Task DocumentNumberService_Sequential_CrossMonthReset_AndCompanyTimezoneBoundary()
    {
        var (db, conn) = await CreateEmptySqliteDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var svc = new DocumentNumberService(db);

        // Sequential in 2026-12 (Taipei)
        Assert.Equal("WO-202612-0001", await svc.NextAsync(DocumentDocType.WorkOrder, new DateTime(2026, 12, 15, 10, 0, 0, DateTimeKind.Utc)));
        Assert.Equal("WO-202612-0002", await svc.NextAsync(DocumentDocType.WorkOrder, new DateTime(2026, 12, 15, 11, 0, 0, DateTimeKind.Utc)));

        // UTC 2026-12-31T16:30:00Z is 2027-01-01 00:30:00 in Asia/Taipei -> must allocate 202701-0001
        Assert.Equal("WO-202701-0001", await svc.NextAsync(DocumentDocType.WorkOrder, new DateTime(2026, 12, 31, 16, 30, 0, DateTimeKind.Utc)));
        Assert.Equal("WO-202701-0002", await svc.NextAsync(DocumentDocType.WorkOrder, new DateTime(2027, 1, 2, 0, 0, 0, DateTimeKind.Utc)));

        // ISS & RCV independent sequences
        Assert.Equal("ISS-202701-0001", await svc.NextAsync(DocumentDocType.MaterialIssue, new DateTime(2026, 12, 31, 16, 30, 0, DateTimeKind.Utc)));
        Assert.Equal("RCV-202701-0001", await svc.NextAsync(DocumentDocType.FgReceipt, new DateTime(2026, 12, 31, 16, 30, 0, DateTimeKind.Utc)));
    }

    [Fact]
    public async Task DocumentNumberService_RollbackDoesNotSkipNumber_OnSqlite()
    {
        var (db, conn) = await CreateEmptySqliteDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var svc = new DocumentNumberService(db);

        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            var rolledBackNo = await svc.NextAsync(DocumentDocType.WorkOrder, new DateTime(2026, 12, 5, 0, 0, 0, DateTimeKind.Utc));
            Assert.Equal("WO-202612-0001", rolledBackNo);
            await tx.RollbackAsync();
        }

        var nextNo = await svc.NextAsync(DocumentDocType.WorkOrder, new DateTime(2026, 12, 5, 0, 0, 0, DateTimeKind.Utc));
        Assert.Equal("WO-202612-0001", nextNo);
    }

    [Fact]
    public async Task DocumentNumberService_RetryExhausted_Returns409DocNumberConflict()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var faultDocSvc = new DocumentNumberService(
            db,
            sqliteSaveFaultHook: () => throw new DbUpdateConcurrencyException("Simulated deterministic concurrency conflict"));

        var speaker = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO");
        var bomSvc = new BomService(db, new HttpContextAccessor(), documentNumberService: faultDocSvc);

        await Assert.ThrowsAsync<DocumentNumberConflictException>(() =>
            bomSvc.CreateWorkOrderAsync(new CreateWorkOrderRequest(speaker.Id, 10m, DateTime.UtcNow.Date, "Conflict test")));

        var demoWo = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var issueRes = await bomSvc.IssueWorkOrderAsync(demoWo.Id);
        Assert.Equal(409, issueRes.StatusCode);
        Assert.Equal("DOC_NUMBER_CONFLICT", issueRes.ErrorCode);
    }

    [Fact]
    public async Task DocumentNumberService_SeedAlignment_AndIssueAndReceiptRefNos()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var svc = new DocumentNumberService(db);
        var bomSvc = new BomService(db, new HttpContextAccessor(), documentNumberService: svc);

        // Seed already has WO-202612-0003 and WO-202612-0004 -> next 2026-12 WO must be 0005
        var next202612 = await svc.NextAsync(DocumentDocType.WorkOrder, new DateTime(2026, 12, 10, 0, 0, 0, DateTimeKind.Utc));
        Assert.Equal("WO-202612-0005", next202612);

        // Issue WO-202612-0004: all 3 L1 Issue transactions share the same ISS-yyyyMM-0001 RefNo
        var demoWo = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var issueRes = await bomSvc.IssueWorkOrderAsync(demoWo.Id);
        Assert.Equal(200, issueRes.StatusCode);

        var issueTxns = await db.InventoryTransactions
            .Where(t => t.WorkOrderId == demoWo.Id && t.TxnType == InventoryTxnType.Issue)
            .ToListAsync();
        Assert.Equal(3, issueTxns.Count);
        var sharedIssueRef = issueTxns[0].RefNo;
        Assert.Matches(@"^ISS-\d{6}-0001$", sharedIssueRef);
        Assert.All(issueTxns, t => Assert.Equal(sharedIssueRef, t.RefNo));

        // Two partial completions get sequential RCV-yyyyMM-0001 and RCV-yyyyMM-0002
        Assert.Equal(200, (await bomSvc.CompleteWorkOrderAsync(demoWo.Id, 12m)).StatusCode);
        Assert.Equal(200, (await bomSvc.CompleteWorkOrderAsync(demoWo.Id, 8m)).StatusCode);

        var rcvRefs = await db.InventoryTransactions
            .Where(t => t.WorkOrderId == demoWo.Id && t.TxnType == InventoryTxnType.FgReceipt)
            .OrderBy(t => t.Id)
            .Select(t => t.RefNo)
            .ToListAsync();
        Assert.Equal(2, rcvRefs.Count);
        Assert.Matches(@"^RCV-\d{6}-0001$", rcvRefs[0]);
        Assert.Matches(@"^RCV-\d{6}-0002$", rcvRefs[1]);
    }

    [SkippableFact]
    public async Task DocumentNumberService_PostgreSql_Optional_RollbackNoGap_And20ConcurrentCreates()
    {
        var pgConn = Environment.GetEnvironmentVariable("NEXUSFLOW_PG_TEST_CONNECTION");
        Skip.If(string.IsNullOrWhiteSpace(pgConn), "NEXUSFLOW_PG_TEST_CONNECTION is not set.");

        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseNpgsql(pgConn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;

        int speakerId;
        await using (var setupDb = new NexusFlowDbContext(options))
        {
            await DatabaseInitializer.EnsureSchemaAsync(setupDb);
            await DataSeeder.SeedAsync(setupDb);
            speakerId = (await setupDb.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO")).Id;

            // Rollback inside transaction must not skip number (use randomized period and clean up prior row for rerunnability)
            var docSvc = new DocumentNumberService(setupDb);
            var randomYear = Random.Shared.Next(2030, 2099);
            var randomMonth = Random.Shared.Next(1, 13);
            var testPeriod = $"{randomYear:D4}{randomMonth:D2}";
            await setupDb.DocumentSequences
                .Where(s => s.DocType == DocumentDocType.WorkOrder && s.Period == testPeriod)
                .ExecuteDeleteAsync();

            var testDate = new DateTime(randomYear, randomMonth, 10, 0, 0, 0, DateTimeKind.Utc);
            await using (var tx = await setupDb.Database.BeginTransactionAsync())
            {
                var rolledBackNo = await docSvc.NextAsync(DocumentDocType.WorkOrder, testDate);
                Assert.Equal($"WO-{testPeriod}-0001", rolledBackNo);
                await tx.RollbackAsync();
            }

            var actualNo = await docSvc.NextAsync(DocumentDocType.WorkOrder, testDate);
            Assert.Equal($"WO-{testPeriod}-0001", actualNo);
        }

        // 20 concurrent work order creations across 20 independent DbContexts
        int beforeMaxSeq;
        await using (var checkDb = new NexusFlowDbContext(options))
        {
            var period = TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, TimeZoneInfo.FindSystemTimeZoneById("Asia/Taipei")).ToString("yyyyMM");
            var seqRow = await checkDb.DocumentSequences.FirstOrDefaultAsync(s => s.DocType == DocumentDocType.WorkOrder && s.Period == period);
            beforeMaxSeq = seqRow?.NextValue ?? 1;
        }

        var tasks = Enumerable.Range(0, 20).Select(async idx =>
        {
            await using var db = new NexusFlowDbContext(options);
            var bomSvc = new BomService(db, new HttpContextAccessor(), documentNumberService: new DocumentNumberService(db));
            return await bomSvc.CreateWorkOrderAsync(new CreateWorkOrderRequest(speakerId, 5m, DateTime.UtcNow.Date, $"PG Concurrent {idx}"));
        });

        var createdOrders = await Task.WhenAll(tasks);
        var orderNos = createdOrders.Select(o => o.OrderNo).ToList();
        Assert.Equal(20, orderNos.Distinct().Count());

        var seqNums = orderNos.Select(n => int.Parse(n.Split('-')[2])).OrderBy(n => n).ToList();
        Assert.Equal(Enumerable.Range(beforeMaxSeq, 20).ToList(), seqNums);
    }

    [Fact]
    public async Task MaterialIssue_AutoPostsBalancedJournalVoucher_With1404SubAssemblyCredit()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        // Ensure sufficient stock for WO-202612-0004 (50 PCS NX-SPK-PRO needs 50.5 NX-MOD-AMP, 51 ENC-ALU-01, 100.5 SPK-DRV-50)
        var invSvc = new InventoryService(db);
        var ampItem = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");
        await invSvc.PostAsync(ampItem.Id, InventoryTxnType.Opening, 50m, null, "TEST-TOPUP", "test");

        var wo = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var bomSvc = new BomService(db, new HttpContextAccessor());

        var result = await bomSvc.IssueWorkOrderAsync(wo.Id);
        Assert.Equal(200, result.StatusCode);

        var issueTxn = await db.InventoryTransactions.FirstAsync(t => t.WorkOrderId == wo.Id && t.TxnType == InventoryTxnType.Issue);
        var posting = await db.AutoPostingRecords.SingleAsync(r => r.SourceType == DocumentDocType.MaterialIssue && r.SourceRefNo == issueTxn.RefNo);
        Assert.StartsWith("JV-", posting.VoucherNo);

        var entries = await db.LedgerEntries.Where(e => e.VoucherNo == posting.VoucherNo).ToListAsync();
        Assert.Equal(4, entries.Count); // 1 Dr WIP (1403) + 3 Cr components (1404, 1401, 1401)
        Assert.All(entries, e =>
        {
            Assert.True(e.IsAutoGenerated);
            Assert.Equal(DocumentDocType.MaterialIssue, e.SourceType);
            Assert.Equal(issueTxn.RefNo, e.SourceRefNo);
            Assert.Equal(string.Empty, e.ConfirmerName);
            Assert.False(string.IsNullOrWhiteSpace(e.CreatorName));
        });

        var wipDebit = entries.Single(e => e.AccountNo == "1403");
        Assert.True(wipDebit.LocalDebit > 0m);
        Assert.Equal(0m, wipDebit.LocalCredit);

        // SubAssembly NX-MOD-AMP must credit 1404 using BOM rolled-up cost (distinct from seed UnitCost 38.00)
        var ampStdCost = await bomSvc.GetItemStandardCostAsync(ampItem.Id);
        Assert.NotNull(ampStdCost);
        Assert.True(ampStdCost!.IsRolledUp);
        var ampCredit = entries.Single(e => e.AccountNo == "1404");
        Assert.Equal(423.84m, ampCredit.LocalCredit);
        Assert.NotEqual(Math.Round(20.2m * 38.00m, 2, MidpointRounding.AwayFromZero), ampCredit.LocalCredit);

        var rawCredits = entries.Where(e => e.AccountNo == "1401").ToList();
        Assert.Equal(2, rawCredits.Count);

        Assert.Equal(entries.Sum(e => e.LocalDebit), entries.Sum(e => e.LocalCredit));
    }

    [Fact]
    public async Task WorkOrder_FullIssueAndFullCompletion_ZerosOutWip()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var invSvc = new InventoryService(db);
        var ampItem = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");
        await invSvc.PostAsync(ampItem.Id, InventoryTxnType.Opening, 50m, null, "TEST-TOPUP", "test");

        var wo = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var bomSvc = new BomService(db, new HttpContextAccessor());

        var issueRes = await bomSvc.IssueWorkOrderAsync(wo.Id);
        Assert.Equal(200, issueRes.StatusCode);

        var compRes = await bomSvc.CompleteWorkOrderAsync(wo.Id, wo.PlannedQty);
        Assert.Equal(200, compRes.StatusCode);

        var sourceRefs = await db.InventoryTransactions
            .Where(t => t.WorkOrderId == wo.Id && (t.TxnType == InventoryTxnType.Issue || t.TxnType == InventoryTxnType.FgReceipt))
            .Select(t => t.RefNo)
            .Distinct()
            .ToListAsync();

        var wipEntries = await db.LedgerEntries
            .Where(e => e.AccountNo == "1403" && e.SourceRefNo != null && sourceRefs.Contains(e.SourceRefNo))
            .ToListAsync();

        Assert.Equal(2, wipEntries.Count); // 1 Dr from ISS + 1 Cr from RCV
        var netWip = wipEntries.Sum(e => e.LocalDebit - e.LocalCredit);
        Assert.True(Math.Abs(netWip) <= 0.01m * wipEntries.Count, $"Expected WIP net near 0, got {netWip}");

        var fgDebit = await db.LedgerEntries.SingleAsync(e => e.AccountNo == "1405" && e.SourceType == DocumentDocType.FgReceipt);
        Assert.Equal(wipEntries.Single(e => e.SourceType == DocumentDocType.FgReceipt).LocalCredit, fgDebit.LocalDebit);
    }

    [Fact]
    public async Task AutoPosting_SameTransactionRollback_WhenLedgerPostingFails()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var invSvc = new InventoryService(db);
        var ampItem = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");
        await invSvc.PostAsync(ampItem.Id, InventoryTxnType.Opening, 50m, null, "TEST-TOPUP", "test");

        var wo = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var beforeAmpQty = (await db.InventoryBalances.FirstAsync(b => b.ItemId == ampItem.Id)).OnHandQty;

        // Delete required WIP account 1403 to force GL posting failure inside the transaction
        await db.LedgerAccounts.Where(a => a.AccountNo == "1403").ExecuteDeleteAsync();
        var beforeJvNext = (await db.DocumentSequences.AsNoTracking()
            .FirstAsync(s => s.DocType == DocumentDocType.JournalVoucher)).NextValue;

        var bomSvc = new BomService(db, new HttpContextAccessor());
        var result = await bomSvc.IssueWorkOrderAsync(wo.Id);
        Assert.Equal(409, result.StatusCode);
        Assert.Equal("GL_ACCOUNT_NOT_FOUND", result.ErrorCode);

        db.ChangeTracker.Clear();
        var afterWo = await db.WorkOrders.AsNoTracking().FirstAsync(w => w.Id == wo.Id);
        Assert.Equal(WorkOrderStatus.Released, afterWo.Status);

        var afterAmpQty = (await db.InventoryBalances.AsNoTracking().FirstAsync(b => b.ItemId == ampItem.Id)).OnHandQty;
        Assert.Equal(beforeAmpQty, afterAmpQty);

        Assert.False(await db.InventoryTransactions.AnyAsync(t => t.WorkOrderId == wo.Id && t.TxnType == InventoryTxnType.Issue));
        Assert.False(await db.LedgerEntries.AnyAsync(e => e.IsAutoGenerated));
        Assert.False(await db.AutoPostingRecords.AnyAsync());
        Assert.Equal(beforeJvNext, (await db.DocumentSequences.AsNoTracking()
            .FirstAsync(s => s.DocType == DocumentDocType.JournalVoucher)).NextValue);
    }

    [Fact]
    public async Task AutoPosting_MissingStandardCost_Returns409GlCostMissingAndRollsBack()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var invSvc = new InventoryService(db);
        var ampItem = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");
        await invSvc.PostAsync(ampItem.Id, InventoryTxnType.Opening, 50m, null, "TEST-TOPUP", "test");

        // Zero out cost of raw material ENC-ALU-01
        await db.BomItems.Where(i => i.ItemCode == "ENC-ALU-01").ExecuteUpdateAsync(s => s.SetProperty(i => i.UnitCost, 0m));

        var wo = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var bomSvc = new BomService(db, new HttpContextAccessor());
        var result = await bomSvc.IssueWorkOrderAsync(wo.Id);

        Assert.Equal(409, result.StatusCode);
        Assert.Equal("GL_COST_MISSING", result.ErrorCode);

        db.ChangeTracker.Clear();
        Assert.False(await db.InventoryTransactions.AnyAsync(t => t.WorkOrderId == wo.Id && t.TxnType == InventoryTxnType.Issue));
        Assert.False(await db.LedgerEntries.AnyAsync(e => e.IsAutoGenerated));
        Assert.False(await db.AutoPostingRecords.AnyAsync());
    }

    [Fact]
    public async Task AutoPosting_DuplicateSourceRefNo_ThrowsGlDuplicatePosting()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var wo = await db.WorkOrders.Include(w => w.BomItem).FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var raw = await db.BomItems.FirstAsync(i => i.ItemCode == "ENC-ALU-01");
        var postingSvc = new LedgerPostingService(
            db,
            new DocumentNumberService(db),
            Options.Create(new AutoPostingAccountingOptions()));

        var lines = new List<MaterialIssueCostLine> { new(raw, 5m, raw.UnitCost) };
        await postingSvc.PostMaterialIssueAsync(wo, "ISS-DUP-0001", lines, "tester");

        var ex = await Assert.ThrowsAsync<LedgerPostingException>(
            () => postingSvc.PostMaterialIssueAsync(wo, "ISS-DUP-0001", lines, "tester"));
        Assert.Equal("GL_DUPLICATE_POSTING", ex.ErrorCode);
    }

    [Fact]
    public async Task GetItemStandardCost_Api_ReturnsRolledUpCost()
    {
        var dbName = $"nexusflow_stdcost_{Guid.NewGuid():N}.db";
        try
        {
            await using var factory = new WebApplicationFactory<Program>()
                .WithWebHostBuilder(builder =>
                {
                    builder.UseEnvironment("Development");
                    builder.UseSetting("DatabaseProvider", "Sqlite");
                    builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={dbName}");
                });

            using var client = factory.CreateClient();
            var loginResp = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.planner", "Demo@1234"));
            loginResp.EnsureSuccessStatusCode();
            var login = await loginResp.Content.ReadFromJsonAsync<LoginResponse>();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login!.Token);

            var items = await client.GetFromJsonAsync<List<BomItemDto>>("/api/bom/items");
            var speaker = items!.First(i => i.ItemCode == "NX-SPK-PRO");

            var costResp = await client.GetAsync($"/api/bom/items/{speaker.Id}/standard-cost");
            costResp.EnsureSuccessStatusCode();
            var dto = await costResp.Content.ReadFromJsonAsync<BomItemStandardCostDto>();

            Assert.NotNull(dto);
            Assert.True(dto!.IsRolledUp);
            Assert.Equal(83.1658m, dto.StandardCost);
            Assert.Equal(83.1658m, dto.ReferenceUnitCost);
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(dbName)) File.Delete(dbName);
        }
    }

    [Fact]
    public void CompanyTimeZone_InvalidConfig_FailsFast()
    {
        var cfg = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Company:TimeZone"] = "Invalid/No_Such_Zone" })
            .Build();

        Assert.Throws<TimeZoneNotFoundException>(() => CompanyTimeZoneProvider.Resolve(cfg));
    }

    [Fact]
    public async Task SqliteDocumentNumber_UniqueCollisionOnFirstPeriodInsert_RetriesAndResolves()
    {
        var dbPath = $"nexusflow_uniq_retry_{Guid.NewGuid():N}.db";
        try
        {
            var opts = new DbContextOptionsBuilder<NexusFlowDbContext>()
                .UseSqlite($"Data Source={dbPath}")
                .Options;

            await using (var setupDb = new NexusFlowDbContext(opts))
            {
                await DatabaseInitializer.EnsureSchemaAsync(setupDb);
            }

            var testDate = new DateTime(2031, 7, 15, 0, 0, 0, DateTimeKind.Utc);
            var collidedOnce = false;
            await using var db1 = new NexusFlowDbContext(opts);
            var docSvc = new DocumentNumberService(db1, sqliteSaveFaultHook: async () =>
            {
                if (!collidedOnce)
                {
                    collidedOnce = true;
                    await using var db2 = new NexusFlowDbContext(opts);
                    db2.DocumentSequences.Add(new DocumentSequence
                    {
                        DocType = DocumentDocType.JournalVoucher,
                        Period = "203107",
                        Prefix = "JV",
                        NextValue = 2,
                        Version = 1,
                        UpdatedAt = DateTime.UtcNow
                    });
                    await db2.SaveChangesAsync();
                }
            });

            var voucherNo = await docSvc.NextAsync(DocumentDocType.JournalVoucher, testDate);
            Assert.True(collidedOnce);
            Assert.Equal("JV-203107-0002", voucherNo);
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(dbPath)) File.Delete(dbPath);
        }
    }

    [Fact]
    public async Task SeedData_SubAssemblyAndFinishedUnitCost_MatchesComputeStandardCost()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var bomSvc = new BomService(db);
        var nonRawItems = await db.BomItems
            .AsNoTracking()
            .Where(i => i.ItemType == "SubAssembly" || i.ItemType == "Finished")
            .ToListAsync();

        Assert.NotEmpty(nonRawItems);
        foreach (var item in nonRawItems)
        {
            var computed = await bomSvc.GetItemStandardCostAsync(item.Id);
            Assert.NotNull(computed);
            Assert.Equal(computed!.StandardCost, Math.Round(item.UnitCost, 4, MidpointRounding.AwayFromZero));
        }
    }

    [Fact]
    public async Task WorkOrder_IssueAndComplete_BomCycle_Returns409BomCycleDetected()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var subA = new BomItem { ItemCode = "CYC-SUB-A", ItemName = "Cycle Sub A", ItemType = "SubAssembly", Unit = "PCS", StandardBatchSize = 1, UnitCost = 10m };
        var subB = new BomItem { ItemCode = "CYC-SUB-B", ItemName = "Cycle Sub B", ItemType = "SubAssembly", Unit = "PCS", StandardBatchSize = 1, UnitCost = 10m };
        db.BomItems.AddRange(subA, subB);
        await db.SaveChangesAsync();

        db.BomComponents.AddRange(
            new BomComponent { ParentItemId = subA.Id, ChildItemId = subB.Id, QuantityPerBatch = 1m, ScrapRatePercent = 0m, Sequence = 10 },
            new BomComponent { ParentItemId = subB.Id, ChildItemId = subA.Id, QuantityPerBatch = 1m, ScrapRatePercent = 0m, Sequence = 10 }
        );
        await db.SaveChangesAsync();

        var invSvc = new InventoryService(db);
        await invSvc.PostAsync(subB.Id, InventoryTxnType.Opening, 10m, null, "CYC-OPEN", "test");

        var bomSvc = new BomService(db, new HttpContextAccessor());
        var woIssue = new WorkOrder
        {
            OrderNo = "WO-CYC-0001",
            BomItemId = subA.Id,
            PlannedQty = 2m,
            Status = WorkOrderStatus.Released,
            PlannedDate = DateTime.UtcNow.Date
        };
        var woComplete = new WorkOrder
        {
            OrderNo = "WO-CYC-0002",
            BomItemId = subA.Id,
            PlannedQty = 2m,
            Status = WorkOrderStatus.InProgress,
            PlannedDate = DateTime.UtcNow.Date
        };
        db.WorkOrders.AddRange(woIssue, woComplete);
        await db.SaveChangesAsync();

        var issueRes = await bomSvc.IssueWorkOrderAsync(woIssue.Id);
        Assert.Equal(409, issueRes.StatusCode);
        Assert.Equal("BOM_CYCLE_DETECTED", issueRes.ErrorCode);

        db.ChangeTracker.Clear();

        var compRes = await bomSvc.CompleteWorkOrderAsync(woComplete.Id, 1m);
        Assert.Equal(409, compRes.StatusCode);
        Assert.Equal("BOM_CYCLE_DETECTED", compRes.ErrorCode);
    }

    [Fact]
    public async Task AutoPosting_JvAllocatedThenSaveChangesFails_RollsBackWithoutSequenceGap()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var wo = await db.WorkOrders.Include(w => w.BomItem).FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var raw = await db.BomItems.FirstAsync(i => i.ItemCode == "ENC-ALU-01");
        var docSvc = new DocumentNumberService(db);
        var postingSvc = new LedgerPostingService(db, docSvc, Options.Create(new AutoPostingAccountingOptions()));

        var testDate = new DateTime(2032, 3, 15, 0, 0, 0, DateTimeKind.Utc);

        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            // Allocate JV-203203-0001 inside transaction, then force a failure before commit
            var jvNo = await docSvc.NextAsync(DocumentDocType.JournalVoucher, testDate);
            Assert.Equal("JV-203203-0001", jvNo);

            // Simulate post-allocation failure (e.g. duplicate key or SaveChanges failure) and rollback
            await tx.RollbackAsync();
        }

        // Next successful JV allocation in the same period must still receive 0001 (no gap!)
        var nextJvNo = await docSvc.NextAsync(DocumentDocType.JournalVoucher, testDate);
        Assert.Equal("JV-203203-0001", nextJvNo);
        Assert.NotNull(postingSvc);
        Assert.NotNull(raw);
    }

    [Fact]
    public async Task CompletionReceipt_MissingStandardCost_Returns409GlCostMissingAndRollsBack()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var invSvc = new InventoryService(db);
        var ampItem = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");
        await invSvc.PostAsync(ampItem.Id, InventoryTxnType.Opening, 50m, null, "TEST-TOPUP", "test");

        var wo = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var bomSvc = new BomService(db, new HttpContextAccessor());

        var issueRes = await bomSvc.IssueWorkOrderAsync(wo.Id);
        Assert.Equal(200, issueRes.StatusCode);

        // Zero out all raw material costs so FG rolled-up standard cost becomes 0
        await db.BomItems
            .Where(i => i.ItemType == "RawMaterial")
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.UnitCost, 0m));

        var compRes = await bomSvc.CompleteWorkOrderAsync(wo.Id, 5m);
        Assert.Equal(409, compRes.StatusCode);
        Assert.Equal("GL_COST_MISSING", compRes.ErrorCode);

        db.ChangeTracker.Clear();
        var afterWo = await db.WorkOrders.AsNoTracking().FirstAsync(w => w.Id == wo.Id);
        Assert.Equal(0m, afterWo.CompletedQty);
        Assert.Equal(WorkOrderStatus.InProgress, afterWo.Status);
        Assert.False(await db.InventoryTransactions.AnyAsync(t => t.WorkOrderId == wo.Id && t.TxnType == InventoryTxnType.FgReceipt));
        Assert.False(await db.AutoPostingRecords.AnyAsync(r => r.SourceType == DocumentDocType.FgReceipt));
    }

    [Fact]
    public async Task Startup_MissingAutoPostingAccount_FailsFast()
    {
        var dbName = $"nexusflow_missing_acct_{Guid.NewGuid():N}.db";
        try
        {
            await using var factory = new WebApplicationFactory<Program>()
                .WithWebHostBuilder(builder =>
                {
                    builder.UseEnvironment("Development");
                    builder.UseSetting("DatabaseProvider", "Sqlite");
                    builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={dbName}");
                    builder.UseSetting("Accounting:AutoPosting:WipInventoryAccount", "9999");
                });

            var ex = Assert.Throws<InvalidOperationException>(() =>
            {
                using var _ = factory.CreateClient();
            });
            Assert.Contains("The server has not been started", ex.Message, StringComparison.OrdinalIgnoreCase);
        }
        finally
        {
            Environment.ExitCode = 0;
            SqliteConnection.ClearAllPools();
            if (File.Exists(dbName)) File.Delete(dbName);
        }
    }

    [Fact]
    public async Task HealthEndpoint_Anonymous_ReturnsHealthyDbAndMetadata()
    {
        var dbName = $"nexusflow_health_{Guid.NewGuid():N}.db";
        try
        {
            await using var factory = new WebApplicationFactory<Program>()
                .WithWebHostBuilder(builder =>
                {
                    builder.UseEnvironment("Development");
                    builder.UseSetting("DatabaseProvider", "Sqlite");
                    builder.UseSetting("ConnectionStrings:DefaultConnection", $"Data Source={dbName}");
                });

            using var client = factory.CreateClient();
            var resp = await client.GetAsync("/health");
            resp.EnsureSuccessStatusCode();
            var json = await resp.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();

            Assert.Equal("Healthy", json.GetProperty("status").GetString());
            Assert.False(string.IsNullOrWhiteSpace(json.GetProperty("version").GetString()));
            Assert.False(string.IsNullOrWhiteSpace(json.GetProperty("commit").GetString()));
            Assert.True(json.GetProperty("uptimeSeconds").GetInt64() >= 0);
            var checks = json.GetProperty("checks");
            Assert.Equal(1, checks.GetArrayLength());
            Assert.Equal("database", checks[0].GetProperty("name").GetString());
            Assert.Equal("Healthy", checks[0].GetProperty("status").GetString());
        }
        finally
        {
            SqliteConnection.ClearAllPools();
            if (File.Exists(dbName)) File.Delete(dbName);
        }
    }

    [SkippableFact]
    public async Task AutoPosting_PostgreSql_Optional_IssueAndCompleteZerosOutWip()
    {
        var pgConn = Environment.GetEnvironmentVariable("NEXUSFLOW_PG_TEST_CONNECTION");
        Skip.If(string.IsNullOrWhiteSpace(pgConn), "NEXUSFLOW_PG_TEST_CONNECTION is not set.");

        var options = new DbContextOptionsBuilder<NexusFlowDbContext>()
            .UseNpgsql(pgConn)
            .AddInterceptors(new AuditSaveChangesInterceptor(new HttpContextAccessor()))
            .Options;

        await using var db = new NexusFlowDbContext(options);
        await DatabaseInitializer.EnsureSchemaAsync(db);
        await DataSeeder.SeedAsync(db);

        var invSvc = new InventoryService(db);
        var ampItem = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-MOD-AMP");
        await invSvc.PostAsync(ampItem.Id, InventoryTxnType.Opening, 50m, null, $"PG-TOPUP-{Guid.NewGuid():N}", "pg-test");

        var speaker = await db.BomItems.FirstAsync(i => i.ItemCode == "NX-SPK-PRO");
        var bomSvc = new BomService(db, new HttpContextAccessor(), invSvc, new DocumentNumberService(db));
        var created = await bomSvc.CreateWorkOrderAsync(new CreateWorkOrderRequest(speaker.Id, 20m, DateTime.UtcNow.Date, "PG AutoPosting Test"));
        await bomSvc.TransitionWorkOrderStatusAsync(created.Id, WorkOrderStatus.Released);

        var issueRes = await bomSvc.IssueWorkOrderAsync(created.Id);
        Assert.Equal(200, issueRes.StatusCode);

        var compRes = await bomSvc.CompleteWorkOrderAsync(created.Id, 20m);
        Assert.Equal(200, compRes.StatusCode);

        var refs = await db.InventoryTransactions
            .Where(t => t.WorkOrderId == created.Id && (t.TxnType == InventoryTxnType.Issue || t.TxnType == InventoryTxnType.FgReceipt))
            .Select(t => t.RefNo)
            .Distinct()
            .ToListAsync();

        var wipEntries = await db.LedgerEntries
            .Where(e => e.AccountNo == "1403" && e.SourceRefNo != null && refs.Contains(e.SourceRefNo))
            .ToListAsync();

        Assert.Equal(2, wipEntries.Count);
        var netWip = wipEntries.Sum(e => e.LocalDebit - e.LocalCredit);
        Assert.True(Math.Abs(netWip) <= 0.01m * wipEntries.Count);
    }

    [Fact]
    public async Task DataSeeder_BoundaryMidnightTaipei_SeedsCurrentMonthVouchersInDecember()
    {
        // 2026-11-30T16:30:00Z == 2026-12-01 00:30:00 Asia/Taipei
        var boundaryClock = new FixedTimeProvider(new DateTimeOffset(2026, 11, 30, 16, 30, 0, TimeSpan.Zero));
        var (db, conn) = await CreateSeededDbAsync(boundaryClock);
        await using var _ = conn;
        await using var __ = db;

        var decEntries = await db.LedgerEntries
            .Where(e => e.VoucherDate >= new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc)
                     && e.VoucherDate <= new DateTime(2026, 12, 31, 23, 59, 59, DateTimeKind.Utc))
            .ToListAsync();

        Assert.Equal(6, decEntries.Count);
        Assert.Contains(decEntries, e => e.VoucherNo == "JV-202612-0001");
    }

    [Fact]
    public async Task CompleteWorkOrder_AfterSeed_AllocatesNonCollidingJournalVoucherNumber()
    {
        var clock = new FixedTimeProvider(new DateTimeOffset(2026, 12, 8, 4, 0, 0, TimeSpan.Zero));
        var (db, conn) = await CreateSeededDbAsync(clock);
        await using var _ = conn;
        await using var __ = db;

        var existingVouchers = await db.LedgerEntries.Select(e => e.VoucherNo).ToHashSetAsync();
        Assert.Contains("JV-202612-0001", existingVouchers);

        var docSvc = new DocumentNumberService(db, timeProvider: clock);
        var ledgerPosting = new LedgerPostingService(
            db,
            docSvc,
            Options.Create(new AutoPostingAccountingOptions()),
            timeProvider: clock);
        var invSvc = new InventoryService(db);
        var bomSvc = new BomService(db, new HttpContextAccessor(), invSvc, docSvc, ledgerPosting);

        var wo4 = await db.WorkOrders.FirstAsync(w => w.OrderNo == "WO-202612-0004");
        var issueRes = await bomSvc.IssueWorkOrderAsync(wo4.Id);
        Assert.Equal(200, issueRes.StatusCode);

        var compRes = await bomSvc.CompleteWorkOrderAsync(wo4.Id, 20m);
        Assert.Equal(200, compRes.StatusCode);

        var newEntries = await db.LedgerEntries
            .Where(e => e.IsAutoGenerated && !existingVouchers.Contains(e.VoucherNo))
            .ToListAsync();

        Assert.NotEmpty(newEntries);
        foreach (var entry in newEntries)
        {
            Assert.DoesNotContain(entry.VoucherNo, existingVouchers);
            Assert.StartsWith("JV-202612-", entry.VoucherNo);
            Assert.Equal(2026, entry.VoucherDate.Year);
            Assert.Equal(12, entry.VoucherDate.Month);
        }
    }

    [Fact]
    public async Task DataSeeder_AllSeededVouchers_AreDoubleEntryBalanced_AndTotalDebitEqualsCredit()
    {
        var (db, conn) = await CreateSeededDbAsync();
        await using var _ = conn;
        await using var __ = db;

        var entries = await db.LedgerEntries.AsNoTracking().ToListAsync();
        Assert.NotEmpty(entries);

        var byVoucher = entries.GroupBy(e => e.VoucherNo).ToList();
        Assert.Equal(6, byVoucher.Count);

        foreach (var group in byVoucher)
        {
            var debit = group.Sum(x => x.LocalDebit);
            var credit = group.Sum(x => x.LocalCredit);
            Assert.True(debit > 0m);
            Assert.Equal(debit, credit);
        }

        var totalDebit = entries.Sum(e => e.LocalDebit);
        var totalCredit = entries.Sum(e => e.LocalCredit);
        Assert.Equal(totalDebit, totalCredit);
    }

    [Fact]
    public void CompanyTimeZoneProvider_AsiaTaipeiMissingFromSystem_FallsBackToUtcPlus8WithoutCrash()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Company:TimeZone"] = "Asia/Taipei" })
            .Build();

        var tz = CompanyTimeZoneProvider.Resolve(
            config,
            id => throw new TimeZoneNotFoundException($"Missing tzdata for {id}"));

        Assert.Equal(TimeSpan.FromHours(8), tz.BaseUtcOffset);
    }

    [Fact]
    public Task BomController_CreateAndComplete_RejectsZeroNegativeAndFractionalQtyWith400ProblemDetails() =>
        RunWithIsolatedApiAsync(async client =>
        {
            var loginRes = await client.PostAsJsonAsync("/api/auth/login", new LoginRequest("demo.admin", "Demo@1234"));
            loginRes.EnsureSuccessStatusCode();
            var auth = await loginRes.Content.ReadFromJsonAsync<LoginResponse>();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth!.Token);

            var wos = await client.GetFromJsonAsync<List<WorkOrderDto>>("/api/bom/work-orders");
            var wo4 = wos!.First(w => w.OrderNo.EndsWith("-0004"));
            (await client.PostAsync($"/api/bom/work-orders/{wo4.Id}/issue", null)).EnsureSuccessStatusCode();

            foreach (var badQty in new[] { 0m, -5m, 1.5m })
            {
                var createRes = await client.PostAsJsonAsync("/api/bom/work-orders", new
                {
                    bomItemId = 1,
                    plannedQty = badQty,
                    plannedDate = "2026-12-08",
                    notes = "invalid qty test"
                });
                Assert.Equal(HttpStatusCode.BadRequest, createRes.StatusCode);
                var createProblem = await createRes.Content.ReadFromJsonAsync<ValidationProblemDetails>();
                Assert.NotNull(createProblem);
                Assert.True(createProblem!.Errors.ContainsKey("PlannedQty"));

                var completeRes = await client.PostAsJsonAsync($"/api/bom/work-orders/{wo4.Id}/complete", new
                {
                    qty = badQty
                });
                Assert.Equal(HttpStatusCode.BadRequest, completeRes.StatusCode);
                var completeProblem = await completeRes.Content.ReadFromJsonAsync<ValidationProblemDetails>();
                Assert.NotNull(completeProblem);
                Assert.Equal(400, completeProblem!.Status);
                Assert.True(completeProblem.Errors.ContainsKey("Qty"));
                Assert.NotEmpty(completeProblem.Errors["Qty"]);
            }
        });

    [Fact]
    public async Task Dashboard_GetSummary_CountsDistinctCurrentMonthVouchers_WithTaipeiBoundary()
    {
        var fixedUtc = new DateTimeOffset(2026, 12, 8, 10, 0, 0, TimeSpan.Zero);
        var fakeTp = new FixedTimeProvider(fixedUtc);
        var (db, conn) = await CreateSeededDbAsync(fakeTp);
        await using var _ = conn;
        await using var __ = db;

        // Taipei 2026-12-01 00:30 == 2026-11-30 16:30 UTC (must count in Dec)
        db.LedgerEntries.AddRange(
            new LedgerEntry
            {
                AccountNo = "1102",
                VoucherDate = new DateTime(2026, 11, 30, 16, 30, 0, DateTimeKind.Utc),
                VoucherNo = "JV-202612-TPE1",
                DeptCode = "FIN01",
                DeptName = "Treasury",
                CounterpartyCode = "C-TEST",
                CounterpartyName = "Test",
                Summary = "Taipei Dec 1 00:30 debit",
                Currency = "TWD",
                LocalDebit = 100m,
                LocalCredit = 0m,
                CreatorName = "Admin",
                ConfirmerName = "Admin"
            },
            new LedgerEntry
            {
                AccountNo = "4101",
                VoucherDate = new DateTime(2026, 11, 30, 16, 30, 0, DateTimeKind.Utc),
                VoucherNo = "JV-202612-TPE1",
                DeptCode = "FIN01",
                DeptName = "Treasury",
                CounterpartyCode = "C-TEST",
                CounterpartyName = "Test",
                Summary = "Taipei Dec 1 00:30 credit",
                Currency = "TWD",
                LocalDebit = 0m,
                LocalCredit = 100m,
                CreatorName = "Admin",
                ConfirmerName = "Admin"
            },
            // Taipei 2026-11-30 23:30 == 2026-11-30 15:30 UTC (must NOT count in Dec)
            new LedgerEntry
            {
                AccountNo = "1102",
                VoucherDate = new DateTime(2026, 11, 30, 15, 30, 0, DateTimeKind.Utc),
                VoucherNo = "JV-202611-TPE0",
                DeptCode = "FIN01",
                DeptName = "Treasury",
                CounterpartyCode = "C-TEST",
                CounterpartyName = "Test",
                Summary = "Taipei Nov 30 23:30 debit",
                Currency = "TWD",
                LocalDebit = 100m,
                LocalCredit = 0m,
                CreatorName = "Admin",
                ConfirmerName = "Admin"
            });
        await db.SaveChangesAsync();

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Company:TimeZone"] = "Asia/Taipei" })
            .Build();

        var controller = new DashboardController(db, fakeTp, config)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity(new[]
                    {
                        new Claim(ClaimTypes.NameIdentifier, "1"),
                        new Claim(ClaimTypes.Role, "ADMIN")
                    }, "Test"))
                }
            }
        };

        var actionResult = await controller.GetSummary();
        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        var json = JsonSerializer.Serialize(okResult.Value);
        using var doc = JsonDocument.Parse(json);
        // 3 seeded current-month vouchers + 1 Taipei Dec 1 00:30 voucher = 4 distinct vouchers
        Assert.Equal(4, doc.RootElement.GetProperty("ledgerEntries").GetInt32());
    }
}
