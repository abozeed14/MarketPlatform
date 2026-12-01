using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Identity;

public class AdminUser : BaseEntity<int>
{
    public string Name { get; set; } = null!;
    public string Role { get; set; } = null!;       // Admin / Staff / Courier-manager … per PRD permissions
    public string Phone { get; set; } = null!;
    public string PasswordHash { get; set; } = null!;
    public bool IsActive { get; set; } = true;
}
// RolePermissions (AdminUserId, Permission) is a separate table in the DB design;
// permissions cover orders / products / zones / couriers / staff / settings.
// NO inventory permission — inventory does not exist in the MVP.
