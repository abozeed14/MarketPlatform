using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class Payment : BaseEntity<int>
{
    public int OrderId { get; set; }
    public decimal AmountDue { get; set; }
    public decimal AmountCollected { get; set; }
    public DateTime? CollectedAt { get; set; }
    public int? CollectedBy { get; set; }           // CourierId
    public PaymentStatus Status { get; set; } = PaymentStatus.Pending;
}
// Status becomes Paid ONLY after cash is actually collected — never on confirmation.
