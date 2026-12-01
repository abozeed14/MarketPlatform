using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Delivery;

public class DeliverySlotInstance : BaseEntity<int>
{
    public int TemplateId { get; set; }
    public DateOnly SlotDate { get; set; }          // today and tomorrow only
    public int ReservedCount { get; set; }          // confirmed / reserved orders only
    public bool IsFull { get; set; }
    public DeliverySlotTemplate Template { get; set; } = null!;
}
// Rules (app layer): a slot is hidden if full, or if it starts in under 2 hours.
// Capacity must be enforced in a transaction / row lock so concurrent orders
// cannot overshoot 10. Cancelling a confirmed scheduled order releases its slot.
