using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace MarketPlatform.Application.Tests;

public sealed class IdentityRegistrationTests
{
    [Fact]
    public async Task RegisterWithRegisteredCustomersPhoneReturnsConflict()
    {
        await using var database = CreateDatabase();
        database.Customers.Add(new Customer
        {
            Phone = "+201012345678",
            Name = "Existing account",
            IsGuest = false,
            IsPhoneVerified = true,
            PasswordHash = "hash:existing"
        });
        await database.SaveChangesAsync();

        var result = await CreateService(database).RegisterAsync(
            new RegisterRequest
            {
                Phone = "+201012345678",
                Password = "Password123!",
                Name = "Another account"
            },
            CancellationToken.None);

        Assert.False(result.IsSuccess);
        Assert.Equal("PHONE_ALREADY_REGISTERED", result.ErrorCode);
        Assert.Single(await database.Customers.ToListAsync());
    }

    [Fact]
    public async Task RegisterNewPhoneReturnsTokensAndCreatesUnverifiedAccount()
    {
        await using var database = CreateDatabase();

        var result = await CreateService(database, new FakeTokenService()).RegisterAsync(
            new RegisterRequest
            {
                Phone = "01012345678",
                Password = "Password123!"
                // No name — it is optional now.
            },
            CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.NotNull(result.Value);
        Assert.False(string.IsNullOrWhiteSpace(result.Value!.AccessToken));
        Assert.False(string.IsNullOrWhiteSpace(result.Value.RefreshToken));

        var customer = await database.Customers.SingleAsync();
        Assert.Equal("+201012345678", customer.Phone);
        Assert.False(customer.IsGuest);
        Assert.False(customer.IsPhoneVerified); // never faked
        Assert.NotNull(customer.PasswordHash);
    }

    [Fact]
    public async Task CheckPhoneSeparatesExistingRegisteredFromNewAndGuestOnly()
    {
        await using var database = CreateDatabase();
        database.Customers.Add(new Customer
        {
            Phone = "+201011111111",
            Name = "Registered",
            IsGuest = false,
            PasswordHash = "hash:registered"
        });
        database.Customers.Add(new Customer
        {
            Phone = "+201022222222",
            Name = "Guest",
            IsGuest = true
        });
        await database.SaveChangesAsync();
        var service = CreateService(database);

        var registered = await service.CheckPhoneAsync(
            new CheckPhoneRequest { Phone = "01011111111" }, CancellationToken.None);
        var guestOnly = await service.CheckPhoneAsync(
            new CheckPhoneRequest { Phone = "01022222222" }, CancellationToken.None);
        var brandNew = await service.CheckPhoneAsync(
            new CheckPhoneRequest { Phone = "01033333333" }, CancellationToken.None);

        Assert.True(registered.IsSuccess);
        Assert.True(registered.Value!.Exists);
        Assert.False(guestOnly.Value!.Exists);
        Assert.False(brandNew.Value!.Exists);
    }

    [Fact]
    public async Task CheckPhoneRejectsInvalidPhone()
    {
        await using var database = CreateDatabase();

        var result = await CreateService(database).CheckPhoneAsync(
            new CheckPhoneRequest { Phone = "123" }, CancellationToken.None);

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
    }

    private static IdentityTestDbContext CreateDatabase()
    {
        var options = new DbContextOptionsBuilder<IdentityTestDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new IdentityTestDbContext(options);
    }

    private static IdentityService CreateService(
        IdentityTestDbContext database,
        ITokenService? tokens = null) =>
        new(
            database,
            new TestPasswordHashService(),
            new NoopPhoneOtpSender(),
            tokens ?? new NoopTokenService(),
            new NoopGuestOrderLinker(),
            TimeProvider.System,
            NullLogger<IdentityService>.Instance);
}

internal sealed class FakeTokenService : ITokenService
{
    public IssuedTokenSet Issue(
        int userId,
        string role,
        string phone,
        Guid? familyId = null) =>
        new(
            $"access:{userId}:{role}",
            $"refresh:{userId}:{Guid.NewGuid():N}",
            $"hash:{Guid.NewGuid():N}",
            familyId ?? Guid.NewGuid(),
            DateTime.UtcNow.AddDays(30));

    public string HashRefreshToken(string refreshToken) => $"hash:{refreshToken}";
}
