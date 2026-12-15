using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Catalog;

public class Product : BaseEntity<int>
{
    public int CategoryId { get; set; }
    public string NameAr { get; set; } = null!;
    public string? NameEn { get; set; }
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
    public PricingType PricingType { get; set; }
    public string Unit { get; set; } = "Piece";     // Piece / Kg / Liter …
    public decimal PricePerUnit { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsAvailable { get; set; } = true;   // manual toggle — the ONLY availability mechanism in the MVP
    public bool IsFeatured { get; set; }
    public decimal? DiscountPercent { get; set; }
    /// <summary>
    /// Bounds for a customer-requested custom weight (weighed products only).
    /// Null means "use the default" (0.1 kg / 10 kg) — see CatalogRules.
    /// </summary>
    public decimal? MinWeightKg { get; set; }
    public decimal? MaxWeightKg { get; set; }
    public Category Category { get; set; } = null!;
    public ICollection<ProductWeightOption> WeightOptions { get; set; } = new List<ProductWeightOption>();
}
// NO StockQuantity, NO StockMovements — inventory is OUT of the MVP entirely.
