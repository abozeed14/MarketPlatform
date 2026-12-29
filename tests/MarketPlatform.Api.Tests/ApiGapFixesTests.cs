using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Ordering;
using MarketPlatform.Infrastructure.Identity;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace MarketPlatform.Api.Tests;

[CollectionDefinition("API gap PostgreSQL tests", DisableParallelization = true)]
public sealed class ApiGapPostgresCollection
{
}

[Collection("API gap PostgreSQL tests")]
public sealed class ApiGapFixesTests
{
    [Fact]
    public async Task BootstrapAdminIgnoresCredentialsFromAppSettingsJson()
    {
        var directory = Path.Combine(Path.GetTempPath(), $"market-platform-{Guid.NewGuid():N}");
        Directory.CreateDirectory(directory);
        var filePath = Path.Combine(directory, "appsettings.json");
        await File.WriteAllTextAsync(
            filePath,
            """
            {
              "Admin": {
                "SeedPhone": "+201012345678",
                "SeedPassword": "test-only-password"
              }
            }
            """);

        try
        {
            var configuration = new ConfigurationBuilder()
                .AddJsonFile(filePath)
                .Build();
            using var services = new ServiceCollection()
                .AddLogging()
                .BuildServiceProvider();

            await AdminUserSeeder.SeedAsync(services, configuration);
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [PostgresFact]
    public async Task FailureReasonsAreActivePagedAndAdminOnly()
    {
        using var factory = await CreateInitializedFactoryAsync();
        using var admin = CreateAuthenticatedClient(factory, "Admin");
        using var response = await admin.GetAsync("/api/v1/admin/delivery/failure-reasons");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var data = json.RootElement.GetProperty("data");
        Assert.Equal(30, data.GetProperty("pageSize").GetInt32());
        Assert.True(data.GetProperty("items").GetArrayLength() >= 4);
        Assert.All(data.GetProperty("items").EnumerateArray(), item =>
        {
            Assert.True(item.GetProperty("isActive").GetBoolean());
            Assert.True(item.TryGetProperty("nameAr", out _));
            Assert.False(item.TryGetProperty("reasonAr", out _));
        });
    }

    [PostgresFact]
    public async Task SettingsDefaultWhenMissingAndCheckoutStillSucceeds()
    {
        using var factory = await CreateInitializedFactoryAsync();
        int zoneId;
        int productId;
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            database.StoreSettings.RemoveRange(await database.StoreSettings.ToListAsync());
            var category = new Category
            {
                NameAr = $"إعدادات {Guid.NewGuid():N}",
                IsActive = true
            };
            var zone = new Zone
            {
                Name = $"إعدادات {Guid.NewGuid():N}",
                DeliveryFee = 25m,
                IsActive = true
            };
            var product = new Product
            {
                Category = category,
                NameAr = $"منتج إعدادات {Guid.NewGuid():N}",
                PricingType = PricingType.Fixed,
                Unit = ProductUnit.Piece,
                PricePerUnit = 40m,
                IsActive = true,
                IsAvailable = true
            };
            database.Zones.Add(zone);
            database.Products.Add(product);
            await database.SaveChangesAsync();
            zoneId = zone.Id;
            productId = product.Id;
        }

        using var admin = CreateAuthenticatedClient(factory, "Admin");
        using var getResponse = await admin.GetAsync("/api/v1/admin/settings");
        Assert.Equal(HttpStatusCode.OK, getResponse.StatusCode);
        using (var json = JsonDocument.Parse(await getResponse.Content.ReadAsStringAsync()))
        {
            var settings = json.RootElement.GetProperty("data");
            Assert.False(settings.GetProperty("freeDeliveryEnabled").GetBoolean());
            Assert.Equal(500m, settings.GetProperty("freeDeliveryThreshold").GetDecimal());
        }

        using var customer = factory.CreateClient();
        using var checkout = await customer.PostAsJsonAsync("/api/v1/orders", new
        {
            phone = NewPhone(),
            name = "Settings checkout test",
            address = new { zoneId, details = "Test address" },
            deliveryType = 0,
            items = new[] { new { productId, quantity = 1 } }
        });
        Assert.Equal(HttpStatusCode.Created, checkout.StatusCode);

        using var updateResponse = await admin.PutAsJsonAsync("/api/v1/admin/settings", new
        {
            freeDeliveryEnabled = true,
            freeDeliveryThreshold = 750m
        });
        Assert.Equal(HttpStatusCode.OK, updateResponse.StatusCode);
        using var negativeResponse = await admin.PutAsJsonAsync("/api/v1/admin/settings", new
        {
            freeDeliveryEnabled = true,
            freeDeliveryThreshold = -1m
        });
        Assert.Equal(HttpStatusCode.BadRequest, negativeResponse.StatusCode);
    }

    [PostgresFact]
    public async Task CustomerProfileAndOrderHistoryAreCallerScopedAndPaged()
    {
        using var factory = await CreateInitializedFactoryAsync();
        int customerId;
        string phone;
        string newestOrderNumber;
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var zone = new Zone
            {
                Name = $"Profile test {Guid.NewGuid():N}",
                DeliveryFee = 10m
            };
            var customer = new Customer
            {
                Phone = phone = NewPhone(),
                Name = "Profile test customer",
                Username = $"u{Guid.NewGuid():N}"[..20],
                IsGuest = false,
                IsPhoneVerified = true,
                PasswordHash = "must-not-be-returned"
            };
            database.Zones.Add(zone);
            database.Customers.Add(customer);
            await database.SaveChangesAsync();
            var address = new Address
            {
                CustomerId = customer.Id,
                ZoneId = zone.Id,
                Details = "Default test address",
                IsDefault = true
            };
            var olderOrder = MakeOrder(customer, zone.Id, "older");
            olderOrder.CreatedAt = DateTime.UtcNow.AddDays(-1);
            var newestOrder = MakeOrder(customer, zone.Id, "newer");
            newestOrder.CreatedAt = DateTime.UtcNow;
            var otherCustomer = new Customer
            {
                Phone = NewPhone(),
                Name = "Other customer",
                IsGuest = true
            };
            database.Customers.Add(otherCustomer);
            await database.SaveChangesAsync();
            var otherOrder = MakeOrder(otherCustomer, zone.Id, "other");
            database.Addresses.Add(address);
            database.Orders.AddRange(olderOrder, newestOrder, otherOrder);
            await database.SaveChangesAsync();
            customerId = customer.Id;
            newestOrderNumber = newestOrder.OrderNumber;
        }

        using var client = CreateAuthenticatedClient(factory, "Customer", customerId, phone);
        using var profileResponse = await client.GetAsync("/api/v1/identity/me");
        Assert.Equal(HttpStatusCode.OK, profileResponse.StatusCode);
        using (var json = JsonDocument.Parse(await profileResponse.Content.ReadAsStringAsync()))
        {
            var profile = json.RootElement.GetProperty("data");
            Assert.Equal("Profile test customer", profile.GetProperty("name").GetString());
            Assert.False(profile.TryGetProperty("passwordHash", out _));
            Assert.True(profile.GetProperty("isPhoneVerified").GetBoolean());
            Assert.True(profile.GetProperty("defaultAddressId").GetInt32() > 0);
        }

        using var ordersResponse = await client.GetAsync("/api/v1/identity/orders?pageSize=1");
        Assert.Equal(HttpStatusCode.OK, ordersResponse.StatusCode);
        using (var json = JsonDocument.Parse(await ordersResponse.Content.ReadAsStringAsync()))
        {
            var data = json.RootElement.GetProperty("data");
            Assert.Equal(2, data.GetProperty("totalCount").GetInt32());
            Assert.Equal(
                newestOrderNumber,
                data.GetProperty("items")[0].GetProperty("orderNumber").GetString());
        }

        using var guest = factory.CreateClient();
        using var unauthorized = await guest.GetAsync("/api/v1/identity/orders");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthorized.StatusCode);
    }

    [PostgresFact]
    public async Task CategoryCanBeRenamedAndDeactivatedWithoutDeletingProducts()
    {
        using var factory = await CreateInitializedFactoryAsync();
        int categoryId;
        int productId;
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var category = new Category
            {
                NameAr = $"تصنيف اختبار {Guid.NewGuid():N}",
                IsActive = true
            };
            var product = new Product
            {
                Category = category,
                NameAr = $"منتج تصنيف {Guid.NewGuid():N}",
                PricingType = PricingType.Fixed,
                Unit = ProductUnit.Piece,
                PricePerUnit = 10m
            };
            database.Products.Add(product);
            await database.SaveChangesAsync();
            categoryId = category.Id;
            productId = product.Id;
        }

        using var admin = CreateAuthenticatedClient(factory, "Admin");
        using var update = await admin.PutAsJsonAsync(
            $"/api/v1/catalog/categories/{categoryId}",
            new { nameAr = "اسم معدل", nameEn = "Updated" });
        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        using var invalid = await admin.PutAsJsonAsync(
            $"/api/v1/catalog/categories/{categoryId}",
            new { nameAr = "", nameEn = (string?)null });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        using var deactivate = await admin.PatchAsJsonAsync(
            $"/api/v1/catalog/categories/{categoryId}/active",
            new { isActive = false });
        Assert.Equal(HttpStatusCode.OK, deactivate.StatusCode);
        using var missing = await admin.PutAsJsonAsync(
            "/api/v1/catalog/categories/999999",
            new { nameAr = "غير موجود", nameEn = (string?)null });
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);

        await using var verifyScope = factory.Services.CreateAsyncScope();
        var verifyDatabase = verifyScope.ServiceProvider.GetRequiredService<MarketDbContext>();
        Assert.True(await verifyDatabase.Products.AnyAsync(product =>
            product.Id == productId && product.CategoryId == categoryId));
        using var publicClient = factory.CreateClient();
        using var categories = await publicClient.GetAsync("/api/v1/catalog/categories?pageSize=100");
        using var categoriesJson = JsonDocument.Parse(await categories.Content.ReadAsStringAsync());
        Assert.DoesNotContain(
            categoriesJson.RootElement.GetProperty("data").GetProperty("items").EnumerateArray(),
            category => category.GetProperty("id").GetInt32() == categoryId);
    }

    [PostgresFact]
    public async Task FeaturedOffersAndMostRequestedRailsUseBackendData()
    {
        using var factory = await CreateInitializedFactoryAsync();
        int topProductId;
        int nextProductId;
        int featuredNewId;
        int featuredOldId;
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var category = new Category
            {
                NameAr = $"Rails {Guid.NewGuid():N}",
                IsActive = true
            };
            var top = MakeProduct(category, "Top", 100m);
            var next = MakeProduct(category, "Next", 80m);
            var featuredOld = MakeProduct(category, "Featured old", 50m);
            featuredOld.IsFeatured = true;
            featuredOld.UpdatedAt = DateTime.UtcNow.AddDays(-2);
            var featuredNew = MakeProduct(category, "Featured new", 60m);
            featuredNew.IsFeatured = true;
            featuredNew.UpdatedAt = DateTime.UtcNow.AddDays(-1);
            database.Products.AddRange(top, next, featuredOld, featuredNew);
            await database.SaveChangesAsync();

            var zone = new Zone
            {
                Name = $"Rails zone {Guid.NewGuid():N}",
                DeliveryFee = 10m
            };
            database.Zones.Add(zone);
            await database.SaveChangesAsync();
            for (var index = 0; index < 8; index++)
            {
                var order = MakeOrder(null, zone.Id, $"top{index}");
                order.Items.Add(new OrderItem
                {
                    ProductId = top.Id,
                    ProductNameSnapshot = top.NameAr,
                    UnitPriceSnapshot = top.PricePerUnit,
                    Qty = 1,
                    EstimatedPrice = top.PricePerUnit,
                    FinalPrice = top.PricePerUnit
                });
                database.Orders.Add(order);
            }
            for (var index = 0; index < 4; index++)
            {
                var order = MakeOrder(null, zone.Id, $"next{index}");
                order.Items.Add(new OrderItem
                {
                    ProductId = next.Id,
                    ProductNameSnapshot = next.NameAr,
                    UnitPriceSnapshot = next.PricePerUnit,
                    Qty = 1,
                    EstimatedPrice = next.PricePerUnit,
                    FinalPrice = next.PricePerUnit
                });
                database.Orders.Add(order);
            }
            var cancelled = MakeOrder(null, zone.Id, "cancelled");
            cancelled.Status = OrderStatus.Cancelled;
            cancelled.Items.Add(new OrderItem
            {
                ProductId = next.Id,
                ProductNameSnapshot = next.NameAr,
                UnitPriceSnapshot = next.PricePerUnit,
                Qty = 1,
                EstimatedPrice = next.PricePerUnit,
                FinalPrice = next.PricePerUnit
            });
            database.Orders.Add(cancelled);
            await database.SaveChangesAsync();
            topProductId = top.Id;
            nextProductId = next.Id;
            featuredNewId = featuredNew.Id;
            featuredOldId = featuredOld.Id;
        }

        using var admin = CreateAuthenticatedClient(factory, "Admin");
        using var featured = await admin.PatchAsJsonAsync(
            $"/api/v1/admin/catalog/products/{nextProductId}/featured",
            new { isFeatured = true });
        Assert.Equal(HttpStatusCode.OK, featured.StatusCode);
        using var offer = await admin.PatchAsJsonAsync(
            $"/api/v1/admin/catalog/products/{topProductId}/offer",
            new { discountPercent = 25m });
        Assert.Equal(HttpStatusCode.OK, offer.StatusCode);
        using var clearOffer = await admin.PatchAsJsonAsync(
            $"/api/v1/admin/catalog/products/{topProductId}/offer",
            new { discountPercent = (decimal?)null });
        Assert.Equal(HttpStatusCode.OK, clearOffer.StatusCode);
        using var invalidOffer = await admin.PatchAsJsonAsync(
            $"/api/v1/admin/catalog/products/{topProductId}/offer",
            new { discountPercent = 101m });
        Assert.Equal(HttpStatusCode.BadRequest, invalidOffer.StatusCode);

        using var customer = CreateAuthenticatedClient(factory, "Customer");
        using var forbidden = await customer.PatchAsJsonAsync(
            $"/api/v1/admin/catalog/products/{topProductId}/featured",
            new { isFeatured = true });
        Assert.Equal(HttpStatusCode.Forbidden, forbidden.StatusCode);

        using var publicClient = factory.CreateClient();
        using var requestedResponse = await publicClient.GetAsync(
            "/api/v1/catalog/products/most-requested?pageSize=100");
        using var requestedJson =
            JsonDocument.Parse(await requestedResponse.Content.ReadAsStringAsync());
        var requestedIds = requestedJson.RootElement.GetProperty("data")
            .GetProperty("items").EnumerateArray()
            .Select(item => item.GetProperty("id").GetInt32()).ToList();
        Assert.True(requestedIds.IndexOf(topProductId) < requestedIds.IndexOf(nextProductId));

        using var featuredResponse = await publicClient.GetAsync(
            "/api/v1/catalog/products/featured?pageSize=100");
        using var featuredJson = JsonDocument.Parse(await featuredResponse.Content.ReadAsStringAsync());
        var featuredIds = featuredJson.RootElement.GetProperty("data")
            .GetProperty("items").EnumerateArray()
            .Select(item => item.GetProperty("id").GetInt32()).ToList();
        Assert.True(featuredIds.IndexOf(featuredNewId) < featuredIds.IndexOf(featuredOldId));

        using var setFinalOffer = await admin.PatchAsJsonAsync(
            $"/api/v1/admin/catalog/products/{topProductId}/offer",
            new { discountPercent = 25m });
        Assert.Equal(HttpStatusCode.OK, setFinalOffer.StatusCode);
        using var offersResponse = await publicClient.GetAsync(
            "/api/v1/catalog/products/offers?pageSize=100");
        using var offersJson = JsonDocument.Parse(await offersResponse.Content.ReadAsStringAsync());
        var offeredProduct = offersJson.RootElement.GetProperty("data")
            .GetProperty("items").EnumerateArray()
            .Single(item => item.GetProperty("id").GetInt32() == topProductId);
        Assert.Equal(75m, offeredProduct.GetProperty("discountedPrice").GetDecimal());
    }

    [PostgresFact]
    public async Task ConfiguredBootstrapAdminCanLoginAndSeedingIsIdempotent()
    {
        await MigrateTestDatabaseAsync();
        var phone = NewPhone();
        const string password = "Test-only-admin-password";
        using var factory = new TestApiFactory(new Dictionary<string, string?>
        {
            ["Admin:SeedPhone"] = phone,
            ["Admin:SeedPassword"] = password
        });
        using var client = factory.CreateClient();

        using var login = await client.PostAsJsonAsync("/api/v1/identity/login", new
        {
            login = phone,
            password
        });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        using var loginJson = JsonDocument.Parse(await login.Content.ReadAsStringAsync());
        var accessToken = loginJson.RootElement.GetProperty("data")
            .GetProperty("accessToken").GetString();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", accessToken);
        using var settings = await client.GetAsync("/api/v1/admin/settings");
        Assert.Equal(HttpStatusCode.OK, settings.StatusCode);

        var configuration = factory.Services.GetRequiredService<IConfiguration>();
        await AdminUserSeeder.SeedAsync(factory.Services, configuration);
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        Assert.Equal(1, await database.AdminUsers.CountAsync(admin => admin.Phone == phone));
    }

    [PostgresFact]
    public async Task BootstrapAdminIsNotCreatedWhenEitherOwnerSettingIsMissing()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        var phoneOnlyConfiguration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Admin:SeedPhone"] = phone
            })
            .Build();
        var passwordOnlyConfiguration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Admin:SeedPassword"] = "Test-only-admin-password"
            })
            .Build();

        await AdminUserSeeder.SeedAsync(factory.Services, phoneOnlyConfiguration);
        await AdminUserSeeder.SeedAsync(factory.Services, passwordOnlyConfiguration);

        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        Assert.False(await database.AdminUsers.AnyAsync(admin => admin.Phone == phone));
    }

    private static async Task<TestApiFactory> CreateInitializedFactoryAsync()
    {
        var factory = new TestApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        await database.Database.MigrateAsync();
        return factory;
    }

    private static async Task MigrateTestDatabaseAsync()
    {
        var connection = Environment.GetEnvironmentVariable("MARKETPLATFORM_TEST_CONNECTION");
        var options = new DbContextOptionsBuilder<MarketDbContext>()
            .UseNpgsql(connection)
            .Options;
        await using var database = new MarketDbContext(options);
        await database.Database.MigrateAsync();
    }

    private static HttpClient CreateAuthenticatedClient(
        TestApiFactory factory,
        string role,
        int userId = 123,
        string phone = "+201012345678")
    {
        var token = factory.Services.GetRequiredService<ITokenService>()
            .Issue(userId, role, phone);
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token.AccessToken);
        return client;
    }

    private static Order MakeOrder(Customer? customer, int zoneId, string suffix)
    {
        var sequence = Random.Shared.Next(100_000, 999_999);
        return new Order
        {
            OrderNumber = $"MP-2026-{sequence:D6}-{suffix}",
            Customer = customer,
            CustomerNameSnapshot = customer?.Name ?? "Rail test",
            CustomerPhoneSnapshot = customer?.Phone ?? NewPhone(),
            AddressSnapshot = "{}",
            ZoneId = zoneId,
            DeliveryType = DeliveryType.Asap,
            Status = OrderStatus.PendingConfirmation
        };
    }

    private static Product MakeProduct(Category category, string suffix, decimal price) =>
        new()
        {
            Category = category,
            NameAr = $"منتج {suffix} {Guid.NewGuid():N}",
            PricingType = PricingType.Fixed,
            Unit = ProductUnit.Piece,
            PricePerUnit = price,
            IsActive = true,
            IsAvailable = true
        };

    private static string NewPhone() =>
        $"+2010{Random.Shared.Next(0, 100_000_000):D8}";
}
