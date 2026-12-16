using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace MarketPlatform.Api.Tests;

/// <summary>
/// Part A (categories page): category responses expose <c>imageUrl</c> and
/// <c>productCount</c> (active products only, computed in the query), and the
/// admin write path can set / clear the category image.
/// </summary>
public sealed class CatalogCategoryTests
{
    [PostgresFact]
    public async Task CategoryListReturnsImageUrlAndActiveProductCount()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int withProductsId;
        int emptyId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();

            var withProducts = new Category
            {
                NameAr = $"خضار-{suffix}",
                ImageUrl = "https://example.com/veg.png",
                SortOrder = 900,
                IsActive = true
            };
            var empty = new Category
            {
                NameAr = $"فاضي-{suffix}",
                ImageUrl = null,
                SortOrder = 901,
                IsActive = true
            };
            database.Categories.AddRange(withProducts, empty);
            await database.SaveChangesAsync();

            database.Products.AddRange(
                NewProduct(withProducts.Id, $"طماطم-{suffix}", isActive: true),
                NewProduct(withProducts.Id, $"خيار-{suffix}", isActive: true),
                // Inactive products are never counted.
                NewProduct(withProducts.Id, $"قديم-{suffix}", isActive: false),
                // The "empty" category only has an inactive product → count stays 0.
                NewProduct(empty.Id, $"نادر-{suffix}", isActive: false));
            await database.SaveChangesAsync();

            withProductsId = withProducts.Id;
            emptyId = empty.Id;
        }

        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/api/v1/catalog/categories?pageSize=100");
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var items = document.RootElement.GetProperty("data").GetProperty("items").EnumerateArray().ToList();

        var withProductsItem = items.Single(item => item.GetProperty("id").GetInt32() == withProductsId);
        Assert.Equal("https://example.com/veg.png", withProductsItem.GetProperty("imageUrl").GetString());
        Assert.Equal(2, withProductsItem.GetProperty("productCount").GetInt32());

        var emptyItem = items.Single(item => item.GetProperty("id").GetInt32() == emptyId);
        Assert.Equal(JsonValueKind.Null, emptyItem.GetProperty("imageUrl").ValueKind);
        Assert.Equal(0, emptyItem.GetProperty("productCount").GetInt32());
    }

    [PostgresFact]
    public async Task AdminCanSetAndClearCategoryImage()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int categoryId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();

            var category = new Category
            {
                NameAr = $"صورة-{suffix}",
                SortOrder = 902,
                IsActive = true
            };
            database.Categories.Add(category);
            await database.SaveChangesAsync();
            categoryId = category.Id;
        }

        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Admin", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        // Set an image URL.
        using (var setResponse = await client.PutAsJsonAsync(
                   $"/api/v1/catalog/categories/{categoryId}",
                   new { nameAr = $"صورة-{suffix}", nameEn = (string?)null, imageUrl = "https://example.com/set.png" }))
        {
            Assert.Equal(HttpStatusCode.OK, setResponse.StatusCode);
            using var setDocument = JsonDocument.Parse(await setResponse.Content.ReadAsStringAsync());
            Assert.Equal(
                "https://example.com/set.png",
                setDocument.RootElement.GetProperty("data").GetProperty("imageUrl").GetString());
        }

        // Clear the image URL.
        using (var clearResponse = await client.PutAsJsonAsync(
                   $"/api/v1/catalog/categories/{categoryId}",
                   new { nameAr = $"صورة-{suffix}", nameEn = (string?)null, imageUrl = (string?)null }))
        {
            Assert.Equal(HttpStatusCode.OK, clearResponse.StatusCode);
            using var clearDocument = JsonDocument.Parse(await clearResponse.Content.ReadAsStringAsync());
            Assert.Equal(
                JsonValueKind.Null,
                clearDocument.RootElement.GetProperty("data").GetProperty("imageUrl").ValueKind);
        }
    }

    [PostgresFact]
    public async Task AdminInvalidCategoryImageReturnsValidationError()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int categoryId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();

            var category = new Category
            {
                NameAr = $"خطأ-{suffix}",
                SortOrder = 903,
                IsActive = true
            };
            database.Categories.Add(category);
            await database.SaveChangesAsync();
            categoryId = category.Id;
        }

        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Admin", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        using var response = await client.PutAsJsonAsync(
            $"/api/v1/catalog/categories/{categoryId}",
            new { nameAr = $"خطأ-{suffix}", nameEn = (string?)null, imageUrl = "not-a-url" });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.False(document.RootElement.GetProperty("success").GetBoolean());
        Assert.Contains(
            document.RootElement.GetProperty("errors").EnumerateArray(),
            error => error.GetString()!.StartsWith("VALIDATION_ERROR", StringComparison.Ordinal));
    }

    private static Product NewProduct(int categoryId, string nameAr, bool isActive) => new()
    {
        CategoryId = categoryId,
        NameAr = nameAr,
        PricingType = PricingType.Fixed,
        Unit = ProductUnit.Piece,
        PricePerUnit = 10m,
        IsActive = isActive,
        IsAvailable = true
    };
}
