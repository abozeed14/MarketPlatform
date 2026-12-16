using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Ordering;

public class OrderStatusHistory : BaseEntity<int>
{
    public int OrderId { get; set; }
    public OrderStatus FromStatus { get; set; }
    public OrderStatus ToStatus { get; set; }
    public ActorType ChangedBy { get; set; }         // Staff / System / Courier / Customer
    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;
    public string? Note { get; set; }
}
