using FluentValidation;
using MarketPlatform.Api.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Delivery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin,Staff")]
[Route("api/v1/admin")]
public sealed class AdminDeliveryController : ControllerBase
{
    private readonly IDeliveryService _delivery;

    public AdminDeliveryController(IDeliveryService delivery) => _delivery = delivery;

    [HttpGet("delivery/failure-reasons")]
    public async Task<IActionResult> ListDeliveryFailureReasons(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.ListDeliveryFailureReasonsAsync(
            pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب أسباب تعذر التوصيل بنجاح");
    }

    [HttpGet("settings")]
    public async Task<IActionResult> GetStoreSettings(CancellationToken cancellationToken)
    {
        var result = await _delivery.GetStoreSettingsAsync(cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب إعدادات المتجر بنجاح");
    }

    [HttpPut("settings")]
    public async Task<IActionResult> UpdateStoreSettings(
        [FromBody] UpdateStoreSettingsRequest request,
        [FromServices] IValidator<UpdateStoreSettingsRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.UpdateStoreSettingsAsync(request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث إعدادات المتجر بنجاح");
    }

    [HttpGet("zones")]
    public async Task<IActionResult> ListZones(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.ListZonesAsync(pagination, cancellationToken: cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب المناطق بنجاح");
    }

    [HttpGet("zones/{id:int}")]
    public async Task<IActionResult> GetZone(int id, CancellationToken cancellationToken)
    {
        var result = await _delivery.GetZoneAsync(id, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب المنطقة بنجاح");
    }

    [HttpPost("zones")]
    public async Task<IActionResult> CreateZone(
        [FromBody] CreateZoneRequest request,
        [FromServices] IValidator<CreateZoneRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.CreateZoneAsync(request, cancellationToken);
        return result.ToApiActionResult(
            HttpContext, "تم إنشاء المنطقة بنجاح", StatusCodes.Status201Created);
    }

    [HttpPut("zones/{id:int}")]
    public async Task<IActionResult> UpdateZone(
        int id,
        [FromBody] UpdateZoneRequest request,
        [FromServices] IValidator<UpdateZoneRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.UpdateZoneAsync(id, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث المنطقة بنجاح");
    }

    [HttpPatch("zones/{id:int}/active")]
    public async Task<IActionResult> SetZoneActive(
        int id,
        [FromBody] SetActiveRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.SetZoneActiveAsync(id, request.IsActive, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث حالة المنطقة بنجاح");
    }

    [HttpGet("delivery/slot-templates")]
    public async Task<IActionResult> ListSlotTemplates(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.ListSlotTemplatesAsync(pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب مواعيد التوصيل بنجاح");
    }

    [HttpPost("delivery/slot-templates")]
    public async Task<IActionResult> CreateSlotTemplate(
        [FromBody] CreateDeliverySlotTemplateRequest request,
        [FromServices] IValidator<CreateDeliverySlotTemplateRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.CreateSlotTemplateAsync(request, cancellationToken);
        return result.ToApiActionResult(
            HttpContext, "تم إنشاء موعد التوصيل بنجاح", StatusCodes.Status201Created);
    }

    [HttpPut("delivery/slot-templates/{id:int}")]
    public async Task<IActionResult> UpdateSlotTemplate(
        int id,
        [FromBody] UpdateDeliverySlotTemplateRequest request,
        [FromServices] IValidator<UpdateDeliverySlotTemplateRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.UpdateSlotTemplateAsync(id, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث موعد التوصيل بنجاح");
    }

    [HttpPatch("delivery/slot-templates/{id:int}/active")]
    public async Task<IActionResult> SetSlotTemplateActive(
        int id,
        [FromBody] SetActiveRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.SetSlotTemplateActiveAsync(
            id, request.IsActive, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث حالة موعد التوصيل بنجاح");
    }

    [HttpGet("delivery/slot-instances")]
    public async Task<IActionResult> ListSlotInstances(
        [FromQuery] DateOnly date,
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.ListSlotInstancesAsync(date, pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب مواعيد اليوم بنجاح");
    }

    [HttpPost("delivery/slot-instances/generate")]
    public async Task<IActionResult> GenerateSlotInstances(
        [FromBody] GenerateSlotInstancesRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.GenerateSlotInstancesAsync(request.Date, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم إنشاء مواعيد اليوم بنجاح");
    }

    [HttpGet("couriers")]
    public async Task<IActionResult> ListCouriers(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.ListCouriersAsync(pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب مندوبي التوصيل بنجاح");
    }

    [HttpPost("couriers")]
    public async Task<IActionResult> CreateCourier(
        [FromBody] CreateCourierRequest request,
        [FromServices] IValidator<CreateCourierRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.CreateCourierAsync(request, cancellationToken);
        return result.ToApiActionResult(
            HttpContext, "تم إضافة مندوب التوصيل بنجاح", StatusCodes.Status201Created);
    }

    [HttpPut("couriers/{id:int}")]
    public async Task<IActionResult> UpdateCourier(
        int id,
        [FromBody] UpdateCourierRequest request,
        [FromServices] IValidator<UpdateCourierRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        var result = await _delivery.UpdateCourierAsync(id, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث بيانات المندوب بنجاح");
    }

    [HttpPatch("couriers/{id:int}/active")]
    public async Task<IActionResult> SetCourierActive(
        int id,
        [FromBody] SetActiveRequest request,
        CancellationToken cancellationToken)
    {
        var result = await _delivery.SetCourierActiveAsync(id, request.IsActive, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث حالة المندوب بنجاح");
    }

    private async Task<IActionResult?> ValidateAsync<T>(
        T request,
        IValidator<T> validator,
        CancellationToken cancellationToken)
    {
        var validation = await validator.ValidateAsync(request, cancellationToken);
        return validation.IsValid
            ? null
            : BadRequest(ApiResponseMapper.ValidationError(
                HttpContext,
                validation.Errors.Select(error =>
                    $"VALIDATION_ERROR: {error.ErrorMessage}")));
    }
}
