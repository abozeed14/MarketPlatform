using FluentValidation;
using MarketPlatform.Api.Common;
using MarketPlatform.Application.Catalog;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin,Staff")]
[Route("api/v1/admin/catalog/products")]
public sealed class AdminCatalogController : ControllerBase
{
    private readonly ICatalogService _catalog;

    public AdminCatalogController(ICatalogService catalog) => _catalog = catalog;

    [HttpPatch("{id:int}/featured")]
    public async Task<IActionResult> SetFeatured(
        int id,
        [FromBody] SetFeaturedRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _catalog.SetFeaturedAsync(
            id, request.IsFeatured, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث حالة تميز المنتج بنجاح");
    }

    [HttpPatch("{id:int}/offer")]
    public async Task<IActionResult> SetOffer(
        int id,
        [FromBody] SetOfferRequest request,
        [FromServices] IValidator<SetOfferRequest> validator,
        CancellationToken cancellationToken)
    {
        var validation = await validator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid)
        {
            return BadRequest(ApiResponseMapper.ValidationError(
                HttpContext,
                validation.Errors.Select(error =>
                    $"VALIDATION_ERROR: {error.ErrorMessage}")));
        }

        var result = await _catalog.SetOfferAsync(
            id, request.DiscountPercent, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث عرض المنتج بنجاح");
    }
}
