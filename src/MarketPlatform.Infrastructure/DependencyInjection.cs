using MarketPlatform.Application.Notifications;
using MarketPlatform.Application.Identity;
using MarketPlatform.Application.Uploads;
using MarketPlatform.Infrastructure.Identity;
using MarketPlatform.Infrastructure.External.Telegram;
using MarketPlatform.Infrastructure.Storage;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace MarketPlatform.Infrastructure;

/// <summary>
/// Infrastructure-layer registration. The DbContext itself is
/// registered in Program.cs (Api), so the connection string stays
/// in the entry point's configuration.
/// </summary>
public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton<IPasswordHashService, FrameworkPasswordHashService>();
        services.AddScoped<IPhoneOtpSender, DevelopmentPhoneOtpSender>();
        services.AddSingleton<JwtSigningKey>();
        services.AddSingleton<ITokenService, JwtTokenService>();
        services.AddScoped<IGuestOrderLinker, GuestOrderLinker>();
        services.Configure<TelegramOptions>(
            configuration.GetSection(TelegramOptions.SectionName));
        services.AddSingleton<ITelegramNotificationSettings, OptionsTelegramNotificationSettings>();
        services.AddSingleton<ITelegramSender, DevelopmentTelegramSender>();
        services.AddHostedService<TelegramNotificationWorker>();
        services.Configure<StorageOptions>(
            configuration.GetSection(StorageOptions.SectionName));
        services.AddSingleton<IImageProcessor, MagickImageProcessor>();
        services.AddSingleton<IImageStorage, SupabaseImageStorage>();
        return services;
    }
}
