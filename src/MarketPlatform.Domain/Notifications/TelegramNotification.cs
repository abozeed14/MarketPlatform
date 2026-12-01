using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Notifications;

public class TelegramNotification : BaseEntity<int>
{
    public int OrderId { get; set; }
    public string ChatId { get; set; } = null!;
    public DateTime? SentAt { get; set; }
    public TelegramNotificationStatus Status { get; set; }
}
// Telegram is a notification ONLY for admins. Its failure must never block
// order creation; retry is allowed. No external customer notifications in the MVP.
