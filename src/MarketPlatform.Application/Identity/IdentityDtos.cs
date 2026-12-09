namespace MarketPlatform.Application.Identity;

public sealed class RegisterRequest
{
    public string Phone { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? Username { get; set; }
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

public sealed record RegisteredCustomerDto(int Id, string Phone);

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
