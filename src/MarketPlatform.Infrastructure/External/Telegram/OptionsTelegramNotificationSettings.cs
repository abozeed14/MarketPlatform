using MarketPlatform.Application.Notifications;
using Microsoft.Extensions.Options;

namespace MarketPlatform.Infrastructure.External.Telegram;

public sealed class OptionsTelegramNotificationSettings(
    IOptions<TelegramOptions> options) : ITelegramNotificationSettings
{
    public string? AdminChatId => options.Value.AdminChatId;
}
