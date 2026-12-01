using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Ordering;

public class Cart : BaseEntity<int>
{
    public int? CustomerId { get; set; }            // null until a guest record exists; also kept locally
    public ICollection<CartItem> Items { get; set; } = new List<CartItem>();
}
