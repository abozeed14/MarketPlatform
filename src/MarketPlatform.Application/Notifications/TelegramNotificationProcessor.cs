using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Notifications;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace MarketPlatform.Application.Notifications;

public sealed class TelegramNotificationProcessor : ITelegramNotificationProcessor
{
    private const int MaxAutomaticAttempts = 3;
    private readonly IApplicationDbContext _database;
    private readonly ITelegramSender _sender;
    private readonly TimeProvider _timeProvider;
    private readonly ILogger<TelegramNotificationProcessor> _logger;

    public TelegramNotificationProcessor(
        IApplicationDbContext database,
        ITelegramSender sender,
        TimeProvider timeProvider,
        ILogger<TelegramNotificationProcessor> logger)
    {
        _database = database;
        _sender = sender;
        _timeProvider = timeProvider;
        _logger = logger;
    }

    public async Task ProcessDueNotificationsAsync(CancellationToken cancellationToken)
    {
        var now = _timeProvider.GetUtcNow().UtcDateTime;
        var notifications = await _database.TelegramNotifications
            .Include(notification => notification.Order)
            .Where(notification =>
                notification.Status == TelegramNotificationStatus.Pending ||
                notification.Status == TelegramNotificationStatus.Failed &&
                notification.RetryCount < MaxAutomaticAttempts &&
                notification.NextRetryAt <= now)
            .OrderBy(notification => notification.CreatedAt)
            .Take(50)
            .ToListAsync(cancellationToken);

        foreach (var notification in notifications)
        {
            cancellationToken.ThrowIfCancellationRequested();
            TelegramSendResult result;
            try
            {
                result = await _sender.SendAsync(
                    notification.ChatId,
                    notification.MessageText,
                    cancellationToken);
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception exception)
            {
                await RecordFailureAndLogAsync(
                    notification, now, exception.GetType().Name, cancellationToken);
                continue;
            }

            if (result.IsSuccess)
            {
                notification.Status = TelegramNotificationStatus.Sent;
                notification.SentAt = _timeProvider.GetUtcNow().UtcDateTime;
                notification.NextRetryAt = null;
                try
                {
                    await _database.SaveChangesAsync(cancellationToken);
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    throw;
                }
                catch (Exception exception)
                {
                    _logger.LogWarning(
                        "Telegram notification update failed for order {OrderNumber}: {Error}",
                        notification.Order.OrderNumber,
                        exception.GetType().Name);
                }

                continue;
            }

            await RecordFailureAndLogAsync(
                notification,
                now,
                result.Error ?? "Telegram send failed",
                cancellationToken);
        }
    }

    private async Task RecordFailureAndLogAsync(
        TelegramNotification notification,
        DateTime now,
        string error,
        CancellationToken cancellationToken)
    {
        notification.RetryCount++;
        notification.Status = TelegramNotificationStatus.Failed;
        notification.NextRetryAt = now.Add(notification.RetryCount switch
        {
            1 => TimeSpan.FromMinutes(1),
            2 => TimeSpan.FromMinutes(5),
            _ => TimeSpan.FromMinutes(15)
        });
        try
        {
            await _database.SaveChangesAsync(cancellationToken);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            error = exception.GetType().Name;
        }

        _logger.LogWarning(
            "Telegram notification failed for order {OrderNumber}: {Error}",
            notification.Order.OrderNumber,
            error);
    }

}
