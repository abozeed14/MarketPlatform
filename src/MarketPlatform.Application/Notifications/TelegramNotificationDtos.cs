using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Notifications;

public sealed record TelegramNotificationDto(
    int Id,
    string OrderNumber,
    TelegramNotificationStatus Status,
    int RetryCount,
    DateTime? NextRetryAt,
    DateTime? SentAt);
