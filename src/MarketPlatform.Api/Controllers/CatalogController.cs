using MarketPlatform.Application.Catalog;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Api.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Controllers;

/// <summary>
/// Catalog: categories and products.
/// Customer reads (default) show only active + available items.
/// Admin reads pass includeUnavailable=true — until JWT auth lands,
/// treat the admin endpoints (POST / PUT / PATCH) as admin-only and
/// do not expose them to the customer app.
/// </summary>
[ApiController]
[Route("api/v1/catalog")]
public class CatalogController : ControllerBase
{
    private readonly ICatalogService _catalog;

    public CatalogController(ICatalogService catalog) => _catalog = catalog;

    [HttpGet("categories")]
    public async Task<IActionResult> ListCategories(
        [FromQuery] PaginationParams pagination,
        [FromQuery] bool includeInactive = false,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.ListCategoriesAsync(pagination, includeInactive, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب التصنيفات بنجاح");
    }

    [HttpPost("categories")]
    [Authorize(Roles = "Admin,Staff")]
    public async Task<IActionResult> CreateCategory(
        [FromBody] CreateCategoryRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.CreateCategoryAsync(request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم إنشاء التصنيف بنجاح", StatusCodes.Status201Created);
    }

    [HttpGet("products")]
    public async Task<IActionResult> ListProducts(
        [FromQuery] PaginationParams pagination,
        [FromQuery] int? categoryId,
        [FromQuery] string? search,
        [FromQuery] bool includeUnavailable = false,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.ListProductsAsync(
            pagination, categoryId, search, includeUnavailable, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب المنتجات بنجاح");
    }

    [HttpGet("products/{id:int}")]
    public async Task<IActionResult> GetProduct(
        int id,
        [FromQuery] bool includeUnavailable = false,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.GetProductAsync(id, includeUnavailable, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب المنتج بنجاح");
    }

    [HttpPost("products")]
    [Authorize(Roles = "Admin,Staff")]
    public async Task<IActionResult> CreateProduct(
        [FromBody] CreateProductRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.CreateProductAsync(request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم إنشاء المنتج بنجاح", StatusCodes.Status201Created);
    }

    [HttpPut("products/{id:int}")]
    [Authorize(Roles = "Admin,Staff")]
    public async Task<IActionResult> UpdateProduct(
        int id,
        [FromBody] UpdateProductRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.UpdateProductAsync(id, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث المنتج بنجاح");
    }

    /// <summary>Manual availability toggle — the ONLY availability mechanism in the MVP.</summary>
    [HttpPatch("products/{id:int}/availability")]
    [Authorize(Roles = "Admin,Staff")]
    public async Task<IActionResult> SetAvailability(
        int id,
        [FromBody] SetAvailabilityRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.SetAvailabilityAsync(id, request.IsAvailable, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث حالة توفر المنتج بنجاح");
    }

    [HttpPut("products/{id:int}/weight-options")]
    [Authorize(Roles = "Admin,Staff")]
    public async Task<IActionResult> SetWeightOptions(
        int id,
        [FromBody] SetWeightOptionsRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.SetWeightOptionsAsync(id, request.WeightKgOptions, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث أوزان المنتج بنجاح");
    }
}
