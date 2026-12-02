using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace MarketPlatform.Api.Tests;

[CollectionDefinition("Identity PostgreSQL tests", DisableParallelization = true)]
public sealed class IdentityPostgresCollection
{
}

[Collection("Identity PostgreSQL tests")]
public sealed class IdentityEndpointsTests
{
    [PostgresFact]
    public async Task RegisterWithDuplicatePhoneReturnsConflict()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        await SeedCustomerAsync(factory, phone, verified: true);

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/register",
            new { phone, password = "Password123!", name = "Test customer" });

        await AssertErrorAsync(response, HttpStatusCode.Conflict, "PHONE_ALREADY_REGISTERED");
    }

    [PostgresFact]
    public async Task CorrectOtpIsRejectedAfterFiveFailedAttempts()
    {
        using var factory = await CreateInitializedFactoryAsync();
        using var client = factory.CreateClient();
        var phone = NewPhone();

        using var registrationResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/register",
            new { phone, password = "Password123!", name = "OTP test customer" });
        Assert.Equal(HttpStatusCode.Created, registrationResponse.StatusCode);

        var sender = factory.Services.GetRequiredService<CapturingPhoneOtpSender>();
        var correctCode = sender.GetCode(phone);
        var wrongCode = correctCode == "000000" ? "000001" : "000000";

        for (var attempt = 0; attempt < 5; attempt++)
        {
            using var wrongCodeResponse = await client.PostAsJsonAsync(
                "/api/v1/identity/verify-phone",
                new { phone, code = wrongCode });
            await AssertErrorAsync(
                wrongCodeResponse, HttpStatusCode.BadRequest, "OTP_INVALID");
        }

        using var correctCodeResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/verify-phone",
            new { phone, code = correctCode });
        await AssertErrorAsync(
            correctCodeResponse, HttpStatusCode.BadRequest, "OTP_INVALID");
    }

    [PostgresFact]
    public async Task LoginWithWrongPasswordReturnsInvalidCredentials()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var customer = await SeedCustomerAsync(factory, NewPhone(), verified: true);

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/login",
            new { login = customer.Phone, password = "WrongPassword123!" });

        await AssertErrorAsync(response, HttpStatusCode.Unauthorized, "INVALID_CREDENTIALS");
    }

    [PostgresFact]
    public async Task LoginBeforePhoneVerificationReturnsForbidden()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var customer = await SeedCustomerAsync(factory, NewPhone(), verified: false);

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/login",
            new { login = customer.Phone, password = "Password123!" });

        await AssertErrorAsync(response, HttpStatusCode.Forbidden, "PHONE_NOT_VERIFIED");
    }

    [PostgresFact]
    public async Task SixthAddressReturnsAddressLimitConflict()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var customer = await SeedCustomerAsync(factory, NewPhone(), verified: true);
        var zoneId = await SeedZoneAndAddressesAsync(factory, customer.Id, addressCount: 5);
        using var client = factory.CreateClient();
        await AuthenticateAsync(client, customer.Phone);

        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/addresses",
            new { zoneId, details = "New address", isDefault = false });

        await AssertErrorAsync(response, HttpStatusCode.Conflict, "ADDRESS_LIMIT_REACHED");
    }

    [PostgresFact]
    public async Task ReusingRefreshTokenRevokesItsTokenFamily()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var customer = await SeedCustomerAsync(factory, NewPhone(), verified: true);
        using var client = factory.CreateClient();

        using var loginResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/login",
            new { login = customer.Phone, password = "Password123!" });
        Assert.Equal(HttpStatusCode.OK, loginResponse.StatusCode);
        using var loginJson = JsonDocument.Parse(await loginResponse.Content.ReadAsStringAsync());
        var originalRefreshToken = loginJson.RootElement.GetProperty("data")
            .GetProperty("refreshToken").GetString()!;

        using var firstRefreshResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/refresh",
            new { refreshToken = originalRefreshToken });
        Assert.Equal(HttpStatusCode.OK, firstRefreshResponse.StatusCode);
        using var firstRefreshJson =
            JsonDocument.Parse(await firstRefreshResponse.Content.ReadAsStringAsync());
        var replacementRefreshToken = firstRefreshJson.RootElement.GetProperty("data")
            .GetProperty("refreshToken").GetString()!;

        using var reusedResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/refresh",
            new { refreshToken = originalRefreshToken });
        await AssertErrorAsync(reusedResponse, HttpStatusCode.Unauthorized, "UNAUTHORIZED");

        using var familyTokenResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/refresh",
            new { refreshToken = replacementRefreshToken });
        await AssertErrorAsync(familyTokenResponse, HttpStatusCode.Unauthorized, "UNAUTHORIZED");
    }

    private static async Task<TestApiFactory> CreateInitializedFactoryAsync()
    {
        var factory = new TestApiFactory();
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        await database.Database.MigrateAsync();
        return factory;
    }

    private static async Task<Customer> SeedCustomerAsync(
        TestApiFactory factory,
        string phone,
        bool verified)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
        var customer = new Customer
        {
            Phone = phone,
            Name = "Identity test customer",
            IsGuest = false,
            IsPhoneVerified = verified,
            PasswordHash = passwords.Hash("Password123!")
        };
        database.Customers.Add(customer);
        await database.SaveChangesAsync();
        return customer;
    }

    private static async Task<int> SeedZoneAndAddressesAsync(
        TestApiFactory factory,
        int customerId,
        int addressCount)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        var zone = new Zone
        {
            Name = $"Identity test zone {Guid.NewGuid():N}",
            DeliveryFee = 10m,
            IsActive = true
        };
        database.Zones.Add(zone);
        await database.SaveChangesAsync();
        for (var index = 0; index < addressCount; index++)
        {
            database.Addresses.Add(new Address
            {
                CustomerId = customerId,
                ZoneId = zone.Id,
                Details = $"Test address {index + 1}",
                IsDefault = index == 0
            });
        }

        await database.SaveChangesAsync();
        return zone.Id;
    }

    private static async Task AuthenticateAsync(HttpClient client, string phone)
    {
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/login",
            new { login = phone, password = "Password123!" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue(
            "Bearer", json.RootElement.GetProperty("data").GetProperty("accessToken").GetString());
    }

    private static async Task AssertErrorAsync(
        HttpResponseMessage response,
        HttpStatusCode expectedStatus,
        string expectedCode)
    {
        Assert.Equal(expectedStatus, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.False(json.RootElement.GetProperty("success").GetBoolean());
        Assert.Contains(
            expectedCode,
            json.RootElement.GetProperty("errors").EnumerateArray()
                .Select(error => error.GetString()));
    }

    private static string NewPhone() =>
        $"+2010{Random.Shared.Next(0, 100_000_000):D8}";
}
