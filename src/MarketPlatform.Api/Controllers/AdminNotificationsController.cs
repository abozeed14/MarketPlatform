using MarketPlatform.Api.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Notifications;
using MarketPlatform.Domain.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[Authorize(Roles = "Admin,Staff")]
[Route("api/v1/admin/notifications")]
public sealed class AdminNotificationsController : ControllerBase
{
    private readonly INotificationService _notifications;

    public AdminNotificationsController(INotificationService notifications) =>
        _notifications = notifications;

    [HttpGet]
    public async Task<IActionResult> List(
        [FromQuery] PaginationParams pagination,
        [FromQuery] TelegramNotificationStatus? status,
        [FromQuery] string? orderNumber,
        CancellationToken cancellationToken)
    {
        var result = await _notifications.ListAsync(
            pagination, status, orderNumber, cancellationToken);
        return result.ToPagedApiActionResult(HttpContext, "تم جلب الإشعارات بنجاح");
    }

    [HttpPost("{id:int}/retry")]
    public async Task<IActionResult> Retry(int id, CancellationToken cancellationToken)
    {
        var result = await _notifications.RetryAsync(id, cancellationToken);
        return result.ToApiActionResult(HttpContext, "تمت إعادة جدولة الإشعار");
    }
}
