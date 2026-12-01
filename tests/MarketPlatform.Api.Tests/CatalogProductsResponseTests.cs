using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.EntityFrameworkCore;
using MarketPlatform.Infrastructure.Persistence;
using Npgsql;
using Xunit;

namespace MarketPlatform.Api.Tests;

public sealed class PostgresFactAttribute : FactAttribute
{
    public PostgresFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(
                Environment.GetEnvironmentVariable("MARKETPLATFORM_TEST_CONNECTION")))
        {
            Skip = "Set MARKETPLATFORM_TEST_CONNECTION to a dedicated PostgreSQL test database.";
        }
    }
}

public class CatalogProductsResponseTests
{
    [PostgresFact]
    public async Task ProductListReturnsPagedApiResponseShape()
    {
        using var factory = new TestApiFactory();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            await database.Database.MigrateAsync();
        }

        using var client = factory.CreateClient();
        using var response = await client.GetAsync("/api/v1/catalog/products");
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = document.RootElement;

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(root.GetProperty("success").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("message").GetString()));
        Assert.Equal(30, root.GetProperty("data").GetProperty("pageSize").GetInt32());
        Assert.Equal(1, root.GetProperty("data").GetProperty("page").GetInt32());
        Assert.True(root.GetProperty("data").GetProperty("items").ValueKind == JsonValueKind.Array);
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("traceId").GetString()));

        using var oversizedResponse =
            await client.GetAsync("/api/v1/catalog/products?pageSize=500");
        using var oversizedDocument =
            JsonDocument.Parse(await oversizedResponse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, oversizedResponse.StatusCode);
        Assert.Equal(
            100,
            oversizedDocument.RootElement.GetProperty("data").GetProperty("pageSize").GetInt32());

        using var missingProductResponse =
            await client.GetAsync("/api/v1/catalog/products/999999");
        using var missingProductDocument =
            JsonDocument.Parse(await missingProductResponse.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.NotFound, missingProductResponse.StatusCode);
        Assert.False(missingProductDocument.RootElement.GetProperty("success").GetBoolean());
        Assert.Contains(
            "NOT_FOUND",
            missingProductDocument.RootElement.GetProperty("errors")
                .EnumerateArray().Select(error => error.GetString()));
    }
}

internal sealed class TestApiFactory : WebApplicationFactory<Program>
{
    private readonly string _connectionString = GetTestConnectionString();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = _connectionString,
                ["Jwt:SigningKey"] = "identity-tests-only-signing-key-32-bytes-minimum",
                ["Jwt:Issuer"] = "MarketPlatform.Tests",
                ["Jwt:Audience"] = "MarketPlatform.Tests"
            });
        });
    }

    private static string GetTestConnectionString()
    {
        var value = Environment.GetEnvironmentVariable("MARKETPLATFORM_TEST_CONNECTION");
        if (string.IsNullOrWhiteSpace(value))
            throw new InvalidOperationException("A dedicated PostgreSQL test database is required.");

        var connection = new NpgsqlConnectionStringBuilder(value);
        if (string.IsNullOrWhiteSpace(connection.Database) ||
            !connection.Database.Contains("test", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("The integration-test database name must include 'test'.");

        return value;
    }
}
