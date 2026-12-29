using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Identity;

namespace MarketPlatform.Domain.Ordering;

public class Order : BaseEntity<int>
{
    public string OrderNumber { get; set; } = null!; // unique, shown to the customer for tracking
    public int? CustomerId { get; set; }
    public string CustomerNameSnapshot { get; set; } = null!;
    public string CustomerPhoneSnapshot { get; set; } = null!;
    public string AddressSnapshot { get; set; } = null!; // address as it was at order time — never re-read from Addresses
    public int ZoneId { get; set; }
    public int? DeliverySlotInstanceId { get; set; } // null for ASAP
    public bool IsSlotReserved { get; set; }
    public DeliveryType DeliveryType { get; set; }
    public decimal Subtotal { get; set; }
    public decimal DeliveryFee { get; set; }         // snapshot at order time; 0 if free delivery applied
    public decimal Total { get; set; }
    public decimal EstimatedTotal { get; set; }      // for weighed products
    public decimal? FinalTotal { get; set; }         // null until packing fixes the actual weights
    public OrderStatus Status { get; set; } = OrderStatus.PendingConfirmation;
    public PaymentStatus PaymentStatus { get; set; } = PaymentStatus.Pending;
    public PaymentMethod PaymentMethod { get; set; } = PaymentMethod.CashOnDelivery; // the only MVP method
    public int? CourierId { get; set; }
    public string? CustomerNotes { get; set; }      // one general note per order
    public string? CancellationReason { get; set; }
    public ActorType? CancelledBy { get; set; }     // Customer / Staff / System
    public DateTime? ConfirmedAt { get; set; }
    public DateTime? ScheduledFor { get; set; }
    public Customer? Customer { get; set; }
    public ICollection<OrderItem> Items { get; set; } = new List<OrderItem>();
}
