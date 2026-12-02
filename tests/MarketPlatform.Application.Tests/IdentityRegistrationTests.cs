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

    private static IdentityTestDbContext CreateDatabase()
    {
        var options = new DbContextOptionsBuilder<IdentityTestDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new IdentityTestDbContext(options);
    }

    private static IdentityService CreateService(IdentityTestDbContext database) =>
        new(
            database,
            new TestPasswordHashService(),
            new NoopPhoneOtpSender(),
            new NoopTokenService(),
            new NoopGuestOrderLinker(),
            TimeProvider.System,
            NullLogger<IdentityService>.Instance);
}
