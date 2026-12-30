using System.Text.Json;
using System.Text.Json.Nodes;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Xunit;

namespace MarketPlatform.Api.Tests;

public sealed class CatalogSeederTests
{
    private static readonly string SeedPath = Path.Combine(AppContext.BaseDirectory, "Seed", "seed-data.json");

    [Theory]
    [InlineData("Production", null, null)]
    [InlineData("Development", "false", "false")]
    public async Task StartupDoesNotMigrateOrSeedWhenFlagsAreOff(
        string environment, string? seedCatalog, string? migrateOnStartup)
    {
        using var factory = new GateTestFactory(environment, seedCatalog, migrateOnStartup);
        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/not-an-endpoint");
        Assert.Equal(System.Net.HttpStatusCode.NotFound, response.StatusCode);
    }

    [PostgresFact]
    public async Task SeedsOnlyMissingRowsAndPreservesEditsAndRenames()
    {
        await using var fixture = await SeedFixture.CreateAsync();
        await CatalogSeeder.SeedAsync(fixture.Services, SeedPath);

        await using (var scope = fixture.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            Assert.Equal(9, await db.Categories.CountAsync());
            Assert.Equal(71, await db.Products.CountAsync());
            var weighed = await db.Products.Include(p => p.WeightOptions).Include(p => p.Category)
                .FirstAsync(p => p.PricingType == PricingType.Weighed);
            Assert.Equal(new[] { 0.25m, 0.5m, 1m, 2m },
                weighed.WeightOptions.Select(w => w.WeightKg).Order().ToArray());
            weighed.PricePerUnit = 123.45m;
            weighed.NameAr = "Edited product";
            weighed.IsAvailable = false;
            weighed.Category.NameAr = "Edited category";
            db.ProductWeightOptions.Remove(weighed.WeightOptions.Single(w => w.WeightKg == 0.25m));
            await db.SaveChangesAsync();
        }

        await CatalogSeeder.SeedAsync(fixture.Services, SeedPath);
        await using (var scope = fixture.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            Assert.Equal(9, await db.Categories.CountAsync());
            Assert.Equal(71, await db.Products.CountAsync());
            var edited = await db.Products.Include(p => p.WeightOptions).Include(p => p.Category)
                .SingleAsync(p => p.NameAr == "Edited product");
            Assert.Equal(123.45m, edited.PricePerUnit);
            Assert.False(edited.IsAvailable);
            Assert.Equal("Edited category", edited.Category.NameAr);
            Assert.Equal(4, edited.WeightOptions.Count);
        }
    }

    [PostgresFact]
    public async Task MatchesExistingCategoryAndProductWithoutOverwritingThem()
    {
        await using var fixture = await SeedFixture.CreateAsync();
        using var data = JsonDocument.Parse(await File.ReadAllTextAsync(SeedPath));
        var seed = data.RootElement.GetProperty("products")[0];
        var categoryName = seed.GetProperty("categoryNameAr").GetString()!;
        var productName = seed.GetProperty("nameAr").GetString()!;
        await using (var scope = fixture.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var category = new Category { NameAr = categoryName, IsActive = false, SortOrder = 999 };
            db.Products.Add(new Product
            {
                Category = category, NameAr = productName, PricingType = PricingType.Fixed,
                PricePerUnit = 17m, IsActive = false, IsAvailable = false, ImageUrl = "https://example.org/custom"
            });
            await db.SaveChangesAsync();
        }

        await CatalogSeeder.SeedAsync(fixture.Services, SeedPath);
        await using var check = fixture.Services.CreateAsyncScope();
        var result = check.ServiceProvider.GetRequiredService<MarketDbContext>();
        Assert.Equal(9, await result.Categories.CountAsync());
        Assert.Equal(71, await result.Products.CountAsync());
        var saved = await result.Products.Include(p => p.Category).SingleAsync(p => p.NameAr == productName);
        Assert.Equal(17m, saved.PricePerUnit);
        Assert.False(saved.IsActive);
        Assert.False(saved.IsAvailable);
        Assert.False(saved.Category.IsActive);
        Assert.Equal(999, saved.Category.SortOrder);
        Assert.Equal("https://example.org/custom", saved.ImageUrl);
    }

    [PostgresFact]
    public async Task InvalidJsonEnumAndUnknownCategoryLeaveNoPartialCatalog()
    {
        await using var fixture = await SeedFixture.CreateAsync();
        var original = await File.ReadAllTextAsync(SeedPath);
        var paths = new List<string>();
        try
        {
            async Task CheckAsync(string content, Type expected)
            {
                var path = Path.GetTempFileName();
                paths.Add(path);
                await File.WriteAllTextAsync(path, content);
                var error = await Record.ExceptionAsync(() => CatalogSeeder.SeedAsync(fixture.Services, path));
                Assert.NotNull(error);
                Assert.IsAssignableFrom(expected, error);
                await using var scope = fixture.Services.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
                Assert.Empty(await db.Categories.ToListAsync());
                Assert.Empty(await db.Products.ToListAsync());
            }

            await CheckAsync("{", typeof(JsonException));
            var badEnum = JsonNode.Parse(original)!;
            badEnum["products"]![70]!["pricingType"] = "Invalid";
            await CheckAsync(badEnum.ToJsonString(), typeof(InvalidDataException));
            var badUnit = JsonNode.Parse(original)!;
            badUnit["products"]![70]!["unit"] = "Invalid";
            await CheckAsync(badUnit.ToJsonString(), typeof(InvalidDataException));
            var badCategory = JsonNode.Parse(original)!;
            badCategory["products"]![70]!["categoryNameAr"] = "Unknown";
            await CheckAsync(badCategory.ToJsonString(), typeof(InvalidDataException));
        }
        finally
        {
            foreach (var path in paths) File.Delete(path);
        }
    }

    private sealed class SeedFixture : IAsyncDisposable
    {
        private readonly ServiceProvider _provider;
        public IServiceProvider Services => _provider;

        private SeedFixture(ServiceProvider provider) => _provider = provider;

        public static async Task<SeedFixture> CreateAsync()
        {
            var connection = new NpgsqlConnectionStringBuilder(
                Environment.GetEnvironmentVariable("MARKETPLATFORM_TEST_CONNECTION"));
            if (connection.Database is null || !connection.Database.Contains("test", StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("A dedicated PostgreSQL test database is required.");
            connection.Database = "catalog_seed_test_" + Guid.NewGuid().ToString("N");
            connection.Pooling = false;
            var services = new ServiceCollection();
            services.AddLogging();
            services.AddDbContext<MarketDbContext>(options => options.UseNpgsql(connection.ConnectionString));
            services.AddScoped<IApplicationDbContext>(s => s.GetRequiredService<MarketDbContext>());
            var provider = services.BuildServiceProvider();
            await using var scope = provider.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<MarketDbContext>().Database.EnsureCreatedAsync();
            return new SeedFixture(provider);
        }

        public async ValueTask DisposeAsync()
        {
            await using (var scope = _provider.CreateAsyncScope())
                await scope.ServiceProvider.GetRequiredService<MarketDbContext>().Database.EnsureDeletedAsync();
            await _provider.DisposeAsync();
        }
    }

    private sealed class GateTestFactory(string environment, string? seedCatalog, string? migrateOnStartup)
        : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment(environment);
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
                new Dictionary<string, string?>
                {
                    ["Seed:Catalog"] = seedCatalog,
                    ["Database:MigrateOnStartup"] = migrateOnStartup,
                    ["ConnectionStrings:DefaultConnection"] = "Host=127.0.0.1;Port=1;Database=test;Username=test;Password=test;Timeout=1",
                    ["Jwt:SigningKey"] = "catalog-seed-gate-test-key-at-least-32-bytes",
                    ["Admin:SeedPhone"] = "",
                    ["Admin:SeedPassword"] = "",
                    ["Telegram:PollingIntervalSeconds"] = "3600"
                }));
        }
    }
}
