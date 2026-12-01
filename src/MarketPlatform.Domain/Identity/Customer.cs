namespace MarketPlatform.Domain.Identity;

using MarketPlatform.Domain.Ordering;
using MarketPlatform.Domain.Common;

public class Customer : BaseEntity<int>
{
    public string Phone { get; set; } = null!;      // required at checkout; NOT necessarily OTP-verified
    public string Name { get; set; } = null!;
    public bool IsGuest { get; set; }               // a guest record is created at first order
    public string? PasswordHash { get; set; }
    public string? Username { get; set; }
    public bool IsPhoneVerified { get; set; }
    public ICollection<Address> Addresses { get; set; } = new List<Address>();
    public ICollection<Order> Orders { get; set; } = new List<Order>();
}
