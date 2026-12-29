using System.Text;

namespace MarketPlatform.Application.Catalog;

/// <summary>
/// The single Arabic normalizer behind the catalog search. It is applied
/// identically to stored product names (<see cref="MarketPlatform.Domain.Catalog.Product.SearchName"/>)
/// and to incoming query text, so «جبنه رومى», «جبنة رومي» and « جبنة  رومي »
/// all reduce to the exact same string and therefore return the same results.
/// <para>Rules: ة → ه, ى → ي, إ/أ/آ → ا, strip Arabic diacritics and tatweel,
/// collapse whitespace runs into a single space, lowercase Latin.</para>
/// </summary>
public static class ArabicTextNormalizer
{
    /// <summary>
    /// Returns the folded form of <paramref name="value"/>. Null / blank input
    /// returns an empty string. Whitespace is collapsed and trimmed, so the
    /// result never starts or ends with a space.
    /// </summary>
    public static string Normalize(string? value)
    {
        if (string.IsNullOrEmpty(value))
            return string.Empty;

        var builder = new StringBuilder(value.Length);
        var pendingSpace = false;

        foreach (var ch in value)
        {
            if (char.IsWhiteSpace(ch))
            {
                // Only materialize a space once more content follows it, which
                // gives trim + collapse in a single pass.
                pendingSpace = builder.Length > 0;
                continue;
            }

            var folded = Fold(ch);
            if (folded == '\0')
                continue; // removed: diacritic or tatweel

            if (pendingSpace)
            {
                builder.Append(' ');
                pendingSpace = false;
            }

            builder.Append(char.ToLowerInvariant(folded));
        }

        return builder.ToString();
    }

    private static char Fold(char ch) => ch switch
    {
        '\u0629' => '\u0647', // ة → ه
        '\u0649' => '\u064A', // ى → ي
        '\u0625' => '\u0627', // إ → ا
        '\u0623' => '\u0627', // أ → ا
        '\u0622' => '\u0627', // آ → ا
        _ => IsRemovable(ch) ? '\0' : ch
    };

    private static bool IsRemovable(char ch) =>
        ch == '\u0640'                          // tatweel ـ
        || (ch >= '\u064B' && ch <= '\u065F')   // Arabic diacritics (harakat)
        || ch == '\u0670';                      // superscript alef
}
