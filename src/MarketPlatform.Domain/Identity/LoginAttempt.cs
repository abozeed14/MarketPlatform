using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Identity;

public class LoginAttempt : BaseEntity<int>
{
    public string LoginKeyHash { get; set; } = null!;
    public int FailedAttempts { get; set; }
    public DateTime? LockedUntil { get; set; }
    public Guid ConcurrencyStamp { get; set; } = Guid.NewGuid();
}
