using System.Globalization;
using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Ordering;

public sealed partial class OrderingService
{
    public async Task<Result<PagedResult<OrderListItemDto>>> ListAdminOrdersAsync(
        PaginationParams pagination,
        OrderStatus? status,
        DateOnly? date,
        string? search,
        CancellationToken cancellationToken = default)
    {
        var query = _db.Orders.AsNoTracking().AsQueryable();
        if (status.HasValue)
            query = query.Where(order => order.Status == status.Value);
        if (date.HasValue)
        {
            var start = ToUtc(date.Value, TimeOnly.MinValue);
            var end = ToUtc(date.Value.AddDays(1), TimeOnly.MinValue);
            query = query.Where(order => order.CreatedAt >= start && order.CreatedAt < end);
        }
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(order =>
                order.OrderNumber.Contains(term) || order.CustomerPhoneSnapshot.Contains(term));
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(order => order.CreatedAt)
            .Skip((int)Math.Min((long)(pagination.Page - 1) * pagination.PageSize, int.MaxValue))
            .Take(pagination.PageSize)
            .Select(order => new OrderListItemDto(
                order.OrderNumber,
                order.CustomerNameSnapshot,
                order.CustomerPhoneSnapshot,
                order.Status,
                order.DeliveryType,
                order.Total,
                order.CreatedAt,
                order.ScheduledFor))
            .ToListAsync(cancellationToken);
        return Result<PagedResult<OrderListItemDto>>.Success(new PagedResult<OrderListItemDto>
        {
            Items = items,
            Page = pagination.Page,
            PageSize = pagination.PageSize,
            TotalCount = totalCount
        });
    }

    public async Task<Result<OrderDto>> GetAdminOrderAsync(
        string orderNumber,
        CancellationToken cancellationToken = default)
    {
        var order = await FindOrderAsync(orderNumber, cancellationToken);
        return order is null
            ? NotFound<OrderDto>()
            : Result<OrderDto>.Success(ToDto(order));
    }

    public async Task<Result<OrderDto>> ConfirmOrderAsync(
        string orderNumber,
        string actor,
        CancellationToken cancellationToken = default)
    {
        var order = await _db.Orders.AsNoTracking()
            .FirstOrDefaultAsync(candidate => candidate.OrderNumber == orderNumber, cancellationToken);
        if (order is null)
            return NotFound<OrderDto>();

        var target = order.DeliveryType == DeliveryType.Scheduled
            ? OrderStatus.Scheduled
            : OrderStatus.InProgress;
        return await TransitionOrderStatusAsync(orderNumber, target, actor, cancellationToken);
    }

    public async Task<Result<OrderDto>> TransitionOrderStatusAsync(
        string orderNumber,
        OrderStatus status,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (!Enum.IsDefined(status) || status == OrderStatus.Cancelled)
            return ValidationFailure<OrderDto>("استخدم مسار الإلغاء لإلغاء الطلب");

        if (status == OrderStatus.Scheduled)
        {
            await using var transaction = await _db.BeginOrderingTransactionAsync(cancellationToken);
            var scheduledOrder = await FindOrderAsync(orderNumber, cancellationToken);
            if (scheduledOrder is null)
                return NotFound<OrderDto>();
            var reservationFailure = await EnsureSlotReservedAsync(scheduledOrder, cancellationToken);
            if (reservationFailure is not null)
                return reservationFailure;
            var transitionFailure = TransitionOrderStatusAsync(
                scheduledOrder, status, actor, staffActor: true);
            if (transitionFailure is not null)
                return transitionFailure;
            await _db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return Result<OrderDto>.Success(ToDto(scheduledOrder));
        }

        var order = await FindOrderAsync(orderNumber, cancellationToken);
        if (order is null)
            return NotFound<OrderDto>();
        var failure = TransitionOrderStatusAsync(order, status, actor, staffActor: true);
        if (failure is not null)
            return failure;
        await _db.SaveChangesAsync(cancellationToken);
        return Result<OrderDto>.Success(ToDto(order));
    }

    public async Task<Result<OrderDto>> UpdateOrderItemQuantityAsync(
        string orderNumber,
        int itemId,
        int quantity,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (quantity <= 0)
            return ValidationFailure<OrderDto>("الكمية يجب أن تكون أكبر من صفر");
        var order = await FindOrderAsync(orderNumber, cancellationToken);
        if (order is null)
            return NotFound<OrderDto>();
        if (order.Status is not (OrderStatus.PendingConfirmation or OrderStatus.Scheduled))
            return Conflict<OrderDto>();

        var item = order.Items.FirstOrDefault(candidate => candidate.Id == itemId);
        if (item is null)
            return NotFound<OrderDto>();
        var oldQuantity = item.Qty;
        var oldTotal = item.EstimatedPrice;
        item.Qty = quantity;
        item.EstimatedPrice = EstimateSnapshotPrice(item);
        item.FinalPrice = item.EstimatedPrice;
        RecalculateOrderTotals(order);
        AddChangeLog(
            order.Id,
            actor,
            "OrderItemQuantity",
            $"{oldQuantity}; total={oldTotal}",
            $"{quantity}; total={item.EstimatedPrice}",
            $"Order item {item.Id}");
        await UpdatePaymentDueAsync(order, cancellationToken);
        await _db.SaveChangesAsync(cancellationToken);
        return Result<OrderDto>.Success(ToDto(order));
    }

    public async Task<Result<OrderDto>> ChangeOrderItemAsync(
        string orderNumber,
        int itemId,
        OrderItemDecisionRequest request,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (request.Choice is not ("Delete" or "Substitute") ||
            request.Choice == "Substitute" && !request.SubstituteProductId.HasValue ||
            request.Choice == "Delete" && request.SubstituteProductId.HasValue)
            return ValidationFailure<OrderDto>("اختر الحذف أو الاستبدال صراحةً");

        var order = await FindOrderAsync(orderNumber, cancellationToken);
        if (order is null)
            return NotFound<OrderDto>();
        if (order.Status is not (OrderStatus.PendingConfirmation or OrderStatus.Scheduled))
            return Conflict<OrderDto>();

        var item = order.Items.FirstOrDefault(candidate => candidate.Id == itemId);
        if (item is null)
            return NotFound<OrderDto>();
        var currentProduct = await _db.Products.FirstOrDefaultAsync(
            product => product.Id == item.ProductId,
            cancellationToken);
        if (currentProduct is not null && currentProduct.IsActive && currentProduct.IsAvailable)
            return Conflict<OrderDto>();

        if (request.Choice == "Delete")
        {
            var oldValue = $"{item.ProductId}; {item.ProductNameSnapshot}; {item.EstimatedPrice}";
            _db.OrderItems.Remove(item);
            order.Items.Remove(item);
            RecalculateOrderTotals(order);
            AddChangeLog(
                order.Id, actor, "OrderItemDeleted", oldValue, null, $"Order item {itemId}");
        }
        else
        {
            var replacement = await _db.Products
                .Include(product => product.WeightOptions)
                .FirstOrDefaultAsync(
                    product => product.Id == request.SubstituteProductId,
                    cancellationToken);
            if (replacement is null)
                return NotFound<OrderDto>();
            if (!replacement.IsActive || !replacement.IsAvailable)
                return ProductUnavailable<OrderDto>();

            var wasWeighed = item.RequestedWeightKg.HasValue;
            if ((replacement.PricingType == PricingType.Weighed) != wasWeighed ||
                wasWeighed && !replacement.WeightOptions.Any(option =>
                    option.IsActive && option.WeightKg == item.RequestedWeightKg))
                return ValidationFailure<OrderDto>("المنتج البديل لا يطابق طريقة تسعير المنتج الأصلي");

            var oldValue = $"{item.ProductId}; {item.ProductNameSnapshot}; {item.EstimatedPrice}";
            item.ProductId = replacement.Id;
            item.ProductNameSnapshot = replacement.NameAr;
            item.UnitPriceSnapshot = replacement.PricePerUnit;
            item.EstimatedPrice = EstimateSnapshotPrice(item);
            item.FinalPrice = item.EstimatedPrice;
            item.IsSubstituted = true;
            item.SubstitutionNote = $"Substituted by {actor}";
            RecalculateOrderTotals(order);
            AddChangeLog(
                order.Id,
                actor,
                "OrderItemSubstituted",
                oldValue,
                $"{item.ProductId}; {item.ProductNameSnapshot}; {item.EstimatedPrice}",
                $"Order item {itemId}");
        }

        await UpdatePaymentDueAsync(order, cancellationToken);
        await _db.SaveChangesAsync(cancellationToken);
        return Result<OrderDto>.Success(ToDto(order));
    }

    public async Task<Result<OrderDto>> FixOrderWeightAsync(
        string orderNumber,
        FixOrderWeightRequest request,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (request.ActualWeightKg <= 0)
            return ValidationFailure<OrderDto>("الوزن الفعلي يجب أن يكون أكبر من صفر");
        var order = await FindOrderAsync(orderNumber, cancellationToken);
        if (order is null)
            return NotFound<OrderDto>();
        if (order.Status is OrderStatus.Completed or OrderStatus.Cancelled)
            return Conflict<OrderDto>();

        var item = order.Items.FirstOrDefault(candidate => candidate.Id == request.ItemId);
        if (item is null)
            return NotFound<OrderDto>();
        if (!item.RequestedWeightKg.HasValue)
            return ValidationFailure<OrderDto>("تسجيل الوزن الفعلي متاح للمنتجات الموزونة فقط");

        var oldWeight = item.ActualWeightKg?.ToString(CultureInfo.InvariantCulture);
        item.ActualWeightKg = request.ActualWeightKg;
        item.FinalPrice = Money(item.UnitPriceSnapshot * request.ActualWeightKg * item.Qty);
        RecalculateOrderTotals(order);
        AddChangeLog(
            order.Id,
            actor,
            "ActualWeight",
            oldWeight,
            $"{request.ActualWeightKg.ToString(CultureInfo.InvariantCulture)}; total={item.FinalPrice}",
            $"Order item {item.Id}");
        await UpdatePaymentDueAsync(order, cancellationToken);
        await _db.SaveChangesAsync(cancellationToken);
        return Result<OrderDto>.Success(ToDto(order));
    }

    public async Task<Result<OrderDto>> CancelAdminOrderAsync(
        string orderNumber,
        string reason,
        string actor,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(reason))
            return ValidationFailure<OrderDto>("سبب الإلغاء مطلوب");

        await using var transaction = await _db.BeginOrderingTransactionAsync(cancellationToken);
        var order = await FindOrderAsync(orderNumber, cancellationToken);
        if (order is null)
            return NotFound<OrderDto>();
        if (await _db.Deliveries.AnyAsync(
                delivery => delivery.OrderId == order.Id, cancellationToken))
            return Conflict<OrderDto>();
        var oldStatus = order.Status;
        var failure = TransitionOrderStatusAsync(
            order, OrderStatus.Cancelled, actor, staffActor: true, reason.Trim());
        if (failure is not null)
            return failure;

        order.CancellationReason = reason.Trim();
        order.CancelledBy = "Staff";
        AddChangeLog(
            order.Id, actor, "OrderCancelled", oldStatus.ToString(), "Cancelled", reason.Trim());
        var releaseFailure = await ReleaseSlotReservationAsync(order, cancellationToken);
        if (releaseFailure is not null)
            return releaseFailure;
        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Result<OrderDto>.Success(ToDto(order));
    }

    public async Task<Result<OrderDto>> CancelCustomerOrderAsync(
        string orderNumber,
        string phone,
        CancellationToken cancellationToken = default)
    {
        if (!TryNormalizePhone(phone, out var normalizedPhone))
            return NotFound<OrderDto>();

        await using var transaction = await _db.BeginOrderingTransactionAsync(cancellationToken);
        var order = await FindOrderAsync(orderNumber, cancellationToken);
        if (order is null ||
            !string.Equals(order.CustomerPhoneSnapshot, normalizedPhone, StringComparison.Ordinal))
            return NotFound<OrderDto>();

        const string reason = "إلغاء من العميل";
        var failure = TransitionOrderStatusAsync(
            order, OrderStatus.Cancelled, "Customer", staffActor: false, reason);
        if (failure is not null)
            return failure;
        order.CancellationReason = reason;
        order.CancelledBy = "Customer";
        var releaseFailure = await ReleaseSlotReservationAsync(order, cancellationToken);
        if (releaseFailure is not null)
            return releaseFailure;
        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Result<OrderDto>.Success(ToDto(order));
    }

    private async Task<Result<OrderDto>?> EnsureSlotReservedAsync(
        Order order,
        CancellationToken cancellationToken)
    {
        if (order.DeliveryType != DeliveryType.Scheduled || !order.DeliverySlotInstanceId.HasValue)
            return SlotUnavailable<OrderDto>();

        var preliminary = await _db.DeliverySlotInstances.AsNoTracking()
            .FirstOrDefaultAsync(
                instance => instance.Id == order.DeliverySlotInstanceId.Value,
                cancellationToken);
        if (preliminary is null)
            return SlotUnavailable<OrderDto>();
        await _db.LockSlotTemplateAsync(preliminary.TemplateId, cancellationToken);

        var slot = await _db.DeliverySlotInstances.AsNoTracking()
            .Include(instance => instance.Template)
            .FirstOrDefaultAsync(
                instance => instance.Id == order.DeliverySlotInstanceId.Value,
                cancellationToken);
        if (slot is null || !slot.Template.IsActive)
            return SlotUnavailable<OrderDto>();
        if (!order.IsSlotReserved &&
            slot.ReservedCount >= slot.Template.MaxOrdersPerSlot)
            return SlotFull<OrderDto>();

        if (!order.IsSlotReserved)
        {
            _db.DeliverySlotInstances.Attach(slot);
            slot.ReservedCount++;
            slot.IsFull = slot.ReservedCount >= slot.Template.MaxOrdersPerSlot;
            order.IsSlotReserved = true;
        }
        return null;
    }

    private async Task<Result<OrderDto>?> ReleaseSlotReservationAsync(
        Order order,
        CancellationToken cancellationToken)
    {
        if (!order.IsSlotReserved || !order.DeliverySlotInstanceId.HasValue)
            return null;
        var preliminary = await _db.DeliverySlotInstances.AsNoTracking()
            .FirstOrDefaultAsync(
                instance => instance.Id == order.DeliverySlotInstanceId.Value,
                cancellationToken);
        if (preliminary is not null)
        {
            await _db.LockSlotTemplateAsync(preliminary.TemplateId, cancellationToken);
            var slot = await _db.DeliverySlotInstances.AsNoTracking()
                .Include(instance => instance.Template)
                .FirstOrDefaultAsync(
                    instance => instance.Id == order.DeliverySlotInstanceId.Value,
                    cancellationToken);
            if (slot is not null)
            {
                _db.DeliverySlotInstances.Attach(slot);
                slot.ReservedCount = Math.Max(0, slot.ReservedCount - 1);
                slot.IsFull = slot.ReservedCount >= slot.Template.MaxOrdersPerSlot;
            }
        }
        order.IsSlotReserved = false;
        return null;
    }

    private async Task UpdatePaymentDueAsync(Order order, CancellationToken cancellationToken)
    {
        var payment = await _db.Payments.FirstOrDefaultAsync(
            candidate => candidate.OrderId == order.Id,
            cancellationToken);
        if (payment is not null)
            payment.AmountDue = order.Total;
    }

    private void AddChangeLog(
        int orderId,
        string actor,
        string field,
        string? oldValue,
        string? newValue,
        string? note) =>
        _db.OrderChangeLogs.Add(new OrderChangeLog
        {
            OrderId = orderId,
            ChangedBy = actor,
            ChangedAt = UtcNow,
            FieldChanged = field,
            OldValue = oldValue,
            NewValue = newValue,
            Note = note
        });

    private static decimal EstimateSnapshotPrice(OrderItem item) =>
        Money(item.UnitPriceSnapshot *
            (item.RequestedWeightKg ?? 1m) *
            item.Qty);
}
