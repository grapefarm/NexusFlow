using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Microsoft.IdentityModel.Tokens;
using NexusFlow.Api.Domain.Entities;

namespace NexusFlow.Api.Infrastructure.Auth;

public class JwtTokenService
{
    private readonly IConfiguration _config;
    private readonly JwtKeyProvider _keyProvider;

    public JwtTokenService(IConfiguration config, JwtKeyProvider keyProvider)
    {
        _config = config;
        _keyProvider = keyProvider;
    }

    public string GenerateToken(User user)
    {
        var issuer = _config["Jwt:Issuer"] ?? "NexusFlow.Api";
        var audience = _config["Jwt:Audience"] ?? "NexusFlow.Web";

        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new(ClaimTypes.Name, user.Username),
            new("displayName", user.DisplayName),
            new(ClaimTypes.Role, user.Role.Code),
            new("department", user.Department)
        };

        var signingKey = new SymmetricSecurityKey(_keyProvider.GetSigningKeyBytes());
        var creds = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            expires: DateTime.UtcNow.AddHours(8),
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
