using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;

namespace MarketPlatform.Infrastructure.Identity;

public sealed class JwtSigningKey
{
    public JwtSigningKey(IConfiguration configuration, IHostEnvironment environment)
    {
        Issuer = configuration["Jwt:Issuer"] ?? "MarketPlatform";
        Audience = configuration["Jwt:Audience"] ?? "MarketPlatform.Clients";

        var configuredKey = configuration["Jwt:SigningKey"];
        if (string.IsNullOrWhiteSpace(configuredKey) && environment.IsDevelopment())
        {
            KeyBytes = RandomNumberGenerator.GetBytes(64);
            IsEphemeralDevelopmentKey = true;
            return;
        }

        if (string.IsNullOrWhiteSpace(configuredKey))
            throw new InvalidOperationException("Jwt:SigningKey must be configured outside Development.");

        KeyBytes = Encoding.UTF8.GetBytes(configuredKey);
        if (KeyBytes.Length < 32)
            throw new InvalidOperationException("Jwt:SigningKey must contain at least 32 UTF-8 bytes.");
    }

    public string Issuer { get; }
    public string Audience { get; }
    public byte[] KeyBytes { get; }
    public bool IsEphemeralDevelopmentKey { get; }
}
