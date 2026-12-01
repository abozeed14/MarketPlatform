using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;

namespace MarketPlatform.Application.Catalog;

/// <summary>
/// Catalog use cases. Customer-facing reads show only active categories and
/// active + available products; admin reads pass <c>includeUnavailable: true</c>
/// (until JWT auth lands, this flag is the admin path — see controller).
/// No inventory anywhere in the MVP: availability is the manual
/// <c>Product.IsAvailable</c> toggle only.
/// </summary>
public interface ICatalogService
{
    Task<Result<PagedResult<CategoryDto>>> ListCategoriesAsync(
        PaginationParams pagination, bool includeInactive,
        CancellationToken cancellationToken = default);

    Task<Result<CategoryDto>> CreateCategoryAsync(
        CreateCategoryRequest request, CancellationToken cancellationToken = default);

    Task<Result<PagedResult<ProductDto>>> ListProductsAsync(
        PaginationParams pagination, int? categoryId, string? search, bool includeUnavailable,
        CancellationToken cancellationToken = default);

    Task<Result<ProductDto>> GetProductAsync(
        int id, bool includeUnavailable = false,
        CancellationToken cancellationToken = default);

    Task<Result<ProductDto>> CreateProductAsync(
        CreateProductRequest request, CancellationToken cancellationToken = default);

    Task<Result<ProductDto>> UpdateProductAsync(
        int id, UpdateProductRequest request, CancellationToken cancellationToken = default);

    /// <summary>Manual availability toggle — the ONLY availability mechanism in the MVP.</summary>
    Task<Result<ProductDto>> SetAvailabilityAsync(
        int id, bool isAvailable, CancellationToken cancellationToken = default);

    Task<Result<ProductDto>> SetWeightOptionsAsync(
        int id, IReadOnlyList<decimal> weightKgOptions,
        CancellationToken cancellationToken = default);
}
