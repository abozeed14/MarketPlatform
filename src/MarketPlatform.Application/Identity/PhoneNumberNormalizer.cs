using System.Text.RegularExpressions;

namespace MarketPlatform.Application.Identity;

public static partial class PhoneNumberNormalizer
{
    public static bool TryNormalizeEgyptianMobile(string? value, out string normalized)
    {
        normalized = string.Empty;
        if (string.IsNullOrWhiteSpace(value))
            return false;

        var compact = string.Concat(value.Where(character => !char.IsWhiteSpace(character)));
        if (compact.StartsWith("00", StringComparison.Ordinal))
            compact = $"+{compact[2..]}";

        if (compact.StartsWith("+20", StringComparison.Ordinal))
        {
            var nationalSignificantNumber = compact[3..];
            if (!EgyptianMobileNumberRegex().IsMatch(nationalSignificantNumber))
                return false;

            normalized = $"+20{nationalSignificantNumber}";
            return true;
        }

        if (!EgyptianNationalMobileRegex().IsMatch(compact))
            return false;

        normalized = $"+20{compact[1..]}";
        return true;
    }

    [GeneratedRegex(@"^1[0125][0-9]{8}$", RegexOptions.CultureInvariant)]
    private static partial Regex EgyptianMobileNumberRegex();

    [GeneratedRegex(@"^01[0125][0-9]{8}$", RegexOptions.CultureInvariant)]
    private static partial Regex EgyptianNationalMobileRegex();
}
