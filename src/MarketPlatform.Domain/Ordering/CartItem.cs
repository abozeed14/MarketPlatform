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

    /// <summary>
    /// How the customer chose this line (piece / weight / amount), or <c>null</c>
    /// on rows written before selection was stored — those are read back as
    /// piece (fixed) or weight (weighed) from the fields above.
    /// </summary>
    public SelectionMode? SelectionMode { get; set; }

    /// <summary>
    /// The chosen size of one unit: 1 for a piece, the chosen kg for weight mode,
    /// the chosen EGP for amount mode. <c>null</c> on legacy rows.
    /// </summary>
    public decimal? SelectionUnitValue { get; set; }
}
