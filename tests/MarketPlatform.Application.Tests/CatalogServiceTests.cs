using MarketPlatform.Application.Catalog;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace MarketPlatform.Application.Tests;

public sealed class CatalogServiceTests
{
    [Fact]
    public async Task ProductDtoCarriesCustomWeightBounds()
    {
        await using var database = CreateDatabase();
        var product = await SeedWeighedProductAsync(database, minWeightKg: 0.2m, maxWeightKg: 5m);
        var service = new CatalogService(database);

        var result = await service.GetProductAsync(product.Id);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        Assert.Equal(0.2m, result.Value!.MinWeightKg);
        Assert.Equal(5m, result.Value.MaxWeightKg);
    }

    [Fact]
    public async Task ProductDtoLeavesWeightBoundsNullWhenUnset()
    {
        await using var database = CreateDatabase();
        var product = await SeedWeighedProductAsync(database);
        var service = new CatalogService(database);

        var result = await service.GetProductAsync(product.Id);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        Assert.Null(result.Value!.MinWeightKg);
        Assert.Null(result.Value.MaxWeightKg);
    }

    [Fact]
    public async Task WeightOptionEstimateUsesDiscountedPerKgPrice()
    {
        await using var database = CreateDatabase();
        // 100 per kg with a 25% offer → 75 per kg; a 0.5 kg pack estimates 37.50.
        var product = await SeedWeighedProductAsync(database, discountPercent: 25m);
        var service = new CatalogService(database);

        var result = await service.GetProductAsync(product.Id);

        Assert.True(result.IsSuccess, result.ErrorMessage);
        Assert.Equal(75m, result.Value!.DiscountedPrice);
        Assert.Equal(37.5m, Assert.Single(result.Value.WeightOptions).EstimatedPrice);
    }

    [Theory]
    [InlineData(ProductUnit.Piece)]
    [InlineData(ProductUnit.Kg)]
    [InlineData(ProductUnit.Liter)]
    [InlineData(ProductUnit.Pack)]
    public async Task CreateProductRoundTripsEveryUnit(ProductUnit unit)
    {
        await using var database = CreateDatabase();
        var category = new Category { NameAr = "تصنيف", SortOrder = 1, IsActive = true };
        database.Categories.Add(category);
        await database.SaveChangesAsync();
        var service = new CatalogService(database);

        var created = await service.CreateProductAsync(new CreateProductRequest(
            category.Id, "منتج", null, null, null, PricingType.Fixed, unit, 100m,
            Array.Empty<decimal>()));

        Assert.True(created.IsSuccess, created.ErrorMessage);
        Assert.Equal(unit, created.Value!.Unit);
        var fetched = await service.GetProductAsync(created.Value.Id, includeUnavailable: true);
        Assert.True(fetched.IsSuccess, fetched.ErrorMessage);
        Assert.Equal(unit, fetched.Value!.Unit);
    }

    [Fact]
    public async Task CreateProductRejectsUndefinedUnit()
    {
        await using var database = CreateDatabase();
        var category = new Category { NameAr = "تصنيف", SortOrder = 1, IsActive = true };
        database.Categories.Add(category);
        await database.SaveChangesAsync();
        var service = new CatalogService(database);

        var created = await service.CreateProductAsync(new CreateProductRequest(
            category.Id, "منتج", null, null, null, PricingType.Fixed, (ProductUnit)99, 100m,
            Array.Empty<decimal>()));

        Assert.False(created.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", created.ErrorCode);
    }

    [Fact]
    public async Task UpdateProductRoundTripsUnit()
    {
        await using var database = CreateDatabase();
        var product = await SeedWeighedProductAsync(database);
        var service = new CatalogService(database);

        var updated = await service.UpdateProductAsync(product.Id, new UpdateProductRequest(
            "منتج اختبار", null, null, null, ProductUnit.Liter, 120m, true));

        Assert.True(updated.IsSuccess, updated.ErrorMessage);
        Assert.Equal(ProductUnit.Liter, updated.Value!.Unit);
        var reloaded = await service.GetProductAsync(product.Id, includeUnavailable: true);
        Assert.Equal(ProductUnit.Liter, reloaded.Value!.Unit);
    }

    [Fact]
    public async Task UpdateProductRejectsUndefinedUnit()
    {
        await using var database = CreateDatabase();
        var product = await SeedWeighedProductAsync(database);
        var service = new CatalogService(database);

        var updated = await service.UpdateProductAsync(product.Id, new UpdateProductRequest(
            "منتج اختبار", null, null, null, (ProductUnit)99, 120m, true));

        Assert.False(updated.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", updated.ErrorCode);
    }

    private static IdentityTestDbContext CreateDatabase()
    {
        var options = new DbContextOptionsBuilder<IdentityTestDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new IdentityTestDbContext(options);
    }

    private static async Task<Product> SeedWeighedProductAsync(
        IdentityTestDbContext database,
        decimal? minWeightKg = null,
        decimal? maxWeightKg = null,
        decimal? discountPercent = null)
    {
        var category = new Category { NameAr = "تصنيف", SortOrder = 1, IsActive = true };
        var product = new Product
        {
            NameAr = "منتج اختبار",
            Category = category,
            PricingType = PricingType.Weighed,
            Unit = ProductUnit.Kg,
            PricePerUnit = 100m,
            IsActive = true,
            IsAvailable = true,
            DiscountPercent = discountPercent,
            MinWeightKg = minWeightKg,
            MaxWeightKg = maxWeightKg
        };
        product.WeightOptions.Add(new ProductWeightOption { WeightKg = 0.5m, IsActive = true });
        database.Categories.Add(category);
        database.Products.Add(product);
        await database.SaveChangesAsync();
        return product;
    }
}
