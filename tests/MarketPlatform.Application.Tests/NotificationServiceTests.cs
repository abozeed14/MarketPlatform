using MarketPlatform.Application.Notifications;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Notifications;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace MarketPlatform.Application.Tests;

public sealed class NotificationServiceTests
{
    [Fact]
    public async Task FailedSendSchedulesRetryAndLeavesOrderPendingConfirmation()
    {
        await using var database = CreateDatabase();
        var (order, notification) = await SeedNotificationAsync(database);
        var now = new DateTimeOffset(2026, 12, 3, 10, 0, 0, TimeSpan.Zero);
        var sender = new StubTelegramSender(TelegramSendResult.Failure("not configured"));
        var processor = CreateProcessor(database, sender, now);

        await processor.ProcessDueNotificationsAsync(CancellationToken.None);

        Assert.Equal(1, sender.Calls);
        Assert.Equal(TelegramNotificationStatus.Failed, notification.Status);
        Assert.Equal(1, notification.RetryCount);
        Assert.Equal(now.AddMinutes(1).UtcDateTime, notification.NextRetryAt);
        Assert.Equal(OrderStatus.PendingConfirmation, order.Status);
    }

    [Fact]
    public async Task ThreeFailedAttemptsRemainFailedAndAreNotAutomaticallyRetriedAgain()
    {
        await using var database = CreateDatabase();
        var (_, notification) = await SeedNotificationAsync(database);
        var now = new DateTimeOffset(2026, 12, 3, 10, 0, 0, TimeSpan.Zero);
        var sender = new StubTelegramSender(TelegramSendResult.Failure("send failed"));
        var processor = CreateProcessor(database, sender, now);

        for (var attempt = 0; attempt < 3; attempt++)
        {
            if (attempt > 0)
            {
                notification.NextRetryAt = now.AddMinutes(-1).UtcDateTime;
                await database.SaveChangesAsync();
            }

            await processor.ProcessDueNotificationsAsync(CancellationToken.None);
        }

        await processor.ProcessDueNotificationsAsync(CancellationToken.None);

        Assert.Equal(3, sender.Calls);
        Assert.Equal(TelegramNotificationStatus.Failed, notification.Status);
        Assert.Equal(3, notification.RetryCount);
        Assert.Equal(now.AddMinutes(15).UtcDateTime, notification.NextRetryAt);
    }

    [Fact]
    public async Task SuccessfulSendMarksNotificationSent()
    {
        await using var database = CreateDatabase();
        var (_, notification) = await SeedNotificationAsync(database);
        var now = new DateTimeOffset(2026, 12, 3, 10, 0, 0, TimeSpan.Zero);
        var sender = new StubTelegramSender(TelegramSendResult.Success());

        await CreateProcessor(database, sender, now)
            .ProcessDueNotificationsAsync(CancellationToken.None);

        Assert.Equal(1, sender.Calls);
        Assert.Equal(TelegramNotificationStatus.Sent, notification.Status);
        Assert.Equal(now.UtcDateTime, notification.SentAt);
        Assert.Null(notification.NextRetryAt);
    }

    [Fact]
    public async Task AdminRetryPreservesFailureCountAndSentRowConflicts()
    {
        await using var database = CreateDatabase();
        var (_, notification) = await SeedNotificationAsync(database);
        notification.Status = TelegramNotificationStatus.Failed;
        notification.RetryCount = 3;
        await database.SaveChangesAsync();
        var now = new DateTimeOffset(2026, 12, 3, 10, 0, 0, TimeSpan.Zero);
        var service = new NotificationService(
            database, new FixedTimeProvider(now));

        var requeued = await service.RetryAsync(notification.Id);

        Assert.True(requeued.IsSuccess);
        Assert.Equal(TelegramNotificationStatus.Pending, requeued.Value!.Status);
        Assert.Equal(3, requeued.Value.RetryCount);
        Assert.Equal(now.UtcDateTime, requeued.Value.NextRetryAt);

        notification.Status = TelegramNotificationStatus.Sent;
        await database.SaveChangesAsync();
        var conflict = await service.RetryAsync(notification.Id);

        Assert.False(conflict.IsSuccess);
        Assert.Equal("CONFLICT", conflict.ErrorCode);
    }

    private static OrderingTestDbContext CreateDatabase()
    {
        var options = new DbContextOptionsBuilder<OrderingTestDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new OrderingTestDbContext(options);
    }

    private static async Task<(Order Order, TelegramNotification Notification)> SeedNotificationAsync(
        OrderingTestDbContext database)
    {
        var order = new Order
        {
            OrderNumber = $"MP-2026-{Random.Shared.Next(0, 1_000_000):D6}",
            CustomerNameSnapshot = "Notification test",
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
            ChatId = "test-chat",
            MessageText = "طلب جديد",
            Status = TelegramNotificationStatus.Pending
        };
        database.TelegramNotifications.Add(notification);
        await database.SaveChangesAsync();
        return (order, notification);
    }

    private static TelegramNotificationProcessor CreateProcessor(
        OrderingTestDbContext database,
        StubTelegramSender sender,
        DateTimeOffset now) =>
        new(database, sender, new FixedTimeProvider(now),
            NullLogger<TelegramNotificationProcessor>.Instance);

    private sealed class StubTelegramSender(TelegramSendResult result) : ITelegramSender
    {
        public int Calls { get; private set; }

        public Task<TelegramSendResult> SendAsync(
            string chatId,
            string message,
            CancellationToken cancellationToken = default)
        {
            Calls++;
            return Task.FromResult(result);
        }
    }

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }
}
