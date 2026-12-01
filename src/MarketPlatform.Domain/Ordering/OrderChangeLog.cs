using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Ordering;

public class OrderChangeLog : BaseEntity<int>
{
    public int OrderId { get; set; }
    public string ChangedBy { get; set; } = null!;
    public DateTime ChangedAt { get; set; } = DateTime.UtcNow;
    public string FieldChanged { get; set; } = null!;
    public string? OldValue { get; set; }
    public string? NewValue { get; set; }
    public string? Note { get; set; }
}
