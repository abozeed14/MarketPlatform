namespace MarketPlatform.Domain.Catalog;

public class ProductWeightOption
{
    public int ProductId { get; set; }              // composite key: (ProductId, WeightKg)
    public decimal WeightKg { get; set; }           // preset packs only: 0.25 / 0.5 / 1 / 2 kg by default
    public bool IsActive { get; set; } = true;
    public Product Product { get; set; } = null!;
}
// Weighed products: customer picks a preset pack, price is estimated on the
// requested weight, final price is fixed at packing on the actual weight.
// Example: 2 kg × 25 EGP = 50 estimated, 2.2 kg = 55 final.
