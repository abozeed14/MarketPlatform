namespace MarketPlatform.Domain.Common;

public enum OrderStatus
{
    PendingConfirmation, // في انتظار التأكيد
    Scheduled,           // مجدول — confirmed scheduled order only
    InProgress,          // جاري العمل (preparation + delivery)
    Completed,
    Cancelled
}

public enum PaymentStatus { Pending, Paid, Failed } // Paid only after cash is actually collected
public enum DeliveryType { Asap, Scheduled }
public enum PricingType { Fixed, Weighed }
public enum TelegramNotificationStatus
{
    Sent = 0,
    Failed = 1,
    Retried = 2,
    Pending = 3
}
