using MarketPlatform.Domain.Identity;

namespace MarketPlatform.Application.Identity;

public interface IPasswordHashService
{
    string Hash(string value);
    bool Verify(string encodedHash, string value);
}

public interface IPhoneOtpSender
{
    Task SendAsync(string phone, string code, CancellationToken cancellationToken);
}

public interface ITokenService
{
    IssuedTokenSet Issue(
        int userId,
        string role,
        string phone,
        Guid? familyId = null);

    string HashRefreshToken(string refreshToken);
}

public interface IGuestOrderLinker
{
    Task<int> LinkGuestOrdersAsync(
        int registeredCustomerId,
        string normalizedPhone,
        CancellationToken cancellationToken);
}

public sealed record IssuedTokenSet(
    string AccessToken,
    string RefreshToken,
    string RefreshTokenHash,
    Guid FamilyId,
    DateTime RefreshTokenExpiresAt);
