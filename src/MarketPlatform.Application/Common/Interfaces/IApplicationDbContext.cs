using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Notifications;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Common.Interfaces;

/// <summary> 
/// Minimal abstraction over the EF Core context, so Application
/// services do not depend on Infrastructure types.
/// Implemented by MarketDbContext in Infrastructure.
/// </summary>
public interface IApplicationDbContext
{
    DbSet<Customer> Customers { get; }
    DbSet<Address> Addresses { get; }
    DbSet<PhoneVerification> PhoneVerifications { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<LoginAttempt> LoginAttempts { get; }
    DbSet<AdminUser> AdminUsers { get; }
    DbSet<Category> Categories { get; }
    DbSet<Product> Products { get; }
    DbSet<ProductWeightOption> ProductWeightOptions { get; }
    DbSet<Cart> Carts { get; }
    DbSet<CartItem> CartItems { get; }
    DbSet<Order> Orders { get; }
    DbSet<OrderItem> OrderItems { get; }
    DbSet<OrderStatusHistory> OrderStatusHistory { get; }
    DbSet<OrderChangeLog> OrderChangeLogs { get; }
    DbSet<Zone> Zones { get; }
    DbSet<StoreSettings> StoreSettings { get; }
    DbSet<DeliverySlotTemplate> DeliverySlotTemplates { get; }
    DbSet<DeliverySlotInstance> DeliverySlotInstances { get; }
    DbSet<Courier> Couriers { get; }
    DbSet<Payment> Payments { get; }
    DbSet<DeliveryFailureReason> DeliveryFailureReasons { get; }
    DbSet<MarketPlatform.Domain.Delivery.Delivery> Deliveries { get; }
    DbSet<TelegramNotification> TelegramNotifications { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
