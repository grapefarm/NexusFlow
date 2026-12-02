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

    public async Task<LedgerReportResponse> QueryLedgerAsync(LedgerQueryRequest req, string? acceptLanguage = null)
    {
        var labels = ResolveLabels(acceptLanguage);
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
                labels.OpeningBalance,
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
                labels.AccountSubtotal,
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

    private sealed record LedgerLabels(
        string SheetName,
        string Title,
        string PeriodLabel,
        string OpeningBalance,
        string AccountSubtotal,
        string AccountNo,
        string AccountName,
        string VoucherDate,
        string VoucherNo,
        string Dept,
        string Counterparty,
        string Summary,
        string Currency,
        string ForeignDebit,
        string ForeignCredit,
        string ForeignBalance,
        string LocalDebit,
        string LocalCredit,
        string Balance,
        string Dir,
        string Creator,
        string Confirmer);

    private static readonly LedgerLabels EnLabels = new(
        "General Ledger",
        "NexusFlow Operations Portal — General Ledger (R03)",
        "Period",
        "Opening Balance",
        "Account Subtotal",
        "Account No", "Account Name", "Voucher Date", "Voucher No",
        "Dept", "Counterparty", "Summary",
        "Currency", "Foreign Debit", "Foreign Credit", "Foreign Balance",
        "Local Debit", "Local Credit", "Balance", "Dir", "Creator", "Confirmer");

    private static readonly LedgerLabels ZhTwLabels = new(
        "總帳明細",
        "NexusFlow 營運中台 — 總帳明細報表 (R03)",
        "查詢期間",
        "期初餘額",
        "科目小計",
        "科目代號", "科目名稱", "傳票日期", "傳票號碼",
        "部門", "往來對象", "摘要",
        "幣別", "外幣借方", "外幣貸方", "外幣餘額",
        "本位幣借方", "本位幣貸方", "本位幣餘額", "方向", "製單人", "覆核人");

    private static readonly LedgerLabels JaLabels = new(
        "総勘定元帳",
        "NexusFlow 業務ポータル — 総勘定元帳 (R03)",
        "対象期間",
        "前期繰越",
        "科目小計",
        "勘定科目コード", "勘定科目名", "伝票日付", "伝票番号",
        "部門", "取引先", "摘要",
        "通貨", "外貨借方", "外貨貸方", "外貨残高",
        "自国通貨借方", "自国通貨貸方", "自国通貨残高", "貸借", "作成者", "承認者");

    private static LedgerLabels ResolveLabels(string? acceptLanguage)
    {
        if (string.IsNullOrWhiteSpace(acceptLanguage))
            return EnLabels;

        var primary = acceptLanguage.Split(',')[0].Trim().Split(';')[0].Trim();
        if (primary.StartsWith("zh", StringComparison.OrdinalIgnoreCase))
            return ZhTwLabels;
        if (primary.StartsWith("ja", StringComparison.OrdinalIgnoreCase))
            return JaLabels;
        return EnLabels;
    }

    public async Task<byte[]> ExportExcelAsync(LedgerQueryRequest req, string? acceptLanguage = null)
    {
        var report = await QueryLedgerAsync(req, acceptLanguage);
        var labels = ResolveLabels(acceptLanguage);

        using var workbook = new XLWorkbook();
        var ws = workbook.Worksheets.Add(labels.SheetName);

        ws.Cell(1, 1).Value = labels.Title;
        ws.Cell(1, 1).Style.Font.Bold = true;
        ws.Cell(1, 1).Style.Font.FontSize = 14;
        ws.Cell(2, 1).Value = $"{labels.PeriodLabel}: {req.DateFrom:yyyy-MM-dd} ~ {req.DateTo:yyyy-MM-dd}";

        var headers = new List<string>
        {
            labels.AccountNo, labels.AccountName, labels.VoucherDate, labels.VoucherNo,
            labels.Dept, labels.Counterparty, labels.Summary
        };
        if (req.IncludeForeignCurrency)
        {
            headers.AddRange(new[] { labels.Currency, labels.ForeignDebit, labels.ForeignCredit, labels.ForeignBalance });
        }
        headers.AddRange(new[] { labels.LocalDebit, labels.LocalCredit, labels.Balance, labels.Dir, labels.Creator, labels.Confirmer });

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
