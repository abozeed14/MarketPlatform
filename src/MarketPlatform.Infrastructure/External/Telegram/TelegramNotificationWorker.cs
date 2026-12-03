using MarketPlatform.Application.Notifications;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace MarketPlatform.Infrastructure.External.Telegram;

public sealed class TelegramNotificationWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly TelegramOptions _options;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<TelegramNotificationWorker> _logger;

    public TelegramNotificationWorker(
        IServiceScopeFactory scopeFactory,
        IOptions<TelegramOptions> options,
        IHostEnvironment environment,
        ILogger<TelegramNotificationWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _options = options.Value;
        _environment = environment;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_environment.IsDevelopment() &&
            (string.IsNullOrWhiteSpace(_options.BotToken) ||
             string.IsNullOrWhiteSpace(_options.AdminChatId)))
        {
            _logger.LogWarning(
                "Telegram is not configured, notifications will stay Pending");
        }

        using var timer = new PeriodicTimer(
            TimeSpan.FromSeconds(Math.Max(1, _options.PollingIntervalSeconds)));
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                if (!await timer.WaitForNextTickAsync(stoppingToken))
                    break;
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }

            try
            {
                await ProcessCycleAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception exception)
            {
                _logger.LogError(
                    "Telegram notification cycle failed: {Error}",
                    exception.GetType().Name);
            }
        }
    }

    private async Task ProcessCycleAsync(CancellationToken cancellationToken)
    {
        await using var scope = _scopeFactory.CreateAsyncScope();
        var processor = scope.ServiceProvider
            .GetRequiredService<ITelegramNotificationProcessor>();
        await processor.ProcessDueNotificationsAsync(cancellationToken);
    }
}
