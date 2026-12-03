using MarketPlatform.Application.Notifications;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace MarketPlatform.Infrastructure.External.Telegram;

public sealed class DevelopmentTelegramSender(
    IHostEnvironment environment,
    IOptions<TelegramOptions> options,
    ILogger<DevelopmentTelegramSender> logger) : ITelegramSender
{
    public Task<TelegramSendResult> SendAsync(
        string chatId,
        string message,
        CancellationToken cancellationToken = default)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (environment.IsDevelopment())
        {
            logger.LogInformation("Development Telegram notification: {Message}", message);
            return Task.FromResult(TelegramSendResult.Success());
        }

        if (string.IsNullOrWhiteSpace(options.Value.BotToken))
            return Task.FromResult(TelegramSendResult.Failure("Telegram is not configured"));

        return Task.FromResult(
            TelegramSendResult.Failure("Telegram API sender is not enabled in this phase"));
    }
}
