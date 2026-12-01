using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class Zone : BaseEntity<int>
{
    public string Name { get; set; } = null!;
    public decimal DeliveryFee { get; set; }        // same fee for ASAP and scheduled, per zone
    public bool IsActive { get; set; } = true;
}
// TODO: Mohamed / store to supply the real zone names and fees.
// Zones are added / stopped from the admin panel, no code change.
