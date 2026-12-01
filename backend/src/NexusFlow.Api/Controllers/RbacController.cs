using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Controllers;

[Authorize(Roles = "ADMIN")]
[ApiController]
[Route("api/[controller]")]
public class RbacController : ControllerBase
{
    private readonly NexusFlowDbContext _db;

    public RbacController(NexusFlowDbContext db)
    {
        _db = db;
    }

    [HttpGet("menus")]
    public async Task<ActionResult<List<MenuItemDto>>> GetMenus()
    {
        var menus = await _db.MenuItems
            .AsNoTracking()
            .OrderBy(m => m.SortOrder)
            .Select(m => new MenuItemDto(m.Id, m.Code, m.Title, m.RoutePath, m.IconName, m.SortOrder))
            .ToListAsync();
        return Ok(menus);
    }

    [HttpGet("roles")]
    public async Task<ActionResult<List<RoleDto>>> GetRoles()
    {
        var roles = await _db.Roles.AsNoTracking().OrderBy(r => r.Id).ToListAsync();
        var dtos = roles.Select(r => new RoleDto(
            r.Id,
            r.Code,
            r.Name,
            r.Description,
            r.AllowedMenuCodesCsv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).ToList()
        )).ToList();
        return Ok(dtos);
    }

    [HttpPut("roles/{id:int}/menus")]
    public async Task<ActionResult<RoleDto>> UpdateRoleMenus(int id, [FromBody] UpdateRoleMenusRequest req)
    {
        var role = await _db.Roles.FindAsync(id);
        if (role is null) return NotFound();

        role.AllowedMenuCodesCsv = string.Join(",", req.AllowedMenuCodes.Distinct(StringComparer.OrdinalIgnoreCase));
        await _db.SaveChangesAsync();

        return Ok(new RoleDto(
            role.Id,
            role.Code,
            role.Name,
            role.Description,
            req.AllowedMenuCodes
        ));
    }
}
