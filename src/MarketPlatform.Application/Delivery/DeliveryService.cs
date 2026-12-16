using System.Globalization;
using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Identity;
using MarketPlatform.Application.Ordering;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Delivery;

public sealed class DeliveryService : IDeliveryService
{
    private const decimal MaxDeliveryFee = 9_999_999_999_999_999.99m;

    private readonly IOrderingDbContext _database;
    private readonly IOrderingService _ordering;
    private readonly TimeProvider _timeProvider;

    public DeliveryService(
        IOrderingDbContext database,
        IOrderingService ordering,
        TimeProvider timeProvider)
    {
        _database = database;
        _ordering = ordering;
        _timeProvider = timeProvider;
    }

    private DateTime UtcNow => _timeProvider.GetUtcNow().UtcDateTime;

    public async Task<Result<PagedResult<DeliveryFailureReasonDto>>> ListDeliveryFailureReasonsAsync(
        PaginationParams pagination,
        CancellationToken cancellationToken = default)
    {
        var query = _database.DeliveryFailureReasons.AsNoTracking()
            .Where(reason => reason.IsActive);
        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderBy(reason => reason.Id)
            .Skip((pagination.Page - 1) * pagination.PageSize)
            .Take(pagination.PageSize)
            .Select(reason => new DeliveryFailureReasonDto(
                reason.Id, reason.ReasonAr, reason.IsActive))
            .ToListAsync(cancellationToken);
        return Result<PagedResult<DeliveryFailureReasonDto>>.Success(
            ToPaged(items, pagination, total));
    }

    public async Task<Result<StoreSettingsDto>> GetStoreSettingsAsync(
        CancellationToken cancellationToken = default)
    {
        var settings = await _database.StoreSettings.AsNoTracking()
            .OrderBy(setting => setting.Id)
            .FirstOrDefaultAsync(cancellationToken);
        return Result<StoreSettingsDto>.Success(settings is null
            ? new StoreSettingsDto(false, 500m)
            : ToDto(settings));
    }

    public async Task<Result<StoreSettingsDto>> UpdateStoreSettingsAsync(
        UpdateStoreSettingsRequest request,
        CancellationToken cancellationToken = default)
    {
        if (request.FreeDeliveryThreshold < 0)
            return ValidationFailure<StoreSettingsDto>(
                "حد التوصيل المجاني يجب ألا يقل عن صفر");
        var settings = await _database.StoreSettings
            .OrderBy(setting => setting.Id)
            .FirstOrDefaultAsync(cancellationToken);
        if (settings is null)
        {
            settings = new StoreSettings();
            _database.StoreSettings.Add(settings);
        }
        settings.FreeDeliveryEnabled = request.FreeDeliveryEnabled;
        settings.FreeDeliveryThreshold = Money(request.FreeDeliveryThreshold);
        await _database.SaveChangesAsync(cancellationToken);
        return Result<StoreSettingsDto>.Success(ToDto(settings));
    }

    public async Task<Result<PagedResult<ZoneDto>>> ListZonesAsync(
        PaginationParams pagination,
        bool activeOnly = false,
        CancellationToken cancellationToken = default)
    {
        var query = _database.Zones.AsNoTracking();
        if (activeOnly)
            query = query.Where(zone => zone.IsActive);
        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderBy(zone => zone.Name)
            .Skip((pagination.Page - 1) * pagination.PageSize)
            .Take(pagination.PageSize)
            .Select(zone => new ZoneDto(zone.Id, zone.Name, zone.DeliveryFee, zone.IsActive))
            .ToListAsync(cancellationToken);
        return Result<PagedResult<ZoneDto>>.Success(ToPaged(items, pagination, total));
    }

    public async Task<Result<ZoneDto>> GetZoneAsync(
        int id,
        CancellationToken cancellationToken = default)
    {
        var zone = await _database.Zones.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == id, cancellationToken);
        return zone is null
            ? NotFound<ZoneDto>()
            : Result<ZoneDto>.Success(ToDto(zone));
    }

    public async Task<Result<ZoneDto>> CreateZoneAsync(
        CreateZoneRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name) ||
            request.DeliveryFee < 0 ||
            request.DeliveryFee > MaxDeliveryFee)
            return ValidationFailure<ZoneDto>("بيانات المنطقة غير صحيحة");
        var zone = new Zone
        {
            Name = request.Name.Trim(),
            DeliveryFee = Money(request.DeliveryFee),
            IsActive = true
        };
        _database.Zones.Add(zone);
        await _database.SaveChangesAsync(cancellationToken);
        return Result<ZoneDto>.Success(ToDto(zone));
    }

    public async Task<Result<ZoneDto>> UpdateZoneAsync(
        int id,
        UpdateZoneRequest request,
        CancellationToken cancellationToken = default)
    {
        if ((request.Name is null && !request.DeliveryFee.HasValue) ||
            request.Name is not null && string.IsNullOrWhiteSpace(request.Name) ||
            request.DeliveryFee < 0 ||
            request.DeliveryFee > MaxDeliveryFee)
            return ValidationFailure<ZoneDto>("بيانات المنطقة غير صحيحة");
        var zone = await _database.Zones.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (zone is null)
            return NotFound<ZoneDto>();
        if (request.Name is not null)
            zone.Name = request.Name.Trim();
        if (request.DeliveryFee.HasValue)
            zone.DeliveryFee = Money(request.DeliveryFee.Value);
        await _database.SaveChangesAsync(cancellationToken);
        return Result<ZoneDto>.Success(ToDto(zone));
    }

    public async Task<Result> SetZoneActiveAsync(
        int id,
        bool isActive,
        CancellationToken cancellationToken = default)
    {
        var zone = await _database.Zones.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (zone is null)
            return NotFound();
        zone.IsActive = isActive;
        await _database.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }

    public async Task<Result<PagedResult<DeliverySlotTemplateDto>>> ListSlotTemplatesAsync(
        PaginationParams pagination,
        CancellationToken cancellationToken = default)
    {
        var query = _database.DeliverySlotTemplates.AsNoTracking();
        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderBy(template => template.StartTime)
            .ThenBy(template => template.Id)
            .Skip((pagination.Page - 1) * pagination.PageSize)
            .Take(pagination.PageSize)
            .Select(template => new DeliverySlotTemplateDto(
                template.Id,
                template.ZoneId,
                template.Label,
                template.StartTime,
                template.EndTime,
                template.MaxOrdersPerSlot,
                template.IsActive))
            .ToListAsync(cancellationToken);
        return Result<PagedResult<DeliverySlotTemplateDto>>.Success(
            ToPaged(items, pagination, total));
    }

    public async Task<Result<DeliverySlotTemplateDto>> CreateSlotTemplateAsync(
        CreateDeliverySlotTemplateRequest request,
        CancellationToken cancellationToken = default)
    {
        var validation = await ValidateSlotTemplateAsync(
            request.ZoneId,
            request.Label,
            request.StartTime,
            request.EndTime,
            request.MaxOrdersPerSlot,
            null,
            cancellationToken);
        if (validation is not null)
            return validation;
        var template = new DeliverySlotTemplate
        {
            ZoneId = request.ZoneId,
            Label = request.Label.Trim(),
            StartTime = request.StartTime,
            EndTime = request.EndTime,
            MaxOrdersPerSlot = request.MaxOrdersPerSlot,
            IsActive = true
        };
        _database.DeliverySlotTemplates.Add(template);
        await _database.SaveChangesAsync(cancellationToken);
        return Result<DeliverySlotTemplateDto>.Success(ToDto(template));
    }

    public async Task<Result<DeliverySlotTemplateDto>> UpdateSlotTemplateAsync(
        int id,
        UpdateDeliverySlotTemplateRequest request,
        CancellationToken cancellationToken = default)
    {
        var template = await _database.DeliverySlotTemplates.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (template is null)
            return NotFound<DeliverySlotTemplateDto>();
        var validation = await ValidateSlotTemplateAsync(
            request.ZoneId,
            request.Label,
            request.StartTime,
            request.EndTime,
            request.MaxOrdersPerSlot,
            id,
            cancellationToken);
        if (validation is not null)
            return validation;
        template.ZoneId = request.ZoneId;
        template.Label = request.Label.Trim();
        template.StartTime = request.StartTime;
        template.EndTime = request.EndTime;
        template.MaxOrdersPerSlot = request.MaxOrdersPerSlot;
        await _database.SaveChangesAsync(cancellationToken);
        return Result<DeliverySlotTemplateDto>.Success(ToDto(template));
    }

    public async Task<Result> SetSlotTemplateActiveAsync(
        int id,
        bool isActive,
        CancellationToken cancellationToken = default)
    {
        var template = await _database.DeliverySlotTemplates.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (template is null)
            return NotFound();
        if (isActive)
        {
            var validation = await ValidateSlotTemplateAsync(
                template.ZoneId,
                template.Label,
                template.StartTime,
                template.EndTime,
                template.MaxOrdersPerSlot,
                template.Id,
                cancellationToken);
            if (validation is not null)
                return Result.Failure(validation.ErrorCode!, validation.ErrorMessage!, validation.Errors);
        }
        template.IsActive = isActive;
        await _database.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }

    public async Task<Result<PagedResult<SlotInstanceDto>>> ListSlotInstancesAsync(
        DateOnly date,
        PaginationParams pagination,
        CancellationToken cancellationToken = default)
    {
        if (!IsSupportedSlotDate(date))
            return ValidationFailure<PagedResult<SlotInstanceDto>>(
                "يمكن عرض مواعيد اليوم أو الغد فقط");
        var query = _database.DeliverySlotInstances.AsNoTracking()
            .Include(instance => instance.Template)
            .Where(instance => instance.SlotDate == date);
        var total = await query.CountAsync(cancellationToken);
        var instances = await query.OrderBy(instance => instance.Template.StartTime)
            .ThenBy(instance => instance.Id)
            .Skip((pagination.Page - 1) * pagination.PageSize)
            .Take(pagination.PageSize)
            .ToListAsync(cancellationToken);
        var items = instances.Select(instance =>
            new SlotInstanceDto(
                instance.Id,
                instance.TemplateId,
                instance.SlotDate,
                instance.Template.Label,
                instance.Template.StartTime,
                instance.Template.EndTime,
                instance.ReservedCount,
                instance.Template.MaxOrdersPerSlot,
                instance.ReservedCount >= instance.Template.MaxOrdersPerSlot))
            .ToList();
        return Result<PagedResult<SlotInstanceDto>>.Success(
            ToPaged(items, pagination, total));
    }

    public async Task<Result<GeneratedSlotInstancesDto>> GenerateSlotInstancesAsync(
        DateOnly date,
        CancellationToken cancellationToken = default)
    {
        if (!IsSupportedSlotDate(date))
            return ValidationFailure<GeneratedSlotInstancesDto>(
                "يمكن إنشاء مواعيد اليوم أو الغد فقط");
        await using var transaction =
            await _database.BeginOrderingTransactionAsync(cancellationToken);
        var templates = await _database.DeliverySlotTemplates
            .Where(template => template.IsActive)
            .OrderBy(template => template.Id)
            .ToListAsync(cancellationToken);
        var created = 0;
        foreach (var template in templates)
        {
            await _database.LockSlotTemplateAsync(template.Id, cancellationToken);
            var exists = await _database.DeliverySlotInstances.AnyAsync(
                instance => instance.TemplateId == template.Id && instance.SlotDate == date,
                cancellationToken);
            if (exists)
                continue;
            _database.DeliverySlotInstances.Add(new DeliverySlotInstance
            {
                TemplateId = template.Id,
                SlotDate = date,
                ReservedCount = 0,
                IsFull = false
            });
            created++;
        }
        await _database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return Result<GeneratedSlotInstancesDto>.Success(
            new GeneratedSlotInstancesDto(date, created));
    }

    public async Task<Result<PagedResult<CourierDto>>> ListCouriersAsync(
        PaginationParams pagination,
        CancellationToken cancellationToken = default)
    {
        var query = _database.Couriers.AsNoTracking();
        var total = await query.CountAsync(cancellationToken);
        var items = await query.OrderBy(courier => courier.Name)
            .ThenBy(courier => courier.Id)
            .Skip((pagination.Page - 1) * pagination.PageSize)
            .Take(pagination.PageSize)
            .Select(courier => new CourierDto(
                courier.Id, courier.Name, courier.Phone, courier.Notes, courier.IsActive))
            .ToListAsync(cancellationToken);
        return Result<PagedResult<CourierDto>>.Success(ToPaged(items, pagination, total));
    }

    public async Task<Result<CourierDto>> CreateCourierAsync(
        CreateCourierRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name) ||
            !PhoneNumberNormalizer.TryNormalizeEgyptianMobile(request.Phone, out var phone))
            return ValidationFailure<CourierDto>("بيانات المندوب غير صحيحة");
        var courier = new Courier
        {
            Name = request.Name.Trim(),
            Phone = phone,
            Notes = CleanOptional(request.Notes),
            IsActive = true
        };
        _database.Couriers.Add(courier);
        await _database.SaveChangesAsync(cancellationToken);
        return Result<CourierDto>.Success(ToDto(courier));
    }

    public async Task<Result<CourierDto>> UpdateCourierAsync(
        int id,
        UpdateCourierRequest request,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.Name) ||
            !PhoneNumberNormalizer.TryNormalizeEgyptianMobile(request.Phone, out var phone))
            return ValidationFailure<CourierDto>("بيانات المندوب غير صحيحة");
        var courier = await _database.Couriers.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (courier is null)
            return NotFound<CourierDto>();
        courier.Name = request.Name.Trim();
        courier.Phone = phone;
        courier.Notes = CleanOptional(request.Notes);
        await _database.SaveChangesAsync(cancellationToken);
        return Result<CourierDto>.Success(ToDto(courier));
    }

    public async Task<Result> SetCourierActiveAsync(
        int id,
        bool isActive,
        CancellationToken cancellationToken = default)
    {
        var courier = await _database.Couriers.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (courier is null)
            return NotFound();
        courier.IsActive = isActive;
        await _database.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }

    public async Task<Result<DeliveryRecordDto>> AssignCourierAsync(
        string orderNumber,
        int courierId,
        ActorType actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction =
            await _database.BeginOrderingTransactionAsync(cancellationToken);
        var order = await _database.Orders.FirstOrDefaultAsync(
            item => item.OrderNumber == orderNumber, cancellationToken);
        if (order is null)
            return NotFound<DeliveryRecordDto>();
        var courier = await _database.Couriers.FirstOrDefaultAsync(
            item => item.Id == courierId, cancellationToken);
        if (order.Status != OrderStatus.InProgress || courier is not { IsActive: true })
            return Conflict<DeliveryRecordDto>();
        var delivery = await _database.Deliveries.FirstOrDefaultAsync(
            item => item.OrderId == order.Id, cancellationToken);
        if (delivery?.DeliveredAt is not null)
            return Conflict<DeliveryRecordDto>();
        var previousCourierId = delivery?.CourierId ?? order.CourierId;
        if (delivery is null)
        {
            delivery = new MarketPlatform.Domain.Delivery.Delivery
            {
                OrderId = order.Id,
                CourierId = courier.Id,
                AssignedAt = UtcNow
            };
            _database.Deliveries.Add(delivery);
        }
        else
        {
            var previousFailureReasonId = delivery.DeliveryFailedReasonId;
            delivery.CourierId = courier.Id;
            delivery.AssignedAt = UtcNow;
            delivery.DeliveryFailedReasonId = null;
            delivery.DeliveryFailedAt = null;
            if (previousFailureReasonId.HasValue)
            {
                AddChangeLog(
                    order.Id,
                    actor,
                    "DeliveryFailureCleared",
                    previousFailureReasonId.Value.ToString(CultureInfo.InvariantCulture),
                    null,
                    "Courier reassigned");
            }
        }
        order.CourierId = courier.Id;
        AddChangeLog(
            order.Id,
            actor,
            "CourierAssigned",
            previousCourierId?.ToString(CultureInfo.InvariantCulture),
            courier.Id.ToString(CultureInfo.InvariantCulture),
            courier.Name);
        await _database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return await GetDeliveryAsync(orderNumber, cancellationToken);
    }

    public async Task<Result<DeliveryRecordDto>> DeliverOrderAsync(
        string orderNumber,
        ActorType actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction =
            await _database.BeginOrderingTransactionAsync(cancellationToken);
        var order = await _database.Orders.FirstOrDefaultAsync(
            item => item.OrderNumber == orderNumber, cancellationToken);
        if (order is null)
            return NotFound<DeliveryRecordDto>();
        var delivery = await _database.Deliveries.FirstOrDefaultAsync(
            item => item.OrderId == order.Id, cancellationToken);
        if (order.Status != OrderStatus.InProgress ||
            delivery is null ||
            delivery.DeliveredAt.HasValue)
            return Conflict<DeliveryRecordDto>();
        var previousFailureReasonId = delivery.DeliveryFailedReasonId;
        delivery.DeliveredAt = UtcNow;
        delivery.DeliveryFailedReasonId = null;
        delivery.DeliveryFailedAt = null;
        if (previousFailureReasonId.HasValue)
        {
            AddChangeLog(
                order.Id,
                actor,
                "DeliveryFailureCleared",
                previousFailureReasonId.Value.ToString(CultureInfo.InvariantCulture),
                null,
                "Delivery completed");
        }
        var transition = await _ordering.TransitionOrderStatusAsync(
            orderNumber, OrderStatus.Completed, actor, cancellationToken);
        if (!transition.IsSuccess)
            return Failure<DeliveryRecordDto>(transition);
        await transaction.CommitAsync(cancellationToken);
        return await GetDeliveryAsync(orderNumber, cancellationToken);
    }

    public async Task<Result<DeliveryRecordDto>> CollectPaymentAsync(
        string orderNumber,
        CollectPaymentRequest request,
        ActorType actor,
        CancellationToken cancellationToken = default)
    {
        await using var transaction =
            await _database.BeginOrderingTransactionAsync(cancellationToken);
        var order = await _database.Orders.FirstOrDefaultAsync(
            item => item.OrderNumber == orderNumber, cancellationToken);
        if (order is null)
            return NotFound<DeliveryRecordDto>();
        var delivery = await _database.Deliveries.FirstOrDefaultAsync(
            item => item.OrderId == order.Id, cancellationToken);
        var payment = await _database.Payments.FirstOrDefaultAsync(
            item => item.OrderId == order.Id, cancellationToken);
        if (order.Status != OrderStatus.Completed ||
            delivery is null ||
            delivery.DeliveredAt is null ||
            payment is not { Status: PaymentStatus.Pending } ||
            order.PaymentStatus != PaymentStatus.Pending)
            return Conflict<DeliveryRecordDto>();
        if (request.CollectedByCourierId != delivery.CourierId)
            return ValidationFailure<DeliveryRecordDto>("يجب أن يكون المحصل هو المندوب المعين للطلب");
        var collector = await _database.Couriers.FirstOrDefaultAsync(
            courier => courier.Id == delivery.CourierId,
            cancellationToken);
        if (collector is not { IsActive: true })
            return ValidationFailure<DeliveryRecordDto>("المندوب المعين غير نشط");
        if (!order.FinalTotal.HasValue || request.AmountCollected != order.FinalTotal.Value)
            return ValidationFailure<DeliveryRecordDto>(
                "المبلغ المحصل يجب أن يساوي إجمالي الطلب النهائي");

        payment.AmountCollected = request.AmountCollected;
        payment.CollectedAt = UtcNow;
        payment.CollectedBy = collector.Id;
        payment.Status = PaymentStatus.Paid;
        order.PaymentStatus = PaymentStatus.Paid;
        AddChangeLog(
            order.Id,
            actor,
            "PaymentCollected",
            PaymentStatus.Pending.ToString(),
            PaymentStatus.Paid.ToString(),
            $"amount={request.AmountCollected.ToString(CultureInfo.InvariantCulture)}; courier={collector.Id}");
        await _database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return await GetDeliveryAsync(orderNumber, cancellationToken);
    }

    public async Task<Result<DeliveryRecordDto>> MarkDeliveryFailedAsync(
        string orderNumber,
        DeliveryFailedRequest request,
        ActorType actor,
        CancellationToken cancellationToken = default)
    {
        if (request.DeliveryFailureReasonId <= 0)
            return ValidationFailure<DeliveryRecordDto>("سبب تعذر التوصيل مطلوب");
        var order = await _database.Orders.FirstOrDefaultAsync(
            item => item.OrderNumber == orderNumber, cancellationToken);
        if (order is null)
            return NotFound<DeliveryRecordDto>();
        var delivery = await _database.Deliveries.FirstOrDefaultAsync(
            item => item.OrderId == order.Id, cancellationToken);
        if (order.Status != OrderStatus.InProgress ||
            delivery is null ||
            delivery.DeliveredAt.HasValue)
            return Conflict<DeliveryRecordDto>();
        var reason = await _database.DeliveryFailureReasons.FirstOrDefaultAsync(
            item => item.Id == request.DeliveryFailureReasonId && item.IsActive,
            cancellationToken);
        if (reason is null)
            return ValidationFailure<DeliveryRecordDto>("سبب تعذر التوصيل غير صالح");
        var previousReasonId = delivery.DeliveryFailedReasonId;
        delivery.DeliveryFailedReasonId = reason.Id;
        delivery.DeliveryFailedAt = UtcNow;
        AddChangeLog(
            order.Id,
            actor,
            "DeliveryFailed",
            previousReasonId?.ToString(CultureInfo.InvariantCulture),
            reason.Id.ToString(CultureInfo.InvariantCulture),
            CleanOptional(request.Note));
        await _database.SaveChangesAsync(cancellationToken);
        return await GetDeliveryAsync(orderNumber, cancellationToken);
    }

    public async Task<Result<DeliveryRecordDto>> GetDeliveryAsync(
        string orderNumber,
        CancellationToken cancellationToken = default)
    {
        var order = await _database.Orders.AsNoTracking()
            .FirstOrDefaultAsync(item => item.OrderNumber == orderNumber, cancellationToken);
        if (order is null)
            return NotFound<DeliveryRecordDto>();
        var delivery = await _database.Deliveries.AsNoTracking()
            .Include(item => item.DeliveryFailedReason)
            .FirstOrDefaultAsync(item => item.OrderId == order.Id, cancellationToken);
        if (delivery is null)
            return NotFound<DeliveryRecordDto>();
        var courier = await _database.Couriers.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == delivery.CourierId, cancellationToken);
        if (courier is null)
            return NotFound<DeliveryRecordDto>();
        var paymentStatus = await _database.Payments.AsNoTracking()
            .Where(item => item.OrderId == order.Id)
            .Select(item => (PaymentStatus?)item.Status)
            .FirstOrDefaultAsync(cancellationToken) ?? order.PaymentStatus;
        return Result<DeliveryRecordDto>.Success(new DeliveryRecordDto(
            order.OrderNumber,
            courier.Id,
            courier.Name,
            courier.Phone,
            delivery.AssignedAt,
            delivery.DeliveredAt,
            delivery.DeliveryFailedReasonId,
            delivery.DeliveryFailedReason?.ReasonAr,
            delivery.DeliveryFailedAt,
            paymentStatus));
    }

    private async Task<Result<DeliverySlotTemplateDto>?> ValidateSlotTemplateAsync(
        int? zoneId,
        string label,
        TimeOnly startTime,
        TimeOnly endTime,
        int capacity,
        int? currentId,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(label) ||
            startTime >= endTime ||
            startTime < new TimeOnly(12, 0) ||
            endTime > new TimeOnly(20, 0) ||
            capacity < 1)
            return ValidationFailure<DeliverySlotTemplateDto>("بيانات موعد التوصيل غير صحيحة");
        if (zoneId.HasValue && !await _database.Zones.AnyAsync(
                zone => zone.Id == zoneId.Value, cancellationToken))
            return ValidationFailure<DeliverySlotTemplateDto>("منطقة الموعد غير موجودة");
        var sameScope = await _database.DeliverySlotTemplates
            .Where(template => template.IsActive &&
                template.ZoneId == zoneId &&
                (!currentId.HasValue || template.Id != currentId.Value))
            .ToListAsync(cancellationToken);
        var overlaps = sameScope.Any(template =>
            startTime < template.EndTime && template.StartTime < endTime);
        return overlaps
            ? ValidationFailure<DeliverySlotTemplateDto>("موعد التوصيل يتداخل مع موعد نشط آخر")
            : null;
    }

    private bool IsSupportedSlotDate(DateOnly date)
    {
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(UtcNow, CairoTimeZone));
        return date == today || date == today.AddDays(1);
    }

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

    private void AddChangeLog(
        int orderId,
        ActorType actor,
        string field,
        string? oldValue,
        string? newValue,
        string? note) =>
        _database.OrderChangeLogs.Add(new OrderChangeLog
        {
            OrderId = orderId,
            ChangedBy = actor,
            ChangedAt = UtcNow,
            FieldChanged = field,
            OldValue = oldValue,
            NewValue = newValue,
            Note = note
        });

    private static Result<T> Failure<T>(Result result) =>
        Result<T>.Failure(
            result.ErrorCode ?? "INTERNAL_ERROR",
            result.ErrorMessage ?? "حدث خطأ غير متوقع، حاول مرة أخرى",
            result.Errors);

    private static Result<T> NotFound<T>() =>
        Result<T>.Failure("NOT_FOUND", "العنصر غير موجود", ["NOT_FOUND"]);

    private static Result NotFound() =>
        Result.Failure("NOT_FOUND", "العنصر غير موجود", ["NOT_FOUND"]);

    private static Result<T> Conflict<T>() =>
        Result<T>.Failure(
            "CONFLICT", "لا يمكن تنفيذ الإجراء على الحالة الحالية", ["CONFLICT"]);

    private static Result ValidationFailure(string message) =>
        Result.Failure("VALIDATION_ERROR", message, ["VALIDATION_ERROR"]);

    private static Result<T> ValidationFailure<T>(string message) =>
        Result<T>.Failure("VALIDATION_ERROR", message, ["VALIDATION_ERROR"]);

    private static decimal Money(decimal amount) =>
        decimal.Round(amount, 2, MidpointRounding.AwayFromZero);

    private static string? CleanOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static PagedResult<T> ToPaged<T>(
        List<T> items,
        PaginationParams pagination,
        int total) =>
        new()
        {
            Items = items,
            Page = pagination.Page,
            PageSize = pagination.PageSize,
            TotalCount = total
        };

    private static ZoneDto ToDto(Zone zone) =>
        new(zone.Id, zone.Name, zone.DeliveryFee, zone.IsActive);

    private static DeliverySlotTemplateDto ToDto(DeliverySlotTemplate template) =>
        new(
            template.Id,
            template.ZoneId,
            template.Label,
            template.StartTime,
            template.EndTime,
            template.MaxOrdersPerSlot,
            template.IsActive);

    private static CourierDto ToDto(Courier courier) =>
        new(courier.Id, courier.Name, courier.Phone, courier.Notes, courier.IsActive);

    private static StoreSettingsDto ToDto(StoreSettings settings) =>
        new(settings.FreeDeliveryEnabled, settings.FreeDeliveryThreshold);
}
