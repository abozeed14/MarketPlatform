using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Notifications;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace MarketPlatform.Application.Tests;

public sealed class IdentityOtpAttemptTests
{
    [Theory]
    [InlineData("Registration")]
    [InlineData("PasswordReset")]
    public async Task FiveWrongCodesInvalidateOtpAndCorrectCodeIsRejected(string purpose)
    {
        var options = new DbContextOptionsBuilder<IdentityTestDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        await using var database = new IdentityTestDbContext(options);
        var customer = new Customer
        {
            Phone = "+201012345678",
            Name = "OTP test customer",
            IsGuest = false,
            IsPhoneVerified = false,
            PasswordHash = "hash:old-password"
        };
        var verification = new PhoneVerification
        {
            Phone = customer.Phone,
            CodeHash = "hash:123456",
            ExpiresAt = DateTime.UtcNow.AddMinutes(10),
            Attempts = 0,
            IsUsed = false,
            Purpose = purpose
        };
        database.Customers.Add(customer);
        database.PhoneVerifications.Add(verification);
        await database.SaveChangesAsync();

        var service = new IdentityService(
            database,
            new TestPasswordHashService(),
            new NoopPhoneOtpSender(),
            new NoopTokenService(),
            new NoopGuestOrderLinker(),
            TimeProvider.System,
            NullLogger<IdentityService>.Instance);

        for (var attempt = 0; attempt < 5; attempt++)
        {
            var result = await ConsumeAsync(service, purpose, "000000");
            Assert.False(result.IsSuccess);
            Assert.Equal("OTP_INVALID", result.ErrorCode);
        }

        Assert.Equal(5, verification.Attempts);
        Assert.True(verification.IsUsed);

        var correctCodeResult = await ConsumeAsync(service, purpose, "123456");
        Assert.False(correctCodeResult.IsSuccess);
        Assert.Equal("OTP_INVALID", correctCodeResult.ErrorCode);
        Assert.False(customer.IsPhoneVerified);
        Assert.Equal("hash:old-password", customer.PasswordHash);
    }

    private static async Task<MarketPlatform.Application.Common.Result> ConsumeAsync(
        IdentityService service,
        string purpose,
        string code)
    {
        if (purpose == "Registration")
        {
            return await service.VerifyPhoneAsync(
                new VerifyPhoneRequest { Phone = "+201012345678", Code = code },
                CancellationToken.None);
        }

        return await service.ResetPasswordAsync(
            new ResetPasswordRequest
            {
                Phone = "+201012345678",
                Code = code,
                NewPassword = "NewPassword123!"
            },
            CancellationToken.None);
    }
}

internal sealed class IdentityTestDbContext(
    DbContextOptions<IdentityTestDbContext> options)
    : DbContext(options), IApplicationDbContext
{
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<Address> Addresses => Set<Address>();
    public DbSet<PhoneVerification> PhoneVerifications => Set<PhoneVerification>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<LoginAttempt> LoginAttempts => Set<LoginAttempt>();
    public DbSet<AdminUser> AdminUsers => Set<AdminUser>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductWeightOption> ProductWeightOptions => Set<ProductWeightOption>();
    public DbSet<Cart> Carts => Set<Cart>();
    public DbSet<CartItem> CartItems => Set<CartItem>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderStatusHistory> OrderStatusHistory => Set<OrderStatusHistory>();
    public DbSet<OrderChangeLog> OrderChangeLogs => Set<OrderChangeLog>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<StoreSettings> StoreSettings => Set<StoreSettings>();
    public DbSet<DeliverySlotTemplate> DeliverySlotTemplates => Set<DeliverySlotTemplate>();
    public DbSet<DeliverySlotInstance> DeliverySlotInstances => Set<DeliverySlotInstance>();
    public DbSet<Courier> Couriers => Set<Courier>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<DeliveryFailureReason> DeliveryFailureReasons => Set<DeliveryFailureReason>();
    public DbSet<MarketPlatform.Domain.Delivery.Delivery> Deliveries =>
        Set<MarketPlatform.Domain.Delivery.Delivery>();
    public DbSet<TelegramNotification> TelegramNotifications => Set<TelegramNotification>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.Entity<ProductWeightOption>()
            .HasKey(option => new { option.ProductId, option.WeightKg });
}

internal sealed class TestPasswordHashService : IPasswordHashService
{
    public string Hash(string value) => $"hash:{value}";
    public bool Verify(string encodedHash, string value) => encodedHash == Hash(value);
}

internal sealed class NoopPhoneOtpSender : IPhoneOtpSender
{
    public Task SendAsync(string phone, string code, CancellationToken cancellationToken) =>
        Task.CompletedTask;
}

internal sealed class NoopTokenService : ITokenService
{
    public IssuedTokenSet Issue(int userId, string role, string phone, Guid? familyId = null) =>
        throw new NotSupportedException();

    public string HashRefreshToken(string refreshToken) => throw new NotSupportedException();
}

internal sealed class NoopGuestOrderLinker : IGuestOrderLinker
{
    public Task<int> LinkGuestOrdersAsync(
        int registeredCustomerId,
        string normalizedPhone,
        CancellationToken cancellationToken) =>
        Task.FromResult(0);
}
