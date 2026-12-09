using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MarketPlatform.Infrastructure.Identity;

public static class AdminUserSeeder
{
    public static async Task SeedAsync(
        IServiceProvider services,
        IConfiguration configuration,
        CancellationToken cancellationToken = default)
    {
        var configuredPhone = GetOwnerSetting(configuration, "Admin:SeedPhone");
        var configuredPassword = GetOwnerSetting(configuration, "Admin:SeedPassword");
        if (string.IsNullOrWhiteSpace(configuredPhone) ||
            string.IsNullOrWhiteSpace(configuredPassword) ||
            !PhoneNumberNormalizer.TryNormalizeEgyptianMobile(configuredPhone, out var phone))
        {
            services.GetRequiredService<ILoggerFactory>()
                .CreateLogger("AdminUserSeeder")
                .LogWarning(
                    "Admin seed settings are incomplete or invalid; no bootstrap admin was created.");
            return;
        }

        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<IApplicationDbContext>();
        if (await database.AdminUsers.AnyAsync(
                admin => admin.Phone == phone, cancellationToken))
            return;

        var passwords = scope.ServiceProvider.GetRequiredService<IPasswordHashService>();
        database.AdminUsers.Add(new AdminUser
        {
            Name = "Admin",
            Role = "Admin",
            Phone = phone,
            PasswordHash = passwords.Hash(configuredPassword),
            IsActive = true
        });
        await database.SaveChangesAsync(cancellationToken);
    }

    private static string? GetOwnerSetting(IConfiguration configuration, string key)
    {
        if (configuration is not IConfigurationRoot root)
            return null;

        foreach (var provider in root.Providers.Reverse())
        {
            if (provider is Microsoft.Extensions.Configuration.Json.JsonConfigurationProvider jsonProvider &&
                Path.GetFileName(jsonProvider.Source.Path)?
                    .StartsWith("appsettings", StringComparison.OrdinalIgnoreCase) == true)
                continue;
            if (provider.TryGet(key, out var value))
                return value;
        }

        return null;
    }
}
