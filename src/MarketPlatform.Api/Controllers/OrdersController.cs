using System.Security.Claims;
using FluentValidation;
using MarketPlatform.Api.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Delivery;
using MarketPlatform.Application.Ordering;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/v1/orders")]
public sealed class OrdersController : ControllerBase
{
    private readonly IOrderingService _ordering;
    private readonly IDeliveryService _delivery;

    public OrdersController(IOrderingService ordering, IDeliveryService delivery)
    {
        _ordering = ordering;
        _delivery = delivery;
    }

    [HttpGet("zones")]
    public async Task<IActionResult> ListCheckoutZones(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.ListZonesAsync(
            pagination, activeOnly: true, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب مناطق التوصيل المتاحة بنجاح");
    }

    [HttpPost]
    public async Task<IActionResult> Create(
        [FromBody] CreateOrderRequest request,
        [FromServices] IValidator<CreateOrderRequest> validator,
        CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId, out var failure))
            return failure!;
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _ordering.CreateOrderAsync(request, customerId, cancellationToken);
        return result.ToApiActionResult(
            HttpContext, "تم إنشاء الطلب بنجاح", StatusCodes.Status201Created);
    }

    [HttpGet("available-slots")]
    public async Task<IActionResult> GetAvailableSlots(
        [FromQuery] DateOnly date,
        CancellationToken cancellationToken)
    {
        var result = await _ordering.GetAvailableSlotsAsync(date, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب مواعيد التوصيل المتاحة بنجاح");
    }

    [HttpGet("{orderNumber}")]
    public async Task<IActionResult> Track(
        string orderNumber,
        [FromQuery] string phone,
        CancellationToken cancellationToken)
    {
        var result = await _ordering.TrackOrderAsync(orderNumber, phone, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب تفاصيل الطلب بنجاح");
    }

    /// <summary>
    /// Guest self-service lookup by phone alone (no order number). Throttled
    /// per IP by the named policy and per phone by <see cref="IPhoneLookupThrottle"/>.
    /// </summary>
    [HttpPost("track-by-phone")]
    [EnableRateLimiting(RateLimitPolicies.TrackByPhone)]
    public async Task<IActionResult> TrackByPhone(
        [FromBody] TrackByPhoneRequest request,
        [FromServices] IValidator<TrackByPhoneRequest> validator,
        [FromServices] IPhoneLookupThrottle throttle,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        if (!throttle.TryAcquire(request.Phone))
        {
            return StatusCode(
                StatusCodes.Status429TooManyRequests,
                ApiResponseMapper.Failure(HttpContext, "RATE_LIMITED", "حاول تاني بعد شوية"));
        }

        var result = await _ordering.TrackLatestOrderByPhoneAsync(
            request.Phone, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب حالة الطلب بنجاح");
    }

    [HttpPost("{orderNumber}/cancel")]
    public async Task<IActionResult> Cancel(
        string orderNumber,
        [FromQuery] string phone,
        CancellationToken cancellationToken)
    {
        var result = await _ordering.CancelCustomerOrderAsync(
            orderNumber, phone, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم إلغاء الطلب بنجاح");
    }

    private async Task<IActionResult?> ValidateAsync<T>(
        T request,
        IValidator<T> validator,
        CancellationToken cancellationToken)
    {
        var result = await validator.ValidateAsync(request, cancellationToken);
        return result.IsValid
            ? null
            : BadRequest(ApiResponseMapper.ValidationError(
                HttpContext,
                result.Errors.Select(error => $"VALIDATION_ERROR: {error.ErrorMessage}")));
    }

    private bool TryGetCustomerId(out int? customerId, out IActionResult? failure)
    {
        customerId = null;
        failure = null;
        if (User.Identity?.IsAuthenticated != true)
            return true;

        var role = User.FindFirstValue("role");
        var subject = User.FindFirstValue("sub");
        if (role == "Customer" && int.TryParse(subject, out var parsedId))
        {
            customerId = parsedId;
            return true;
        }

        failure = StatusCode(StatusCodes.Status403Forbidden,
            ApiResponseMapper.Failure(HttpContext, "FORBIDDEN", "ليس لديك صلاحية لتنفيذ هذا الإجراء"));
        return false;
    }
}
