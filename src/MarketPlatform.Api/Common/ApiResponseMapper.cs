using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;
using Microsoft.AspNetCore.Mvc;

namespace MarketPlatform.Api.Common;

public static class ApiResponseMapper
{
    public static ObjectResult ToApiActionResult(
        this Result result,
        HttpContext context,
        string successMessage,
        int successStatusCode = StatusCodes.Status200OK)
    {
        if (result.IsSuccess)
        {
            return new ObjectResult(new ApiResponse<object>
            {
                Success = true,
                Message = successMessage,
                TraceId = GetTraceId(context)
            })
            {
                StatusCode = successStatusCode
            };
        }

        var statusCode = GetStatusCode(result.ErrorCode);
        var knownError = statusCode != StatusCodes.Status500InternalServerError;
        return new ObjectResult(new ApiResponse<object>
        {
            Success = false,
            Message = knownError ? result.ErrorMessage ?? "حدث خطأ غير متوقع، حاول مرة أخرى" : "حدث خطأ غير متوقع، حاول مرة أخرى",
            Errors = knownError && result.Errors.Count > 0
                ? result.Errors
                : new List<string> { "INTERNAL_ERROR" },
            TraceId = GetTraceId(context)
        })
        {
            StatusCode = statusCode
        };
    }

    public static ApiResponse<object> Failure(
        HttpContext context,
        string errorCode,
        string message) =>
        new()
        {
            Success = false,
            Message = message,
            Errors = [errorCode],
            TraceId = GetTraceId(context)
        };

    public static ObjectResult ToApiActionResult<T>(
        this Result<T> result,
        HttpContext context,
        string successMessage,
        int successStatusCode = StatusCodes.Status200OK) =>
        Map(result, context, successMessage, successStatusCode, static value => value);

    public static ObjectResult ToPagedApiActionResult<T>(
        this Result<PagedResult<T>> result,
        HttpContext context,
        string successMessage) =>
        Map(result, context, successMessage, StatusCodes.Status200OK, value =>
            new PagedResponse<T>
            {
                Items = value?.Items ?? new List<T>(),
                Page = value?.Page ?? 1,
                PageSize = value?.PageSize ?? PaginationParams.DefaultPageSize,
                TotalCount = value?.TotalCount ?? 0,
                TotalPages = value?.TotalPages ?? 0
            });

    public static ApiResponse<object> ValidationError(HttpContext context, IEnumerable<string> errors) =>
        new()
        {
            Success = false,
            Message = "بيانات الطلب غير صحيحة",
            Errors = errors.ToList(),
            TraceId = GetTraceId(context)
        };

    private static ObjectResult Map<TSource, TResponse>(
        Result<TSource> result,
        HttpContext context,
        string successMessage,
        int successStatusCode,
        Func<TSource?, TResponse?> mapData)
    {
        if (result.IsSuccess)
        {
            return new ObjectResult(new ApiResponse<TResponse>
            {
                Success = true,
                Message = successMessage,
                Data = mapData(result.Value),
                TraceId = GetTraceId(context)
            })
            {
                StatusCode = successStatusCode
            };
        }

        var statusCode = GetStatusCode(result.ErrorCode);
        var knownError = statusCode != StatusCodes.Status500InternalServerError;
        return new ObjectResult(new ApiResponse<TResponse>
        {
            Success = false,
            Message = knownError ? result.ErrorMessage ?? "حدث خطأ غير متوقع، حاول مرة أخرى" : "حدث خطأ غير متوقع، حاول مرة أخرى",
            Errors = knownError && result.Errors.Count > 0
                ? result.Errors
                : new List<string> { "INTERNAL_ERROR" },
            TraceId = GetTraceId(context)
        })
        {
            StatusCode = statusCode
        };
    }

    private static int GetStatusCode(string? errorCode) => errorCode switch
    {
        "VALIDATION_ERROR" or "SLOT_UNAVAILABLE" or "OTP_EXPIRED" or "OTP_INVALID"
            => StatusCodes.Status400BadRequest,
        "NOT_FOUND" => StatusCodes.Status404NotFound,
        // Returned by the per-phone throttle; the per-IP limiter writes 429 itself.
        "RATE_LIMITED" => StatusCodes.Status429TooManyRequests,
        "UNAUTHORIZED" or "INVALID_CREDENTIALS" => StatusCodes.Status401Unauthorized,
        "FORBIDDEN" or "PHONE_NOT_VERIFIED" => StatusCodes.Status403Forbidden,
        // Storage not configured is a server-side capability gap, not a bad request.
        "UPLOAD_NOT_CONFIGURED" => StatusCodes.Status503ServiceUnavailable,
        // Upstream storage rejected the upload.
        "UPLOAD_FAILED" => StatusCodes.Status502BadGateway,
        "CONFLICT" or "SLOT_FULL" or "PRODUCT_UNAVAILABLE" or "PHONE_ALREADY_REGISTERED"
            or "ADDRESS_LIMIT_REACHED"
            => StatusCodes.Status409Conflict,
        "INTERNAL_ERROR" => StatusCodes.Status500InternalServerError,
        _ => StatusCodes.Status500InternalServerError
    };

    private static string GetTraceId(HttpContext context) =>
        context.Items[Middleware.CorrelationIdMiddleware.ContextItemKey] as string
        ?? context.TraceIdentifier;
}
