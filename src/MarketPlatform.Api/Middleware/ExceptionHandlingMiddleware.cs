using MarketPlatform.Api.Common;

namespace MarketPlatform.Api.Middleware;

public sealed class ExceptionHandlingMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<ExceptionHandlingMiddleware> _logger;

    public ExceptionHandlingMiddleware(
        RequestDelegate next,
        ILogger<ExceptionHandlingMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await _next(context);
        }
        catch (Exception exception)
        {
            var traceId = context.Items[CorrelationIdMiddleware.ContextItemKey] as string
                ?? context.TraceIdentifier;
            _logger.LogError(exception, "Unhandled exception. TraceId: {TraceId}", traceId);

            if (context.Response.HasStarted)
                return;

            context.Response.Clear();
            context.Response.Headers[CorrelationIdMiddleware.HeaderName] = traceId;
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            await context.Response.WriteAsJsonAsync(new ApiResponse<object>
            {
                Success = false,
                Message = "حدث خطأ غير متوقع، حاول مرة أخرى",
                Errors = new List<string> { "INTERNAL_ERROR" },
                TraceId = traceId
            });
        }
    }
}
