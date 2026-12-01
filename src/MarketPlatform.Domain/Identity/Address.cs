using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Identity;

public class Address : BaseEntity<int>
{
    public int CustomerId { get; set; }
    public int ZoneId { get; set; }                 // every address belongs to a zone
    public string Details { get; set; } = null!;
    public string? Label { get; set; }              // بيت / شغل
    public bool IsDefault { get; set; }
    public Customer Customer { get; set; } = null!;
    public Zone Zone { get; set; } = null!;
}
// TODO (app layer, not a DB constraint): max 5 addresses per registered customer.
// A guest has one address only, stored inside the order (see Orders.AddressSnapshot).
