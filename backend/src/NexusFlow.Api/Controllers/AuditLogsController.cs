using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Controllers;

[Authorize(Roles = "ADMIN")]
[ApiController]
[Route("api/audit-logs")]
public class AuditLogsController : ControllerBase
{
    private readonly NexusFlowDbContext _db;

    public AuditLogsController(NexusFlowDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<ActionResult<List<AuditLogDto>>> GetLogs([FromQuery] string? entityName, [FromQuery] int limit = 100)
    {
        var query = _db.AuditLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(entityName))
        {
            query = query.Where(l => l.EntityName == entityName);
        }

        var items = await query
            .OrderByDescending(l => l.Id)
            .Take(Math.Clamp(limit, 1, 500))
            .Select(l => new AuditLogDto(
                l.Id,
                l.TimestampUtc,
                l.ActorUsername,
                l.Action,
                l.EntityName,
                l.EntityKey,
                l.OldValuesJson,
                l.NewValuesJson,
                l.Summary
            ))
            .ToListAsync();

        return Ok(items);
    }
}
