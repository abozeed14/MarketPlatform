using MarketPlatform.Application.Common;

namespace MarketPlatform.Application.Uploads;

/// <summary>
/// Accepts one uploaded image and returns its public URL (or a clear failure).
/// Used only by the admin upload endpoint — pasting an external URL into a
/// product/category never goes through here.
/// </summary>
public interface IImageUploadService
{
    Task<Result<ImageUploadResult>> UploadAsync(
        byte[] content,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// Upload pipeline: size/emptiness guard → "storage configured?" guard → real
/// image validation + normalisation (WebP ≤ 800×800, EXIF stripped) → store
/// under a random <c>products/</c> object name. Every failure is an Arabic
/// envelope error; nothing here throws to the caller and no credential is ever
/// echoed back.
/// </summary>
public sealed class ImageUploadService : IImageUploadService
{
    /// <summary>The hard upload limit: 5 MB.</summary>
    public const long MaxBytes = 5 * 1024 * 1024;

    private readonly IImageProcessor _processor;
    private readonly IImageStorage _storage;

    public ImageUploadService(IImageProcessor processor, IImageStorage storage)
    {
        _processor = processor;
        _storage = storage;
    }

    public async Task<Result<ImageUploadResult>> UploadAsync(
        byte[] content,
        CancellationToken cancellationToken = default)
    {
        if (content is null || content.Length == 0)
            return Validation("اختار صورة الأول.", "No file was uploaded.");

        if (content.Length > MaxBytes)
            return Validation(
                "حجم الصورة أكبر من ٥ ميجابايت.",
                $"Uploaded file is {content.Length} bytes; the limit is {MaxBytes} bytes.");

        if (!_storage.IsConfigured)
            return Result<ImageUploadResult>.Failure(
                "UPLOAD_NOT_CONFIGURED",
                "رفع الصور غير مفعّل حاليًا",
                new[] { "UPLOAD_NOT_CONFIGURED" });

        Result<ProcessedImage> processed;
        try
        {
            processed = _processor.Process(content);
        }
        catch (Exception)
        {
            return UnsupportedImage();
        }

        if (!processed.IsSuccess || processed.Value is null)
            return UnsupportedImage();

        var image = processed.Value;
        // Random object name: GUID + .webp, under the products/ prefix.
        var objectName = $"products/{Guid.NewGuid():N}.webp";

        try
        {
            var url = await _storage.UploadAsync(
                objectName, image.Content, image.ContentType, cancellationToken);
            return Result<ImageUploadResult>.Success(new ImageUploadResult(url));
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception)
        {
            return Result<ImageUploadResult>.Failure(
                "UPLOAD_FAILED",
                "تعذّر رفع الصورة، حاول تاني بعد شوية.",
                new[] { "UPLOAD_FAILED" });
        }
    }

    private static Result<ImageUploadResult> Validation(string arabic, string detail) =>
        Result<ImageUploadResult>.Failure(
            "VALIDATION_ERROR",
            arabic,
            new[] { $"VALIDATION_ERROR: {detail}" });

    private static Result<ImageUploadResult> UnsupportedImage() =>
        Validation(
            "الملف مش صورة صالحة. المسموح: JPEG أو PNG أو WebP.",
            "The uploaded file is not a supported image (JPEG, PNG or WebP).");
}
