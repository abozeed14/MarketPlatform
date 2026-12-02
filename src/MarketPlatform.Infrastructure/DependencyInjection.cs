using MarketPlatform.Application.Identity;
using MarketPlatform.Infrastructure.Identity;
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
        return services;
    }
}
