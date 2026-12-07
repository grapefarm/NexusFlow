using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.Infrastructure.Auth;
using NexusFlow.Api.Services;

namespace NexusFlow.Api.Infrastructure.Data;

/// <summary>
/// Seeds realistic, anonymized enterprise &amp; manufacturing mock data on startup
/// so the portfolio runs out-of-the-box without external database backups.
/// </summary>
public static class DataSeeder
{
    public static async Task SeedAsync(NexusFlowDbContext db)
    {
        if (!await db.Roles.AnyAsync())
        {
            await SeedCoreDataAsync(db);
        }

        await EnsureInventoryMenuAndPermissionsAsync(db);
        await EnsureInventoryAccountsAsync(db);
        await EnsureOpeningInventoryAsync(db);
        await EnsurePhase2DemoWorkOrderAsync(db);
        await EnsureDocumentSequencesAlignedAsync(db);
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

    private static async Task SeedCoreDataAsync(NexusFlowDbContext db)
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

        db.WorkOrders.AddRange(
            new WorkOrder { OrderNo = "WO-202611-0001", BomItemId = speakerPro.Id, PlannedQty = 120, CompletedQty = 0m, Status = WorkOrderStatus.Released, PlannedDate = new DateTime(2026, 11, 25, 0, 0, 0, DateTimeKind.Utc), ReleasedAt = new DateTime(2026, 11, 25, 8, 0, 0, DateTimeKind.Utc), Notes = "Q4 Retail Batch — Split into 2 full batches + 20 PCS tail batch" },
            new WorkOrder { OrderNo = "WO-202611-0002", BomItemId = hubMini.Id, PlannedQty = 250, CompletedQty = 0m, Status = WorkOrderStatus.Planned, PlannedDate = new DateTime(2026, 11, 28, 0, 0, 0, DateTimeKind.Utc), Notes = "Enterprise IoT Pilot Rollout" },
            new WorkOrder { OrderNo = "WO-202612-0003", BomItemId = speakerPro.Id, PlannedQty = 50, CompletedQty = 50m, Status = WorkOrderStatus.Completed, PlannedDate = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc), ReleasedAt = new DateTime(2026, 12, 1, 1, 0, 0, DateTimeKind.Utc), CompletedAt = new DateTime(2026, 12, 1, 6, 30, 0, DateTimeKind.Utc), Notes = "Standard single-batch build" }
        );

        var accounts = new List<LedgerAccount>
        {
            new() { AccountNo = "1102", AccountName = "Cash & Bank - Operating", Category = "Asset", NormalSide = 1, OpeningBalance = 1250000m },
            new() { AccountNo = "5101", AccountName = "Direct Material Cost", Category = "Expense", NormalSide = 1, OpeningBalance = 420000m },
            new() { AccountNo = "6201", AccountName = "R&D & Cloud Infrastructure", Category = "Expense", NormalSide = 1, OpeningBalance = 185000m }
        };
        db.LedgerAccounts.AddRange(accounts);

        db.LedgerEntries.AddRange(
            new LedgerEntry { AccountNo = "1102", VoucherDate = new DateTime(2026, 11, 2, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "JV-20261102-001", DeptCode = "FIN01", DeptName = "Treasury", CounterpartyCode = "C-ALPHA", CounterpartyName = "Alpha Retail Group", Summary = "Customer wire settlement for Q4 smart speaker shipment", Currency = "USD", ForeignDebit = 12500m, ForeignCredit = 0m, LocalDebit = 400000m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "1102", VoucherDate = new DateTime(2026, 11, 5, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "PV-20261105-014", DeptCode = "OPS02", DeptName = "Procurement", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = "Wire payment for DSP IC batch #DSP-2026B", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 3200m, LocalDebit = 0m, LocalCredit = 102400m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "1102", VoucherDate = new DateTime(2026, 11, 14, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "PV-20261114-008", DeptCode = "ENG01", DeptName = "Platform Eng", CounterpartyCode = "V-CLOUD", CounterpartyName = "CloudScale Inc.", Summary = "Monthly Kubernetes & managed PostgreSQL cluster billing", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 980m, LocalDebit = 0m, LocalCredit = 31360m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "5101", VoucherDate = new DateTime(2026, 11, 3, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "MV-20261103-002", DeptCode = "MFG01", DeptName = "Assembly Line A", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = "Material issue for WO-202611-0001 (120 PCS Nexus Smart Speaker Pro)", Currency = "USD", ForeignDebit = 3850m, ForeignCredit = 0m, LocalDebit = 123200m, LocalCredit = 0m, CreatorName = "Maya Lin", ConfirmerName = "Jordan Wu" },
            new LedgerEntry { AccountNo = "5101", VoucherDate = new DateTime(2026, 11, 10, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "MV-20261110-009", DeptCode = "MFG02", DeptName = "SMT Line B", CounterpartyCode = "V-ALUM", CounterpartyName = "PrecisionCNC Co.", Summary = "CNC anodized aluminum shell consumption & scrap adjustment", Currency = "USD", ForeignDebit = 1480m, ForeignCredit = 0m, LocalDebit = 47360m, LocalCredit = 0m, CreatorName = "Maya Lin", ConfirmerName = "Jordan Wu" },
            new LedgerEntry { AccountNo = "5101", VoucherDate = new DateTime(2026, 11, 18, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "MV-20261118-004", DeptCode = "MFG01", DeptName = "Assembly Line A", CounterpartyCode = "V-SILICON", CounterpartyName = "SiliconWave Semi", Summary = "Return unused Low-ESR capacitors to main warehouse", Currency = "USD", ForeignDebit = 0m, ForeignCredit = 210m, LocalDebit = 0m, LocalCredit = 6720m, CreatorName = "Maya Lin", ConfirmerName = "Jordan Wu" },
            new LedgerEntry { AccountNo = "6201", VoucherDate = new DateTime(2026, 11, 6, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "EV-20261106-003", DeptCode = "ENG01", DeptName = "Platform Eng", CounterpartyCode = "V-CLOUD", CounterpartyName = "CloudScale Inc.", Summary = "Staging & Production PostgreSQL HA cluster + automated backups", Currency = "USD", ForeignDebit = 980m, ForeignCredit = 0m, LocalDebit = 31360m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" },
            new LedgerEntry { AccountNo = "6201", VoucherDate = new DateTime(2026, 11, 20, 0, 0, 0, DateTimeKind.Utc), VoucherNo = "EV-20261120-011", DeptCode = "ENG02", DeptName = "QA & Security", CounterpartyCode = "V-SEC", CounterpartyName = "SentinelScan Labs", Summary = "Annual penetration test & CI/CD container vulnerability scanner", Currency = "USD", ForeignDebit = 1500m, ForeignCredit = 0m, LocalDebit = 48000m, LocalCredit = 0m, CreatorName = "Jordan Wu", ConfirmerName = "Alex Chen" }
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

    private static async Task EnsureOpeningInventoryAsync(NexusFlowDbContext db)
    {
        if (await db.InventoryBalances.AnyAsync())
            return;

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
                refNo: "OPENING-202612",
                createdBy: "seed");
        }
    }

    private static async Task EnsurePhase2DemoWorkOrderAsync(NexusFlowDbContext db)
    {
        if (await db.WorkOrders.AnyAsync(w => w.OrderNo == "WO-202612-0004"))
            return;

        var speaker = await db.BomItems.AsNoTracking().FirstOrDefaultAsync(i => i.ItemCode == "NX-SPK-PRO");
        if (speaker is null)
            return;

        db.WorkOrders.Add(new WorkOrder
        {
            OrderNo = "WO-202612-0004",
            BomItemId = speaker.Id,
            PlannedQty = 20m,
            CompletedQty = 0m,
            Status = WorkOrderStatus.Released,
            PlannedDate = new DateTime(2026, 12, 2, 0, 0, 0, DateTimeKind.Utc),
            ReleasedAt = new DateTime(2026, 12, 2, 1, 0, 0, DateTimeKind.Utc),
            Notes = "Small batch ready for issue & completion demo"
        });
        await db.SaveChangesAsync();
    }

    private static async Task EnsureDocumentSequencesAlignedAsync(NexusFlowDbContext db)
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

        if (maxByKey.Count == 0) return;

        var existing = await db.DocumentSequences.ToListAsync();
        var now = DateTime.UtcNow;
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
