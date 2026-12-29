using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;

namespace MarketPlatform.Infrastructure.Persistence;

// Seed names are immutable keys, even when an administrator renames the row.
public class CatalogCategorySeedIdentity : BaseEntity<int>
{
    public string SeedNameAr { get; set; } = null!;
    public int CategoryId { get; set; }
    public Category Category { get; set; } = null!;
}

public class CatalogProductSeedIdentity : BaseEntity<int>
{
    public string SeedCategoryNameAr { get; set; } = null!;
    public string SeedNameAr { get; set; } = null!;
    public int ProductId { get; set; }
    public Product Product { get; set; } = null!;
}
