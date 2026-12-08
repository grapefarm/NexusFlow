namespace NexusFlow.Api.Infrastructure.Config;

public static class CompanyTimeZoneProvider
{
    public const string DefaultTimeZoneId = "Asia/Taipei";

    public static TimeZoneInfo Resolve(
        IConfiguration? configuration,
        Func<string, TimeZoneInfo>? findTimeZone = null)
    {
        var tzId = configuration?["Company:TimeZone"];
        var effectiveId = string.IsNullOrWhiteSpace(tzId) ? DefaultTimeZoneId : tzId.Trim();
        var resolver = findTimeZone ?? TimeZoneInfo.FindSystemTimeZoneById;

        try
        {
            return resolver(effectiveId);
        }
        catch (Exception ex) when (
            string.Equals(effectiveId, DefaultTimeZoneId, StringComparison.OrdinalIgnoreCase) &&
            ex is TimeZoneNotFoundException or InvalidTimeZoneException)
        {
            return TimeZoneInfo.CreateCustomTimeZone(
                DefaultTimeZoneId,
                TimeSpan.FromHours(8),
                "Asia/Taipei (UTC+8)",
                "Asia/Taipei (UTC+8)");
        }
    }
}

public static class BusinessClock
{
    public static DateTime GetBusinessTodayUtcDate(TimeProvider timeProvider, TimeZoneInfo companyTimeZone)
    {
        var utcNow = timeProvider.GetUtcNow().UtcDateTime;
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(utcNow, companyTimeZone);
        return new DateTime(localNow.Year, localNow.Month, localNow.Day, 0, 0, 0, DateTimeKind.Utc);
    }

    public static (DateTime MonthStart, DateTime MonthEnd) GetMonthRangeUtcDates(DateTime businessToday)
    {
        var start = new DateTime(businessToday.Year, businessToday.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var end = start.AddMonths(1).AddDays(-1);
        return (start, end);
    }

    public static DateTime ClampToMonth(DateTime monthStart, DateTime maxDate, int dayOffset)
    {
        var candidate = monthStart.AddDays(dayOffset);
        return candidate <= maxDate ? candidate : maxDate;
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
