using MarketPlatform.Application.Catalog;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Ordering;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using MarketPlatform.Domain.Notifications;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace MarketPlatform.Infrastructure.Persistence;

public class MarketDbContext : DbContext, IApplicationDbContext, IOrderingDbContext
{
    private static readonly DateTime StandardSeedCreatedAt =
        new(2026, 11, 30, 0, 0, 0, DateTimeKind.Utc);

    public MarketDbContext(DbContextOptions<MarketDbContext> options) : base(options) { }

    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<PhoneVerification> PhoneVerifications => Set<PhoneVerification>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<LoginAttempt> LoginAttempts => Set<LoginAttempt>();
    public DbSet<Address> Addresses => Set<Address>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<StoreSettings> StoreSettings => Set<StoreSettings>();
    public DbSet<DeliverySlotTemplate> DeliverySlotTemplates => Set<DeliverySlotTemplate>();
    public DbSet<DeliverySlotInstance> DeliverySlotInstances => Set<DeliverySlotInstance>();
    public DbSet<Category> Categories => Set<Category>();
    public DbSet<Product> Products => Set<Product>();
    public DbSet<ProductWeightOption> ProductWeightOptions => Set<ProductWeightOption>();
    public DbSet<CatalogCategorySeedIdentity> CatalogCategorySeedIdentities => Set<CatalogCategorySeedIdentity>();
    public DbSet<CatalogProductSeedIdentity> CatalogProductSeedIdentities => Set<CatalogProductSeedIdentity>();
    public DbSet<Cart> Carts => Set<Cart>();
    public DbSet<CartItem> CartItems => Set<CartItem>();
    public DbSet<Order> Orders => Set<Order>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<OrderStatusHistory> OrderStatusHistory => Set<OrderStatusHistory>();
    public DbSet<OrderChangeLog> OrderChangeLogs => Set<OrderChangeLog>();
    public DbSet<OrderNumberCounter> OrderNumberCounters => Set<OrderNumberCounter>();
    public DbSet<Payment> Payments => Set<Payment>();
    public DbSet<Courier> Couriers => Set<Courier>();
    public DbSet<DeliveryFailureReason> DeliveryFailureReasons => Set<DeliveryFailureReason>();
    public DbSet<Delivery> Deliveries => Set<Delivery>();
    public DbSet<AdminUser> AdminUsers => Set<AdminUser>();
    public DbSet<TelegramNotification> TelegramNotifications => Set<TelegramNotification>();

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        foreach (var entry in ChangeTracker.Entries()
                     .Where(entry => entry.Entity is IAuditableEntity))
        {
            var entity = (IAuditableEntity)entry.Entity;
            if (entry.State == EntityState.Added)
                entity.CreatedAt = DateTime.UtcNow;
            else if (entry.State == EntityState.Modified)
            {
                entry.Property(nameof(IAuditableEntity.CreatedAt)).IsModified = false;
                entity.UpdatedAt = DateTime.UtcNow;
            }
        }

        // Keep the search-folded copy of the Arabic name in lock-step with
        // NameAr for every insert/rename, paths included that bypass the
        // catalog service (seeding, tests).
        foreach (var entry in ChangeTracker.Entries<Product>())
        {
            if (entry.State == EntityState.Added ||
                (entry.State == EntityState.Modified && entry.Property(p => p.NameAr).IsModified))
                entry.Entity.SearchName = ArabicTextNormalizer.Normalize(entry.Entity.NameAr);
        }

        return base.SaveChangesAsync(cancellationToken);
    }

    public async Task<IOrderingTransaction> BeginOrderingTransactionAsync(
        CancellationToken cancellationToken = default) =>
        new OrderingTransaction(await Database.BeginTransactionAsync(cancellationToken));

    public async Task LockSlotTemplateAsync(
        int templateId,
        CancellationToken cancellationToken = default)
    {
        await using var command = Database.GetDbConnection().CreateCommand();
        command.CommandText =
            "SELECT 1 FROM \"DeliverySlotTemplates\" WHERE \"Id\" = @templateId FOR UPDATE";
        command.Transaction = Database.CurrentTransaction?.GetDbTransaction();
        var parameter = command.CreateParameter();
        parameter.ParameterName = "templateId";
        parameter.Value = templateId;
        command.Parameters.Add(parameter);
        await command.ExecuteScalarAsync(cancellationToken);
    }

    public async Task<int> NextOrderNumberAsync(
        int year,
        CancellationToken cancellationToken = default)
    {
        await using var command = Database.GetDbConnection().CreateCommand();
        command.CommandText = """
            INSERT INTO "OrderNumberCounters" ("Year", "LastNumber", "CreatedAt")
            VALUES (@year, 1, CURRENT_TIMESTAMP)
            ON CONFLICT ("Year")
            DO UPDATE SET "LastNumber" = "OrderNumberCounters"."LastNumber" + 1
            RETURNING "LastNumber";
            """;
        command.Transaction = Database.CurrentTransaction?.GetDbTransaction();
        var yearParameter = command.CreateParameter();
        yearParameter.ParameterName = "year";
        yearParameter.Value = year;
        command.Parameters.Add(yearParameter);

        var value = await command.ExecuteScalarAsync(cancellationToken);
        return Convert.ToInt32(value);
    }

    protected override void OnModelCreating(ModelBuilder b)
    {
        // Money precision everywhere
        foreach (var e in b.Model.GetEntityTypes())
            foreach (var p in e.GetProperties().Where(p => p.ClrType == typeof(decimal) || p.ClrType == typeof(decimal?)))
            {
                p.SetPrecision(18);
                p.SetScale(2);
            }

        foreach (var entity in b.Model.GetEntityTypes()
                     .Where(entity => typeof(IAuditableEntity).IsAssignableFrom(entity.ClrType)))
        {
            b.Entity(entity.ClrType)
                .Property(nameof(IAuditableEntity.CreatedAt))
                .HasDefaultValueSql("CURRENT_TIMESTAMP");
        }

        b.Entity<Order>().HasIndex(o => o.OrderNumber).IsUnique();
        b.Entity<OrderNumberCounter>().HasIndex(counter => counter.Year).IsUnique();
        b.Entity<Delivery>().HasIndex(delivery => delivery.OrderId).IsUnique();
        b.Entity<TelegramNotification>().HasIndex(notification => notification.OrderId).IsUnique();
        b.Entity<TelegramNotification>().HasOne(notification => notification.Order)
            .WithOne()
            .HasForeignKey<TelegramNotification>(notification => notification.OrderId)
            .OnDelete(DeleteBehavior.Restrict);
        b.Entity<Cart>().HasIndex(cart => cart.CustomerId).IsUnique()
            .HasFilter("\"CustomerId\" IS NOT NULL");
        b.Entity<Cart>().HasIndex(cart => cart.GuestPhone).IsUnique()
            .HasFilter("\"CustomerId\" IS NULL");
        b.Entity<OrderItem>().Property(i => i.ItemNote).HasMaxLength(200);
        b.Entity<CartItem>().Property(i => i.ItemNote).HasMaxLength(200);
        b.Entity<Cart>().HasMany(cart => cart.Items).WithOne()
            .HasForeignKey(item => item.CartId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<CartItem>().HasOne<Product>().WithMany()
            .HasForeignKey(item => item.ProductId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Customer>().HasIndex(customer => customer.Phone).IsUnique();
        b.Entity<AdminUser>().HasIndex(admin => admin.Phone).IsUnique();
        b.Entity<ProductWeightOption>().HasKey(w => new { w.ProductId, w.WeightKg });
        b.Entity<CatalogCategorySeedIdentity>().HasIndex(i => i.SeedNameAr).IsUnique();
        b.Entity<CatalogCategorySeedIdentity>().HasOne(i => i.Category).WithMany()
            .HasForeignKey(i => i.CategoryId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<CatalogProductSeedIdentity>()
            .HasIndex(i => new { i.SeedCategoryNameAr, i.SeedNameAr }).IsUnique();
        b.Entity<CatalogProductSeedIdentity>().HasOne(i => i.Product).WithMany()
            .HasForeignKey(i => i.ProductId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<Customer>().Property(c => c.Username).HasMaxLength(20);
        b.Entity<RefreshToken>().HasIndex(token => token.TokenHash).IsUnique();
        b.Entity<RefreshToken>().HasIndex(token => new { token.UserType, token.UserId, token.FamilyId });
        b.Entity<RefreshToken>().Property(token => token.ConcurrencyStamp).IsConcurrencyToken();
        b.Entity<LoginAttempt>().HasIndex(attempt => attempt.LoginKeyHash).IsUnique();
        b.Entity<LoginAttempt>().Property(attempt => attempt.ConcurrencyStamp).IsConcurrencyToken();
        b.Entity<Address>().HasIndex(address => address.CustomerId)
            .IsUnique()
            .HasFilter("\"IsDefault\" = TRUE");
        b.Entity<PhoneVerification>().HasIndex(verification =>
            new { verification.Phone, verification.Purpose, verification.IsUsed });
        b.Entity<Customer>().ToTable(t => t.HasCheckConstraint(
            "CK_Customers_Username_Length",
            "\"Username\" IS NULL OR char_length(\"Username\") BETWEEN 3 AND 20"));
        b.Entity<Customer>().ToTable(t => t.HasCheckConstraint(
            "CK_Customers_Registered_PasswordHash",
            "\"IsGuest\" OR \"PasswordHash\" IS NOT NULL"));

        b.Entity<Category>().HasOne(c => c.Parent).WithMany(c => c.Children)
            .HasForeignKey(c => c.ParentId).OnDelete(DeleteBehavior.Restrict);

        // Search: the folded name feeds prefix/substring/trigram matching.
        // pg_trgm + a GIN trigram index make the similarity()/LIKE clauses fast
        // across the ~837-product catalog.
        b.HasPostgresExtension("pg_trgm");
        b.Entity<Product>().Property(p => p.SearchName).IsRequired();
        b.Entity<Product>().HasIndex(p => p.SearchName)
            .HasMethod("gin")
            .HasOperators("gin_trgm_ops");

        // Preserve order history: deleting a product / customer must not delete old orders.
        b.Entity<OrderItem>().HasOne<Order>().WithMany(o => o.Items)
            .HasForeignKey(i => i.OrderId).OnDelete(DeleteBehavior.Cascade);
        b.Entity<OrderItem>().HasOne<Product>().WithMany()
            .HasForeignKey(i => i.ProductId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<Order>().HasOne(o => o.Customer).WithMany(c => c.Orders)
            .HasForeignKey(o => o.CustomerId).OnDelete(DeleteBehavior.Restrict);
        b.Entity<DeliverySlotInstance>().HasIndex(i => new { i.TemplateId, i.SlotDate }).IsUnique();

        // Seed — only the settled, non-commercial data.
        // FreeDeliveryEnabled = false is a placeholder only; Mohamed has not
        // confirmed the launch default (enabled at 500 EGP vs disabled).
        b.Entity<StoreSettings>().HasData(new StoreSettings
        {
            Id = 1,
            CreatedAt = StandardSeedCreatedAt,
            FreeDeliveryEnabled = false,
            FreeDeliveryThreshold = 500m
        });
        b.Entity<DeliverySlotTemplate>().HasData(
            new DeliverySlotTemplate { Id = 1, CreatedAt = StandardSeedCreatedAt, Label = "12:00 - 14:00", StartTime = new TimeOnly(12, 0), EndTime = new TimeOnly(14, 0), MaxOrdersPerSlot = 10, IsActive = true },
            new DeliverySlotTemplate { Id = 2, CreatedAt = StandardSeedCreatedAt, Label = "14:00 - 16:00", StartTime = new TimeOnly(14, 0), EndTime = new TimeOnly(16, 0), MaxOrdersPerSlot = 10, IsActive = true },
            new DeliverySlotTemplate { Id = 3, CreatedAt = StandardSeedCreatedAt, Label = "16:00 - 18:00", StartTime = new TimeOnly(16, 0), EndTime = new TimeOnly(18, 0), MaxOrdersPerSlot = 10, IsActive = true },
            new DeliverySlotTemplate { Id = 4, CreatedAt = StandardSeedCreatedAt, Label = "18:00 - 20:00", StartTime = new TimeOnly(18, 0), EndTime = new TimeOnly(20, 0), MaxOrdersPerSlot = 10, IsActive = true });
        b.Entity<DeliveryFailureReason>().HasData(
            new DeliveryFailureReason { Id = 1, CreatedAt = StandardSeedCreatedAt, ReasonAr = "العميل غير موجود", IsActive = true },
            new DeliveryFailureReason { Id = 2, CreatedAt = StandardSeedCreatedAt, ReasonAr = "العنوان غير صحيح", IsActive = true },
            new DeliveryFailureReason { Id = 3, CreatedAt = StandardSeedCreatedAt, ReasonAr = "رفض الاستلام", IsActive = true },
            new DeliveryFailureReason { Id = 4, CreatedAt = StandardSeedCreatedAt, ReasonAr = "رفض فرق السعر", IsActive = true });
    }

    private sealed class OrderingTransaction(IDbContextTransaction transaction) : IOrderingTransaction
    {
        public Task CommitAsync(CancellationToken cancellationToken = default) =>
            transaction.CommitAsync(cancellationToken);

        public Task RollbackAsync(CancellationToken cancellationToken = default) =>
            transaction.RollbackAsync(cancellationToken);

        public ValueTask DisposeAsync() => transaction.DisposeAsync();
    }
}
