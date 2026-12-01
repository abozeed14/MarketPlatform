using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Ordering;

public class OrderItem : BaseEntity<int>
{
    public int OrderId { get; set; }
    public int ProductId { get; set; }
    public string ProductNameSnapshot { get; set; } = null!; // later catalog edits must NOT change old orders
    public decimal UnitPriceSnapshot { get; set; }
    public int Qty { get; set; }
    public decimal? RequestedWeightKg { get; set; }
    public decimal? ActualWeightKg { get; set; }     // null until packing
    public decimal EstimatedPrice { get; set; }
    public decimal FinalPrice { get; set; }
    public string? ItemNote { get; set; }            // max 200 chars
    public bool IsSubstituted { get; set; }
    public string? SubstitutionNote { get; set; }
}
