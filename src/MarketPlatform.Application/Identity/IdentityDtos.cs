namespace MarketPlatform.Application.Identity;

public sealed class RegisterRequest
{
    public string Phone { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;

    /// <summary>Optional — legal-name collection is deferred to checkout when missing.</summary>
    public string? Name { get; set; }

    public string? Username { get; set; }
}

/// <summary>Phone-first auth step 1: does a registered (non-guest) account exist?</summary>
public sealed class CheckPhoneRequest
{
    public string Phone { get; set; } = string.Empty;
}

public sealed class VerifyPhoneRequest
{
    public string Phone { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
}

public sealed class LoginRequest
{
    public string Login { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
}

public sealed class RefreshTokenRequest
{
    public string RefreshToken { get; set; } = string.Empty;
}

public sealed class ForgotPasswordRequest
{
    public string Phone { get; set; } = string.Empty;
}

public sealed class ResetPasswordRequest
{
    public string Phone { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string NewPassword { get; set; } = string.Empty;
}

public sealed class CreateAddressRequest
{
    public int ZoneId { get; set; }
    public string Details { get; set; } = string.Empty;
    public string? Label { get; set; }
    public bool IsDefault { get; set; }
}

public sealed class UpdateAddressRequest
{
    public int ZoneId { get; set; }
    public string Details { get; set; } = string.Empty;
    public string? Label { get; set; }
    public bool IsDefault { get; set; }
}

/// <summary>`Exists` is true only for a registered (non-guest) account with that phone.</summary>
public sealed record CheckPhoneResponse(bool Exists);

public sealed record IdentityTokenDto(
    string AccessToken,
    string RefreshToken,
    int ExpiresInSeconds);

public sealed record AddressDto(
    int Id,
    int ZoneId,
    string Details,
    string? Label,
    bool IsDefault);

public sealed record LinkedGuestOrdersDto(int LinkedCount);

public sealed record CustomerProfileDto(
    int Id,
    string Name,
    string Phone,
    string? Username,
    bool IsPhoneVerified,
    int? DefaultAddressId);
