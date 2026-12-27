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

/// <summary>
/// How the customer picked a cart line: a plain piece count, a weight in kg, or
/// an amount in EGP. Cart-only metadata — the order snapshot keeps using
/// weight/price exactly as before.
/// </summary>
public enum SelectionMode { Piece = 0, Weight = 1, Amount = 2 }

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
