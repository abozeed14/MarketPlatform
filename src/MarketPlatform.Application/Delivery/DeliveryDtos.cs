using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Delivery;

public sealed record ZoneDto(int Id, string Name, decimal DeliveryFee, bool IsActive);

public sealed record DeliveryFailureReasonDto(int Id, string NameAr, bool IsActive);

public sealed record StoreSettingsDto(bool FreeDeliveryEnabled, decimal FreeDeliveryThreshold);

public sealed record UpdateStoreSettingsRequest(
    bool FreeDeliveryEnabled,
    decimal FreeDeliveryThreshold);

public sealed record CreateZoneRequest(string Name, decimal DeliveryFee);

public sealed record UpdateZoneRequest(string? Name, decimal? DeliveryFee);

public sealed record SetActiveRequest(bool IsActive);

public sealed record DeliverySlotTemplateDto(
    int Id,
    int? ZoneId,
    string Label,
    TimeOnly StartTime,
    TimeOnly EndTime,
    int MaxOrdersPerSlot,
    bool IsActive);

public sealed record CreateDeliverySlotTemplateRequest(
    int? ZoneId,
    string Label,
    TimeOnly StartTime,
    TimeOnly EndTime,
    int MaxOrdersPerSlot = 10);

public sealed record UpdateDeliverySlotTemplateRequest(
    int? ZoneId,
    string Label,
    TimeOnly StartTime,
    TimeOnly EndTime,
    int MaxOrdersPerSlot);

public sealed record SlotInstanceDto(
    int Id,
    int TemplateId,
    DateOnly Date,
    string Label,
    TimeOnly StartTime,
    TimeOnly EndTime,
    int ReservedCount,
    int Capacity,
    bool IsFull);

public sealed record GenerateSlotInstancesRequest(DateOnly Date);

public sealed record GeneratedSlotInstancesDto(DateOnly Date, int CreatedCount);

public sealed record CourierDto(
    int Id,
    string Name,
    string Phone,
    string? Notes,
    bool IsActive);

public sealed record CreateCourierRequest(string Name, string Phone, string? Notes = null);

public sealed record UpdateCourierRequest(string Name, string Phone, string? Notes);

public sealed record AssignCourierRequest(int CourierId);

public sealed record CollectPaymentRequest(decimal AmountCollected, int CollectedByCourierId);

public sealed record DeliveryFailedRequest(int DeliveryFailureReasonId, string? Note = null);

public sealed record DeliveryRecordDto(
    string OrderNumber,
    int CourierId,
    string CourierName,
    string CourierPhone,
    DateTime AssignedAt,
    DateTime? DeliveredAt,
    int? DeliveryFailureReasonId,
    string? DeliveryFailureReason,
    DateTime? DeliveryFailedAt,
    PaymentStatus PaymentStatus);
