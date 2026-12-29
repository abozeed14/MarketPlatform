using MarketPlatform.Application.Common;

namespace MarketPlatform.Application.Uploads;

/// <summary>An uploaded image after validation and normalisation, ready to store.</summary>
public sealed record ProcessedImage(byte[] Content, string ContentType, int Width, int Height);

/// <summary>The stored image's public URL, returned to the admin client.</summary>
public sealed record ImageUploadResult(string Url);

/// <summary>
/// Validates that an uploaded byte array really is an image — sniffed from its
/// content, never trusted from the file name or the declared content type —
/// then returns a normalised copy: resized to fit 800×800 (aspect kept, never
/// upscaled), re-encoded as WebP, with all metadata (EXIF/GPS) stripped.
///
/// A rejection is reported as a <c>VALIDATION_ERROR</c> result; implementation
/// failures must surface as that same failure, never as an unhandled exception.
/// </summary>
public interface IImageProcessor
{
    Result<ProcessedImage> Process(byte[] input);
}

/// <summary>
/// Object storage for uploaded product images. <see cref="IsConfigured"/> lets
/// callers answer with a clear message when storage is absent, instead of
/// crashing. Implementations must never expose their credentials to callers.
/// </summary>
public interface IImageStorage
{
    bool IsConfigured { get; }

    /// <summary>Uploads the object under <paramref name="objectName"/> and returns its public URL.</summary>
    Task<string> UploadAsync(
        string objectName,
        byte[] content,
        string contentType,
        CancellationToken cancellationToken = default);
}
