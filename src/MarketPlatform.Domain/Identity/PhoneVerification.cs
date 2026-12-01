using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Identity;

public class PhoneVerification : BaseEntity<int>
{
    public string Phone { get; set; } = null!;
    public string CodeHash { get; set; } = null!;   // never store the plain code
    public DateTime ExpiresAt { get; set; }
    public int Attempts { get; set; }
    public bool IsUsed { get; set; }
    public string Purpose { get; set; } = "LinkPastOrders"; // ONLY purpose in the MVP
}
// NOT used in the guest checkout flow. OTP provider still open —
// build behind one interface when it is added.
