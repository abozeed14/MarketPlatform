using System.Security.Claims;
using FluentValidation;
using MarketPlatform.Api.Common;
using MarketPlatform.Application.Ordering;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("api/v1/cart")]
public sealed class CartController : ControllerBase
{
    private readonly IOrderingService _ordering;

    public CartController(IOrderingService ordering) => _ordering = ordering;

    [HttpGet]
    public async Task<IActionResult> Get(
        [FromQuery] string? phone,
        CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId, out var failure))
            return failure!;
        var result = await _ordering.GetCartAsync(customerId, phone, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب السلة بنجاح");
    }

    [HttpPost("items")]
    public async Task<IActionResult> AddItem(
        [FromQuery] string? phone,
        [FromBody] CartItemRequest request,
        [FromServices] IValidator<CartItemRequest> validator,
        CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId, out var failure))
            return failure!;
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _ordering.AddCartItemAsync(customerId, phone, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تمت إضافة المنتج إلى السلة بنجاح");
    }

    [HttpPut("items/{itemId:int}")]
    public async Task<IActionResult> UpdateItem(
        int itemId,
        [FromQuery] string? phone,
        [FromBody] UpdateCartItemRequest request,
        [FromServices] IValidator<UpdateCartItemRequest> validator,
        CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId, out var failure))
            return failure!;
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _ordering.UpdateCartItemAsync(
            customerId, phone, itemId, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث السلة بنجاح");
    }

    [HttpDelete("items/{itemId:int}")]
    public async Task<IActionResult> RemoveItem(
        int itemId,
        [FromQuery] string? phone,
        CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId, out var failure))
            return failure!;
        var result = await _ordering.RemoveCartItemAsync(
            customerId, phone, itemId, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم حذف المنتج من السلة بنجاح");
    }

    [HttpDelete]
    public async Task<IActionResult> Clear(
        [FromQuery] string? phone,
        CancellationToken cancellationToken)
    {
        if (!TryGetCustomerId(out var customerId, out var failure))
            return failure!;
        var result = await _ordering.ClearCartAsync(customerId, phone, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم إفراغ السلة بنجاح");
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
