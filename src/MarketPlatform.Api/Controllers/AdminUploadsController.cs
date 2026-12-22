using MarketPlatform.Api.Common;
using MarketPlatform.Application.Uploads;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Controllers;

/// <summary>
/// Admin/staff image uploads for the product and category forms. The stored URL
/// comes back as <c>{ url }</c>; the client then writes it into the same
/// <c>imageUrl</c> field an external URL would use, so the catalog schema and
/// the create/update contracts are untouched.
/// </summary>
[ApiController]
[Authorize(Roles = "Admin,Staff")]
[Route("api/v1/admin/uploads")]
public sealed class AdminUploadsController : ControllerBase
{
    private readonly IImageUploadService _uploads;

    public AdminUploadsController(IImageUploadService uploads) => _uploads = uploads;

    /// <summary>
    /// Accepts one multipart file field named <c>file</c>. Size and content are
    /// validated in the service; images are normalised to WebP ≤ 800×800 before
    /// being stored in Supabase Storage.
    /// </summary>
    [HttpPost("image")]
    public async Task<IActionResult> UploadImage(
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
        {
            return BadRequest(ApiResponseMapper.ValidationError(
                HttpContext, new[] { "VALIDATION_ERROR: اختار صورة الأول." }));
        }

        byte[] content;
        await using (var buffer = new MemoryStream())
        {
            await file.CopyToAsync(buffer, cancellationToken);
            content = buffer.ToArray();
        }

        var result = await _uploads.UploadAsync(content, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم رفع الصورة بنجاح");
    }
}
