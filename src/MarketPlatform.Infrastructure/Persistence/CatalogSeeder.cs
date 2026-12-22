using System.Data;
using System.Text.Json;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MarketPlatform.Infrastructure.Persistence;

public static class CatalogSeeder
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static async Task SeedAsync(IServiceProvider services, string path, CancellationToken cancellationToken = default)
    {
        await using var stream = File.OpenRead(path);
        var data = await JsonSerializer.DeserializeAsync<SeedData>(stream, JsonOptions, cancellationToken)
            ?? throw new InvalidDataException("Catalog seed JSON must contain an object.");
        Validate(data);

        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        var context = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        await using var transaction = await context.Database.BeginTransactionAsync(
            IsolationLevel.Serializable, cancellationToken);

        var categories = await database.Categories.ToListAsync(cancellationToken);
        var products = await database.Products.Include(p => p.WeightOptions).ToListAsync(cancellationToken);
        var categoryIdentities = await context.CatalogCategorySeedIdentities.Include(i => i.Category)
            .ToListAsync(cancellationToken);
        var productIdentities = await context.CatalogProductSeedIdentities.Include(i => i.Product)
            .ThenInclude(p => p.WeightOptions).ToListAsync(cancellationToken);
        var resolved = new Dictionary<string, Category>(StringComparer.Ordinal);
        var categoriesInserted = 0;
        var productsInserted = 0;

        foreach (var seed in data.Categories)
        {
            var category = categoryIdentities.SingleOrDefault(i => i.SeedNameAr == seed.NameAr)?.Category
                ?? categories.SingleOrDefault(c => c.NameAr == seed.NameAr);
            if (category is null)
            {
                category = new Category
                {
                    NameAr = seed.NameAr, NameEn = seed.NameEn, ImageUrl = seed.ImageUrl,
                    SortOrder = seed.SortOrder, IsActive = true
                };
                database.Categories.Add(category);
                categories.Add(category);
                categoriesInserted++;
            }

            if (!categoryIdentities.Any(i => i.SeedNameAr == seed.NameAr))
                context.CatalogCategorySeedIdentities.Add(new() { SeedNameAr = seed.NameAr, Category = category });
            resolved.Add(seed.NameAr, category);
        }

        foreach (var seed in data.Products)
        {
            if (!resolved.TryGetValue(seed.CategoryNameAr, out var category))
                category = categories.SingleOrDefault(c => c.NameAr == seed.CategoryNameAr)
                    ?? throw new InvalidDataException($"Unknown catalog seed category: {seed.CategoryNameAr}");

            var product = productIdentities.SingleOrDefault(i =>
                i.SeedCategoryNameAr == seed.CategoryNameAr && i.SeedNameAr == seed.NameAr)?.Product
                ?? products.SingleOrDefault(p => p.CategoryId == category.Id && p.NameAr == seed.NameAr
                    && category.Id != 0);
            if (product is null)
            {
                product = new Product
                {
                    Category = category, NameAr = seed.NameAr, NameEn = seed.NameEn,
                    Description = seed.Description, ImageUrl = seed.ImageUrl,
                    PricingType = ParsePricingType(seed.PricingType), Unit = ParseUnit(seed.Unit),
                    PricePerUnit = seed.PricePerUnit, IsActive = true, IsAvailable = true,
                    IsFeatured = seed.IsFeatured, DiscountPercent = seed.DiscountPercent
                };
                database.Products.Add(product);
                products.Add(product);
                productsInserted++;
            }

            if (!productIdentities.Any(i => i.SeedCategoryNameAr == seed.CategoryNameAr && i.SeedNameAr == seed.NameAr))
                context.CatalogProductSeedIdentities.Add(new()
                {
                    SeedCategoryNameAr = seed.CategoryNameAr, SeedNameAr = seed.NameAr, Product = product
                });

            if (product.PricingType == PricingType.Weighed)
                foreach (var weight in seed.WeightOptionsKg)
                    if (!product.WeightOptions.Any(option => option.WeightKg == weight))
                        product.WeightOptions.Add(new ProductWeightOption { WeightKg = weight, IsActive = true });
        }

        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("CatalogSeeder")
            .LogInformation("Catalog seed: categories inserted {CategoriesInserted}, skipped {CategoriesSkipped}; products inserted {ProductsInserted}, skipped {ProductsSkipped}",
                categoriesInserted, data.Categories.Count - categoriesInserted,
                productsInserted, data.Products.Count - productsInserted);
    }

    private static void Validate(SeedData data)
    {
        if (data.Categories is null || data.Products is null)
            throw new InvalidDataException("Catalog seed categories and products are required.");
        var categoryKeys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var category in data.Categories)
        {
            if (category is null || string.IsNullOrWhiteSpace(category.NameAr) || !categoryKeys.Add(category.NameAr))
                throw new InvalidDataException("Catalog seed has a missing or duplicate category name.");
        }

        var productKeys = new HashSet<(string, string)>();
        foreach (var product in data.Products)
        {
            if (product is null || string.IsNullOrWhiteSpace(product.NameAr) ||
                string.IsNullOrWhiteSpace(product.CategoryNameAr) ||
                !productKeys.Add((product.CategoryNameAr, product.NameAr)))
                throw new InvalidDataException("Catalog seed has a missing or duplicate product name/category.");
            var pricing = ParsePricingType(product.PricingType);
            _ = ParseUnit(product.Unit);
            if (product.PricePerUnit < 0 || product.DiscountPercent is < 0 or > 100 ||
                product.WeightOptionsKg is null || product.WeightOptionsKg.Any(w => w <= 0) ||
                product.WeightOptionsKg.Distinct().Count() != product.WeightOptionsKg.Count ||
                (pricing != PricingType.Weighed && product.WeightOptionsKg.Count != 0))
                throw new InvalidDataException($"Invalid catalog seed values for product {product.NameAr}.");
        }
    }

    private static PricingType ParsePricingType(string? value) => value switch
    {
        "Fixed" => PricingType.Fixed,
        "Weighed" => PricingType.Weighed,
        _ => throw new InvalidDataException($"Unknown catalog pricing type: {value}")
    };

    private static ProductUnit ParseUnit(string? value) => value switch
    {
        "Piece" => ProductUnit.Piece,
        "Kg" => ProductUnit.Kg,
        "Liter" => ProductUnit.Liter,
        "Pack" => ProductUnit.Pack,
        _ => throw new InvalidDataException($"Unknown catalog product unit: {value}")
    };

    private sealed class SeedData
    {
        public required List<SeedCategory> Categories { get; init; }
        public required List<SeedProduct> Products { get; init; }
    }

    private sealed class SeedCategory
    {
        public required string NameAr { get; init; }
        public string? NameEn { get; init; }
        public required int SortOrder { get; init; }
        public string? ImageUrl { get; init; }
    }

    private sealed class SeedProduct
    {
        public required string NameAr { get; init; }
        public string? NameEn { get; init; }
        public required string CategoryNameAr { get; init; }
        public string? Description { get; init; }
        public string? ImageUrl { get; init; }
        public required string PricingType { get; init; }
        public required string Unit { get; init; }
        public required decimal PricePerUnit { get; init; }
        public required bool IsFeatured { get; init; }
        public decimal? DiscountPercent { get; init; }
        public required List<decimal> WeightOptionsKg { get; init; }
    }
}
