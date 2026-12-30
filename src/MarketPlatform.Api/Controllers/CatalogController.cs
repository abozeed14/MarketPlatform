using MarketPlatform.Application.Catalog;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Delivery;
using MarketPlatform.Api.Common;
using MarketPlatform.Domain.Common;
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

    [HttpPut("categories/{id:int}")]
    [Authorize(Roles = "Admin,Staff")]
    public async Task<IActionResult> UpdateCategory(
        int id,
        [FromBody] UpdateCategoryRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.UpdateCategoryAsync(id, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث التصنيف بنجاح");
    }

    [HttpPatch("categories/{id:int}/active")]
    [Authorize(Roles = "Admin,Staff")]
    public async Task<IActionResult> SetCategoryActive(
        int id,
        [FromBody] SetActiveRequest request,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.SetCategoryActiveAsync(
            id, request.IsActive, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث حالة التصنيف بنجاح");
    }

    /// <summary>
    /// Product list / in-category search. `q` is the search-screen parameter;
    /// `search` remains as the alias the browse/admin pages already send. With
    /// no new parameter set the behaviour is exactly the legacy listing.
    /// </summary>
    [HttpGet("products")]
    public async Task<IActionResult> ListProducts(
        [FromQuery] PaginationParams pagination,
        [FromQuery] int? categoryId,
        [FromQuery] string? q,
        [FromQuery] string? search,
        [FromQuery] bool includeUnavailable = false,
        [FromQuery] ProductSort? sort = null,
        [FromQuery] bool? availableOnly = null,
        [FromQuery] PricingType? pricingType = null,
        CancellationToken cancellationToken = default)
    {
        var term = string.IsNullOrWhiteSpace(q) ? search : q;
        var result = await _catalog.ListProductsAsync(
            pagination, categoryId, term, includeUnavailable, sort, availableOnly, pricingType,
            cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب المنتجات بنجاح");
    }

    /// <summary>
    /// Instant-search dropdown for the global search screen: the top matches,
    /// as a slim DTO. A query shorter than 2 characters returns an empty
    /// success (never an error).
    /// </summary>
    [HttpGet("products/search/suggest")]
    public async Task<IActionResult> SuggestProducts(
        [FromQuery] string? q,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.SuggestProductsAsync(q, 8, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب الاقتراحات بنجاح");
    }

    /// <summary>
    /// Global full search across the whole catalog — the search screen's
    /// "see all results" path. Same matching/ranking as the instant dropdown,
    /// paged, with the standard product card DTO.
    /// </summary>
    [HttpGet("products/search")]
    public async Task<IActionResult> SearchProducts(
        [FromQuery] PaginationParams pagination,
        [FromQuery] string? q,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.SearchProductsAsync(pagination, q, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم البحث بنجاح");
    }

    [HttpGet("products/featured")]
    public async Task<IActionResult> ListFeaturedProducts(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.ListFeaturedProductsAsync(pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب المنتجات المميزة بنجاح");
    }

    [HttpGet("products/most-requested")]
    public async Task<IActionResult> ListMostRequestedProducts(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.ListMostRequestedProductsAsync(pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب المنتجات الأكثر طلباً بنجاح");
    }

    [HttpGet("products/offers")]
    public async Task<IActionResult> ListOfferProducts(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken = default)
    {
        var result = await _catalog.ListOfferProductsAsync(pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب العروض بنجاح");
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
