using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Ordering;

public sealed record CartItemRequest(
    int ProductId,
    int Quantity,
    decimal? WeightKg = null,
    string? ItemNote = null,
    SelectionMode? SelectionMode = null,
    decimal? SelectionUnitValue = null);

public sealed record UpdateCartItemRequest(
    int Quantity,
    decimal? WeightKg = null,
    string? ItemNote = null,
    SelectionMode? SelectionMode = null,
    decimal? SelectionUnitValue = null);

/// <summary>
/// One cart line. <see cref="WeightKg"/> is the per-unit weight (the weight a
/// single unit adds); <see cref="TotalWeightKg"/> is the whole line
/// (<c>WeightKg × Quantity</c>). <see cref="SelectionMode"/> /
/// <see cref="SelectionUnitValue"/> carry how the customer chose the line so the
/// client renders count / weight / amount without deriving amounts itself.
/// </summary>
public sealed record CartItemDto(
    int Id,
    int ProductId,
    string ProductName,
    string? ProductImageUrl,
    PricingType PricingType,
    decimal PricePerUnit,
    int Quantity,
    decimal? WeightKg,
    string? ItemNote,
    decimal EstimatedLineTotal,
    SelectionMode SelectionMode,
    decimal SelectionUnitValue,
    decimal? TotalWeightKg,
    decimal? MaxWeightKg);

public sealed record CartDto(
    IReadOnlyList<CartItemDto> Items,
    decimal EstimatedTotal,
    bool ContainsWeighedItems,
    string? EstimateNotice);

public sealed class OrderAddressRequest
{
    public int? AddressId { get; set; }
    public int? ZoneId { get; set; }
    public string? Details { get; set; }
}

public sealed class CreateOrderRequest
{
    public string Phone { get; set; } = string.Empty;
    /// <summary>Optional: the only mandatory checkout data is phone + delivery zone.</summary>
    public string? Name { get; set; }
    public OrderAddressRequest Address { get; set; } = new();
    public DeliveryType DeliveryType { get; set; }
    public int? SlotId { get; set; }
    public IReadOnlyList<CartItemRequest> Items { get; set; } = Array.Empty<CartItemRequest>();
    public string? OrderNote { get; set; }
}

public sealed record OrderAddressSnapshot(int? AddressId, int ZoneId, string ZoneName, string Details);

public sealed record OrderItemDto(
    int Id,
    int ProductId,
    string ProductName,
    int Quantity,
    decimal? RequestedWeightKg,
    decimal? ActualWeightKg,
    decimal UnitPrice,
    decimal EstimatedLineTotal,
    decimal FinalLineTotal,
    string? ItemNote,
    bool IsSubstituted);

public sealed record OrderDto(
    string OrderNumber,
    string CustomerName,
    string CustomerPhone,
    OrderStatus Status,
    PaymentStatus PaymentStatus,
    PaymentMethod PaymentMethod,
    ActorType? CancelledBy,
    DeliveryType DeliveryType,
    IReadOnlyList<OrderItemDto> Items,
    decimal EstimatedSubtotal,
    decimal DeliveryFee,
    decimal EstimatedTotal,
    decimal CurrentTotal,
    decimal? FinalTotal,
    OrderAddressSnapshot Address,
    int? SlotId,
    DateTime? ScheduledFor,
    string? OrderNote,
    DateTime CreatedAt);

public sealed record OrderListItemDto(
    string OrderNumber,
    string CustomerName,
    string CustomerPhone,
    OrderStatus Status,
    DeliveryType DeliveryType,
    decimal Total,
    DateTime CreatedAt,
    DateTime? ScheduledFor);

public sealed record AvailableSlotDto(
    int SlotId,
    int TemplateId,
    int? ZoneId,
    string Label,
    DateOnly Date,
    DateTime StartsAt,
    int RemainingCapacity);

public sealed record AdminUpdateOrderItemRequest(int Quantity);

public sealed record OrderItemDecisionRequest(string Choice, int? SubstituteProductId);

public sealed record FixOrderWeightRequest(int ItemId, decimal ActualWeightKg);

public sealed record CancelOrderRequest(string Reason);

public sealed record TransitionOrderStatusRequest(OrderStatus Status);
