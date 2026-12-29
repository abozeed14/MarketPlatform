using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Ordering;

public interface IOrderingService
{
    Task<Result<CartDto>> GetCartAsync(
        int? customerId, string? guestPhone, CancellationToken cancellationToken = default);

    Task<Result<CartDto>> AddCartItemAsync(
        int? customerId, string? guestPhone, CartItemRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<CartDto>> UpdateCartItemAsync(
        int? customerId, string? guestPhone, int itemId, UpdateCartItemRequest request,
        CancellationToken cancellationToken = default);

    Task<Result<CartDto>> RemoveCartItemAsync(
        int? customerId, string? guestPhone, int itemId,
        CancellationToken cancellationToken = default);

    Task<Result<CartDto>> ClearCartAsync(
        int? customerId, string? guestPhone, CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> CreateOrderAsync(
        CreateOrderRequest request, int? customerId, CancellationToken cancellationToken = default);

    Task<Result<IReadOnlyList<AvailableSlotDto>>> GetAvailableSlotsAsync(
        DateOnly date, CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> TrackOrderAsync(
        string orderNumber, string phone, CancellationToken cancellationToken = default);

    /// <summary>
    /// Guest self-service lookup by phone alone. Returns whether the phone owns an
    /// account, or — for a phone with no account — its latest order's status and
    /// total only. Never exposes product lines, address, name or internal notes.
    /// </summary>
    Task<Result<TrackByPhoneResponse>> TrackLatestOrderByPhoneAsync(
        string phone, CancellationToken cancellationToken = default);

    Task<Result<PagedResult<OrderListItemDto>>> ListAdminOrdersAsync(
        PaginationParams pagination, OrderStatus? status, DateOnly? date, string? search,
        CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> GetAdminOrderAsync(
        string orderNumber, CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> ConfirmOrderAsync(
        string orderNumber, ActorType actor, CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> TransitionOrderStatusAsync(
        string orderNumber, OrderStatus status, ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> UpdateOrderItemQuantityAsync(
        string orderNumber, int itemId, int quantity, ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> ChangeOrderItemAsync(
        string orderNumber, int itemId, OrderItemDecisionRequest request, ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> FixOrderWeightAsync(
        string orderNumber, FixOrderWeightRequest request, ActorType actor,
        CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> CancelAdminOrderAsync(
        string orderNumber, string reason, ActorType actor, CancellationToken cancellationToken = default);

    Task<Result<OrderDto>> CancelCustomerOrderAsync(
        string orderNumber, string phone, CancellationToken cancellationToken = default);
}
