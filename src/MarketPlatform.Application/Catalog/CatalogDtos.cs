using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Catalog;

/// <summary>
/// Preset weighed packs (PRD decision 9: 0.25 / 0.5 / 1 / 2 kg) plus the bounds
/// that apply to a customer-requested custom weight in EGP.
/// </summary>
public static class CatalogRules
{
    public static readonly decimal[] AllowedWeightKg = { 0.25m, 0.5m, 1m, 2m };

    /// <summary>Custom-weight bounds used when a product leaves MinWeightKg/MaxWeightKg null.</summary>
    public const decimal DefaultMinWeightKg = 0.1m;
    public const decimal DefaultMaxWeightKg = 10m;

    public static decimal MinWeightKg(decimal? configured) =>
        configured is > 0 ? configured.Value : DefaultMinWeightKg;

    public static decimal MaxWeightKg(decimal? configured) =>
        configured is > 0 ? configured.Value : DefaultMaxWeightKg;
}

/// <summary>
/// Sort order for a product list / search. <see cref="Popular"/> is the
/// default and ranks by non-cancelled order-line count (same definition as
/// "Most Requested"), then availability, then name.
/// </summary>
public enum ProductSort
{
    Popular = 0,
    PriceAsc = 1,
    PriceDesc = 2
}

public record CategoryDto(
    int Id,
    string NameAr,
    string? NameEn,
    string? ImageUrl,
    int? ParentId,
    int SortOrder,
    bool IsActive,
    int ProductCount);

public record ProductWeightOptionDto(
    decimal WeightKg,
    bool IsActive,
    decimal EstimatedPrice);

public record ProductDto(
    int Id,
    int CategoryId,
    string CategoryNameAr,
    string NameAr,
    string? NameEn,
    string? Description,
    string? ImageUrl,
    PricingType PricingType,
    ProductUnit Unit,
    decimal PricePerUnit,
    bool IsActive,
    bool IsAvailable,
    bool IsFeatured,
    decimal? DiscountPercent,
    decimal? DiscountedPrice,
    IReadOnlyList<ProductWeightOptionDto> WeightOptions,
    /// <summary>Bounds for a customer-requested custom weight (weighed products).</summary>
    decimal? MinWeightKg,
    decimal? MaxWeightKg);

public record SearchSuggestDto(
    int Id,
    string NameAr,
    string? ImageUrl,
    decimal PricePerUnit,
    ProductUnit Unit,
    PricingType PricingType,
    bool IsAvailable,
    string CategoryName);

public record CreateCategoryRequest(
    string NameAr,
    string? NameEn,
    string? ImageUrl,
    int? ParentId,
    int SortOrder);

public record CreateProductRequest(
    int CategoryId,
    string NameAr,
    string? NameEn,
    string? Description,
    string? ImageUrl,
    PricingType PricingType,
    ProductUnit Unit,
    decimal PricePerUnit,
    IReadOnlyList<decimal> WeightKgOptions);

public record UpdateProductRequest(
    string NameAr,
    string? NameEn,
    string? Description,
    string? ImageUrl,
    ProductUnit Unit,
    decimal PricePerUnit,
    bool IsActive,
    /// <summary>Custom-weight bounds (weighed products). Null keeps the default 0.1 / 10 kg.</summary>
    decimal? MinWeightKg = null,
    decimal? MaxWeightKg = null);

public record SetAvailabilityRequest(bool IsAvailable);

public record SetWeightOptionsRequest(IReadOnlyList<decimal> WeightKgOptions);

public record UpdateCategoryRequest(
    string NameAr,
    string? NameEn,
    string? ImageUrl);

public record SetCategoryActiveRequest(bool IsActive);

public record SetFeaturedRequest(bool IsFeatured);

public record SetOfferRequest(decimal? DiscountPercent);
