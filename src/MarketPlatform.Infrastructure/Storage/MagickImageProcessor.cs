using ImageMagick;
using MarketPlatform.Application.Common;
using MarketPlatform.Application.Uploads;

namespace MarketPlatform.Infrastructure.Storage;

/// <summary>
/// Image validation and normalisation backed by Magick.NET (ImageMagick).
///
/// The format is decided by sniffing the leading bytes — the file name and the
/// client-declared content type are never trusted — so a renamed script or a
/// PDF cannot slip through. Accepted input is JPEG, PNG or WebP; everything
/// else is rejected as a <c>VALIDATION_ERROR</c>.
///
/// Accepted images are re-encoded as WebP at quality 80, resized to fit inside
/// 800×800 (aspect preserved, never upscaled) and stripped of all metadata
/// (EXIF/GPS/comments). Any decode failure is reported as the same
/// <c>VALIDATION_ERROR</c> result — never as an unhandled exception.
/// </summary>
public sealed class MagickImageProcessor : IImageProcessor
{
    private const uint MaxDimension = 800;
    private const int WebpQuality = 80;
    private const string WebpContentType = "image/webp";

    public Result<ProcessedImage> Process(byte[] input)
    {
        if (input is null || input.Length == 0 || Sniff(input) is null)
            return Unsupported();

        try
        {
            using var image = new MagickImage(input);
            // Bake any EXIF orientation into the pixels before dropping metadata.
            image.AutoOrient();
            image.Strip();
            // "Greater" resizes only when the image is larger than the box, so a
            // small image is left at its original size (never upscaled).
            image.Resize(new MagickGeometry(MaxDimension, MaxDimension) { Greater = true });
            image.Format = MagickFormat.WebP;
            image.Quality = WebpQuality;

            var bytes = image.ToByteArray();
            return Result<ProcessedImage>.Success(
                new ProcessedImage(bytes, WebpContentType, (int)image.Width, (int)image.Height));
        }
        catch (Exception)
        {
            return Unsupported();
        }
    }

    /// <summary>
    /// Returns the sniffed format name, or <c>null</c> when the bytes are not a
    /// supported image signature.
    /// </summary>
    private static string? Sniff(byte[] data)
    {
        if (IsJpeg(data)) return "jpeg";
        if (IsPng(data)) return "png";
        if (IsWebp(data)) return "webp";
        return null;
    }

    private static bool IsJpeg(byte[] d) =>
        d.Length >= 3 && d[0] == 0xFF && d[1] == 0xD8 && d[2] == 0xFF;

    private static bool IsPng(byte[] d) =>
        d.Length >= 8 &&
        d[0] == 0x89 && d[1] == 0x50 && d[2] == 0x4E && d[3] == 0x47 &&
        d[4] == 0x0D && d[5] == 0x0A && d[6] == 0x1A && d[7] == 0x0A;

    private static bool IsWebp(byte[] d) =>
        d.Length >= 12 &&
        d[0] == 'R' && d[1] == 'I' && d[2] == 'F' && d[3] == 'F' &&
        d[8] == 'W' && d[9] == 'E' && d[10] == 'B' && d[11] == 'P';

    private static Result<ProcessedImage> Unsupported() =>
        Result<ProcessedImage>.Failure(
            "VALIDATION_ERROR",
            "الملف مش صورة صالحة. المسموح: JPEG أو PNG أو WebP.",
            new[] { "VALIDATION_ERROR: The uploaded file is not a supported image (JPEG, PNG or WebP)." });
}
