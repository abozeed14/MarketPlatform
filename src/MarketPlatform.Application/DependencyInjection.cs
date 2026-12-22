using MarketPlatform.Application.Catalog;
using MarketPlatform.Application.Delivery;
using MarketPlatform.Application.Identity;
using MarketPlatform.Application.Notifications;
using MarketPlatform.Application.Ordering;
using MarketPlatform.Application.Uploads;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;

namespace MarketPlatform.Application;

/// <summary>
/// Application-layer registration. No MediatR in the MVP — plain services.
/// </summary>
public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<ICatalogService, CatalogService>();
        services.AddScoped<IDeliveryService, DeliveryService>();
        services.AddScoped<IIdentityService, IdentityService>();
        services.AddScoped<IOrderingService, OrderingService>();
        services.AddScoped<INotificationService, NotificationService>();
        services.AddScoped<ITelegramNotificationProcessor, TelegramNotificationProcessor>();
        services.AddScoped<IImageUploadService, ImageUploadService>();
        services.AddValidatorsFromAssemblyContaining<RegisterRequestValidator>();
        services.AddSingleton(TimeProvider.System);
        return services;
    }
}
