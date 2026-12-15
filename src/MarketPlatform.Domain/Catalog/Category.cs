using MarketPlatform.Domain.Common;

namespace MarketPlatform.Domain.Catalog;

public class Category : BaseEntity<int>
{
    public string NameAr { get; set; } = null!;
    public string? NameEn { get; set; }
    public string? ImageUrl { get; set; }
    public int? ParentId { get; set; }
    public int SortOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public Category? Parent { get; set; }
    public ICollection<Category> Children { get; set; } = new List<Category>();
}
