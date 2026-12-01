using MarketPlatform.Application.Identity;
using Microsoft.AspNetCore.Identity;

namespace MarketPlatform.Infrastructure.Identity;

public sealed class FrameworkPasswordHashService : IPasswordHashService
{
    private static readonly object User = new();
    private readonly PasswordHasher<object> _hasher = new();

    public string Hash(string value) =>
        _hasher.HashPassword(User, value);

    public bool Verify(string encodedHash, string value) =>
        _hasher.VerifyHashedPassword(User, encodedHash, value) !=
        PasswordVerificationResult.Failed;
}
