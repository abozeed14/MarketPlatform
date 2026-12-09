using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using MarketPlatform.Application.Identity;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace MarketPlatform.Api.Tests;

public sealed class CatalogAuthorizationTests
{
    [Fact]
    public async Task UnauthenticatedProductWriteReturnsUnauthorizedApiResponse()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();

        using var response = await client.PostAsJsonAsync(
            "/api/v1/catalog/products", new { });

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Unauthorized, "UNAUTHORIZED");
    }

    [Fact]
    public async Task CustomerProductWriteReturnsForbiddenApiResponse()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Customer", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        using var response = await client.PostAsJsonAsync(
            "/api/v1/catalog/products", new { });

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Forbidden, "FORBIDDEN");
    }

    [Fact]
    public async Task UnauthenticatedAdminOrderListReturnsUnauthorizedApiResponse()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/api/v1/admin/orders");

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Unauthorized, "UNAUTHORIZED");
    }

    [Fact]
    public async Task CustomerCannotAccessAdminOrderList()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Customer", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        using var response = await client.GetAsync("/api/v1/admin/orders");

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Forbidden, "FORBIDDEN");
    }

    [Fact]
    public async Task UnauthenticatedNotificationListReturnsUnauthorized()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/api/v1/admin/notifications");

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Unauthorized, "UNAUTHORIZED");
    }

    [Fact]
    public async Task CustomerCannotAccessAdminNotifications()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Customer", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        using var response = await client.GetAsync("/api/v1/admin/notifications");

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Forbidden, "FORBIDDEN");
    }

    [Fact]
    public async Task UnauthenticatedZoneManagementReturnsUnauthorized()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();

        using var response = await client.PostAsJsonAsync(
            "/api/v1/admin/zones", new { name = "Test", deliveryFee = 10m });

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Unauthorized, "UNAUTHORIZED");
    }

    [Fact]
    public async Task CustomerCannotManageCouriers()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Customer", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        using var response = await client.GetAsync("/api/v1/admin/couriers");

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Forbidden, "FORBIDDEN");
    }

    [Fact]
    public async Task DeliveryFailedWithoutReasonReturnsValidationError()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Admin", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        using var response = await client.PostAsJsonAsync(
            "/api/v1/admin/orders/MP-2026-000001/delivery-failed", new { });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.False(json.RootElement.GetProperty("success").GetBoolean());
        Assert.Contains(
            json.RootElement.GetProperty("errors").EnumerateArray(),
            error => error.GetString()!.StartsWith("VALIDATION_ERROR", StringComparison.Ordinal));
    }

    [Fact]
    public async Task UnauthenticatedOrderConfirmationReturnsUnauthorizedApiResponse()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();

        using var response = await client.PostAsync(
            "/api/v1/admin/orders/MP-2026-000001/confirm", content: null);

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Unauthorized, "UNAUTHORIZED");
    }

    [Fact]
    public async Task CustomerCannotConfirmAdminOrder()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Customer", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);

        using var response = await client.PostAsync(
            "/api/v1/admin/orders/MP-2026-000001/confirm", content: null);

        await AssertAuthorizationFailureAsync(
            response, HttpStatusCode.Forbidden, "FORBIDDEN");
    }

    [Fact]
    public async Task FailureReasonListRequiresAdminAuthorization()
    {
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();

        using var anonymousResponse = await client.GetAsync(
            "/api/v1/admin/delivery/failure-reasons");
        await AssertAuthorizationFailureAsync(
            anonymousResponse, HttpStatusCode.Unauthorized, "UNAUTHORIZED");

        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, "Customer", "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
        using var customerResponse = await client.GetAsync(
            "/api/v1/admin/delivery/failure-reasons");
        await AssertAuthorizationFailureAsync(
            customerResponse, HttpStatusCode.Forbidden, "FORBIDDEN");
    }

    private static async Task AssertAuthorizationFailureAsync(
        HttpResponseMessage response,
        HttpStatusCode expectedStatus,
        string expectedCode)
    {
        Assert.Equal(expectedStatus, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = json.RootElement;
        Assert.False(root.GetProperty("success").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("message").GetString()));
        Assert.Contains(
            expectedCode,
            root.GetProperty("errors").EnumerateArray()
                .Select(error => error.GetString()));
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("traceId").GetString()));
    }
}

internal sealed class AuthorizationApiFactory : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] =
                    "Host=localhost;Port=5432;Database=market_platform_test;Username=test;Password=test",
                ["Jwt:SigningKey"] = "catalog-auth-tests-signing-key-32-bytes-minimum",
                ["Jwt:Issuer"] = "MarketPlatform.Tests",
                ["Jwt:Audience"] = "MarketPlatform.Tests"
            });
        });
    }
}
