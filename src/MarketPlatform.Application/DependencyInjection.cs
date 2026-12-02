using MarketPlatform.Application.Catalog;
using MarketPlatform.Application.Identity;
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
        services.AddScoped<IIdentityService, IdentityService>();
        services.AddValidatorsFromAssemblyContaining<RegisterRequestValidator>();
        services.AddSingleton(TimeProvider.System);
        return services;
    }
}
