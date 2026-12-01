using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class DeliveryFailureReason : BaseEntity<int>
{
    public string ReasonAr { get; set; } = null!;
    public bool IsActive { get; set; } = true;
}
