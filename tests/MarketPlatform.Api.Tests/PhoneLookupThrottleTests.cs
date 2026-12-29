using MarketPlatform.Api.Common;
using Microsoft.Extensions.Caching.Memory;
using Xunit;

namespace MarketPlatform.Api.Tests;

public sealed class PhoneLookupThrottleTests
{
    [Fact]
    public void ThrottleTripsAfterPermitLimitForTheSamePhone()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var throttle = new PhoneLookupThrottle(cache);
        var phone = "+201012345678";

        for (var attempt = 1; attempt <= PhoneLookupThrottle.PermitLimit; attempt++)
            Assert.True(throttle.TryAcquire(phone), $"attempt {attempt} should be allowed");

        Assert.False(throttle.TryAcquire(phone));
    }

    [Fact]
    public void EquivalentPhoneFormatsShareOneBudgetAndOtherPhonesAreUntouched()
    {
        using var cache = new MemoryCache(new MemoryCacheOptions());
        var throttle = new PhoneLookupThrottle(cache);

        for (var attempt = 1; attempt <= PhoneLookupThrottle.PermitLimit; attempt++)
            Assert.True(throttle.TryAcquire("01012345678"));

        // 01… / +20… / 0020… are the same number, so they share one window.
        Assert.False(throttle.TryAcquire("+201012345678"));
        Assert.False(throttle.TryAcquire("00201012345678"));

        // A different number is unaffected.
        Assert.True(throttle.TryAcquire("+201199999999"));
    }
}
