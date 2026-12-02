using System.Text.Json;
using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Identity;
using MarketPlatform.Application.Notifications;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace MarketPlatform.Application.Ordering;

public sealed partial class OrderingService : IOrderingService
{
    private readonly IOrderingDbContext _db;
    private readonly ITelegramNotificationSettings _notificationSettings;
    private readonly TimeProvider _timeProvider;
    private readonly ILogger<OrderingService> _logger;

    public OrderingService(
        IOrderingDbContext db,
        ITelegramNotificationSettings notificationSettings,
        TimeProvider timeProvider,
        ILogger<OrderingService>? logger = null)
    {
        _db = db;
        _notificationSettings = notificationSettings;
        _timeProvider = timeProvider;
        _logger = logger ?? NullLogger<OrderingService>.Instance;
    }

    private DateTime UtcNow => _timeProvider.GetUtcNow().UtcDateTime;

    private static Result<T> NotFound<T>() =>
        Result<T>.Failure("NOT_FOUND", "العنصر غير موجود", ["NOT_FOUND"]);

    private static Result<T> Conflict<T>() =>
        Result<T>.Failure("CONFLICT", "لا يمكن تنفيذ الإجراء على الحالة الحالية", ["CONFLICT"]);

    private static Result<T> ProductUnavailable<T>() =>
        Result<T>.Failure("PRODUCT_UNAVAILABLE", "أحد المنتجات غير متاح حالياً", ["PRODUCT_UNAVAILABLE"]);

    private static Result<T> SlotUnavailable<T>() =>
        Result<T>.Failure("SLOT_UNAVAILABLE", "موعد التوصيل غير متاح", ["SLOT_UNAVAILABLE"]);

    private static Result<T> SlotFull<T>() =>
        Result<T>.Failure("SLOT_FULL", "اكتمل عدد الطلبات لهذا الموعد", ["SLOT_FULL"]);

    private static Result<T> ValidationFailure<T>(string message) =>
        Result<T>.Failure("VALIDATION_ERROR", message, ["VALIDATION_ERROR"]);

    private static decimal Money(decimal value) =>
        decimal.Round(value, 2, MidpointRounding.AwayFromZero);

    private static TimeZoneInfo CairoTimeZone
    {
        get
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

    private DateTime CairoNow => TimeZoneInfo.ConvertTimeFromUtc(UtcNow, CairoTimeZone);

    private static DateTime ToUtc(DateOnly date, TimeOnly time)
    {
        var local = DateTime.SpecifyKind(date.ToDateTime(time), DateTimeKind.Unspecified);
        return TimeZoneInfo.ConvertTimeToUtc(local, CairoTimeZone);
    }

    private static bool TryNormalizePhone(string? phone, out string normalized) =>
        PhoneNumberNormalizer.TryNormalizeEgyptianMobile(phone, out normalized);

    private static OrderDto ToDto(Order order)
    {
        var address = JsonSerializer.Deserialize<OrderAddressSnapshot>(order.AddressSnapshot)
            ?? new OrderAddressSnapshot(null, order.ZoneId, string.Empty, order.AddressSnapshot);
        return new OrderDto(
            order.OrderNumber,
            order.CustomerNameSnapshot,
            order.CustomerPhoneSnapshot,
            order.Status,
            order.PaymentStatus,
            order.DeliveryType,
            order.Items.OrderBy(item => item.Id).Select(item => new OrderItemDto(
                item.Id,
                item.ProductId,
                item.ProductNameSnapshot,
                item.Qty,
                item.RequestedWeightKg,
                item.ActualWeightKg,
                item.UnitPriceSnapshot,
                item.EstimatedPrice,
                item.FinalPrice,
                item.ItemNote,
                item.IsSubstituted)).ToList(),
            order.Subtotal,
            order.DeliveryFee,
            order.EstimatedTotal,
            order.Total,
            order.FinalTotal,
            address,
            order.DeliverySlotInstanceId,
            order.ScheduledFor,
            order.CustomerNotes,
            order.CreatedAt);
    }

    private static void RecalculateOrderTotals(Order order)
    {
        order.Subtotal = Money(order.Items.Sum(item => item.EstimatedPrice));
        order.EstimatedTotal = Money(order.Subtotal + order.DeliveryFee);
        order.Total = Money(order.Items.Sum(item =>
            item.ActualWeightKg.HasValue ? item.FinalPrice : item.EstimatedPrice) + order.DeliveryFee);

        var hasUnfixedWeight = order.Items.Any(item =>
            item.RequestedWeightKg.HasValue && !item.ActualWeightKg.HasValue);
        order.FinalTotal = hasUnfixedWeight ? null : order.Total;
    }

    private Result<OrderDto>? TransitionOrderStatusAsync(
        Order order,
        OrderStatus target,
        string actor,
        bool staffActor,
        string? reason = null)
    {
        var current = order.Status;
        var allowed = target == OrderStatus.Cancelled
            ? current == OrderStatus.PendingConfirmation ||
              (staffActor && current is OrderStatus.Scheduled or OrderStatus.InProgress)
            : (order.DeliveryType, current, target) switch
            {
                (DeliveryType.Asap, OrderStatus.PendingConfirmation, OrderStatus.InProgress) => true,
                (DeliveryType.Asap, OrderStatus.InProgress, OrderStatus.Completed) => true,
                (DeliveryType.Scheduled, OrderStatus.PendingConfirmation, OrderStatus.Scheduled) => true,
                (DeliveryType.Scheduled, OrderStatus.Scheduled, OrderStatus.InProgress) => true,
                (DeliveryType.Scheduled, OrderStatus.InProgress, OrderStatus.Completed) => true,
                _ => false
            };

        if (!allowed || (target == OrderStatus.Cancelled && string.IsNullOrWhiteSpace(reason)))
            return Conflict<OrderDto>();

        order.Status = target;
        _db.OrderStatusHistory.Add(new OrderStatusHistory
        {
            OrderId = order.Id,
            FromStatus = current,
            ToStatus = target,
            ChangedBy = actor,
            ChangedAt = UtcNow,
            Note = reason
        });
        _logger.LogInformation(
            "Order {OrderNumber} status changed from {FromStatus} to {ToStatus} by {Actor}",
            order.OrderNumber,
            current,
            target,
            actor);
        return null;
    }

    private async Task<Order?> FindOrderAsync(string orderNumber, CancellationToken cancellationToken) =>
        await _db.Orders
            .Include(order => order.Items)
            .FirstOrDefaultAsync(order => order.OrderNumber == orderNumber, cancellationToken);
}
