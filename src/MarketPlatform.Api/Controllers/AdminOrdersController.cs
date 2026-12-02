using System.Security.Claims;
using FluentValidation;
using MarketPlatform.Api.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Delivery;
using MarketPlatform.Application.Ordering;
using MarketPlatform.Domain.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin,Staff")]
[Route("api/v1/admin/orders")]
public sealed class AdminOrdersController : ControllerBase
{
    private readonly IOrderingService _ordering;
    private readonly IDeliveryService _delivery;

    public AdminOrdersController(IOrderingService ordering, IDeliveryService delivery)
    {
        _ordering = ordering;
        _delivery = delivery;
    }

    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] PaginationParams pagination,
        [FromQuery] OrderStatus? status,
        [FromQuery] DateOnly? date,
        [FromQuery] string? search,
        CancellationToken cancellationToken)
    {
        var result = await _ordering.ListAdminOrdersAsync(
            pagination, status, date, search, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب الطلبات بنجاح");
    }

    [HttpGet("{orderNumber}")]
    public async Task<IActionResult> Get(
        string orderNumber,
        CancellationToken cancellationToken)
    {
        var result = await _ordering.GetAdminOrderAsync(orderNumber, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب تفاصيل الطلب بنجاح");
    }

    [HttpPost("{orderNumber}/confirm")]
    public async Task<IActionResult> Confirm(
        string orderNumber,
        CancellationToken cancellationToken)
    {
        var result = await _ordering.ConfirmOrderAsync(
            orderNumber, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تأكيد الطلب بنجاح");
    }

    [HttpPost("{orderNumber}/status")]
    public async Task<IActionResult> TransitionStatus(
        string orderNumber,
        [FromBody] TransitionOrderStatusRequest request,
        CancellationToken cancellationToken)
    {
        if (!Enum.IsDefined(request.Status) || request.Status == OrderStatus.Cancelled)
            return BadRequest(ApiResponseMapper.ValidationError(
                HttpContext, ["VALIDATION_ERROR: حالة الطلب غير صحيحة"]));
        var result = await _ordering.TransitionOrderStatusAsync(
            orderNumber, request.Status, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث حالة الطلب بنجاح");
    }

    [HttpPut("{orderNumber}/items/{itemId:int}")]
    public async Task<IActionResult> UpdateItemQuantity(
        string orderNumber,
        int itemId,
        [FromBody] AdminUpdateOrderItemRequest request,
        [FromServices] IValidator<AdminUpdateOrderItemRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _ordering.UpdateOrderItemQuantityAsync(
            orderNumber, itemId, request.Quantity, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث كمية المنتج في الطلب");
    }

    [HttpDelete("{orderNumber}/items/{itemId:int}")]
    public async Task<IActionResult> ChangeItem(
        string orderNumber,
        int itemId,
        [FromBody] OrderItemDecisionRequest request,
        [FromServices] IValidator<OrderItemDecisionRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _ordering.ChangeOrderItemAsync(
            orderNumber, itemId, request, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث المنتج في الطلب");
    }

    [HttpPost("{orderNumber}/fix-weight")]
    public async Task<IActionResult> FixWeight(
        string orderNumber,
        [FromBody] FixOrderWeightRequest request,
        [FromServices] IValidator<FixOrderWeightRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _ordering.FixOrderWeightAsync(
            orderNumber, request, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تثبيت الوزن والسعر النهائي");
    }

    [HttpPost("{orderNumber}/cancel")]
    public async Task<IActionResult> Cancel(
        string orderNumber,
        [FromBody] CancelOrderRequest request,
        [FromServices] IValidator<CancelOrderRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _ordering.CancelAdminOrderAsync(
            orderNumber, request.Reason, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم إلغاء الطلب بنجاح");
    }

    [HttpPost("{orderNumber}/assign-courier")]
    public async Task<IActionResult> AssignCourier(
        string orderNumber,
        [FromBody] AssignCourierRequest request,
        [FromServices] IValidator<AssignCourierRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.AssignCourierAsync(
            orderNumber, request.CourierId, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تعيين مندوب التوصيل بنجاح");
    }

    [HttpPost("{orderNumber}/deliver")]
    public async Task<IActionResult> Deliver(
        string orderNumber,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.DeliverOrderAsync(
            orderNumber, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تسجيل تسليم الطلب بنجاح");
    }

    [HttpPost("{orderNumber}/collect-payment")]
    public async Task<IActionResult> CollectPayment(
        string orderNumber,
        [FromBody] CollectPaymentRequest request,
        [FromServices] IValidator<CollectPaymentRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.CollectPaymentAsync(
            orderNumber, request, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تسجيل تحصيل المبلغ بنجاح");
    }

    [HttpPost("{orderNumber}/delivery-failed")]
    public async Task<IActionResult> DeliveryFailed(
        string orderNumber,
        [FromBody] DeliveryFailedRequest request,
        [FromServices] IValidator<DeliveryFailedRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.MarkDeliveryFailedAsync(
            orderNumber, request, GetActor(), cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تسجيل تعذر التوصيل بنجاح");
    }

    [HttpGet("{orderNumber}/delivery")]
    public async Task<IActionResult> GetDelivery(
        string orderNumber,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.GetDeliveryAsync(orderNumber, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب بيانات التوصيل بنجاح");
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

    private string GetActor()
    {
        var role = User.FindFirstValue("role") ?? "Staff";
        var subject = User.FindFirstValue("sub") ?? "unknown";
        return $"{role}:{subject}";
    }
}
