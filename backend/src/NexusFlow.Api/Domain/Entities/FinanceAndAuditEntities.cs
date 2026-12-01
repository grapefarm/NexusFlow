using NexusFlow.Api.Domain.Common;

namespace NexusFlow.Api.Domain.Entities;

public class LedgerAccount : IAuditableEntity
{
    public int Id { get; set; }
    public string AccountNo { get; set; } = string.Empty;
    public string AccountName { get; set; } = string.Empty;
    public string Category { get; set; } = "Expense"; // Asset | Liability | Revenue | Expense
    public int NormalSide { get; set; } = 1; // 1 = Debit, -1 = Credit
    public decimal OpeningBalance { get; set; }
}

public class LedgerEntry : IAuditableEntity
{
    public int Id { get; set; }
    public string AccountNo { get; set; } = string.Empty;
    public DateTime VoucherDate { get; set; }
    public string VoucherNo { get; set; } = string.Empty;
    public string DeptCode { get; set; } = string.Empty;
    public string DeptName { get; set; } = string.Empty;
    public string CounterpartyCode { get; set; } = string.Empty;
    public string CounterpartyName { get; set; } = string.Empty;
    public string Summary { get; set; } = string.Empty;
    public string Currency { get; set; } = "USD";
    public decimal ForeignDebit { get; set; }
    public decimal ForeignCredit { get; set; }
    public decimal LocalDebit { get; set; }
    public decimal LocalCredit { get; set; }
    public string CreatorName { get; set; } = string.Empty;
    public string ConfirmerName { get; set; } = string.Empty;
}

public class AuditLog
{
    public long Id { get; set; }
    public DateTime TimestampUtc { get; set; }
    public string ActorUsername { get; set; } = "system";
    public string Action { get; set; } = string.Empty; // Added | Modified | Deleted
    public string EntityName { get; set; } = string.Empty;
    public string EntityKey { get; set; } = string.Empty;
    public string? OldValuesJson { get; set; }
    public string? NewValuesJson { get; set; }
    public string Summary { get; set; } = string.Empty;
}
