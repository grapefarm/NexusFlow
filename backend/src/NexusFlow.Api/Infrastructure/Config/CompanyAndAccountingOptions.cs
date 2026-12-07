namespace NexusFlow.Api.Infrastructure.Config;

public static class CompanyTimeZoneProvider
{
    public const string DefaultTimeZoneId = "Asia/Taipei";

    public static TimeZoneInfo Resolve(IConfiguration? configuration)
    {
        var tzId = configuration?["Company:TimeZone"];
        if (string.IsNullOrWhiteSpace(tzId))
            tzId = DefaultTimeZoneId;

        return TimeZoneInfo.FindSystemTimeZoneById(tzId);
    }
}

public sealed class AutoPostingAccountingOptions
{
    public const string SectionName = "Accounting:AutoPosting";

    public string WipInventoryAccount { get; set; } = "1403";
    public string RawMaterialInventoryAccount { get; set; } = "1401";
    public string SubAssemblyInventoryAccount { get; set; } = "1404";
    public string FinishedGoodsInventoryAccount { get; set; } = "1405";

    public string GetInventoryAccountForItemType(string itemType) => itemType switch
    {
        "RawMaterial" => RawMaterialInventoryAccount,
        "SubAssembly" => SubAssemblyInventoryAccount,
        "Finished" => FinishedGoodsInventoryAccount,
        _ => throw new InvalidOperationException($"No inventory GL account configured for ItemType '{itemType}'.")
    };

    public IReadOnlyList<string> AllRequiredAccounts() => new[]
    {
        WipInventoryAccount,
        RawMaterialInventoryAccount,
        SubAssemblyInventoryAccount,
        FinishedGoodsInventoryAccount
    }
    .Where(a => !string.IsNullOrWhiteSpace(a))
    .Distinct(StringComparer.OrdinalIgnoreCase)
    .ToList();
}
