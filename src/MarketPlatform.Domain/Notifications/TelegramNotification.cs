using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Ordering;

namespace MarketPlatform.Domain.Notifications;

public class TelegramNotification : BaseEntity<int>
{
    public int OrderId { get; set; }
    public Order Order { get; set; } = null!;
    public string ChatId { get; set; } = null!;
    public string MessageText { get; set; } = null!;
    public DateTime? SentAt { get; set; }
    public TelegramNotificationStatus Status { get; set; } = TelegramNotificationStatus.Pending;
    public int RetryCount { get; set; }
    public DateTime? NextRetryAt { get; set; }
}
// Telegram is a notification ONLY for admins. Its failure must never block
// order creation; retry is allowed. No external customer notifications in the MVP.
