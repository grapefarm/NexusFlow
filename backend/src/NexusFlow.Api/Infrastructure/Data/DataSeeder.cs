using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.Infrastructure.Auth;
using NexusFlow.Api.Infrastructure.Config;
using NexusFlow.Api.Services;

namespace NexusFlow.Api.Infrastructure.Data;

/// <summary>
/// Seeds realistic, anonymized enterprise &amp; manufacturing mock data on startup
/// so the portfolio runs out-of-the-box without external database backups.
/// </summary>
public static class DataSeeder
{
    public static async Task SeedAsync(
        NexusFlowDbContext db,
        TimeProvider? timeProvider = null,
        TimeZoneInfo? companyTimeZone = null)
    {
        var tp = timeProvider ?? TimeProvider.System;
        var tz = companyTimeZone ?? CompanyTimeZoneProvider.Resolve(null);
        var businessToday = BusinessClock.GetBusinessTodayUtcDate(tp, tz);

        if (!await db.Roles.AnyAsync())
        {
            await SeedCoreDataAsync(db, businessToday, tp);
        }

        await EnsureInventoryMenuAndPermissionsAsync(db);
        await EnsureInventoryAccountsAsync(db);
        await EnsureOpeningInventoryAsync(db, businessToday);
        await EnsurePhase2DemoWorkOrderAsync(db, businessToday);
        await EnsureDocumentSequencesAlignedAsync(db, tp);
    }

    private static async Task EnsureInventoryAccountsAsync(NexusFlowDbContext db)
    {
        var requiredAccounts = new (string AccountNo, string AccountName)[]
        {
            ("1401", "Raw Materials Inventory"),
            ("1403", "Work in Process (WIP)"),
            ("1404", "Semi-finished Goods Inventory"),
            ("1405", "Finished Goods Inventory")
        };

        var existingNos = await db.LedgerAccounts
            .AsNoTracking()
            .Select(a => a.AccountNo)
            .ToListAsync();

        var existingSet = new HashSet<string>(existingNos, StringComparer.OrdinalIgnoreCase);
        var added = false;
        foreach (var (accountNo, accountName) in requiredAccounts)
        {
            if (existingSet.Contains(accountNo))
                continue;

            db.LedgerAccounts.Add(new LedgerAccount
            {
                AccountNo = accountNo,
                AccountName = accountName,
                Category = "Asset",
                NormalSide = 1,
                OpeningBalance = 0m
            });
            added = true;
        }

        if (added)
        {
            await db.SaveChangesAsync();
        }
    }

    private static async Task SeedCoreDataAsync(NexusFlowDbContext db, DateTime businessToday, TimeProvider tp)
    {

        var roles = new List<Role>
        {
            new()
            {
                Code = "ADMIN",
                Name = "System Administrator",
                Description = "Full access to RBAC, Manufacturing BOM, Inventory, Finance Ledger, and Audit Trail",
                AllowedMenuCodesCsv = "DASHBOARD,BOM_EXPLORER,INVENTORY_INQUIRY,LEDGER_REPORT,AUDIT_LOGS,RBAC_ADMIN"
            },
            new()
            {
                Code = "PLANNER",
                Name = "Production Planner",
                Description = "Access to Dashboard, Multi-level BOM Explorer, Batch Calculator & Inventory Inquiry",
                AllowedMenuCodesCsv = "DASHBOARD,BOM_EXPLORER,INVENTORY_INQUIRY"
            },
            new()
            {
                Code = "FINANCE",
                Name = "Financial Analyst",
                Description = "Access to Dashboard, General Ledger Report & Excel Export",
                AllowedMenuCodesCsv = "DASHBOARD,LEDGER_REPORT"
            }
        };
        db.Roles.AddRange(roles);
        await db.SaveChangesAsync();

        var menus = new List<MenuItem>
        {
            new() { Code = "DASHBOARD", Title = "Operations Dashboard", RoutePath = "/", IconName = "Dashboard", SortOrder = 1 },
            new() { Code = "BOM_EXPLORER", Title = "BOM & Batch Planner", RoutePath = "/bom", IconName = "AccountTree", SortOrder = 2 },
            new() { Code = "LEDGER_REPORT", Title = "General Ledger", RoutePath = "/ledger", IconName = "Assessment", SortOrder = 3 },
            new() { Code = "AUDIT_LOGS", Title = "Global Audit Trail", RoutePath = "/audit", IconName = "Policy", SortOrder = 4 },
            new() { Code = "RBAC_ADMIN", Title = "Role & Access Matrix", RoutePath = "/rbac", IconName = "AdminPanelSettings", SortOrder = 5 },
            new() { Code = "INVENTORY_INQUIRY", Title = "Inventory Inquiry", RoutePath = "/inventory", IconName = "Inventory2", SortOrder = 6 }
        };
        db.MenuItems.AddRange(menus);

        var adminRole = roles[0];
        var plannerRole = roles[1];
        var financeRole = roles[2];

        var users = new List<User>
        {
            new()
            {
                Username = "demo.admin",
                DisplayName = "Alex Chen (Admin)",
                Department = "IT & Platform",
                Email = "alex.chen@nexusflow.example",
                PasswordHash = PasswordHasher.Hash("Demo@1234"),
                RoleId = adminRole.Id,
                Shortcuts = new List<UserShortcut>
                {
                    new() { MenuCode = "BOM_EXPLORER", SortOrder = 1 },
                    new() { MenuCode = "LEDGER_REPORT", SortOrder = 2 },
                    new() { MenuCode = "AUDIT_LOGS", SortOrder = 3 }
                }
            },
            new()
            {
                Username = "demo.planner",
                DisplayName = "Maya Lin (Planner)",
                Department = "Production Control",
                Email = "maya.lin@nexusflow.example",
                PasswordHash = PasswordHasher.Hash("Demo@1234"),
                RoleId = plannerRole.Id,
                Shortcuts = new List<UserShortcut>
                {
                    new() { MenuCode = "BOM_EXPLORER", SortOrder = 1 }
                }
            },
            new()
            {
                Username = "demo.finance",
                DisplayName = "Jordan Wu (Finance)",
                Department = "Finance & Accounting",
                Email = "jordan.wu@nexusflow.example",
                PasswordHash = PasswordHasher.Hash("Demo@1234"),
                RoleId = financeRole.Id,
                Shortcuts = new List<UserShortcut>
                {
                    new() { MenuCode = "LEDGER_REPORT", SortOrder = 1 }
                }
            }
        };
        db.Users.AddRange(users);

        // BOM Items (Tech Hardware Manufacturing)
        var speakerPro = new BomItem { ItemCode = "NX-SPK-PRO", ItemName = "Nexus Smart Speaker Pro", Specification = "Wi-Fi 6 / 360° Spatial Audio", ItemType = "Finished", Unit = "PCS", StandardBatchSize = 50, UnitCost = 83.1658m };
        var hubMini = new BomItem { ItemCode = "NX-HUB-MINI", ItemName = "Nexus Edge IoT Hub Mini", Specification = "Zigbee 3.0 + Matter Bridge", ItemType = "Finished", Unit = "PCS", StandardBatchSize = 100, UnitCost = 25.629m };
        var ampModule = new BomItem { ItemCode = "NX-MOD-AMP", ItemName = "Class-D Audio Amp Sub-Assembly", Specification = "60W Dual-Channel Module", ItemType = "SubAssembly", Unit = "PCS", StandardBatchSize = 50, UnitCost = 20.982m };
        var dspChip = new BomItem { ItemCode = "IC-DSP-880", ItemName = "Quad-Core Audio DSP IC", Specification = "QFN-64 / 480MHz", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 100, UnitCost = 11.20m };
        var ampPcb = new BomItem { ItemCode = "PCB-AMP-V2", ItemName = "4-Layer Amplifier PCB", Specification = "FR-4 / ENIG Finish", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 100, UnitCost = 6.80m };
        var cap470 = new BomItem { ItemCode = "CAP-470UF", ItemName = "Low-ESR Polymer Capacitor", Specification = "470uF 25V SMD", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 500, UnitCost = 0.65m };
        var aluCase = new BomItem { ItemCode = "ENC-ALU-01", ItemName = "CNC Anodized Aluminum Shell", Specification = "Space Gray / Bead-blasted", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 50, UnitCost = 24.50m };
        var driver50 = new BomItem { ItemCode = "SPK-DRV-50", ItemName = "50mm Neodymium Driver", Specification = "4 Ohm / 30W RMS", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 50, UnitCost = 18.40m };
        var mcuBoard = new BomItem { ItemCode = "PCB-MCU-M4", ItemName = "ARM Cortex-M4 Mainboard", Specification = "BLE 5.3 + Thread SoC", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 100, UnitCost = 19.80m };
        var absCase = new BomItem { ItemCode = "ENC-ABS-02", ItemName = "Matte ABS Flame-Retardant Case", Specification = "UL94 V-0 White", ItemType = "RawMaterial", Unit = "PCS", StandardBatchSize = 100, UnitCost = 4.20m };

        db.BomItems.AddRange(speakerPro, hubMini, ampModule, dspChip, ampPcb, cap470, aluCase, driver50, mcuBoard, absCase);
        await db.SaveChangesAsync();

        db.BomComponents.AddRange(
            // Level 1: NX-SPK-PRO (50 PCS/batch)
            new BomComponent { ParentItemId = speakerPro.Id, ChildItemId = ampModule.Id, QuantityPerBatch = 50, ScrapRatePercent = 1.0m, Sequence = 10 },
            new BomComponent { ParentItemId = speakerPro.Id, ChildItemId = aluCase.Id, QuantityPerBatch = 50, ScrapRatePercent = 2.0m, Sequence = 20 },
            new BomComponent { ParentItemId = speakerPro.Id, ChildItemId = driver50.Id, QuantityPerBatch = 100, ScrapRatePercent = 0.5m, Sequence = 30 },
            // Level 2: NX-MOD-AMP (50 PCS/batch)
            new BomComponent { ParentItemId = ampModule.Id, ChildItemId = dspChip.Id, QuantityPerBatch = 50, ScrapRatePercent = 1.5m, Sequence = 10 },
            new BomComponent { ParentItemId = ampModule.Id, ChildItemId = ampPcb.Id, QuantityPerBatch = 50, ScrapRatePercent = 2.0m, Sequence = 20 },
            new BomComponent { ParentItemId = ampModule.Id, ChildItemId = cap470.Id, QuantityPerBatch = 200, ScrapRatePercent = 3.0m, Sequence = 30 },
            // Level 1: NX-HUB-MINI (100 PCS/batch)
            new BomComponent { ParentItemId = hubMini.Id, ChildItemId = mcuBoard.Id, QuantityPerBatch = 100, ScrapRatePercent = 1.0m, Sequence = 10 },
            new BomComponent { ParentItemId = hubMini.Id, ChildItemId = absCase.Id, QuantityPerBatch = 100, ScrapRatePercent = 2.5m, Sequence = 20 },
            new BomComponent { ParentItemId = hubMini.Id, ChildItemId = cap470.Id, QuantityPerBatch = 200, ScrapRatePercent = 2.0m, Sequence = 30 }
        );

        var (thisMonthStart, _) = BusinessClock.GetMonthRangeUtcDates(businessToday);
        var prevMonthStart = thisMonthStart.AddMonths(-1);
        var thisPeriod = thisMonthStart.ToString("yyyyMM");
        var prevPeriod = prevMonthStart.ToString("yyyyMM");

        var wo1Date = prevMonthStart.AddDays(24);
        var wo2Date = prevMonthStart.AddDays(27);
        var wo3Date = thisMonthStart;

        db.WorkOrders.AddRange(
            new WorkOrder { OrderNo = $"WO-{prevPeriod}-0001", BomItemId = speakerPro.Id, PlannedQty = 120, CompletedQty = 0m, Status = WorkOrderStatus.Released, PlannedDate = wo1Date, ReleasedAt = wo1Date.AddHours(8), Notes = "Q4 Retail Batch — Split into 2 full batches + 20 PCS tail batch" },
            new WorkOrder { OrderNo = $"WO-{prevPeriod}-0002", BomItemId = hubMini.Id, PlannedQty = 250, CompletedQty = 0m, Status = WorkOrderStatus.Planned, PlannedDate = wo2Date, Notes = "Enterprise IoT Pilot Rollout" },
            new WorkOrder { OrderNo = $"WO-{thisPeriod}-0003", BomItemId = speakerPro.Id, PlannedQty = 50, CompletedQty = 50m, Status = WorkOrderStatus.Completed, PlannedDate = wo3Date, ReleasedAt = wo3Date.AddHours(1), CompletedAt = wo3Date.AddHours(6), Notes = "Standard single-batch build" }
        );

        var accounts = new List<LedgerAccount>
        {
            new() { AccountNo = "1102", AccountName = "Cash & Bank - Operating", Category = "Asset", NormalSide = 1, OpeningBalance = 1250000m },
            new() { AccountNo = "2101", AccountName = "Accounts Payable", Category = "Liability", NormalSide = -1, OpeningBalance = 250000m },
            new() { AccountNo = "4101", AccountName = "Sales Revenue", Category = "Revenue", NormalSide = -1, OpeningBalance = 0m },
            new() { AccountNo = "5101", AccountName = "Direct Material Cost", Category = "Expense", NormalSide = 1, OpeningBalance = 420000m },
            new() { AccountNo = "6201", AccountName = "R&D & Cloud Infrastructure", Category = "Expense", NormalSide = 1, OpeningBalance = 185000m }
        };
        db.LedgerAccounts.AddRange(accounts);
        await db.SaveChangesAsync();

        var docSvc = new DocumentNumberService(db, timeProvider: tp);
        var prevDate1 = prevMonthStart.AddDays(1);
        var prevDate2 = prevMonthStart.AddDays(4);
        var prevDate3 = prevMonthStart.AddDays(9);
        var curDate1 = BusinessClock.ClampToMonth(thisMonthStart, businessToday, 0);
        var curDate2 = BusinessClock.ClampToMonth(thisMonthStart, businessToday, 1);
        var curDate3 = BusinessClock.ClampToMonth(thisMonthStart, businessToday, 2);

        var prevJv1 = await docSvc.NextAsync(DocumentDocType.JournalVoucher, prevDate1);
        var prevJv2 = await docSvc.NextAsync(DocumentDocType.JournalVoucher, prevDate2);
        var prevJv3 = await docSvc.NextAsync(DocumentDocType.JournalVoucher, prevDate3);
        var curJv1 = await docSvc.NextAsync(DocumentDocType.JournalVoucher, curDate1);
        var curJv2 = await docSvc.NextAsync(DocumentDocType.JournalVoucher, curDate2);
        var curJv3 = await docSvc.NextAsync(DocumentDocType.JournalVoucher, curDate3);

        // 6 double-entry balanced vouchers (12 rows): 3 in previous month, 3 in current month.
        db.LedgerEntries.AddRange(
            // Prev 1: Customer wire settlement (DR 1102 Cash / CR 4101 Sales Revenue)
            new LedgerEntry { AccountNo = "1102", VoucherDate = prevDate1, VoucherNo = prevJv1, DeptCode = "FIN01", DeptName = "Treasury", CounterpartyCode = "C-ALPHA", CounterpartyName = "Alpha Retail Group", Summary = "Customer wire settlement for Q4 smart speaker shipment", Currency = "USD", ForeignDebit = 12500m, ForeignCredit = 0m, LocalDebit = 400000m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "4101", VoucherDate = prevDate1, VoucherNo = prevJv1, DeptCode = "FIN01", DeptName = "Treasury", CounterpartyCode = "C-ALPHA", CounterpartyName = "Alpha Retail Group", Summary = "Customer wire settlement for Q4 smart speaker shipment", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 12500m, LocalDebit = 0m, LocalCredit = 400000m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            // Prev 2: Raw material purchase on credit (DR 1401 Raw Materials / CR 2101 Accounts Payable)
            new LedgerEntry { AccountNo = "1401", VoucherDate = prevDate2, VoucherNo = prevJv2, DeptCode = "OPS02", DeptName = "Procurement", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = "Raw material purchase for DSP IC batch #DSP-2026B", Currency = "USD", ForeignDebit = 3200m, ForeignCredit = 0m, LocalDebit = 102400m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "2101", VoucherDate = prevDate2, VoucherNo = prevJv2, DeptCode = "OPS02", DeptName = "Procurement", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = "Raw material purchase for DSP IC batch #DSP-2026B", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 3200m, LocalDebit = 0m, LocalCredit = 102400m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            // Prev 3: Vendor payment (DR 2101 Accounts Payable / CR 1102 Cash)
            new LedgerEntry { AccountNo = "2101", VoucherDate = prevDate3, VoucherNo = prevJv3, DeptCode = "FIN01", DeptName = "Treasury", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = "Wire payment for DSP IC batch #DSP-2026B", Currency = "USD", ForeignDebit = 3200m, ForeignCredit = 0m, LocalDebit = 102400m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "1102", VoucherDate = prevDate3, VoucherNo = prevJv3, DeptCode = "FIN01", DeptName = "Treasury", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = "Wire payment for DSP IC batch #DSP-2026B", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 3200m, LocalDebit = 0m, LocalCredit = 102400m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            // Cur 1: Cloud & Kubernetes billing (DR 6201 R&D / CR 1102 Cash)
            new LedgerEntry { AccountNo = "6201", VoucherDate = curDate1, VoucherNo = curJv1, DeptCode = "ENG01", DeptName = "Platform Eng", CounterpartyCode = "V-CLOUD", CounterpartyName = "CloudScale Inc.", Summary = "Monthly Kubernetes & managed PostgreSQL cluster billing", Currency = "USD", ForeignDebit = 980m, ForeignCredit = 0m, LocalDebit = 31360m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "1102", VoucherDate = curDate1, VoucherNo = curJv1, DeptCode = "ENG01", DeptName = "Platform Eng", CounterpartyCode = "V-CLOUD", CounterpartyName = "CloudScale Inc.", Summary = "Monthly Kubernetes & managed PostgreSQL cluster billing", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 980m, LocalDebit = 0m, LocalCredit = 31360m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            // Cur 2: Direct material consumption (DR 5101 Direct Material Cost / CR 1401 Raw Materials)
            new LedgerEntry { AccountNo = "5101", VoucherDate = curDate2, VoucherNo = curJv2, DeptCode = "MFG01", DeptName = "Assembly Line A", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = $"Material consumption for WO-{prevPeriod}-0001 (120 PCS Nexus Smart Speaker Pro)", Currency = "USD", ForeignDebit = 3850m, ForeignCredit = 0m, LocalDebit = 123200m, LocalCredit = 0m, CreatorName = "Maya Lin", ConfirmerName = "Jordan Wu" },
            new LedgerEntry { AccountNo = "1401", VoucherDate = curDate2, VoucherNo = curJv2, DeptCode = "MFG01", DeptName = "Assembly Line A", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = $"Material consumption for WO-{prevPeriod}-0001 (120 PCS Nexus Smart Speaker Pro)", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 3850m, LocalDebit = 0m, LocalCredit = 123200m, CreatorName = "Maya Lin", ConfirmerName = "Jordan Wu" },
            // Cur 3: Security audit accrual (DR 6201 R&D / CR 2101 Accounts Payable)
            new LedgerEntry { AccountNo = "6201", VoucherDate = curDate3, VoucherNo = curJv3, DeptCode = "ENG02", DeptName = "QA & Security", CounterpartyCode = "V-SEC", CounterpartyName = "SentinelScan Labs", Summary = "Annual penetration test & CI/CD container vulnerability scanner", Currency = "USD", ForeignDebit = 1500m, ForeignCredit = 0m, LocalDebit = 48000m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "2101", VoucherDate = curDate3, VoucherNo = curJv3, DeptCode = "ENG02", DeptName = "QA & Security", CounterpartyCode = "V-SEC", CounterpartyName = "SentinelScan Labs", Summary = "Annual penetration test & CI/CD container vulnerability scanner", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 1500m, LocalDebit = 0m, LocalCredit = 48000m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" }
        );

        await db.SaveChangesAsync();
    }

    private static async Task EnsureInventoryMenuAndPermissionsAsync(NexusFlowDbContext db)
    {
        if (!await db.MenuItems.AnyAsync(m => m.Code == "INVENTORY_INQUIRY"))
        {
            db.MenuItems.Add(new MenuItem
            {
                Code = "INVENTORY_INQUIRY",
                Title = "Inventory Inquiry",
                RoutePath = "/inventory",
                IconName = "Inventory2",
                SortOrder = 6
            });
            await db.SaveChangesAsync();
        }

        var rolesToUpdate = await db.Roles
            .Where(r => r.Code == "ADMIN" || r.Code == "PLANNER")
            .ToListAsync();

        var changed = false;
        foreach (var role in rolesToUpdate)
        {
            var codes = role.AllowedMenuCodesCsv
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                .ToList();
            if (!codes.Contains("INVENTORY_INQUIRY", StringComparer.OrdinalIgnoreCase))
            {
                codes.Add("INVENTORY_INQUIRY");
                role.AllowedMenuCodesCsv = string.Join(",", codes);
                changed = true;
            }
        }

        if (changed)
        {
            await db.SaveChangesAsync();
        }
    }

    private static async Task EnsureOpeningInventoryAsync(NexusFlowDbContext db, DateTime businessToday)
    {
        if (await db.InventoryBalances.AnyAsync())
            return;

        var (thisMonthStart, _) = BusinessClock.GetMonthRangeUtcDates(businessToday);
        var prevPeriod = thisMonthStart.AddMonths(-1).ToString("yyyyMM");

        // Deliberately set some raw materials (e.g. IC-DSP-880, CAP-470UF, PCB-MCU-M4) below typical
        // batch demand so Phase 3 MRP shortage calculations demonstrate real material deficits.
        var openingStockByCode = new Dictionary<string, decimal>(StringComparer.OrdinalIgnoreCase)
        {
            ["NX-SPK-PRO"] = 35m,
            ["NX-HUB-MINI"] = 40m,
            ["NX-MOD-AMP"] = 25m,
            ["IC-DSP-880"] = 80m,
            ["PCB-AMP-V2"] = 200m,
            ["CAP-470UF"] = 300m,
            ["ENC-ALU-01"] = 180m,
            ["SPK-DRV-50"] = 260m,
            ["PCB-MCU-M4"] = 60m,
            ["ENC-ABS-02"] = 150m
        };

        var items = await db.BomItems.AsNoTracking().ToListAsync();
        var inventoryService = new InventoryService(db);

        foreach (var item in items)
        {
            var qty = openingStockByCode.GetValueOrDefault(item.ItemCode, 100m);
            await inventoryService.PostAsync(
                item.Id,
                InventoryTxnType.Opening,
                qty,
                workOrderId: null,
                refNo: $"OPENING-{prevPeriod}",
                createdBy: "seed");
        }
    }

    private static async Task EnsurePhase2DemoWorkOrderAsync(NexusFlowDbContext db, DateTime businessToday)
    {
        if (await db.WorkOrders.AnyAsync(w => w.OrderNo.EndsWith("-0004")))
            return;

        var speaker = await db.BomItems.AsNoTracking().FirstOrDefaultAsync(i => i.ItemCode == "NX-SPK-PRO");
        if (speaker is null)
            return;

        var period = businessToday.ToString("yyyyMM");
        db.WorkOrders.Add(new WorkOrder
        {
            OrderNo = $"WO-{period}-0004",
            BomItemId = speaker.Id,
            PlannedQty = 20m,
            CompletedQty = 0m,
            Status = WorkOrderStatus.Released,
            PlannedDate = businessToday,
            ReleasedAt = businessToday.AddHours(1),
            Notes = "Small batch ready for issue & completion demo"
        });
        await db.SaveChangesAsync();
    }

    private static async Task EnsureDocumentSequencesAlignedAsync(NexusFlowDbContext db, TimeProvider tp)
    {
        var maxByKey = new Dictionary<(string DocType, string Period), int>();

        void RecordDocNo(string docType, string docNo)
        {
            var parts = docNo.Split('-');
            if (parts.Length == 3 && parts[1].Length == 6 && int.TryParse(parts[2], out var num))
            {
                var key = (docType, parts[1]);
                if (!maxByKey.TryGetValue(key, out var prev) || num > prev)
                    maxByKey[key] = num;
            }
        }

        var orderNos = await db.WorkOrders.AsNoTracking().Select(w => w.OrderNo).ToListAsync();
        foreach (var no in orderNos) RecordDocNo(DocumentDocType.WorkOrder, no);

        var refNos = await db.InventoryTransactions
            .AsNoTracking()
            .Where(t => t.TxnType == InventoryTxnType.Issue || t.TxnType == InventoryTxnType.FgReceipt)
            .Select(t => new { t.TxnType, t.RefNo })
            .ToListAsync();
        foreach (var r in refNos)
        {
            var dt = r.TxnType == InventoryTxnType.Issue ? DocumentDocType.MaterialIssue : DocumentDocType.FgReceipt;
            RecordDocNo(dt, r.RefNo);
        }

        var voucherNos = await db.LedgerEntries
            .AsNoTracking()
            .Where(e => e.VoucherNo.StartsWith("JV-"))
            .Select(e => e.VoucherNo)
            .ToListAsync();
        foreach (var v in voucherNos) RecordDocNo(DocumentDocType.JournalVoucher, v);

        if (maxByKey.Count == 0) return;

        var existing = await db.DocumentSequences.ToListAsync();
        var now = tp.GetUtcNow().UtcDateTime;
        var changed = false;

        foreach (var ((docType, period), maxSeq) in maxByKey)
        {
            var requiredNext = maxSeq + 1;
            var seq = existing.FirstOrDefault(s => s.DocType == docType && s.Period == period);
            if (seq is null)
            {
                db.DocumentSequences.Add(new DocumentSequence
                {
                    DocType = docType,
                    Period = period,
                    Prefix = docType,
                    NextValue = requiredNext,
                    Version = 1,
                    UpdatedAt = now
                });
                changed = true;
            }
            else if (seq.NextValue < requiredNext)
            {
                seq.NextValue = requiredNext;
                seq.Version += 1;
                seq.UpdatedAt = now;
                changed = true;
            }
        }

        if (changed)
        {
            await db.SaveChangesAsync();
        }
    }
}
