using System.Net;
using System.Text.Json;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace MarketPlatform.Api.Tests;

/// <summary>
/// End-to-end search behaviour. Requires PostgreSQL: the matching and ranking
/// rely on the <c>pg_trgm</c> extension (<c>word_similarity</c>) and the GIN
/// trigram index, which cannot run on the in-memory provider. Every test seeds
/// its own isolated category so assertions do not depend on other rows in the
/// shared test database.
/// </summary>
public sealed class CatalogSearchTests
{
    [PostgresFact]
    public async Task NormalizedQueryVariantsReturnTheSameResults()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int productId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var category = await AddCategoryAsync(db);
            productId = (await AddProductAsync(db, category.Id, $"جبنة رومي {suffix}")).Id;
        }

        using var client = factory.CreateClient();
        string[] variants =
        {
            $"جبنه رومى {suffix}",           // ه instead of ة, ي instead of ى
            $"جبنة رومي {suffix}",           // the stored spelling
            $"  جبنة   رومي   {suffix}  "    // extra / collapsed whitespace
        };

        var resultSets = new List<List<int>>();
        foreach (var query in variants)
        {
            var ids = await SearchIdsAsync(
                client, $"/api/v1/catalog/products/search?q={Uri.EscapeDataString(query)}");
            Assert.Contains(productId, ids);
            resultSets.Add(ids);
        }

        Assert.Equal(resultSets[0], resultSets[1]);
        Assert.Equal(resultSets[0], resultSets[2]);
    }

    [PostgresFact]
    public async Task PrefixRanksAboveSubstringWhichRanksAboveTypo()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int prefixId, substringId, typoId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var category = await AddCategoryAsync(db);
            // "طماطم …" starts with the query → tier 1.
            prefixId = (await AddProductAsync(db, category.Id, $"طماطم بلدي {suffix}")).Id;
            // "الطماطم …" contains the query but no word starts with it → tier 2.
            substringId = (await AddProductAsync(db, category.Id, $"الطماطم {suffix}")).Id;
            // "طماطن …" is a one-letter typo of the query → tier 3 (trigram only).
            typoId = (await AddProductAsync(db, category.Id, $"طماطن جاف {suffix}")).Id;
        }

        using var client = factory.CreateClient();
        var ids = await SearchIdsAsync(
            client, $"/api/v1/catalog/products/search?q={Uri.EscapeDataString("طماطم")}&pageSize=100");

        var prefixIndex = ids.IndexOf(prefixId);
        var substringIndex = ids.IndexOf(substringId);
        var typoIndex = ids.IndexOf(typoId);

        Assert.True(prefixIndex >= 0, "prefix product was not found");
        Assert.True(substringIndex >= 0, "substring product was not found");
        Assert.True(typoIndex >= 0, "typo product was not found");
        Assert.True(prefixIndex < substringIndex, "prefix must rank above substring");
        Assert.True(substringIndex < typoIndex, "substring must rank above typo");
    }

    [PostgresFact]
    public async Task MultiWordQueryMatchesEveryWordRegardlessOfOrder()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int productId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var category = await AddCategoryAsync(db);
            productId = (await AddProductAsync(db, category.Id, $"شاي ليبتون {suffix}")).Id;
        }

        using var client = factory.CreateClient();
        var inOrder = await SearchIdsAsync(
            client, $"/api/v1/catalog/products/search?q={Uri.EscapeDataString($"شاي ليبتون {suffix}")}");
        var reversed = await SearchIdsAsync(
            client, $"/api/v1/catalog/products/search?q={Uri.EscapeDataString($"ليبتون شاي {suffix}")}");
        // One word matches nothing → the AND drops the product.
        var withExtraWord = await SearchIdsAsync(
            client, $"/api/v1/catalog/products/search?q={Uri.EscapeDataString($"ليبتون qqqqq {suffix}")}");

        Assert.Contains(productId, inOrder);
        Assert.Contains(productId, reversed);
        Assert.DoesNotContain(productId, withExtraWord);
    }

    [PostgresFact]
    public async Task CategoryScopedSearchExcludesOtherCategories()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int categoryAId, categoryBId, productAId, productBId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var categoryA = await AddCategoryAsync(db);
            var categoryB = await AddCategoryAsync(db);
            productAId = (await AddProductAsync(db, categoryA.Id, $"مكرونة قلم {suffix}")).Id;
            productBId = (await AddProductAsync(db, categoryB.Id, $"مكرونة قلم {suffix}")).Id;
            categoryAId = categoryA.Id;
            categoryBId = categoryB.Id;
        }

        using var client = factory.CreateClient();
        var inA = await SearchIdsAsync(
            client,
            $"/api/v1/catalog/products?categoryId={categoryAId}&q={Uri.EscapeDataString("مكرونة")}&pageSize=100");
        var inB = await SearchIdsAsync(
            client,
            $"/api/v1/catalog/products?categoryId={categoryBId}&q={Uri.EscapeDataString("مكرونة")}&pageSize=100");

        Assert.Contains(productAId, inA);
        Assert.DoesNotContain(productBId, inA);
        Assert.Contains(productBId, inB);
        Assert.DoesNotContain(productAId, inB);
    }

    [PostgresFact]
    public async Task AvailableOnlyAndPricingTypeFiltersNarrowTheCategory()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int categoryId, fixedAvailableId, fixedUnavailableId, weighedId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var category = await AddCategoryAsync(db);
            fixedAvailableId = (await AddProductAsync(
                db, category.Id, $"صنف متاح {suffix}", price: 10m, isAvailable: true)).Id;
            fixedUnavailableId = (await AddProductAsync(
                db, category.Id, $"صنف غير متاح {suffix}", price: 20m, isAvailable: false)).Id;
            weighedId = (await AddProductAsync(
                db, category.Id, $"صنف بالوزن {suffix}", price: 5m,
                pricingType: PricingType.Weighed, isAvailable: true)).Id;
            categoryId = category.Id;
        }

        using var client = factory.CreateClient();

        var availableOnly = await SearchIdsAsync(
            client, $"/api/v1/catalog/products?categoryId={categoryId}&availableOnly=true&pageSize=100");
        Assert.Contains(fixedAvailableId, availableOnly);
        Assert.Contains(weighedId, availableOnly);
        Assert.DoesNotContain(fixedUnavailableId, availableOnly);

        // PricingType is numeric on the wire: Weighed = 1.
        var weighedOnly = await SearchIdsAsync(
            client, $"/api/v1/catalog/products?categoryId={categoryId}&pricingType=1&pageSize=100");
        Assert.Contains(weighedId, weighedOnly);
        Assert.DoesNotContain(fixedAvailableId, weighedOnly);
        Assert.DoesNotContain(fixedUnavailableId, weighedOnly);

        // availableOnly=false is the admin-style view: everything active shows.
        var includingUnavailable = await SearchIdsAsync(
            client, $"/api/v1/catalog/products?categoryId={categoryId}&availableOnly=false&pageSize=100");
        Assert.Equal(3, includingUnavailable.Count);
        Assert.Contains(fixedUnavailableId, includingUnavailable);
    }

    [PostgresFact]
    public async Task PriceSortsOrderTheCategoryGrid()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int categoryId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var category = await AddCategoryAsync(db);
            await AddProductAsync(db, category.Id, $"ترتيب أ {suffix}", price: 30m);
            await AddProductAsync(db, category.Id, $"ترتيب ب {suffix}", price: 10m);
            await AddProductAsync(db, category.Id, $"ترتيب ج {suffix}", price: 20m);
            categoryId = category.Id;
        }

        using var client = factory.CreateClient();

        // sort: priceAsc = 1.
        var ascending = await PricesAsync(
            client, $"/api/v1/catalog/products?categoryId={categoryId}&sort=1&pageSize=100");
        Assert.Equal(new[] { 10m, 20m, 30m }, ascending);

        // sort: priceDesc = 2.
        var descending = await PricesAsync(
            client, $"/api/v1/catalog/products?categoryId={categoryId}&sort=2&pageSize=100");
        Assert.Equal(new[] { 30m, 20m, 10m }, descending);
    }

    [PostgresFact]
    public async Task SuggestIsCappedAtEightSlimRows()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var category = await AddCategoryAsync(db);
            for (var i = 0; i < 10; i++)
                await AddProductAsync(db, category.Id, $"بسكويت رقم{i} {suffix}", price: 10m + i);
        }

        using var client = factory.CreateClient();
        var data = await GetDataAsync(
            client, $"/api/v1/catalog/products/search/suggest?q={Uri.EscapeDataString("بسكويت")}");

        Assert.Equal(JsonValueKind.Array, data.ValueKind);
        var items = data.EnumerateArray().ToList();
        Assert.Equal(8, items.Count);

        foreach (var item in items)
        {
            Assert.True(item.TryGetProperty("id", out _));
            Assert.True(item.TryGetProperty("nameAr", out _));
            Assert.True(item.TryGetProperty("imageUrl", out _));
            Assert.True(item.TryGetProperty("pricePerUnit", out _));
            Assert.True(item.TryGetProperty("unit", out _));
            Assert.True(item.TryGetProperty("pricingType", out _));
            Assert.True(item.TryGetProperty("isAvailable", out _));
            Assert.True(item.TryGetProperty("categoryName", out _));
        }
    }

    [PostgresFact]
    public async Task QueryShorterThanTwoCharactersReturnsEmptySuccess()
    {
        using var factory = new TestApiFactory();
        using var client = factory.CreateClient();

        var suggest = await GetDataAsync(
            client, $"/api/v1/catalog/products/search/suggest?q={Uri.EscapeDataString("خ")}");
        Assert.Equal(JsonValueKind.Array, suggest.ValueKind);
        Assert.Empty(suggest.EnumerateArray());

        var search = await GetDataAsync(
            client, $"/api/v1/catalog/products/search?q={Uri.EscapeDataString("خ")}");
        Assert.Empty(search.GetProperty("items").EnumerateArray());

        // A missing / empty query is also an empty success, not an error.
        var empty = await GetDataAsync(client, "/api/v1/catalog/products/search/suggest?q=");
        Assert.Empty(empty.EnumerateArray());
    }

    [PostgresFact]
    public async Task UnavailableProductsRankBelowAvailableOnesInTheSameTier()
    {
        using var factory = new TestApiFactory();
        var suffix = Guid.NewGuid().ToString("N");
        int availableId, unavailableId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await db.Database.MigrateAsync();
            var category = await AddCategoryAsync(db);
            availableId = (await AddProductAsync(
                db, category.Id, $"أرز مصري {suffix}", price: 10m, isAvailable: true)).Id;
            unavailableId = (await AddProductAsync(
                db, category.Id, $"أرز مصري آخر {suffix}", price: 12m, isAvailable: false)).Id;
        }

        using var client = factory.CreateClient();
        var ids = await SearchIdsAsync(
            client, $"/api/v1/catalog/products/search?q={Uri.EscapeDataString("أرز")}&pageSize=100");

        var availableIndex = ids.IndexOf(availableId);
        var unavailableIndex = ids.IndexOf(unavailableId);
        Assert.True(availableIndex >= 0, "available product was not found");
        Assert.True(unavailableIndex >= 0, "unavailable product was not found");
        Assert.True(availableIndex < unavailableIndex, "available must rank above unavailable");
    }

    private static async Task<Category> AddCategoryAsync(MarketDbContext db)
    {
        var category = new Category
        {
            NameAr = $"قسم-{Guid.NewGuid():N}",
            SortOrder = 970,
            IsActive = true
        };
        db.Categories.Add(category);
        await db.SaveChangesAsync();
        return category;
    }

    private static async Task<Product> AddProductAsync(
        MarketDbContext db,
        int categoryId,
        string nameAr,
        decimal price = 10m,
        PricingType pricingType = PricingType.Fixed,
        bool isActive = true,
        bool isAvailable = true)
    {
        var product = new Product
        {
            CategoryId = categoryId,
            NameAr = nameAr,
            PricingType = pricingType,
            Unit = pricingType == PricingType.Weighed ? ProductUnit.Kg : ProductUnit.Piece,
            PricePerUnit = price,
            IsActive = isActive,
            IsAvailable = isAvailable
        };
        if (pricingType == PricingType.Weighed)
            product.WeightOptions.Add(new ProductWeightOption { WeightKg = 1m, IsActive = true });
        db.Products.Add(product);
        await db.SaveChangesAsync();
        return product;
    }

    private static async Task<JsonElement> GetDataAsync(HttpClient client, string url)
    {
        using var response = await client.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;
        Assert.True(root.GetProperty("success").GetBoolean(), url);
        return root.GetProperty("data").Clone();
    }

    private static async Task<List<int>> SearchIdsAsync(HttpClient client, string url)
    {
        var data = await GetDataAsync(client, url);
        return data.GetProperty("items").EnumerateArray()
            .Select(item => item.GetProperty("id").GetInt32())
            .ToList();
    }

    private static async Task<List<decimal>> PricesAsync(HttpClient client, string url)
    {
        var data = await GetDataAsync(client, url);
        return data.GetProperty("items").EnumerateArray()
            .Select(item => item.GetProperty("pricePerUnit").GetDecimal())
            .ToList();
    }
}
