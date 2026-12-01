using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class Delivery : BaseEntity<int>
{
    public int OrderId { get; set; }
    public int CourierId { get; set; }
    public DateTime AssignedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeliveredAt { get; set; }
    public int? DeliveryFailedReasonId { get; set; } // REQUIRED when delivery fails, from the preset list
    public DateTime? DeliveryFailedAt { get; set; }
    public DeliveryFailureReason? DeliveryFailedReason { get; set; }
}
