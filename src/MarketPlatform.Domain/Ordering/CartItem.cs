using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Ordering;

public class CartItem : BaseEntity<int>
{
    public int CartId { get; set; }
    public int ProductId { get; set; }
    public int Qty { get; set; }
    public decimal? RequestedWeightKg { get; set; } // preset pack only, never free text
    public decimal EstimatedPrice { get; set; }
    public string? ItemNote { get; set; }           // max 200 chars (see DbContext)
}
