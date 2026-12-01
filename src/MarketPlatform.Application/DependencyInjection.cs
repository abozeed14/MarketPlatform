using MarketPlatform.Application.Catalog;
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
        // TODO: register Ordering / Delivery / Identity / Notification services here.
        return services;
    }
}
