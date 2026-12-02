using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Ordering;

public class Cart : BaseEntity<int>
{
    public int? CustomerId { get; set; }
    public string? GuestPhone { get; set; }
    public ICollection<CartItem> Items { get; set; } = new List<CartItem>();
}
