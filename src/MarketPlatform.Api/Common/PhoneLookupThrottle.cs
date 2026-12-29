using System.Threading.RateLimiting;
using MarketPlatform.Application.Identity;
using Microsoft.Extensions.Caching.Memory;

namespace MarketPlatform.Api.Common;

/// <summary>
/// Per-phone throttle for the anonymous guest order lookup. The matching per-IP
/// limit is a named rate-limiting policy; the per-phone half lives here because
/// the phone arrives in the request body, after the rate-limiting middleware has
/// already run. Together they stop the endpoint from becoming a phone/order
/// enumeration oracle.
/// </summary>
public interface IPhoneLookupThrottle
{
    /// <summary>Attempts to spend one token for <paramref name="phone"/>.</summary>
    bool TryAcquire(string? phone);
}

public sealed class PhoneLookupThrottle : IPhoneLookupThrottle
{
    /// <summary>Attempts allowed per phone inside <see cref="Window"/>.</summary>
    public const int PermitLimit = 5;

    /// <summary>Length of the per-phone fixed window.</summary>
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(1);

    private readonly IMemoryCache _cache;

    public PhoneLookupThrottle(IMemoryCache cache) => _cache = cache;

    public bool TryAcquire(string? phone)
    {
        // Key on the normalized number so 010… / +2010… / 002010… all share one
        // budget; fall back to the raw value so malformed input is still bounded.
        var key = PhoneNumberNormalizer.TryNormalizeEgyptianMobile(phone, out var normalized)
            ? normalized
            : (phone ?? string.Empty).Trim();

        var limiter = _cache.GetOrCreate(key, entry =>
        {
            // Expiring the entry drops its limiter, which resets the window. The
            // cache owns the limiter's lifetime.
            entry.AbsoluteExpirationRelativeToNow = Window;
            return new FixedWindowRateLimiter(new FixedWindowRateLimiterOptions
            {
                PermitLimit = PermitLimit,
                Window = Window,
                QueueLimit = 0
            });
        })!;

        using var lease = limiter.AttemptAcquire(1);
        return lease.IsAcquired;
    }
}
