using ClosedXML.Excel;
using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Services;

public class LedgerService
{
    private readonly NexusFlowDbContext _db;

    public LedgerService(NexusFlowDbContext db)
    {
        _db = db;
    }

    public async Task<List<object>> GetAccountOptionsAsync()
    {
        return await _db.LedgerAccounts
            .AsNoTracking()
            .OrderBy(a => a.AccountNo)
            .Select(a => (object)new { a.AccountNo, a.AccountName, a.Category, a.NormalSide })
            .ToListAsync();
    }

    public async Task<LedgerReportResponse> QueryLedgerAsync(LedgerQueryRequest req)
    {
        var dateFromUtc = DateTime.SpecifyKind(req.DateFrom.Date, DateTimeKind.Utc);
        var dateToExclusiveUtc = DateTime.SpecifyKind(req.DateTo.Date.AddDays(1), DateTimeKind.Utc);

        var accountsQuery = _db.LedgerAccounts.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(req.AccountFrom))
            accountsQuery = accountsQuery.Where(a => string.Compare(a.AccountNo, req.AccountFrom) >= 0);
        if (!string.IsNullOrWhiteSpace(req.AccountTo))
            accountsQuery = accountsQuery.Where(a => string.Compare(a.AccountNo, req.AccountTo) <= 0);

        var accounts = await accountsQuery.OrderBy(a => a.AccountNo).ToListAsync();
        var accountNos = accounts.Select(a => a.AccountNo).ToList();

        var entries = await _db.LedgerEntries
            .AsNoTracking()
            .Where(e => accountNos.Contains(e.AccountNo) && e.VoucherDate >= dateFromUtc && e.VoucherDate < dateToExclusiveUtc)
            .OrderBy(e => e.AccountNo)
            .ThenBy(e => e.VoucherDate)
            .ThenBy(e => e.VoucherNo)
            .ToListAsync();

        var priorEntries = await _db.LedgerEntries
            .AsNoTracking()
            .Where(e => accountNos.Contains(e.AccountNo) && e.VoucherDate < dateFromUtc)
            .ToListAsync();

        var rows = new List<LedgerRowDto>();
        decimal grandDebit = 0m;
        decimal grandCredit = 0m;
        int detailCount = 0;

        foreach (var acct in accounts)
        {
            var priorDelta = priorEntries
                .Where(e => e.AccountNo == acct.AccountNo)
                .Sum(e => (e.LocalDebit - e.LocalCredit) * acct.NormalSide);

            var openingBal = acct.OpeningBalance + priorDelta;
            var acctEntries = entries.Where(e => e.AccountNo == acct.AccountNo).ToList();

            rows.Add(new LedgerRowDto(
                "opening",
                acct.AccountNo,
                acct.AccountName,
                string.Empty,
                string.Empty,
                string.Empty,
                string.Empty,
                string.Empty,
                string.Empty,
                "Opening Balance",
                string.Empty,
                null,
                null,
                null,
                null,
                null,
                openingBal,
                GetDirectionLabel(acct.NormalSide, openingBal),
                string.Empty,
                string.Empty
            ));

            var runningLocal = openingBal;
            var runningForeign = 0m;
            decimal acctDebit = 0m;
            decimal acctCredit = 0m;

            foreach (var e in acctEntries)
            {
                runningLocal += (e.LocalDebit - e.LocalCredit) * acct.NormalSide;
                runningForeign += (e.ForeignDebit - e.ForeignCredit) * acct.NormalSide;
                acctDebit += e.LocalDebit;
                acctCredit += e.LocalCredit;
                detailCount++;

                rows.Add(new LedgerRowDto(
                    "detail",
                    acct.AccountNo,
                    acct.AccountName,
                    e.VoucherDate.ToString("yyyy-MM-dd"),
                    e.VoucherNo,
                    e.DeptCode,
                    e.DeptName,
                    e.CounterpartyCode,
                    e.CounterpartyName,
                    e.Summary,
                    e.Currency,
                    req.IncludeForeignCurrency ? e.ForeignDebit : null,
                    req.IncludeForeignCurrency ? e.ForeignCredit : null,
                    req.IncludeForeignCurrency ? runningForeign : null,
                    e.LocalDebit,
                    e.LocalCredit,
                    runningLocal,
                    GetDirectionLabel(acct.NormalSide, runningLocal),
                    e.CreatorName,
                    e.ConfirmerName
                ));
            }

            grandDebit += acctDebit;
            grandCredit += acctCredit;

            rows.Add(new LedgerRowDto(
                "subtotal",
                acct.AccountNo,
                acct.AccountName,
                string.Empty,
                string.Empty,
                string.Empty,
                string.Empty,
                string.Empty,
                string.Empty,
                "Account Subtotal",
                string.Empty,
                null,
                null,
                null,
                acctDebit,
                acctCredit,
                runningLocal,
                GetDirectionLabel(acct.NormalSide, runningLocal),
                string.Empty,
                string.Empty
            ));
        }

        return new LedgerReportResponse(
            accounts.Count,
            detailCount,
            grandDebit,
            grandCredit,
            req.IncludeForeignCurrency,
            rows
        );
    }

    public async Task<byte[]> ExportExcelAsync(LedgerQueryRequest req)
    {
        var report = await QueryLedgerAsync(req);

        using var workbook = new XLWorkbook();
        var ws = workbook.Worksheets.Add("General Ledger");

        ws.Cell(1, 1).Value = "NexusFlow Enterprise Portal — General Ledger (R03)";
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 14;
        ws.Cell(2, 1).Value = $"Period: {req.DateFrom:yyyy-MM-dd} ~ {req.DateTo:yyyy-MM-dd}";

        var headers = new List<string>
        {
            "Account No", "Account Name", "Voucher Date", "Voucher No",
            "Dept", "Counterparty", "Summary"
        };
        if (req.IncludeForeignCurrency)
        {
            headers.AddRange(new[] { "Currency", "Foreign Debit", "Foreign Credit", "Foreign Balance" });
        }
        headers.AddRange(new[] { "Local Debit", "Local Credit", "Balance", "Dir", "Creator", "Confirmer" });

        const int headerRow = 4;
        for (var i = 0; i < headers.Count; i++)
        {
            var cell = ws.Cell(headerRow, i + 1);
            cell.Value = headers[i];
            cell.Style.Font.Bold = true;
            cell.Style.Fill.BackgroundColor = XLColor.FromHtml("#E2E8F0");
            cell.Style.Border.BottomBorder = XLBorderStyleValues.Medium;
        }

        var rIdx = headerRow + 1;
        foreach (var row in report.Rows)
        {
            var c = 1;
            ws.Cell(rIdx, c++).Value = row.AccountNo;
            ws.Cell(rIdx, c++).Value = row.AccountName;
            ws.Cell(rIdx, c++).Value = row.VoucherDate;
            ws.Cell(rIdx, c++).Value = row.VoucherNo;
            ws.Cell(rIdx, c++).Value = string.IsNullOrEmpty(row.DeptCode) ? string.Empty : $"{row.DeptCode} {row.DeptName}";
            ws.Cell(rIdx, c++).Value = string.IsNullOrEmpty(row.CounterpartyCode) ? string.Empty : $"{row.CounterpartyCode} {row.CounterpartyName}";
            ws.Cell(rIdx, c++).Value = row.Summary;

            if (req.IncludeForeignCurrency)
            {
                ws.Cell(rIdx, c++).Value = row.Currency;
                SetMoneyCell(ws.Cell(rIdx, c++), row.ForeignDebit);
                SetMoneyCell(ws.Cell(rIdx, c++), row.ForeignCredit);
                SetMoneyCell(ws.Cell(rIdx, c++), row.ForeignBalance);
            }

            SetMoneyCell(ws.Cell(rIdx, c++), row.LocalDebit);
            SetMoneyCell(ws.Cell(rIdx, c++), row.LocalCredit);
            SetMoneyCell(ws.Cell(rIdx, c++), row.LocalBalance);
            ws.Cell(rIdx, c++).Value = row.BalanceDirection;
            ws.Cell(rIdx, c++).Value = row.CreatorName;
            ws.Cell(rIdx, c++).Value = row.ConfirmerName;

            var range = ws.Range(rIdx, 1, rIdx, headers.Count);
            if (row.RowType == "opening")
            {
                range.Style.Fill.BackgroundColor = XLColor.FromHtml("#F1F5F9");
                range.Style.Font.Bold = true;
            }
            else if (row.RowType == "subtotal")
            {
                range.Style.Fill.BackgroundColor = XLColor.FromHtml("#ECFDF5");
                range.Style.Font.Bold = true;
                range.Style.Border.BottomBorder = XLBorderStyleValues.Thin;
            }
            rIdx++;
        }

        ws.Columns().AdjustToContents(8, 42);
        ws.SheetView.FreezeRows(headerRow);

        using var ms = new MemoryStream();
        workbook.SaveAs(ms);
        return ms.ToArray();
    }

    private static void SetMoneyCell(IXLCell cell, decimal? value)
    {
        if (!value.HasValue) return;
        cell.Value = value.Value;
        cell.Style.NumberFormat.Format = "#,##0.00";
    }

    private static string GetDirectionLabel(int normalSide, decimal balance)
    {
        var effective = balance * normalSide;
        return effective >= 0 ? "DR" : "CR";
    }
}
