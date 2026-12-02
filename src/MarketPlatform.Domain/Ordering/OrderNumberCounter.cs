using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Ordering;

public class OrderNumberCounter : BaseEntity<int>
{
    public int Year { get; set; }
    public int LastNumber { get; set; }
}
