using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Notifications;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Notifications;

public sealed class NotificationService : INotificationService
{
    private readonly IApplicationDbContext _database;
    private readonly TimeProvider _timeProvider;

    public NotificationService(IApplicationDbContext database, TimeProvider timeProvider)
    {
        _database = database;
        _timeProvider = timeProvider;
    }

    public async Task<Result<PagedResult<TelegramNotificationDto>>> ListAsync(
        PaginationParams pagination,
        TelegramNotificationStatus? status,
        string? orderNumber,
        CancellationToken cancellationToken = default)
    {
        var query = _database.TelegramNotifications.AsNoTracking()
            .Join(
                _database.Orders.AsNoTracking(),
                notification => notification.OrderId,
                order => order.Id,
                (notification, order) => new { Notification = notification, order.OrderNumber });

        if (status.HasValue)
            query = query.Where(item => item.Notification.Status == status.Value);
        if (!string.IsNullOrWhiteSpace(orderNumber))
        {
            var search = orderNumber.Trim();
            query = query.Where(item => item.OrderNumber == search);
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(item => item.Notification.CreatedAt)
            .ThenByDescending(item => item.Notification.Id)
            .Skip((pagination.Page - 1) * pagination.PageSize)
            .Take(pagination.PageSize)
            .Select(item => new TelegramNotificationDto(
                item.Notification.Id,
                item.OrderNumber,
                item.Notification.Status,
                item.Notification.RetryCount,
                item.Notification.NextRetryAt,
                item.Notification.SentAt))
            .ToListAsync(cancellationToken);

        return Result<PagedResult<TelegramNotificationDto>>.Success(
            new PagedResult<TelegramNotificationDto>
            {
                Items = items,
                Page = pagination.Page,
                PageSize = pagination.PageSize,
                TotalCount = totalCount
            });
    }

    public async Task<Result<TelegramNotificationDto>> RetryAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var notification = await _database.TelegramNotifications
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
        if (notification is null)
            return Result<TelegramNotificationDto>.Failure(
                "NOT_FOUND", "الإشعار غير موجود", ["NOT_FOUND"]);

        if (notification.Status != TelegramNotificationStatus.Failed)
            return Result<TelegramNotificationDto>.Failure(
                "CONFLICT", "لا يمكن إعادة محاولة هذا الإشعار", ["CONFLICT"]);

        var orderNumber = await _database.Orders
            .Where(order => order.Id == notification.OrderId)
            .Select(order => order.OrderNumber)
            .SingleAsync(cancellationToken);

        notification.Status = TelegramNotificationStatus.Pending;
        notification.NextRetryAt = _timeProvider.GetUtcNow().UtcDateTime;
        await _database.SaveChangesAsync(cancellationToken);

        return Result<TelegramNotificationDto>.Success(ToDto(notification, orderNumber));
    }

    private static TelegramNotificationDto ToDto(
        TelegramNotification notification,
        string orderNumber) =>
        new(
            notification.Id,
            orderNumber,
            notification.Status,
            notification.RetryCount,
            notification.NextRetryAt,
            notification.SentAt);
}
