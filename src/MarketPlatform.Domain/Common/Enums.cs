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

/// <summary>How an order is paid. Only cash on delivery exists in the MVP.</summary>
public enum PaymentMethod { CashOnDelivery = 0 }

/// <summary>Who performed an order action (status change, edit, cancellation).</summary>
public enum ActorType { System = 0, Customer = 1, Staff = 2, Courier = 3 }
public enum TelegramNotificationStatus
{
    Sent = 0,
    Failed = 1,
    Retried = 2,
    Pending = 3
}
