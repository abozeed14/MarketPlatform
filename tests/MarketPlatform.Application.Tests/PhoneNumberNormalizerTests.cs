using MarketPlatform.Application.Identity;
using Xunit;

namespace MarketPlatform.Application.Tests;

public sealed class PhoneNumberNormalizerTests
{
    [Theory]
    [InlineData("01012345678", "+201012345678")]
    [InlineData("+20 1012345678", "+201012345678")]
    [InlineData("0020 10 1234 5678", "+201012345678")]
    public void NormalizesSupportedEgyptianMobileFormats(
        string input,
        string expected)
    {
        var isValid = PhoneNumberNormalizer.TryNormalizeEgyptianMobile(
            input, out var normalized);

        Assert.True(isValid);
        Assert.Equal(expected, normalized);
    }

    [Theory]
    [InlineData("0101234567")]
    [InlineData("+201912345678")]
    [InlineData("201012345678")]
    [InlineData("٠١٠١٢٣٤٥٦٧٨")]
    public void RejectsUnsupportedPhoneFormats(string input)
    {
        var isValid = PhoneNumberNormalizer.TryNormalizeEgyptianMobile(
            input, out var normalized);

        Assert.False(isValid);
        Assert.Empty(normalized);
    }
}
