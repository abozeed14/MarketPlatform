using MarketPlatform.Application.Identity;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MarketPlatform.Infrastructure.Identity;

public sealed class DevelopmentPhoneOtpSender : IPhoneOtpSender
{
    private readonly IHostEnvironment _environment;
    private readonly ILogger<DevelopmentPhoneOtpSender> _logger;

    public DevelopmentPhoneOtpSender(
        IHostEnvironment environment,
        ILogger<DevelopmentPhoneOtpSender> logger)
    {
        _environment = environment;
        _logger = logger;
    }

    public Task SendAsync(
        string phone,
        string code,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (!_environment.IsDevelopment())
            throw new InvalidOperationException(
                "No production phone OTP sender is configured.");

        _logger.LogInformation(
            "Development-only phone verification code {OtpCode} for {Phone}.",
            code, phone);
        return Task.CompletedTask;
    }
}
