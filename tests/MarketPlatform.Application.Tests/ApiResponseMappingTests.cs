using MarketPlatform.Api.Common;
using MarketPlatform.Application.Common;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace MarketPlatform.Application.Tests;

public class ApiResponseMappingTests
{
    [Fact]
    public void MapsSuccessResultToApiResponse()
    {
        var context = CreateContext();
        var actionResult = Result<string>.Success("value")
            .ToApiActionResult(context, "تم بنجاح");

        var response = Assert.IsType<ApiResponse<string>>(
            Assert.IsType<ObjectResult>(actionResult).Value);

        Assert.Equal(StatusCodes.Status200OK, actionResult.StatusCode);
        Assert.True(response.Success);
        Assert.Equal("تم بنجاح", response.Message);
        Assert.Equal("value", response.Data);
        Assert.Equal("test-correlation-id", response.TraceId);
    }

    [Fact]
    public void MapsNotFoundFailureToApiResponseAndHttp404()
    {
        var context = CreateContext();
        var actionResult = Result<string>.Failure(
                "NOT_FOUND", "المنتج غير موجود", new[] { "NOT_FOUND" })
            .ToApiActionResult(context, "تم بنجاح");

        var response = Assert.IsType<ApiResponse<string>>(
            Assert.IsType<ObjectResult>(actionResult).Value);

        Assert.Equal(StatusCodes.Status404NotFound, actionResult.StatusCode);
        Assert.False(response.Success);
        Assert.Equal("المنتج غير موجود", response.Message);
        Assert.Equal(new[] { "NOT_FOUND" }, response.Errors);
        Assert.Null(response.Data);
    }

    private static DefaultHttpContext CreateContext()
    {
        var context = new DefaultHttpContext();
        context.Items[MarketPlatform.Api.Middleware.CorrelationIdMiddleware.ContextItemKey] =
            "test-correlation-id";
        return context;
    }
}
