using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.Infrastructure.Config;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Services;

public sealed record MaterialIssueCostLine(
    BomItem Item,
    decimal IssuedQty,
    decimal UnitStandardCost
);

public sealed class MissingStandardCostException(string itemCode, decimal cost)
    : Exception($"Item '{itemCode}' has invalid or missing standard cost ({cost:0.####}).")
{
    public string ItemCode { get; } = itemCode;
    public decimal Cost { get; } = cost;
}

public sealed class LedgerPostingException(string errorCode, string message) : Exception(message)
{
    public string ErrorCode { get; } = errorCode;
}

public interface ILedgerPostingService
{
    Task<string> PostMaterialIssueAsync(
        WorkOrder workOrder,
        string sourceRefNo,
        IReadOnlyList<MaterialIssueCostLine> lines,
        string actor,
        DateTime? utcNow = null,
        CancellationToken ct = default);

    Task<string> PostCompletionReceiptAsync(
        WorkOrder workOrder,
        string sourceRefNo,
        decimal completedQty,
        decimal finishedStandardCost,
        string actor,
        DateTime? utcNow = null,
        CancellationToken ct = default);
}

public class LedgerPostingService : ILedgerPostingService
{
    private readonly NexusFlowDbContext _db;
    private readonly IDocumentNumberService _documentNumberService;
    private readonly AutoPostingAccountingOptions _accountingOptions;
    private readonly TimeZoneInfo _companyTimeZone;
    private readonly TimeProvider _timeProvider;

    public LedgerPostingService(
        NexusFlowDbContext db,
        IDocumentNumberService documentNumberService,
        IOptions<AutoPostingAccountingOptions> accountingOptions,
        IConfiguration? configuration = null,
        TimeProvider? timeProvider = null)
    {
        _db = db;
        _documentNumberService = documentNumberService;
        _accountingOptions = accountingOptions.Value;
        _timeProvider = timeProvider ?? TimeProvider.System;
        _companyTimeZone = CompanyTimeZoneProvider.Resolve(configuration);
    }

    public async Task<string> PostMaterialIssueAsync(
        WorkOrder workOrder,
        string sourceRefNo,
        IReadOnlyList<MaterialIssueCostLine> lines,
        string actor,
        DateTime? utcNow = null,
        CancellationToken ct = default)
    {
        if (lines.Count == 0)
            throw new LedgerPostingException("GL_EMPTY_POSTING", "Cannot post a material issue journal voucher without lines.");

        foreach (var line in lines)
        {
            if (line.UnitStandardCost <= 0m)
                throw new MissingStandardCostException(line.Item.ItemCode, line.UnitStandardCost);
        }

        await EnsureNotAlreadyPostedAsync(DocumentDocType.MaterialIssue, sourceRefNo, ct);

        var utc = NormalizeUtc(utcNow);
        var voucherDate = ToLocalVoucherDateUtc(utc);
        var creator = string.IsNullOrWhiteSpace(actor) ? "system" : actor;

        var creditLines = new List<(string AccountNo, decimal Amount, string Summary)>(lines.Count);
        foreach (var line in lines)
        {
            var amount = Math.Round(line.IssuedQty * line.UnitStandardCost, 2, MidpointRounding.AwayFromZero);
            if (amount <= 0m)
                throw new MissingStandardCostException(line.Item.ItemCode, line.UnitStandardCost);

            var creditAccount = _accountingOptions.GetInventoryAccountForItemType(line.Item.ItemType);
            var summary = $"{workOrder.OrderNo} - {line.Item.ItemCode} x {line.IssuedQty:0.####}";
            creditLines.Add((creditAccount, amount, summary));
        }

        var totalCredit = creditLines.Sum(c => c.Amount);
        var totalDebit = totalCredit;
        if (totalDebit <= 0m || totalDebit != totalCredit)
            throw new LedgerPostingException("GL_IMBALANCE", "Material issue journal voucher debit and credit totals do not balance.");

        var wipAccount = _accountingOptions.WipInventoryAccount;
        var accountsToCheck = creditLines.Select(c => c.AccountNo).Append(wipAccount).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
        await EnsureAccountsExistAsync(accountsToCheck, ct);

        var voucherNo = await _documentNumberService.NextAsync(DocumentDocType.JournalVoucher, utc, ct);

        var entries = new List<LedgerEntry>(1 + creditLines.Count)
        {
            BuildAutoEntry(
                wipAccount,
                voucherDate,
                voucherNo,
                localDebit: totalDebit,
                localCredit: 0m,
                summary: $"Material Issue {sourceRefNo} for {workOrder.OrderNo} ({workOrder.BomItem.ItemCode})",
                sourceType: DocumentDocType.MaterialIssue,
                sourceRefNo: sourceRefNo,
                creator: creator)
        };

        foreach (var c in creditLines)
        {
            entries.Add(BuildAutoEntry(
                c.AccountNo,
                voucherDate,
                voucherNo,
                localDebit: 0m,
                localCredit: c.Amount,
                summary: c.Summary,
                sourceType: DocumentDocType.MaterialIssue,
                sourceRefNo: sourceRefNo,
                creator: creator));
        }

        return await PersistVoucherAsync(DocumentDocType.MaterialIssue, sourceRefNo, voucherNo, totalDebit, utc, entries, ct);
    }

    public async Task<string> PostCompletionReceiptAsync(
        WorkOrder workOrder,
        string sourceRefNo,
        decimal completedQty,
        decimal finishedStandardCost,
        string actor,
        DateTime? utcNow = null,
        CancellationToken ct = default)
    {
        if (finishedStandardCost <= 0m)
            throw new MissingStandardCostException(workOrder.BomItem.ItemCode, finishedStandardCost);

        var amount = Math.Round(completedQty * finishedStandardCost, 2, MidpointRounding.AwayFromZero);
        if (amount <= 0m)
            throw new MissingStandardCostException(workOrder.BomItem.ItemCode, finishedStandardCost);

        await EnsureNotAlreadyPostedAsync(DocumentDocType.FgReceipt, sourceRefNo, ct);

        var fgAccount = _accountingOptions.GetInventoryAccountForItemType(workOrder.BomItem.ItemType);
        var wipAccount = _accountingOptions.WipInventoryAccount;
        await EnsureAccountsExistAsync(new[] { fgAccount, wipAccount }, ct);

        var utc = NormalizeUtc(utcNow);
        var voucherDate = ToLocalVoucherDateUtc(utc);
        var creator = string.IsNullOrWhiteSpace(actor) ? "system" : actor;
        var voucherNo = await _documentNumberService.NextAsync(DocumentDocType.JournalVoucher, utc, ct);

        var entries = new List<LedgerEntry>(2)
        {
            BuildAutoEntry(
                fgAccount,
                voucherDate,
                voucherNo,
                localDebit: amount,
                localCredit: 0m,
                summary: $"FG Receipt {sourceRefNo} for {workOrder.OrderNo} ({workOrder.BomItem.ItemCode} x {completedQty:0.####})",
                sourceType: DocumentDocType.FgReceipt,
                sourceRefNo: sourceRefNo,
                creator: creator),
            BuildAutoEntry(
                wipAccount,
                voucherDate,
                voucherNo,
                localDebit: 0m,
                localCredit: amount,
                summary: $"WIP Relief {sourceRefNo} for {workOrder.OrderNo} ({workOrder.BomItem.ItemCode} x {completedQty:0.####})",
                sourceType: DocumentDocType.FgReceipt,
                sourceRefNo: sourceRefNo,
                creator: creator)
        };

        return await PersistVoucherAsync(DocumentDocType.FgReceipt, sourceRefNo, voucherNo, amount, utc, entries, ct);
    }

    private async Task EnsureNotAlreadyPostedAsync(string sourceType, string sourceRefNo, CancellationToken ct)
    {
        var exists = await _db.AutoPostingRecords
            .AsNoTracking()
            .AnyAsync(r => r.SourceType == sourceType && r.SourceRefNo == sourceRefNo, ct);
        if (exists)
        {
            throw new LedgerPostingException(
                "GL_DUPLICATE_POSTING",
                $"Source '{sourceType}:{sourceRefNo}' has already been posted to General Ledger.");
        }
    }

    private async Task EnsureAccountsExistAsync(IReadOnlyList<string> accountNos, CancellationToken ct)
    {
        var existing = await _db.LedgerAccounts
            .AsNoTracking()
            .Where(a => accountNos.Contains(a.AccountNo))
            .Select(a => a.AccountNo)
            .ToListAsync(ct);

        var missing = accountNos.FirstOrDefault(a => !existing.Contains(a, StringComparer.OrdinalIgnoreCase));
        if (missing is not null)
        {
            throw new LedgerPostingException(
                "GL_ACCOUNT_NOT_FOUND",
                $"Required General Ledger account '{missing}' does not exist.");
        }
    }

    private async Task<string> PersistVoucherAsync(
        string sourceType,
        string sourceRefNo,
        string voucherNo,
        decimal totalAmount,
        DateTime postedAtUtc,
        List<LedgerEntry> entries,
        CancellationToken ct)
    {
        var totalDr = entries.Sum(e => e.LocalDebit);
        var totalCr = entries.Sum(e => e.LocalCredit);
        if (totalDr != totalCr || totalDr <= 0m)
            throw new LedgerPostingException("GL_IMBALANCE", $"Voucher {voucherNo} is out of balance (Dr={totalDr}, Cr={totalCr}).");

        _db.AutoPostingRecords.Add(new AutoPostingRecord
        {
            SourceType = sourceType,
            SourceRefNo = sourceRefNo,
            VoucherNo = voucherNo,
            TotalAmount = totalAmount,
            PostedAtUtc = postedAtUtc
        });
        _db.LedgerEntries.AddRange(entries);
        await _db.SaveChangesAsync(ct);
        return voucherNo;
    }

    private static LedgerEntry BuildAutoEntry(
        string accountNo,
        DateTime voucherDate,
        string voucherNo,
        decimal localDebit,
        decimal localCredit,
        string summary,
        string sourceType,
        string sourceRefNo,
        string creator)
    {
        return new LedgerEntry
        {
            AccountNo = accountNo,
            VoucherDate = voucherDate,
            VoucherNo = voucherNo,
            DeptCode = "MFG",
            DeptName = "Manufacturing",
            CounterpartyCode = string.Empty,
            CounterpartyName = string.Empty,
            Summary = summary,
            Currency = "USD",
            ForeignDebit = localDebit,
            ForeignCredit = localCredit,
            LocalDebit = localDebit,
            LocalCredit = localCredit,
            CreatorName = creator,
            ConfirmerName = string.Empty,
            IsAutoGenerated = true,
            SourceType = sourceType,
            SourceRefNo = sourceRefNo
        };
    }

    private DateTime NormalizeUtc(DateTime? utcNow)
    {
        var utc = utcNow ?? _timeProvider.GetUtcNow().UtcDateTime;
        return utc.Kind == DateTimeKind.Utc ? utc : DateTime.SpecifyKind(utc, DateTimeKind.Utc);
    }

    private DateTime ToLocalVoucherDateUtc(DateTime utc)
    {
        var local = TimeZoneInfo.ConvertTimeFromUtc(utc, _companyTimeZone);
        return DateTime.SpecifyKind(local.Date, DateTimeKind.Utc);
    }
}
