using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using NexusFlow.Api.DTOs;
using NexusFlow.Api.Infrastructure.Auth;
using NexusFlow.Api.Infrastructure.Data;

namespace NexusFlow.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly NexusFlowDbContext _db;
    private readonly JwtTokenService _jwt;

    public AuthController(NexusFlowDbContext db, JwtTokenService jwt)
    {
        _db = db;
        _jwt = jwt;
    }

    /// <summary>Authenticate user and issue a JWT Bearer access token.</summary>
    [HttpPost("login")]
    [ProducesResponseType(typeof(LoginResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(ApiErrorResponse), StatusCodes.Status401Unauthorized)]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest req)
    {
        var user = await _db.Users
            .Include(u => u.Role)
            .Include(u => u.Shortcuts)
            .FirstOrDefaultAsync(u => u.Username == req.Username && u.IsActive);

        if (user is null || !PasswordHasher.Verify(req.Password, user.PasswordHash))
            return Unauthorized(new { code = "INVALID_CREDENTIALS", message = "Invalid username or password." });

        var profile = await BuildUserProfileAsync(user);
        var token = _jwt.GenerateToken(user);
        return Ok(new LoginResponse(token, profile));
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserProfileDto>> Me()
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdStr, out var userId))
            return Unauthorized(new { code = "UNAUTHORIZED", message = "Authentication required." });

        var user = await _db.Users
            .Include(u => u.Role)
            .Include(u => u.Shortcuts)
            .FirstOrDefaultAsync(u => u.Id == userId && u.IsActive);

        if (user is null)
            return Unauthorized(new { code = "UNAUTHORIZED", message = "Authentication required." });
        return Ok(await BuildUserProfileAsync(user));
    }

    private async Task<UserProfileDto> BuildUserProfileAsync(Domain.Entities.User user)
    {
        var allowedCodes = user.Role.AllowedMenuCodesCsv
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var allowedMenus = await _db.MenuItems
            .AsNoTracking()
            .Where(m => allowedCodes.Contains(m.Code))
            .OrderBy(m => m.SortOrder)
            .Select(m => new MenuItemDto(m.Id, m.Code, m.Title, m.RoutePath, m.IconName, m.SortOrder))
            .ToListAsync();

        var shortcuts = user.Shortcuts
            .OrderBy(s => s.SortOrder)
            .Select(s => s.MenuCode)
            .Where(c => allowedCodes.Contains(c))
            .ToList();

        return new UserProfileDto(
            user.Id,
            user.Username,
            user.DisplayName,
            user.Department,
            user.Email,
            user.Role.Code,
            user.Role.Name,
            allowedMenus,
            shortcuts
        );
    }
}
