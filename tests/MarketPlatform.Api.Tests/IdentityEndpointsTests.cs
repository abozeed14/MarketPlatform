using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Ordering;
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
    public async Task RegisterConvertsGuestCustomerAndPreservesItsPastOrders()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        int guestCustomerId;
        int guestOrderId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var zone = new Zone
            {
                Name = $"Registration test zone {Guid.NewGuid():N}",
                DeliveryFee = 10m,
                IsActive = true
            };
            var guest = new Customer
            {
                Phone = phone,
                Name = "Guest customer",
                IsGuest = true
            };
            database.Zones.Add(zone);
            database.Customers.Add(guest);
            await database.SaveChangesAsync();

            var order = new Order
            {
                OrderNumber = $"MP-2026-{Random.Shared.Next(100_000, 999_999):D6}",
                Customer = guest,
                CustomerNameSnapshot = guest.Name,
                CustomerPhoneSnapshot = phone,
                AddressSnapshot = "{}",
                ZoneId = zone.Id,
                DeliveryType = DeliveryType.Asap
            };
            database.Orders.Add(order);
            await database.SaveChangesAsync();
            guestCustomerId = guest.Id;
            guestOrderId = order.Id;
        }

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/register",
            new { phone, password = "Password123!", name = "Converted account" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var data = json.RootElement.GetProperty("data");
        Assert.False(string.IsNullOrWhiteSpace(data.GetProperty("accessToken").GetString()));
        Assert.False(string.IsNullOrWhiteSpace(data.GetProperty("refreshToken").GetString()));
        await using var verifyScope = factory.Services.CreateAsyncScope();
        var verifyDatabase = verifyScope.ServiceProvider.GetRequiredService<MarketDbContext>();
        var converted = await verifyDatabase.Customers.SingleAsync(
            customer => customer.Id == guestCustomerId);
        var preservedOrder = await verifyDatabase.Orders.SingleAsync(
            order => order.Id == guestOrderId);
        Assert.False(converted.IsGuest);
        Assert.Equal("Converted account", converted.Name);
        Assert.NotNull(converted.PasswordHash);
        Assert.False(converted.IsPhoneVerified);
        Assert.Equal(guestCustomerId, preservedOrder.CustomerId);
    }

    [PostgresFact]
    public async Task LinkPastOrdersLinksUnassignedOrdersByVerifiedPhone()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        int customerId;
        int orderId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
            var zone = new Zone
            {
                Name = $"Link orders test zone {Guid.NewGuid():N}",
                DeliveryFee = 10m,
                IsActive = true
            };
            var customer = new Customer
            {
                Phone = phone,
                Name = "Verified customer",
                IsGuest = false,
                IsPhoneVerified = true,
                PasswordHash = passwords.Hash("Password123!")
            };
            database.Zones.Add(zone);
            database.Customers.Add(customer);
            await database.SaveChangesAsync();
            var order = new Order
            {
                OrderNumber = $"MP-2026-{Random.Shared.Next(100_000, 999_999):D6}",
                CustomerId = null,
                CustomerNameSnapshot = "Guest name",
                CustomerPhoneSnapshot = phone,
                AddressSnapshot = "{}",
                ZoneId = zone.Id,
                DeliveryType = DeliveryType.Asap
            };
            database.Orders.Add(order);
            await database.SaveChangesAsync();
            customerId = customer.Id;
            orderId = order.Id;
        }

        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var token = tokenService.Issue(customerId, "Customer", phone);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token.AccessToken);
        using var response = await client.PostAsync(
            "/api/v1/identity/link-past-orders",
            content: null);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Equal(
            1,
            json.RootElement.GetProperty("data").GetProperty("linkedCount").GetInt32());
        await using var verifyScope = factory.Services.CreateAsyncScope();
        var verifyDatabase = verifyScope.ServiceProvider.GetRequiredService<MarketDbContext>();
        Assert.Equal(
            customerId,
            (await verifyDatabase.Orders.SingleAsync(order => order.Id == orderId)).CustomerId);
    }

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
        // Registration no longer sends an OTP, so the verification row is seeded
        // directly to exercise the still-present verify-phone endpoint.
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        const string correctCode = "123456";
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
            database.Customers.Add(new Customer
            {
                Phone = phone,
                Name = "OTP test customer",
                IsGuest = false,
                IsPhoneVerified = false,
                PasswordHash = passwords.Hash("Password123!")
            });
            database.PhoneVerifications.Add(new PhoneVerification
            {
                Phone = phone,
                CodeHash = passwords.Hash(correctCode),
                ExpiresAt = DateTime.UtcNow.AddMinutes(10),
                Attempts = 0,
                IsUsed = false,
                Purpose = "Registration"
            });
            await database.SaveChangesAsync();
        }

        using var client = factory.CreateClient();
        const string wrongCode = "000000";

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
    public async Task UnverifiedLegacyAccountCanLogInAfterOtpRemoval()
    {
        // Accounts created under the old OTP regime (never verified) must still
        // be able to log in now that the PHONE_NOT_VERIFIED gate is gone.
        using var factory = await CreateInitializedFactoryAsync();
        var customer = await SeedCustomerAsync(factory, NewPhone(), verified: false);

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/login",
            new { login = customer.Phone, password = "Password123!" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.False(string.IsNullOrWhiteSpace(
            json.RootElement.GetProperty("data").GetProperty("accessToken").GetString()));
    }

    [PostgresFact]
    public async Task CheckPhoneReportsExistsOnlyForRegisteredAccounts()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var registeredPhone = NewPhone();
        await SeedCustomerAsync(factory, registeredPhone, verified: false);

        var guestOnlyPhone = NewPhone();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            database.Customers.Add(new Customer
            {
                Phone = guestOnlyPhone,
                Name = "Guest only",
                IsGuest = true
            });
            await database.SaveChangesAsync();
        }

        var adminPhone = NewPhone();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
            database.AdminUsers.Add(new AdminUser
            {
                Name = "Admin phone",
                Role = "Admin",
                Phone = adminPhone,
                PasswordHash = passwords.Hash("Password123!"),
                IsActive = true
            });
            await database.SaveChangesAsync();
        }

        using var client = factory.CreateClient();

        using var registeredResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/check-phone", new { phone = registeredPhone });
        Assert.Equal(HttpStatusCode.OK, registeredResponse.StatusCode);
        using var registeredJson =
            JsonDocument.Parse(await registeredResponse.Content.ReadAsStringAsync());
        Assert.True(registeredJson.RootElement.GetProperty("data").GetProperty("exists").GetBoolean());

        // An Admin/Staff phone counts as existing so the customer login routes it to
        // the password step (where it is refused) instead of the register step.
        using var adminResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/check-phone", new { phone = adminPhone });
        using var adminJson = JsonDocument.Parse(await adminResponse.Content.ReadAsStringAsync());
        Assert.True(adminJson.RootElement.GetProperty("data").GetProperty("exists").GetBoolean());

        using var guestOnlyResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/check-phone", new { phone = guestOnlyPhone });
        using var guestOnlyJson =
            JsonDocument.Parse(await guestOnlyResponse.Content.ReadAsStringAsync());
        Assert.False(
            guestOnlyJson.RootElement.GetProperty("data").GetProperty("exists").GetBoolean());

        using var brandNewResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/check-phone", new { phone = NewPhone() });
        using var brandNewJson =
            JsonDocument.Parse(await brandNewResponse.Content.ReadAsStringAsync());
        Assert.False(brandNewJson.RootElement.GetProperty("data").GetProperty("exists").GetBoolean());

        using var invalidResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/check-phone", new { phone = "123" });
        Assert.Equal(HttpStatusCode.BadRequest, invalidResponse.StatusCode);
        using var invalidJson = JsonDocument.Parse(await invalidResponse.Content.ReadAsStringAsync());
        Assert.False(invalidJson.RootElement.GetProperty("success").GetBoolean());
        Assert.Contains(
            invalidJson.RootElement.GetProperty("errors").EnumerateArray()
                .Select(error => error.GetString()),
            error => error is not null && error.StartsWith("VALIDATION_ERROR"));
    }

    [PostgresFact]
    public async Task RegisterNewPhoneReturnsTokensAndOpensProfileImmediately()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        using var client = factory.CreateClient();

        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/register",
            new { phone, password = "Password123!" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var accessToken = json.RootElement.GetProperty("data").GetProperty("accessToken").GetString();

        // The token from registration works at once — no separate login step.
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", accessToken);
        using var profileResponse = await client.GetAsync("/api/v1/identity/me");
        Assert.Equal(HttpStatusCode.OK, profileResponse.StatusCode);
        using var profileJson = JsonDocument.Parse(await profileResponse.Content.ReadAsStringAsync());
        Assert.Equal(
            phone,
            profileJson.RootElement.GetProperty("data").GetProperty("phone").GetString());
    }

    [PostgresFact]
    public async Task RegisterRejectsPhoneOwnedByAnAdminAccount()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
            database.AdminUsers.Add(new AdminUser
            {
                Name = "Admin phone",
                Role = "Admin",
                Phone = phone,
                PasswordHash = passwords.Hash("Password123!"),
                IsActive = true
            });
            await database.SaveChangesAsync();
        }

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/register",
            new { phone, password = "Password123!" });
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);

        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        Assert.Contains(
            json.RootElement.GetProperty("errors").EnumerateArray()
                .Select(error => error.GetString()),
            error => error == "PHONE_ALREADY_REGISTERED");

        // The admin can still sign in — no shadowing customer row was created.
        using var loginResponse = await client.PostAsJsonAsync(
            "/api/v1/identity/login",
            new { login = phone, password = "Password123!" });
        Assert.Equal(HttpStatusCode.OK, loginResponse.StatusCode);
    }

    [PostgresFact]
    public async Task AdminCredentialsStillLogInThroughTheSharedEndpoint()
    {
        using var factory = await CreateInitializedFactoryAsync();
        var phone = NewPhone();
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
            var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
            database.AdminUsers.Add(new AdminUser
            {
                Name = "Test admin",
                Role = "Admin",
                Phone = phone,
                PasswordHash = passwords.Hash("Password123!"),
                IsActive = true
            });
            await database.SaveChangesAsync();
        }

        using var client = factory.CreateClient();
        using var response = await client.PostAsJsonAsync(
            "/api/v1/identity/login",
            new { login = phone, password = "Password123!" });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var accessToken = json.RootElement.GetProperty("data").GetProperty("accessToken").GetString();

        // An admin token is rejected by the Customer-only profile endpoint (403).
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", accessToken);
        using var profileResponse = await client.GetAsync("/api/v1/identity/me");
        Assert.Equal(HttpStatusCode.Forbidden, profileResponse.StatusCode);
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
