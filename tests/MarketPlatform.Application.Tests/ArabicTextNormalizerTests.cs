using MarketPlatform.Application.Catalog;
using Xunit;

namespace MarketPlatform.Application.Tests;

/// <summary>
/// The shared normalizer folds both stored names and incoming queries the same
/// way, which is what makes «جبنه رومى» and «جبنة رومي» return the same rows.
/// </summary>
public sealed class ArabicTextNormalizerTests
{
    [Theory]
    [InlineData("جبنة", "جبنه")]          // ة → ه
    [InlineData("مصطفى", "مصطفي")]         // ى → ي
    [InlineData("أرز", "ارز")]            // أ → ا
    [InlineData("إبراهيم", "ابراهيم")]    // إ → ا
    [InlineData("آيس كريم", "ايس كريم")]  // آ → ا
    public void FoldsLettersToTheirCanonicalForm(string input, string expected) =>
        Assert.Equal(expected, ArabicTextNormalizer.Normalize(input));

    [Fact]
    public void StripsDiacriticsAndTatweel()
    {
        // جَبْنَـــةَ — fatha, sukun and a run of tatweel all disappear.
        Assert.Equal("جبنه", ArabicTextNormalizer.Normalize("جَبْنَـــةَ"));
    }

    [Fact]
    public void CollapsesAndTrimsWhitespace()
    {
        Assert.Equal("جبنه رومي", ArabicTextNormalizer.Normalize("   جبنة   رومي   "));
    }

    [Fact]
    public void LowercasesLatin()
    {
        Assert.Equal("cola zero 1l", ArabicTextNormalizer.Normalize("Cola  ZERO 1L"));
    }

    [Fact]
    public void EveryEquivalentVariantCollapsesToTheSameValue()
    {
        string[] variants =
        {
            "جبنه رومى",
            "جبنة رومي",
            "  جبنة   رومي  ",
            "جبنَـة رومى"
        };

        var normalized = variants.Select(ArabicTextNormalizer.Normalize).Distinct().ToList();

        Assert.Single(normalized);
        Assert.Equal("جبنه رومي", normalized[0]);
    }

    [Fact]
    public void NullOrWhitespaceOnlyBecomesEmpty()
    {
        Assert.Equal(string.Empty, ArabicTextNormalizer.Normalize(null));
        Assert.Equal(string.Empty, ArabicTextNormalizer.Normalize("   "));
    }
}
