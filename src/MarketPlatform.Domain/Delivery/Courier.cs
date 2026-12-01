using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class Courier : BaseEntity<int>
{
    public string Name { get; set; } = null!;
    public string Phone { get; set; } = null!;
    public bool IsActive { get; set; } = true;
    public string? Notes { get; set; }
}
