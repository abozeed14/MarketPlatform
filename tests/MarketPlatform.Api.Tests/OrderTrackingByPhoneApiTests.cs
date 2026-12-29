using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using MarketPlatform.Api.Common;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Ordering;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace MarketPlatform.Api.Tests;

[CollectionDefinition("Order tracking by phone PostgreSQL tests", DisableParallelization = true)]
public sealed class OrderTrackingByPhoneCollection
{
}

[Collection("Order tracking by phone PostgreSQL tests")]
public sealed class OrderTrackingByPhoneApiTests
{
    [PostgresFact]
    public async Task GuestPhoneReturnsOnlyLatestOrderStatusAndTotal()
    {
        using var factory = new TestApiFactory();
        var phone = NewPhone();
        var scheduledFor = new DateTime(2026, 12, 21, 12, 0, 0, DateTimeKind.Utc);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();
            var zoneId = await SeedZoneAsync(database);
            // Inserted first, so it is the older of the two; CreatedAt is stamped
            // by the audit hook on save.
            database.Orders.Add(new Order
            {
                OrderNumber = $"MP-2098-{Random.Shared.Next(0, 1_000_000):D6}",
                CustomerNameSnapshot = "عميل قديم",
                CustomerPhoneSnapshot = phone,
                AddressSnapshot = "{\"details\":\"شارع قديم\"}",
                ZoneId = zoneId,
                DeliveryType = DeliveryType.Asap,
                Total = 40m,
                EstimatedTotal = 40m,
                FinalTotal = 40m,
                Status = OrderStatus.Completed,
                CustomerNotes = "ملاحظة داخلية لا يجب أن تظهر"
            });
            await database.SaveChangesAsync();
            // Inserted second, so it is the latest one the lookup must return.
            database.Orders.Add(new Order
            {
                OrderNumber = $"MP-2098-{Random.Shared.Next(0, 1_000_000):D6}",
                CustomerNameSnapshot = "عميل جديد",
                CustomerPhoneSnapshot = phone,
                AddressSnapshot = "{\"details\":\"شارع جديد\"}",
                ZoneId = zoneId,
                DeliveryType = DeliveryType.Scheduled,
                Total = 137.5m,
                EstimatedTotal = 137.5m,
                FinalTotal = 137.5m,
                ScheduledFor = scheduledFor,
                Status = OrderStatus.Scheduled
            });
            await database.SaveChangesAsync();
        }

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/orders/track-by-phone", new { phone });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;
        Assert.True(root.GetProperty("success").GetBoolean());
        var data = root.GetProperty("data");
        Assert.Equal("GuestLatestOrder", data.GetProperty("result").GetString());

        var order = data.GetProperty("order");
        Assert.Equal((int)OrderStatus.Scheduled, order.GetProperty("status").GetInt32());
        Assert.Equal(137.5m, order.GetProperty("total").GetDecimal());
        Assert.Equal((int)DeliveryType.Scheduled, order.GetProperty("deliveryType").GetInt32());
        Assert.Equal(scheduledFor, order.GetProperty("scheduledFor").GetDateTime());
        Assert.True(order.GetProperty("createdAt").GetDateTime() > DateTime.UtcNow.AddMinutes(-1));

        // Never leak lines, address, name, notes or the order number.
        var forbidden = new[]
        {
            "items", "address", "customerName", "customerPhone", "orderNote", "notes", "orderNumber"
        };
        foreach (var property in order.EnumerateObject())
            Assert.DoesNotContain(property.Name, forbidden);
        Assert.DoesNotContain(
            "items", data.EnumerateObject().Select(property => property.Name));
    }

    [PostgresFact]
    public async Task RegisteredPhoneReturnsNoOrderData()
    {
        using var factory = new TestApiFactory();
        var phone = NewPhone();

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();
            var zoneId = await SeedZoneAsync(database);
            database.Customers.Add(new Customer
            {
                Phone = phone,
                Name = "عميل مسجل",
                IsGuest = false,
                PasswordHash = "test-hash"
            });
            // The phone even has an order, yet no order data must be returned.
            database.Orders.Add(new Order
            {
                OrderNumber = $"MP-2098-{Random.Shared.Next(0, 1_000_000):D6}",
                CustomerNameSnapshot = "عميل مسجل",
                CustomerPhoneSnapshot = phone,
                AddressSnapshot = "{\"details\":\"شارع مسجل\"}",
                ZoneId = zoneId,
                DeliveryType = DeliveryType.Asap,
                Total = 55m,
                EstimatedTotal = 55m,
                FinalTotal = 55m,
                Status = OrderStatus.PendingConfirmation
            });
            await database.SaveChangesAsync();
        }

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/orders/track-by-phone", new { phone });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var data = document.RootElement.GetProperty("data");
        Assert.Equal("Registered", data.GetProperty("result").GetString());
        Assert.Equal(JsonValueKind.Null, data.GetProperty("order").ValueKind);
    }

    [PostgresFact]
    public async Task UnknownPhoneReturnsNotFound()
    {
        using var factory = new TestApiFactory();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();
        }

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/orders/track-by-phone", new { phone = NewPhone() });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.False(document.RootElement.GetProperty("success").GetBoolean());
        Assert.Contains(
            "NOT_FOUND",
            document.RootElement.GetProperty("errors")
                .EnumerateArray().Select(error => error.GetString()));
    }

    [PostgresFact]
    public async Task RateLimitTripsAfterConfiguredAttempts()
    {
        using var factory = new TestApiFactory();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();
        }

        using var client = factory.CreateClient();
        var phone = NewPhone();

        // Within budget each attempt resolves to NOT_FOUND (no account, no orders).
        for (var attempt = 1; attempt <= PhoneLookupThrottle.PermitLimit; attempt++)
        {
            using var allowed = await client.PostAsJsonAsync(
                "/api/v1/orders/track-by-phone", new { phone });
            Assert.Equal(HttpStatusCode.NotFound, allowed.StatusCode);
        }

        using var blocked = await client.PostAsJsonAsync(
            "/api/v1/orders/track-by-phone", new { phone });
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        using var blockedDocument = JsonDocument.Parse(await blocked.Content.ReadAsStringAsync());
        Assert.Contains(
            "RATE_LIMITED",
            blockedDocument.RootElement.GetProperty("errors")
                .EnumerateArray().Select(error => error.GetString()));
    }

    private static async Task<int> SeedZoneAsync(MarketDbContext database)
    {
        var zone = new Zone { Name = $"Tracking test {Guid.NewGuid():N}", DeliveryFee = 15m };
        database.Zones.Add(zone);
        await database.SaveChangesAsync();
        return zone.Id;
    }

    private static string NewPhone() =>
        $"+2010{Random.Shared.Next(0, 100_000_000):D8}";
}
