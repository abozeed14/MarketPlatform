using MarketPlatform.Domain.Common;
using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;

namespace MarketPlatform.Application.Notifications;

public interface ITelegramSender
{
    Task<TelegramSendResult> SendAsync(
        string chatId,
        string message,
        CancellationToken cancellationToken = default);
}

public sealed record TelegramSendResult(bool IsSuccess, string? Error = null)
{
    public static TelegramSendResult Success() => new(true);
    public static TelegramSendResult Failure(string error) => new(false, error);
}

public interface ITelegramNotificationSettings
{
    string? AdminChatId { get; }
}

public interface ITelegramNotificationProcessor
{
    Task ProcessDueNotificationsAsync(CancellationToken cancellationToken);
}

public interface INotificationService
{
    Task<Result<PagedResult<TelegramNotificationDto>>> ListAsync(
        PaginationParams pagination,
        TelegramNotificationStatus? status,
        string? orderNumber,
        CancellationToken cancellationToken = default);

    Task<Result<TelegramNotificationDto>> RetryAsync(
        int id,
        CancellationToken cancellationToken = default);
}
