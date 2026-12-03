namespace MarketPlatform.Infrastructure.External.Telegram;

public sealed class TelegramOptions
{
    public const string SectionName = "Telegram";

    public string? BotToken { get; set; }
    public string? AdminChatId { get; set; }
    public int PollingIntervalSeconds { get; set; } = 30;
}
