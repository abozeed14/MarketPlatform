using System.Security.Claims;
using FluentValidation;
using MarketPlatform.Api.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Identity;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[Route("api/v1/identity")]
public sealed class IdentityController : ControllerBase
{
    private readonly IIdentityService _identity;

    public IdentityController(IIdentityService identity) => _identity = identity;

    [AllowAnonymous]
    [HttpPost("check-phone")]
    [EnableRateLimiting(RateLimitPolicies.CheckPhone)]
    public async Task<IActionResult> CheckPhone(
        [FromBody] CheckPhoneRequest request,
        [FromServices] IValidator<CheckPhoneRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _identity.CheckPhoneAsync(request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم التحقق من رقم الهاتف");
    }

    [AllowAnonymous]
    [HttpPost("register")]
    public async Task<IActionResult> Register(
        [FromBody] RegisterRequest request,
        [FromServices] IValidator<RegisterRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _identity.RegisterAsync(request, cancellationToken);
        return result.ToApiActionResult(
            HttpContext, "تم إنشاء الحساب وتسجيل الدخول", StatusCodes.Status201Created);
    }

    [AllowAnonymous]
    [HttpPost("verify-phone")]
    public async Task<IActionResult> VerifyPhone(
        [FromBody] VerifyPhoneRequest request,
        [FromServices] IValidator<VerifyPhoneRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _identity.VerifyPhoneAsync(request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تأكيد رقم الهاتف");
    }

    [AllowAnonymous]
    [HttpPost("login")]
    public async Task<IActionResult> Login(
        [FromBody] LoginRequest request,
        [FromServices] IValidator<LoginRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _identity.LoginAsync(request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تسجيل الدخول بنجاح");
    }

    [AllowAnonymous]
    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh(
        [FromBody] RefreshTokenRequest request,
        [FromServices] IValidator<RefreshTokenRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _identity.RefreshAsync(request.RefreshToken, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تجديد الجلسة بنجاح");
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout(CancellationToken cancellationToken)
    {
        if (!TryGetIdentity(out var userId, out var userType))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));

        var result = await _identity.LogoutAsync(userId, userType, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تسجيل الخروج بنجاح");
    }

    [Authorize(Roles = "Customer")]
    [HttpGet("me")]
    public async Task<IActionResult> GetMyProfile(CancellationToken cancellationToken)
    {
        if (!TryGetIdentity(out var customerId, out _))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));
        var result = await _identity.GetMyProfileAsync(customerId, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم جلب بيانات الحساب بنجاح");
    }

    [Authorize(Roles = "Customer")]
    [HttpGet("orders")]
    public async Task<IActionResult> GetMyOrders(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        if (!TryGetIdentity(out var customerId, out _))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));
        var result = await _identity.GetMyOrdersAsync(
            customerId, pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب طلباتك بنجاح");
    }

    [AllowAnonymous]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword(
        [FromBody] ForgotPasswordRequest request,
        [FromServices] IValidator<ForgotPasswordRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _identity.ForgotPasswordAsync(request, cancellationToken);
        return result.ToApiActionResult(
            HttpContext, "إذا كان الرقم مسجلاً فسيتم إرسال رمز استعادة كلمة المرور");
    }

    [AllowAnonymous]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword(
        [FromBody] ResetPasswordRequest request,
        [FromServices] IValidator<ResetPasswordRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;

        var result = await _identity.ResetPasswordAsync(request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث كلمة المرور بنجاح");
    }

    [Authorize(Roles = "Customer")]
    [HttpGet("addresses")]
    public async Task<IActionResult> GetAddresses(
        [FromQuery] PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        if (!TryGetIdentity(out var customerId, out _))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));

        var result = await _identity.GetAddressesAsync(
            customerId, pagination, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب العناوين بنجاح");
    }

    [Authorize(Roles = "Customer")]
    [HttpPost("addresses")]
    public async Task<IActionResult> CreateAddress(
        [FromBody] CreateAddressRequest request,
        [FromServices] IValidator<CreateAddressRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        if (!TryGetIdentity(out var customerId, out _))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));

        var result = await _identity.CreateAddressAsync(
            customerId, request, cancellationToken);
        return result.ToApiActionResult(
            HttpContext, "تم إضافة العنوان بنجاح", StatusCodes.Status201Created);
    }

    [Authorize(Roles = "Customer")]
    [HttpPut("addresses/{id:int}")]
    public async Task<IActionResult> UpdateAddress(
        int id,
        [FromBody] UpdateAddressRequest request,
        [FromServices] IValidator<UpdateAddressRequest> validator,
        CancellationToken cancellationToken)
    {
        var invalid = await ValidateAsync(request, validator, cancellationToken);
        if (invalid is not null)
            return invalid;
        if (!TryGetIdentity(out var customerId, out _))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));

        var result = await _identity.UpdateAddressAsync(
            customerId, id, request, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم تحديث العنوان بنجاح");
    }

    [Authorize(Roles = "Customer")]
    [HttpDelete("addresses/{id:int}")]
    public async Task<IActionResult> DeleteAddress(
        int id,
        CancellationToken cancellationToken)
    {
        if (!TryGetIdentity(out var customerId, out _))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));

        var result = await _identity.DeleteAddressAsync(
            customerId, id, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم حذف العنوان بنجاح");
    }

    [Authorize(Roles = "Customer")]
    [HttpPost("link-past-orders")]
    public async Task<IActionResult> LinkPastOrders(CancellationToken cancellationToken)
    {
        if (!TryGetIdentity(out var customerId, out _))
            return Unauthorized(ApiResponseMapper.Failure(
                HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));

        var result = await _identity.LinkPastOrdersAsync(customerId, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تم ربط الطلبات السابقة بنجاح");
    }

    private async Task<IActionResult?> ValidateAsync<T>(
        T request,
        IValidator<T> validator,
        CancellationToken cancellationToken)
    {
        var validation = await validator.ValidateAsync(request, cancellationToken);
        if (validation.IsValid)
            return null;

        var errors = validation.Errors
            .Select(error => $"VALIDATION_ERROR: {error.ErrorMessage}");
        return BadRequest(ApiResponseMapper.ValidationError(HttpContext, errors));
    }

    private bool TryGetIdentity(out int userId, out IdentityUserType userType)
    {
        userId = 0;
        userType = default;
        var subject = User.FindFirstValue("sub");
        var role = User.FindFirstValue("role");
        if (!int.TryParse(subject, out userId) || string.IsNullOrWhiteSpace(role))
            return false;

        if (role == "Customer")
        {
            userType = IdentityUserType.Customer;
            return true;
        }

        if (role is "Admin" or "Staff")
        {
            userType = IdentityUserType.AdminUser;
            return true;
        }

        return false;
    }
}
