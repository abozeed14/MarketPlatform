using System.Globalization;
using System.Text;
using System.Text.Json;
using MarketPlatform.Application.Common;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Notifications;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Ordering;

public sealed partial class OrderingService
{
    public async Task<Result<OrderDto>> CreateOrderAsync(
        CreateOrderRequest request,
        int? customerId,
        CancellationToken cancellationToken = default)
    {
        if (!TryNormalizePhone(request.Phone, out var phone) ||
            request.Items.Count == 0)
            return ValidationFailure<OrderDto>("بيانات الطلب غير صحيحة");
        if (request.DeliveryType == DeliveryType.Asap && request.SlotId.HasValue ||
            request.DeliveryType == DeliveryType.Scheduled && !request.SlotId.HasValue)
            return ValidationFailure<OrderDto>("بيانات موعد التوصيل غير صحيحة");
        await using var transaction = await _db.BeginOrderingTransactionAsync(cancellationToken);

        Customer? customer;
        string customerName;
        if (customerId.HasValue)
        {
            customer = await _db.Customers.FirstOrDefaultAsync(
                candidate => candidate.Id == customerId && !candidate.IsGuest,
                cancellationToken);
            if (customer is null)
                return NotFound<OrderDto>();
            if (!string.Equals(customer.Phone, phone, StringComparison.Ordinal))
                return ValidationFailure<OrderDto>("رقم الهاتف لا يطابق الحساب المستخدم");
            customerName = customer.Name;
        }
        else
        {
            customer = await _db.Customers.FirstOrDefaultAsync(
                candidate => candidate.Phone == phone && candidate.IsGuest,
                cancellationToken);
            if (customer is null && !await _db.Customers.AnyAsync(
                    candidate => candidate.Phone == phone,
                    cancellationToken))
            {
                customer = new Customer
                {
                    Phone = phone,
                    Name = (request.Name ?? string.Empty).Trim(),
                    IsGuest = true
                };
            }
            customerName = (request.Name ?? string.Empty).Trim();
        }

        var addressResult = await ResolveAddressAsync(
            request.Address, customer, customerId.HasValue, cancellationToken);
        if (addressResult.Error is not null)
            return addressResult.Error;
        var addressSnapshot = addressResult.Snapshot!;
        var orderZone = addressResult.Zone!;

        var requestedItems = request.Items.ToArray();
        if (requestedItems.Any(item =>
                item.ProductId <= 0 || item.Quantity <= 0 || (item.ItemNote?.Length ?? 0) > 200))
            return ValidationFailure<OrderDto>("بيانات المنتجات في الطلب غير صحيحة");

        var productIds = requestedItems.Select(item => item.ProductId).Distinct().ToArray();
        var products = await _db.Products
            .Include(product => product.WeightOptions)
            .Where(product => productIds.Contains(product.Id))
            .ToDictionaryAsync(product => product.Id, cancellationToken);
        foreach (var item in requestedItems)
        {
            if (!products.TryGetValue(item.ProductId, out var product) ||
                !product.IsActive || !product.IsAvailable ||
                !IsValidRequestedWeight(product, item.WeightKg))
                return ProductUnavailable<OrderDto>();
        }

        var slotResult = request.DeliveryType == DeliveryType.Scheduled
            ? await ReserveSlotAsync(request.SlotId!.Value, addressResult.Zone!.Id, cancellationToken)
            : (Slot: (DeliverySlotInstance?)null, Failure: (Result<OrderDto>?)null);
        if (slotResult.Failure is not null)
            return slotResult.Failure;

        var lineItems = requestedItems.Select(item =>
        {
            var product = products[item.ProductId];
            var estimate = CalculateEstimatedLine(product, item.Quantity, item.WeightKg);
            return new OrderItem
            {
                ProductId = product.Id,
                ProductNameSnapshot = product.NameAr,
                UnitPriceSnapshot = EffectiveUnitPrice(product),
                Qty = item.Quantity,
                RequestedWeightKg = item.WeightKg,
                EstimatedPrice = estimate,
                FinalPrice = estimate,
                ItemNote = string.IsNullOrWhiteSpace(item.ItemNote) ? null : item.ItemNote.Trim()
            };
        }).ToList();
        var subtotal = Money(lineItems.Sum(item => item.EstimatedPrice));
        var settings = await _db.StoreSettings.OrderBy(setting => setting.Id)
            .FirstOrDefaultAsync(cancellationToken);
        var freeDeliveryEnabled = settings?.FreeDeliveryEnabled ?? false;
        var freeDeliveryThreshold = settings?.FreeDeliveryThreshold ?? 500m;
        var deliveryFee = freeDeliveryEnabled && subtotal >= freeDeliveryThreshold
            ? 0m
            : orderZone.DeliveryFee;
        var total = Money(subtotal + deliveryFee);
        var orderDate = DateOnly.FromDateTime(CairoNow);
        var sequence = await _db.NextOrderNumberAsync(orderDate.Year, cancellationToken);
        var order = new Order
        {
            OrderNumber = $"MP-{orderDate.Year}-{sequence.ToString("D6", CultureInfo.InvariantCulture)}",
            Customer = customer,
            CustomerNameSnapshot = customerName,
            CustomerPhoneSnapshot = phone,
            AddressSnapshot = JsonSerializer.Serialize(addressSnapshot),
            ZoneId = orderZone.Id,
            DeliverySlotInstanceId = slotResult.Slot?.Id,
            IsSlotReserved = slotResult.Slot is not null,
            DeliveryType = request.DeliveryType,
            Subtotal = subtotal,
            DeliveryFee = Money(deliveryFee),
            Total = total,
            EstimatedTotal = total,
            FinalTotal = lineItems.Any(item => item.RequestedWeightKg.HasValue) ? null : total,
            CustomerNotes = string.IsNullOrWhiteSpace(request.OrderNote) ? null : request.OrderNote.Trim(),
            ScheduledFor = slotResult.Slot is null
                ? null
                : ToUtc(slotResult.Slot.SlotDate, slotResult.Slot.Template.StartTime),
            Items = lineItems
        };
        _db.Orders.Add(order);
        _db.TelegramNotifications.Add(new TelegramNotification
        {
            Order = order,
            ChatId = _notificationSettings.AdminChatId ?? string.Empty,
            MessageText = BuildNewOrderNotificationMessage(order),
            Status = TelegramNotificationStatus.Pending
        });

        if (slotResult.Slot is not null)
        {
            slotResult.Slot.ReservedCount++;
            slotResult.Slot.IsFull =
                slotResult.Slot.ReservedCount >= slotResult.Slot.Template.MaxOrdersPerSlot;
        }

        var cart = customerId.HasValue
            ? await _db.Carts.Include(candidate => candidate.Items)
                .FirstOrDefaultAsync(candidate => candidate.CustomerId == customerId, cancellationToken)
            : await _db.Carts.Include(candidate => candidate.Items)
                .FirstOrDefaultAsync(candidate =>
                    candidate.CustomerId == null && candidate.GuestPhone == phone,
                    cancellationToken);
        if (cart is not null)
            _db.CartItems.RemoveRange(cart.Items);

        await _db.SaveChangesAsync(cancellationToken);
        _db.Payments.Add(new Payment
        {
            OrderId = order.Id,
            AmountDue = order.Total,
            AmountCollected = 0m,
            Status = PaymentStatus.Pending
        });
        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Result<OrderDto>.Success(ToDto(order));
    }

    private static string BuildNewOrderNotificationMessage(Order order)
    {
        var total = order.FinalTotal ?? order.Total;
        var deliveryType = order.DeliveryType == DeliveryType.Asap ? "فوري" : "مجدول";
        var message = new StringBuilder()
            .AppendLine("طلب جديد")
            .AppendLine($"رقم الطلب: {order.OrderNumber}")
            .AppendLine($"الإجمالي: {total.ToString("N2", CultureInfo.InvariantCulture)} جنيه")
            .AppendLine($"هاتف العميل: {order.CustomerPhoneSnapshot}")
            .AppendLine($"نوع التوصيل: {deliveryType}");

        if (order.DeliveryType == DeliveryType.Scheduled && order.ScheduledFor.HasValue)
        {
            var scheduledLocal = TimeZoneInfo.ConvertTimeFromUtc(
                DateTime.SpecifyKind(order.ScheduledFor.Value, DateTimeKind.Utc),
                CairoTimeZone);
            message.AppendLine(
                $"الموعد: {scheduledLocal.ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture)}");
        }

        message.Append($"عدد المنتجات: {order.Items.Sum(item => item.Qty)}");
        return message.ToString();
    }

    public async Task<Result<IReadOnlyList<AvailableSlotDto>>> GetAvailableSlotsAsync(
        DateOnly date,
        CancellationToken cancellationToken = default)
    {
        var today = DateOnly.FromDateTime(CairoNow);
        if (date < today || date > today.AddDays(1))
            return SlotUnavailable<IReadOnlyList<AvailableSlotDto>>();

        var templates = await _db.DeliverySlotTemplates
            .Where(template => template.IsActive)
            .OrderBy(template => template.StartTime)
            .ToListAsync(cancellationToken);

        await using (var transaction = await _db.BeginOrderingTransactionAsync(cancellationToken))
        {
            foreach (var template in templates)
            {
                await _db.LockSlotTemplateAsync(template.Id, cancellationToken);
                var exists = await _db.DeliverySlotInstances.AnyAsync(
                    instance => instance.TemplateId == template.Id && instance.SlotDate == date,
                    cancellationToken);
                if (!exists)
                {
                    _db.DeliverySlotInstances.Add(new DeliverySlotInstance
                    {
                        TemplateId = template.Id,
                        SlotDate = date,
                        ReservedCount = 0,
                        IsFull = false
                    });
                }
            }

            await _db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        var candidates = await _db.DeliverySlotInstances
            .Include(instance => instance.Template)
            .Where(instance => instance.SlotDate == date && instance.Template.IsActive)
            .OrderBy(instance => instance.Template.StartTime)
            .ToListAsync(cancellationToken);
        var minimumStart = UtcNow.AddHours(2);
        var slots = candidates
            .Select(instance => new
            {
                Instance = instance,
                StartsAt = ToUtc(instance.SlotDate, instance.Template.StartTime)
            })
            .Where(candidate =>
                candidate.Instance.ReservedCount < candidate.Instance.Template.MaxOrdersPerSlot &&
                candidate.StartsAt >= minimumStart)
            .Select(candidate => new AvailableSlotDto(
                candidate.Instance.Id,
                candidate.Instance.TemplateId,
                candidate.Instance.Template.ZoneId,
                candidate.Instance.Template.Label,
                candidate.Instance.SlotDate,
                candidate.StartsAt,
                candidate.Instance.Template.MaxOrdersPerSlot - candidate.Instance.ReservedCount))
            .ToList();
        return Result<IReadOnlyList<AvailableSlotDto>>.Success(slots);
    }

    public async Task<Result<OrderDto>> TrackOrderAsync(
        string orderNumber,
        string phone,
        CancellationToken cancellationToken = default)
    {
        if (!TryNormalizePhone(phone, out var normalizedPhone))
            return NotFound<OrderDto>();
        var order = await _db.Orders
            .Include(candidate => candidate.Items)
            .FirstOrDefaultAsync(candidate => candidate.OrderNumber == orderNumber, cancellationToken);
        if (order is null ||
            !string.Equals(order.CustomerPhoneSnapshot, normalizedPhone, StringComparison.Ordinal))
            return NotFound<OrderDto>();
        return Result<OrderDto>.Success(ToDto(order));
    }

    public async Task<Result<TrackByPhoneResponse>> TrackLatestOrderByPhoneAsync(
        string phone,
        CancellationToken cancellationToken = default)
    {
        if (!TryNormalizePhone(phone, out var normalizedPhone))
            return NotFound<TrackByPhoneResponse>();

        // Same definition as identity check-phone: any account that can sign in
        // counts as registered — a registered (non-guest) customer, or an
        // Admin/Staff phone. A registered phone never receives order data.
        var registered = await _db.Customers.AnyAsync(
            customer => customer.Phone == normalizedPhone && !customer.IsGuest,
            cancellationToken)
            || await _db.AdminUsers.AnyAsync(
                admin => admin.Phone == normalizedPhone, cancellationToken);
        if (registered)
            return Result<TrackByPhoneResponse>.Success(
                new TrackByPhoneResponse(TrackByPhoneResults.Registered, null));

        // No account: expose only the latest order's status, timing and total.
        // The projection never touches lines, address, name or notes.
        var latest = await _db.Orders
            .Where(order => order.CustomerPhoneSnapshot == normalizedPhone)
            .OrderByDescending(order => order.CreatedAt)
            .ThenByDescending(order => order.Id)
            .Select(order => new TrackLatestOrderDto(
                order.Status,
                order.DeliveryType,
                order.ScheduledFor,
                order.FinalTotal ?? order.Total,
                order.CreatedAt))
            .FirstOrDefaultAsync(cancellationToken);
        if (latest is null)
            return NotFound<TrackByPhoneResponse>();

        return Result<TrackByPhoneResponse>.Success(
            new TrackByPhoneResponse(TrackByPhoneResults.GuestLatestOrder, latest));
    }

    private async Task<(OrderAddressSnapshot? Snapshot, Zone? Zone, Result<OrderDto>? Error)>
        ResolveAddressAsync(
            OrderAddressRequest addressRequest,
            Customer? customer,
            bool authenticatedCustomer,
            CancellationToken cancellationToken)
    {
        if (addressRequest.AddressId.HasValue)
        {
            if (!authenticatedCustomer)
                return (null, null, ValidationFailure<OrderDto>("العنوان المحفوظ يتطلب تسجيل الدخول"));

            var savedAddress = await _db.Addresses
                .Include(address => address.Zone)
                .FirstOrDefaultAsync(address =>
                    address.Id == addressRequest.AddressId &&
                    address.CustomerId == customer!.Id,
                    cancellationToken);
            if (savedAddress is null || !savedAddress.Zone.IsActive)
                return (null, null, ValidationFailure<OrderDto>("العنوان أو المنطقة غير متاحين"));

            return (
                new OrderAddressSnapshot(
                    savedAddress.Id,
                    savedAddress.ZoneId,
                    savedAddress.Zone.Name,
                    savedAddress.Details),
                savedAddress.Zone,
                null);
        }

        if (addressRequest.ZoneId is null)
            return (null, null, ValidationFailure<OrderDto>("حدّد منطقة التوصيل"));

        var details = (addressRequest.Details ?? string.Empty).Trim();
        var zone = await _db.Zones.FirstOrDefaultAsync(
            candidate => candidate.Id == addressRequest.ZoneId && candidate.IsActive,
            cancellationToken);
        if (zone is null)
            return (null, null, ValidationFailure<OrderDto>("المنطقة غير متاحة للتوصيل"));

        if (authenticatedCustomer)
        {
            var savedAddressCount = await _db.Addresses.CountAsync(
                address => address.CustomerId == customer!.Id,
                cancellationToken);
            if (savedAddressCount >= 5)
                return (
                    null,
                    null,
                    Result<OrderDto>.Failure(
                        "ADDRESS_LIMIT_REACHED",
                        "وصلت إلى الحد الأقصى للعناوين المحفوظة",
                        ["ADDRESS_LIMIT_REACHED"]));

            _db.Addresses.Add(new Address
            {
                CustomerId = customer!.Id,
                ZoneId = zone.Id,
                Details = details,
                IsDefault = false
            });
        }

        return (
            new OrderAddressSnapshot(null, zone.Id, zone.Name, details),
            zone,
            null);
    }

    private async Task<(DeliverySlotInstance? Slot, Result<OrderDto>? Failure)> ReserveSlotAsync(
        int slotId,
        int zoneId,
        CancellationToken cancellationToken)
    {
        var preliminary = await _db.DeliverySlotInstances
            .AsNoTracking()
            .Include(instance => instance.Template)
            .FirstOrDefaultAsync(instance => instance.Id == slotId, cancellationToken);
        if (preliminary is null)
            return (null, SlotUnavailable<OrderDto>());

        await _db.LockSlotTemplateAsync(preliminary.TemplateId, cancellationToken);
        var slot = await _db.DeliverySlotInstances
            .AsNoTracking()
            .Include(instance => instance.Template)
            .FirstOrDefaultAsync(instance => instance.Id == slotId, cancellationToken);
        if (slot is null || !slot.Template.IsActive ||
            (slot.Template.ZoneId.HasValue && slot.Template.ZoneId.Value != zoneId))
            return (null, SlotUnavailable<OrderDto>());

        var today = DateOnly.FromDateTime(CairoNow);
        var startsAt = ToUtc(slot.SlotDate, slot.Template.StartTime);
        if (slot.SlotDate < today || slot.SlotDate > today.AddDays(1) ||
            startsAt < UtcNow.AddHours(2))
            return (null, SlotUnavailable<OrderDto>());
        if (slot.ReservedCount >= slot.Template.MaxOrdersPerSlot)
            return (null, SlotFull<OrderDto>());

        _db.DeliverySlotInstances.Attach(slot);
        return (slot, null);
    }

}
