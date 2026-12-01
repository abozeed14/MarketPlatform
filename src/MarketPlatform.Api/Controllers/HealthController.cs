using MarketPlatform.Infrastructure.Persistence;
using MarketPlatform.Api.Common;
using MarketPlatform.Api.Middleware;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Api.Controllers;

[ApiController]
[Route("api/health")]
[Route("api/v1/health")]
public class HealthController : ControllerBase
{
    private readonly MarketDbContext _db;

    public HealthController(MarketDbContext db)
    {
        _db = db;
    }

    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var dbOk = await _db.Database.CanConnectAsync(cancellationToken);
        return Ok(new ApiResponse<object>
        {
            Success = true,
            Message = dbOk ? "الخدمة تعمل بنجاح" : "الخدمة تعمل مع تعذر الاتصال بقاعدة البيانات",
            Data = new
            {
                status = dbOk ? "healthy" : "degraded",
                database = dbOk ? "connected" : "unreachable",
                time = DateTime.UtcNow
            },
            TraceId = HttpContext.Items[CorrelationIdMiddleware.ContextItemKey] as string
                ?? HttpContext.TraceIdentifier
        });
    }
}
