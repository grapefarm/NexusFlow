using System.Security.Cryptography;
using System.Text;

namespace NexusFlow.Api.Infrastructure.Auth;

/// <summary>
/// Resolves the JWT HMAC-SHA256 signing key from configuration/environment variables.
/// In Development, generates an ephemeral CSPRNG 256-bit key if none is configured
/// so zero hardcoded secrets ever exist in source control.
/// </summary>
public class JwtKeyProvider
{
    private readonly byte[] _signingKeyBytes;

    public JwtKeyProvider(IConfiguration config, IHostEnvironment env)
    {
        var configured = config["Jwt:Key"];
        if (!string.IsNullOrWhiteSpace(configured) && configured.Length >= 32)
        {
            _signingKeyBytes = Encoding.UTF8.GetBytes(configured);
            IsEphemeral = false;
            return;
        }

        if (!env.IsDevelopment())
        {
            throw new InvalidOperationException(
                "Jwt:Key must be configured via environment variables or secret manager (minimum 32 characters) in non-Development environments.");
        }

        _signingKeyBytes = RandomNumberGenerator.GetBytes(32);
        IsEphemeral = true;
    }

    public bool IsEphemeral { get; }

    public byte[] GetSigningKeyBytes() => _signingKeyBytes;
}
