using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Identity;

public class RefreshToken : BaseEntity<int>
{
    public string TokenHash { get; set; } = null!;
    public int UserId { get; set; }
    public IdentityUserType UserType { get; set; }
    public Guid FamilyId { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
    public string? ReplacedByTokenHash { get; set; }
    public Guid ConcurrencyStamp { get; set; } = Guid.NewGuid();
}
