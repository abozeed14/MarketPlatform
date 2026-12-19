namespace MarketPlatform.Api.Common;

/// <summary>Names of the rate-limiting policies registered in <c>Program</c>.</summary>
public static class RateLimitPolicies
{
    /// <summary>
    /// Throttles <c>POST /identity/check-phone</c> per client IP so it cannot be
    /// used as a cheap phone-enumeration oracle at scale.
    /// </summary>
    public const string CheckPhone = "check-phone";
}
