using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Catalog;

/// <summary>Preset weighed packs only — see PRD decision (9): 0.25 / 0.5 / 1 / 2 kg.</summary>
public static class CatalogRules
{
    public static readonly decimal[] AllowedWeightKg = { 0.25m, 0.5m, 1m, 2m };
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
    string Unit,
    decimal PricePerUnit,
    bool IsActive,
    bool IsAvailable,
    bool IsFeatured,
    decimal? DiscountPercent,
    decimal? DiscountedPrice,
    IReadOnlyList<ProductWeightOptionDto> WeightOptions);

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
    string Unit,
    decimal PricePerUnit,
    IReadOnlyList<decimal> WeightKgOptions);

public record UpdateProductRequest(
    string NameAr,
    string? NameEn,
    string? Description,
    string? ImageUrl,
    string Unit,
    decimal PricePerUnit,
    bool IsActive);

public record SetAvailabilityRequest(bool IsAvailable);

public record SetWeightOptionsRequest(IReadOnlyList<decimal> WeightKgOptions);

public record UpdateCategoryRequest(
    string NameAr,
    string? NameEn,
    string? ImageUrl);

public record SetCategoryActiveRequest(bool IsActive);

public record SetFeaturedRequest(bool IsFeatured);

public record SetOfferRequest(decimal? DiscountPercent);
