using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class DeliverySlotTemplate : BaseEntity<int>
{
    public int? ZoneId { get; set; }               // null = applies to all zones
    public string Label { get; set; } = null!;     // e.g. "12:00 – 14:00"
    public TimeOnly StartTime { get; set; }
    public TimeOnly EndTime { get; set; }
    public int MaxOrdersPerSlot { get; set; } = 10; // default capacity, editable in admin
    public bool IsActive { get; set; } = true;
}
