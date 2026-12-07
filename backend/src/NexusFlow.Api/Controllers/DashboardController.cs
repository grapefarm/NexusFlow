using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.Domain.Entities;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Controllers;

[Authorize]
[ApiController]
[Route("api/[controller]")]
public class DashboardController : ControllerBase
{
    private readonly NexusFlowDbContext _db;

    public DashboardController(NexusFlowDbContext db)
    {
        _db = db;
    }

    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary()
    {
        var isAdmin = User.IsInRole("ADMIN");
        var canViewBom = isAdmin || User.IsInRole("PLANNER");
        var canViewLedger = isAdmin || User.IsInRole("FINANCE");

        int? finishedItems = canViewBom
            ? await _db.BomItems.CountAsync(i => i.ItemType == "Finished")
            : null;
        int? activeWorkOrders = canViewBom
            ? await _db.WorkOrders.CountAsync(w => WorkOrderStatus.Active.Contains(w.Status))
            : null;
        int? ledgerEntries = canViewLedger
            ? await _db.LedgerEntries.CountAsync()
            : null;
        int? auditEvents = isAdmin
            ? await _db.AuditLogs.CountAsync()
            : null;

        return Ok(new
        {
            finishedItems,
            activeWorkOrders,
            ledgerEntries,
            auditEvents
        });
    }

    [HttpPut("shortcuts")]
    public async Task<IActionResult> UpdateShortcuts([FromBody] UpdateShortcutsRequest req)
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdStr, out var userId)) return Unauthorized();

        var existing = await _db.UserShortcuts.Where(s => s.UserId == userId).ToListAsync();
        _db.UserShortcuts.RemoveRange(existing);

        var next = req.MenuCodes
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Select((code, idx) => new UserShortcut
            {
                UserId = userId,
                MenuCode = code,
                SortOrder = idx + 1
            });
        await _db.UserShortcuts.AddRangeAsync(next);
        await _db.SaveChangesAsync();

        return Ok(new { shortcutCodes = req.MenuCodes });
    }
}
