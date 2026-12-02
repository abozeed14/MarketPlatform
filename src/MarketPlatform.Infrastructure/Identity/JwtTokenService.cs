using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using MarketPlatform.Application.Identity;
using Microsoft.IdentityModel.Tokens;

namespace MarketPlatform.Infrastructure.Identity;

public sealed class JwtTokenService : ITokenService
{
    private static readonly TimeSpan AccessTokenLifetime = TimeSpan.FromHours(1);
    private static readonly TimeSpan RefreshTokenLifetime = TimeSpan.FromDays(30);

    private readonly JwtSigningKey _signingKey;
    private readonly TimeProvider _timeProvider;

    public JwtTokenService(JwtSigningKey signingKey, TimeProvider timeProvider)
    {
        _signingKey = signingKey;
        _timeProvider = timeProvider;
    }

    public IssuedTokenSet Issue(
        int userId,
        string role,
        string phone,
        Guid? familyId = null)
    {
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var accessExpiresAt = now.Add(AccessTokenLifetime);
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, userId.ToString()),
            new Claim("role", role),
            new Claim("phone", phone)
        };
        var credentials = new SigningCredentials(
            new SymmetricSecurityKey(_signingKey.KeyBytes),
            SecurityAlgorithms.HmacSha256);
        var jwt = new JwtSecurityToken(
            issuer: _signingKey.Issuer,
            audience: _signingKey.Audience,
            claims: claims,
            notBefore: now,
            expires: accessExpiresAt,
            signingCredentials: credentials);
        var accessToken = new JwtSecurityTokenHandler().WriteToken(jwt);

        var refreshToken = Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Encode(
            RandomNumberGenerator.GetBytes(64));
        return new IssuedTokenSet(
            accessToken,
            refreshToken,
            HashRefreshToken(refreshToken),
            familyId ?? Guid.NewGuid(),
            now.Add(RefreshTokenLifetime));
    }

    public string HashRefreshToken(string refreshToken) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(refreshToken)));

    public static void ConfigureValidation(
        Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerOptions options,
        JwtSigningKey signingKey)
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = signingKey.Issuer,
            ValidateAudience = true,
            ValidAudience = signingKey.Audience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(signingKey.KeyBytes),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero,
            NameClaimType = JwtRegisteredClaimNames.Sub,
            RoleClaimType = "role"
        };
    }
}
