using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Delivery;

public interface IDeliveryService
{
    Task<Result<PagedResult<DeliveryFailureReasonDto>>> ListDeliveryFailureReasonsAsync(
        PaginationParams pagination,
        CancellationToken cancellationToken = default);

    Task<Result<StoreSettingsDto>> GetStoreSettingsAsync(
        CancellationToken cancellationToken = default);

    Task<Result<StoreSettingsDto>> UpdateStoreSettingsAsync(
        UpdateStoreSettingsRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<PagedResult<ZoneDto>>> ListZonesAsync(
        PaginationParams pagination,
        bool activeOnly = false,
        CancellationToken cancellationToken = default);

    Task<Result<ZoneDto>> GetZoneAsync(int id, CancellationToken cancellationToken = default);

    Task<Result<ZoneDto>> CreateZoneAsync(
        CreateZoneRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<ZoneDto>> UpdateZoneAsync(
        int id,
        UpdateZoneRequest request,
        CancellationToken cancellationToken = default);

    Task<Result> SetZoneActiveAsync(
        int id,
        bool isActive,
        CancellationToken cancellationToken = default);

    Task<Result<PagedResult<DeliverySlotTemplateDto>>> ListSlotTemplatesAsync(
        PaginationParams pagination,
        CancellationToken cancellationToken = default);

    Task<Result<DeliverySlotTemplateDto>> CreateSlotTemplateAsync(
        CreateDeliverySlotTemplateRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<DeliverySlotTemplateDto>> UpdateSlotTemplateAsync(
        int id,
        UpdateDeliverySlotTemplateRequest request,
        CancellationToken cancellationToken = default);

    Task<Result> SetSlotTemplateActiveAsync(
        int id,
        bool isActive,
        CancellationToken cancellationToken = default);

    Task<Result<PagedResult<SlotInstanceDto>>> ListSlotInstancesAsync(
        DateOnly date,
        PaginationParams pagination,
        CancellationToken cancellationToken = default);

    Task<Result<GeneratedSlotInstancesDto>> GenerateSlotInstancesAsync(
        DateOnly date,
        CancellationToken cancellationToken = default);

    Task<Result<PagedResult<CourierDto>>> ListCouriersAsync(
        PaginationParams pagination,
        CancellationToken cancellationToken = default);

    Task<Result<CourierDto>> CreateCourierAsync(
        CreateCourierRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<CourierDto>> UpdateCourierAsync(
        int id,
        UpdateCourierRequest request,
        CancellationToken cancellationToken = default);

    Task<Result> SetCourierActiveAsync(
        int id,
        bool isActive,
        CancellationToken cancellationToken = default);

    Task<Result<DeliveryRecordDto>> AssignCourierAsync(
        string orderNumber,
        int courierId,
        ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<DeliveryRecordDto>> DeliverOrderAsync(
        string orderNumber,
        ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<DeliveryRecordDto>> CollectPaymentAsync(
        string orderNumber,
        CollectPaymentRequest request,
        ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<DeliveryRecordDto>> MarkDeliveryFailedAsync(
        string orderNumber,
        DeliveryFailedRequest request,
        ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<DeliveryRecordDto>> GetDeliveryAsync(
        string orderNumber,
        CancellationToken cancellationToken = default);
}
