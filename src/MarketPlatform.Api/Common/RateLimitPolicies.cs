namespace MarketPlatform.Api.Common;

/// <summary>Names of the rate-limiting policies registered in <c>Program</c>.</summary>
public static class RateLimitPolicies
{
    /// <summary>
    /// Throttles <c>POST /identity/check-phone</c> per client IP so it cannot be
    /// used as a cheap phone-enumeration oracle at scale.
    /// </summary>
    public const string CheckPhone = "check-phone";

    /// <summary>
    /// Throttles <c>POST /orders/track-by-phone</c> per client IP. The per-phone
    /// half of the limit runs separately (<see cref="PhoneLookupThrottle"/>)
    /// because the phone travels in the request body, which the rate-limiting
    /// middleware runs before the body has been read.
    /// </summary>
    public const string TrackByPhone = "track-by-phone";
}
