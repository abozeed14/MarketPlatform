using MarketPlatform.Application;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Api.Common;
using MarketPlatform.Api.Middleware;
using MarketPlatform.Infrastructure;
using MarketPlatform.Infrastructure.Identity;
using MarketPlatform.Infrastructure.Persistence;
using MarketPlatform.Application.Ordering;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers(options =>
    options.SuppressImplicitRequiredAttributeForNonNullableReferenceTypes = true)
    .ConfigureApiBehaviorOptions(options =>
{
    options.InvalidModelStateResponseFactory = context =>
    {
        var errors = context.ModelState
            .SelectMany(entry => entry.Value!.Errors.Select(error =>
                $"VALIDATION_ERROR: {error.ErrorMessage}"))
            .ToList();
        return new BadRequestObjectResult(
            ApiResponseMapper.ValidationError(context.HttpContext, errors));
    };
});
builder.Services.AddOpenApi();
builder.Logging.AddSimpleConsole(options => options.IncludeScopes = true);

// Clean Architecture wiring: Application + Infrastructure only.
// Domain is reached through Application; Api never references Domain directly.
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Events = new JwtBearerEvents
        {
            OnChallenge = async context =>
            {
                context.HandleResponse();
                context.Response.StatusCode = StatusCodes.Status401Unauthorized;
                await context.Response.WriteAsJsonAsync(ApiResponseMapper.Failure(
                    context.HttpContext, "UNAUTHORIZED", "يلزم تسجيل الدخول"));
            },
            OnForbidden = async context =>
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                await context.Response.WriteAsJsonAsync(ApiResponseMapper.Failure(
                    context.HttpContext, "FORBIDDEN", "ليس لديك صلاحية لتنفيذ هذا الإجراء"));
            }
        };
    });
builder.Services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
    .Configure<JwtSigningKey>((options, signingKey) =>
        JwtTokenService.ConfigureValidation(options, signingKey));
builder.Services.AddAuthorization();

// Per-phone throttle store for the anonymous order lookup (the in-memory cache
// holds one short-lived fixed-window limiter per phone number).
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<IPhoneLookupThrottle, PhoneLookupThrottle>();

// Per-IP fixed-window throttle for the anonymous phone-lookup endpoint, so it
// cannot be abused as a cheap phone-enumeration oracle at scale.
builder.Services.AddRateLimiter(options =>
{
    options.AddPolicy(RateLimitPolicies.CheckPhone, context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 30,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    // Anonymous guest order lookup: per-IP fixed window. The per-phone half of
    // the limit is applied at the endpoint by PhoneLookupThrottle, because the
    // phone is in the body and is not available to this middleware.
    options.AddPolicy(RateLimitPolicies.TrackByPhone, context =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 20,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
    options.OnRejected = async (context, cancellationToken) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        await context.HttpContext.Response.WriteAsJsonAsync(
            ApiResponseMapper.Failure(
                context.HttpContext, "RATE_LIMITED", "محاولات كثيرة، جرّب تاني بعد شوية"),
            cancellationToken);
    };
});

// PostgreSQL only (Npgsql). No SQL Server code in this project.
builder.Services.AddDbContext<MarketDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddScoped<IApplicationDbContext>(
    services => services.GetRequiredService<MarketDbContext>());
builder.Services.AddScoped<IOrderingDbContext>(
    services => services.GetRequiredService<MarketDbContext>());

// CORS for the Angular apps. Localhost origins are always kept so local
// development keeps working; production origins (the two Cloudflare Pages
// sites) are supplied through configuration as Cors:AllowedOrigins (an array),
// e.g. Cors__AllowedOrigins__0 / Cors__AllowedOrigins__1 environment variables.
// The array is an empty placeholder in appsettings.json until the host sets it.
var allowedOrigins = new List<string>
{
    "http://localhost:4200",
    "http://localhost:4201"
};
allowedOrigins.AddRange(
    builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? []);
builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendApps", policy => policy
        .WithOrigins(allowedOrigins.ToArray())
        .AllowAnyHeader()
        .AllowAnyMethod());
});

var app = builder.Build();

// Startup data work is explicit and off by default outside Development, so a
// fresh production host is never mutated unless the operator opts in. Order is
// migrate -> seed catalog -> seed admin. On the first deploy Mohamed turns both
// flags on (Database__MigrateOnStartup / Seed__Catalog) then turns them off.
// Development keeps its current behaviour: both default on via IsDevelopment().
var isDevelopment = app.Environment.IsDevelopment();
var migrateOnStartup = app.Configuration.GetValue("Database:MigrateOnStartup", isDevelopment);
var seedCatalog = app.Configuration.GetValue("Seed:Catalog", isDevelopment);

if (migrateOnStartup)
{
    await using (var scope = app.Services.CreateAsyncScope())
    {
        var database = scope.ServiceProvider.GetRequiredService<MarketDbContext>();
        await database.Database.MigrateAsync();
    }
}

if (seedCatalog)
{
    await CatalogSeeder.SeedAsync(app.Services, Path.Combine(AppContext.BaseDirectory, "Seed", "seed-data.json"));
}

await AdminUserSeeder.SeedAsync(app.Services, app.Configuration);

app.UseMiddleware<CorrelationIdMiddleware>();
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors("FrontendApps");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();

public partial class Program { }
