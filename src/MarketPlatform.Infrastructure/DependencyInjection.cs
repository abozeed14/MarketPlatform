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
        // TODO: register repositories / Telegram sender / file storage here, as modules are built.
        return services;
    }
}
