using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Identity;

public class PhoneVerification : BaseEntity<int>
{
    public string Phone { get; set; } = null!;
    public string CodeHash { get; set; } = null!;   // never store the plain code
    public DateTime ExpiresAt { get; set; }
    public int Attempts { get; set; }
    public bool IsUsed { get; set; }
    public string Purpose { get; set; } = null!; // Registration / PasswordReset
}
