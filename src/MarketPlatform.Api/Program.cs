using MarketPlatform.Application;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Api.Common;
using MarketPlatform.Api.Middleware;
using MarketPlatform.Infrastructure;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Mvc;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers().ConfigureApiBehaviorOptions(options =>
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

// PostgreSQL only (Npgsql). No SQL Server code in this project.
builder.Services.AddDbContext<MarketDbContext>(options =>
    options.UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")));
builder.Services.AddScoped<IApplicationDbContext>(
    services => services.GetRequiredService<MarketDbContext>());

// CORS for the future Angular apps (customer :4200, admin :4201).
builder.Services.AddCors(options =>
{
    options.AddPolicy("AngularDev", policy => policy
        .WithOrigins("http://localhost:4200", "http://localhost:4201")
        .AllowAnyHeader()
        .AllowAnyMethod());
});

var app = builder.Build();

app.UseMiddleware<CorrelationIdMiddleware>();
app.UseMiddleware<ExceptionHandlingMiddleware>();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors("AngularDev");
app.MapControllers();

app.Run();

public partial class Program { }
