using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class StoreSettings : BaseEntity<int>
{
    // TODO: Mohamed has NOT confirmed the launch default — false here is a placeholder only.
    public bool FreeDeliveryEnabled { get; set; } = false;
    public decimal FreeDeliveryThreshold { get; set; } = 500m; // EGP, products subtotal, when enabled
}
// NO MinOrderAmount — no minimum order value.
// NO closing-hours fields — the store is 24 hours.
