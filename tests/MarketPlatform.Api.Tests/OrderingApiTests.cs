using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Notifications;
using MarketPlatform.Domain.Ordering;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace MarketPlatform.Api.Tests;

public sealed class OrderingApiTests
{
    [PostgresFact]
    public async Task GuestOrderIsSnapshottedAndTrackingRequiresMatchingPhone()
    {
        using var factory = new TestApiFactory();
        int productId;
        int unavailableProductId;
        int zoneId;
        int fullSlotId;
        DateOnly tomorrow;
        var phone = $"+2010{Random.Shared.Next(10_000_000, 99_999_999)}";

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();
            var timeZone = GetCairoTimeZone();
            tomorrow = DateOnly.FromDateTime(
                TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, timeZone)).AddDays(1);
            var zone = new Zone { Name = $"Ordering test {Guid.NewGuid():N}", DeliveryFee = 17m };
            var category = new Category
            {
                NameAr = $"اختبار {Guid.NewGuid():N}",
                SortOrder = 1,
                IsActive = true
            };
            var product = new Product
            {
                Category = category,
                NameAr = $"منتج اختبار {Guid.NewGuid():N}",
                PricingType = MarketPlatform.Domain.Common.PricingType.Fixed,
                Unit = ProductUnit.Piece,
                PricePerUnit = 40m,
                IsActive = true,
                IsAvailable = true
            };
            var unavailableProduct = new Product
            {
                Category = category,
                NameAr = $"منتج غير متاح {Guid.NewGuid():N}",
                PricingType = MarketPlatform.Domain.Common.PricingType.Fixed,
                Unit = ProductUnit.Piece,
                PricePerUnit = 35m,
                IsActive = true,
                IsAvailable = false
            };
            var fullSlotTemplate = new DeliverySlotTemplate
            {
                Label = "Test full slot",
                StartTime = new TimeOnly(18, 0),
                EndTime = new TimeOnly(20, 0),
                MaxOrdersPerSlot = 10,
                IsActive = true
            };
            database.Zones.Add(zone);
            database.Categories.Add(category);
            database.Products.Add(product);
            database.Products.Add(unavailableProduct);
            database.DeliverySlotTemplates.Add(fullSlotTemplate);
            await database.SaveChangesAsync();
            var fullSlot = new DeliverySlotInstance
            {
                TemplateId = fullSlotTemplate.Id,
                SlotDate = tomorrow,
                ReservedCount = 10,
                IsFull = true
            };
            database.DeliverySlotInstances.Add(fullSlot);
            await database.SaveChangesAsync();
            productId = product.Id;
            unavailableProductId = unavailableProduct.Id;
            zoneId = zone.Id;
            fullSlotId = fullSlot.Id;
        }

        using var client = factory.CreateClient();
        using var createResponse = await client.PostAsJsonAsync("/api/v1/orders", new
        {
            phone,
            name = "Ordering API test",
            address = new { zoneId, details = "Test address" },
            deliveryType = 0,
            items = new[] { new { productId, quantity = 2 } }
        });
        using var createdDocument =
            JsonDocument.Parse(await createResponse.Content.ReadAsStringAsync());
        var created = createdDocument.RootElement;
        Assert.Equal(HttpStatusCode.Created, createResponse.StatusCode);
        Assert.True(created.GetProperty("success").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(created.GetProperty("traceId").GetString()));
        var createdOrder = created.GetProperty("data");
        var orderNumber = createdOrder.GetProperty("orderNumber").GetString()!;
        Assert.StartsWith("MP-", orderNumber);
        var expectedTotal = createdOrder.GetProperty("currentTotal").GetDecimal();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var notification = await database.TelegramNotifications
                .Include(item => item.Order)
                .SingleAsync(item => item.Order.OrderNumber == orderNumber);
            Assert.Equal(TelegramNotificationStatus.Pending, notification.Status);
            Assert.Equal(0, notification.RetryCount);
            Assert.Contains(orderNumber, notification.MessageText);
            Assert.Contains(phone, notification.MessageText);
        }

        var unavailablePhone = $"+2010{Random.Shared.Next(10_000_000, 99_999_999)}";
        using var unavailableResponse = await client.PostAsJsonAsync("/api/v1/orders", new
        {
            phone = unavailablePhone,
            name = "Ordering unavailable-product test",
            address = new { zoneId, details = "Test address" },
            deliveryType = 0,
            items = new[] { new { productId = unavailableProductId, quantity = 1 } }
        });
        using var unavailableDocument =
            JsonDocument.Parse(await unavailableResponse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.Conflict, unavailableResponse.StatusCode);
        Assert.Contains(
            "PRODUCT_UNAVAILABLE",
            unavailableDocument.RootElement.GetProperty("errors")
                .EnumerateArray().Select(error => error.GetString()));
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            Assert.False(await database.TelegramNotifications
                .Include(item => item.Order)
                .AnyAsync(item => item.Order.CustomerPhoneSnapshot == unavailablePhone));
        }

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var product = await database.Products.SingleAsync(item => item.Id == productId);
            product.PricePerUnit = 999m;
            await database.SaveChangesAsync();
        }

        using var trackResponse = await client.GetAsync(
            $"/api/v1/orders/{orderNumber}?phone={Uri.EscapeDataString(phone)}");
        using var trackedDocument = JsonDocument.Parse(await trackResponse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, trackResponse.StatusCode);
        Assert.Equal(
            expectedTotal,
            trackedDocument.RootElement.GetProperty("data").GetProperty("currentTotal").GetDecimal());

        using var wrongPhoneResponse = await client.GetAsync(
            $"/api/v1/orders/{orderNumber}?phone=%2B201099999999");
        using var wrongPhoneDocument =
            JsonDocument.Parse(await wrongPhoneResponse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NotFound, wrongPhoneResponse.StatusCode);
        Assert.Contains(
            "NOT_FOUND",
            wrongPhoneDocument.RootElement.GetProperty("errors")
                .EnumerateArray().Select(error => error.GetString()));

        var dateText = tomorrow.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        using var slotsResponse = await client.GetAsync(
            $"/api/v1/orders/available-slots?date={dateText}");
        using var slotsDocument = JsonDocument.Parse(await slotsResponse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, slotsResponse.StatusCode);
        Assert.DoesNotContain(
            slotsDocument.RootElement.GetProperty("data").EnumerateArray(),
            slot => slot.GetProperty("slotId").GetInt32() == fullSlotId);

        using var unauthenticatedAdminResponse = await client.GetAsync("/api/v1/admin/orders");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthenticatedAdminResponse.StatusCode);
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var customerToken = tokenService.Issue(123, "Customer", phone);
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", customerToken.AccessToken);
        using var customerAdminResponse = await client.GetAsync("/api/v1/admin/orders");
        Assert.Equal(HttpStatusCode.Forbidden, customerAdminResponse.StatusCode);
    }

    [PostgresFact]
    public async Task AdminCanRequeueFailedNotificationAndCannotRetrySentNotification()
    {
        using var factory = new TestApiFactory();
        int notificationId;
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();
            var order = new Order
            {
                OrderNumber = $"MP-2099-{Random.Shared.Next(0, 1_000_000):D6}",
                CustomerNameSnapshot = "Notification endpoint test",
                CustomerPhoneSnapshot = "+201012345678",
                AddressSnapshot = "{}",
                ZoneId = 1,
                DeliveryType = DeliveryType.Asap,
                Total = 125m,
                EstimatedTotal = 125m,
                Status = OrderStatus.PendingConfirmation
            };
            var notification = new TelegramNotification
            {
                Order = order,
                ChatId = "test-private-chat",
                MessageText = "طلب جديد",
                Status = TelegramNotificationStatus.Failed,
                RetryCount = 3,
                NextRetryAt = DateTime.UtcNow.AddMinutes(-1)
            };
            database.TelegramNotifications.Add(notification);
            await database.SaveChangesAsync();
            notificationId = notification.Id;
        }

        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var staffToken = tokenService.Issue(19, "Staff", "+201099999999");
        client.DefaultRequestHeaders.Authorization =
            new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", staffToken.AccessToken);

        using var listResponse = await client.GetAsync("/api/v1/admin/notifications");
        Assert.Equal(HttpStatusCode.OK, listResponse.StatusCode);
        using var listJson = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync());
        var firstNotification = listJson.RootElement.GetProperty("data")
            .GetProperty("items").EnumerateArray().Single();
        Assert.Equal(notificationId, firstNotification.GetProperty("id").GetInt32());
        Assert.False(firstNotification.TryGetProperty("chatId", out _));
        Assert.False(firstNotification.TryGetProperty("botToken", out _));

        using var retryResponse = await client.PostAsync(
            $"/api/v1/admin/notifications/{notificationId}/retry", content: null);
        Assert.Equal(HttpStatusCode.OK, retryResponse.StatusCode);
        using var retryJson = JsonDocument.Parse(await retryResponse.Content.ReadAsStringAsync());
        var retryDto = retryJson.RootElement.GetProperty("data");
        Assert.Equal(
            (int)TelegramNotificationStatus.Pending,
            retryDto.GetProperty("status").GetInt32());
        Assert.Equal(3, retryDto.GetProperty("retryCount").GetInt32());
        Assert.True(retryDto.GetProperty("nextRetryAt").GetDateTime() <= DateTime.UtcNow);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var notification = await database.TelegramNotifications
                .SingleAsync(item => item.Id == notificationId);
            notification.Status = TelegramNotificationStatus.Sent;
            notification.SentAt = DateTime.UtcNow;
            await database.SaveChangesAsync();
        }

        using var sentRetryResponse = await client.PostAsync(
            $"/api/v1/admin/notifications/{notificationId}/retry", content: null);
        Assert.Equal(HttpStatusCode.Conflict, sentRetryResponse.StatusCode);
        using var sentRetryJson =
            JsonDocument.Parse(await sentRetryResponse.Content.ReadAsStringAsync());
        Assert.Contains(
            "CONFLICT",
            sentRetryJson.RootElement.GetProperty("errors")
                .EnumerateArray().Select(error => error.GetString()));
    }

    private static TimeZoneInfo GetCairoTimeZone()
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById("Africa/Cairo");
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time");
        }
    }
}
