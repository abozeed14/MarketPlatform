using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Catalog;

public class CatalogService : ICatalogService
{
    private readonly IApplicationDbContext _db;

    public CatalogService(IApplicationDbContext db) => _db = db;

    public async Task<Result<PagedResult<CategoryDto>>> ListCategoriesAsync(
        PaginationParams pagination, bool includeInactive,
        CancellationToken cancellationToken = default)
    {
        var query = _db.Categories.AsQueryable();
        if (!includeInactive)
            query = query.Where(c => c.IsActive);

        var totalCount = await query.CountAsync(cancellationToken);
        var categories = await query
            .OrderBy(c => c.SortOrder)
            .ThenBy(c => c.NameAr)
            .Select(c => new CategoryDto(
                c.Id, c.NameAr, c.NameEn, c.ParentId, c.SortOrder, c.IsActive))
            .Skip(GetOffset(pagination))
            .Take(pagination.PageSize)
            .ToListAsync(cancellationToken);

        return Result<PagedResult<CategoryDto>>.Success(new PagedResult<CategoryDto>
        {
            Items = categories,
            Page = pagination.Page,
            PageSize = pagination.PageSize,
            TotalCount = totalCount
        });
    }

    public async Task<Result<CategoryDto>> CreateCategoryAsync(
        CreateCategoryRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.NameAr))
            return ValidationFailure<CategoryDto>("Category name (Arabic) is required.");

        if (request.ParentId is not null &&
            !await _db.Categories.AnyAsync(c => c.Id == request.ParentId, cancellationToken))
            return Result<CategoryDto>.Failure(
                "NOT_FOUND", "التصنيف الأب غير موجود", new[] { "NOT_FOUND" });

        var category = new Category
        {
            NameAr = request.NameAr.Trim(),
            NameEn = string.IsNullOrWhiteSpace(request.NameEn) ? null : request.NameEn.Trim(),
            ParentId = request.ParentId,
            SortOrder = request.SortOrder,
            IsActive = true
        };

        _db.Categories.Add(category);
        await _db.SaveChangesAsync(cancellationToken);

        return Result<CategoryDto>.Success(new CategoryDto(
            category.Id, category.NameAr, category.NameEn,
            category.ParentId, category.SortOrder, category.IsActive));
    }

    public async Task<Result<PagedResult<ProductDto>>> ListProductsAsync(
        PaginationParams pagination, int? categoryId, string? search, bool includeUnavailable,
        CancellationToken cancellationToken = default)
    {
        var query = _db.Products
            .Include(p => p.Category)
            .Include(p => p.WeightOptions)
            .AsQueryable();

        if (!includeUnavailable)
            query = query.Where(p => p.IsActive && p.IsAvailable);

        if (categoryId is not null)
            query = query.Where(p => p.CategoryId == categoryId.Value);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            query = query.Where(p =>
                p.NameAr.Contains(term) ||
                (p.NameEn != null && p.NameEn.Contains(term)));
        }

        var totalCount = await query.CountAsync(cancellationToken);
        var products = await query
            .OrderBy(p => p.Category.SortOrder)
            .ThenBy(p => p.NameAr)
            .Skip(GetOffset(pagination))
            .Take(pagination.PageSize)
            .ToListAsync(cancellationToken);

        return Result<PagedResult<ProductDto>>.Success(new PagedResult<ProductDto>
        {
            Items = products.Select(ToDto).ToList(),
            Page = pagination.Page,
            PageSize = pagination.PageSize,
            TotalCount = totalCount
        });
    }

    public async Task<Result<ProductDto>> GetProductAsync(
        int id, bool includeUnavailable = false,
        CancellationToken cancellationToken = default)
    {
        var query = _db.Products
            .Include(p => p.Category)
            .Include(p => p.WeightOptions)
            .Where(p => p.Id == id);
        if (!includeUnavailable)
            query = query.Where(p => p.IsActive && p.IsAvailable);

        var product = await query.FirstOrDefaultAsync(cancellationToken);
        return product is null
            ? Result<ProductDto>.Failure("NOT_FOUND", "المنتج غير موجود", new[] { "NOT_FOUND" })
            : Result<ProductDto>.Success(ToDto(product));
    }

    public async Task<Result<ProductDto>> CreateProductAsync(
        CreateProductRequest request, CancellationToken cancellationToken = default)
    {
        var error = ValidateProductInput(
            request.NameAr, request.Unit, request.PricePerUnit,
            request.PricingType, request.WeightKgOptions);
        if (error is not null)
            return ValidationFailure<ProductDto>(error);

        var category = await _db.Categories
            .FirstOrDefaultAsync(c => c.Id == request.CategoryId, cancellationToken);
        if (category is null)
            return Result<ProductDto>.Failure("NOT_FOUND", "التصنيف غير موجود", new[] { "NOT_FOUND" });
        if (!category.IsActive)
            return Result<ProductDto>.Failure("CONFLICT", "لا يمكن إضافة المنتج إلى تصنيف غير نشط", new[] { "CONFLICT" });

        var product = new Product
        {
            CategoryId = request.CategoryId,
            NameAr = request.NameAr.Trim(),
            NameEn = string.IsNullOrWhiteSpace(request.NameEn) ? null : request.NameEn.Trim(),
            Description = request.Description,
            ImageUrl = request.ImageUrl,
            PricingType = request.PricingType,
            Unit = request.Unit.Trim(),
            PricePerUnit = request.PricePerUnit,
            IsActive = true,
            IsAvailable = true
        };

        if (request.PricingType == PricingType.Weighed)
        {
            foreach (var weight in request.WeightKgOptions.Distinct())
                product.WeightOptions.Add(new ProductWeightOption
                {
                    WeightKg = weight,
                    IsActive = true
                });
        }

        _db.Products.Add(product);
        await _db.SaveChangesAsync(cancellationToken);

        // Reload with navigation properties for the DTO.
        var created = await FindProductAsync(product.Id, cancellationToken);
        return Result<ProductDto>.Success(ToDto(created!));
    }

    public async Task<Result<ProductDto>> UpdateProductAsync(
        int id, UpdateProductRequest request, CancellationToken cancellationToken = default)
    {
        // Weight options are not changed here — use SetWeightOptionsAsync.
        var error = ValidateProductInput(
            request.NameAr, request.Unit, request.PricePerUnit,
            PricingType.Fixed, Array.Empty<decimal>());
        if (error is not null)
            return ValidationFailure<ProductDto>(error);

        var product = await FindProductAsync(id, cancellationToken);
        if (product is null)
            return Result<ProductDto>.Failure("NOT_FOUND", "المنتج غير موجود", new[] { "NOT_FOUND" });

        product.NameAr = request.NameAr.Trim();
        product.NameEn = string.IsNullOrWhiteSpace(request.NameEn) ? null : request.NameEn.Trim();
        product.Description = request.Description;
        product.ImageUrl = request.ImageUrl;
        product.Unit = request.Unit.Trim();
        product.PricePerUnit = request.PricePerUnit;
        product.IsActive = request.IsActive;

        await _db.SaveChangesAsync(cancellationToken);
        return Result<ProductDto>.Success(ToDto(product));
    }

    public async Task<Result<ProductDto>> SetAvailabilityAsync(
        int id, bool isAvailable, CancellationToken cancellationToken = default)
    {
        var product = await FindProductAsync(id, cancellationToken);
        if (product is null)
            return Result<ProductDto>.Failure("NOT_FOUND", "المنتج غير موجود", new[] { "NOT_FOUND" });

        product.IsAvailable = isAvailable;
        await _db.SaveChangesAsync(cancellationToken);
        return Result<ProductDto>.Success(ToDto(product));
    }

    public async Task<Result<ProductDto>> SetWeightOptionsAsync(
        int id, IReadOnlyList<decimal> weightKgOptions,
        CancellationToken cancellationToken = default)
    {
        var product = await FindProductAsync(id, cancellationToken);
        if (product is null)
            return Result<ProductDto>.Failure("NOT_FOUND", "المنتج غير موجود", new[] { "NOT_FOUND" });
        if (product.PricingType != PricingType.Weighed)
            return ValidationFailure<ProductDto>("Weight options apply only to weighed products.");

        var error = ValidateWeightOptions(weightKgOptions);
        if (error is not null)
            return ValidationFailure<ProductDto>(error);

        // Replace the whole set: preset packs only, no free-form weights.
        _db.ProductWeightOptions.RemoveRange(product.WeightOptions);
        foreach (var weight in weightKgOptions.Distinct())
            product.WeightOptions.Add(new ProductWeightOption
            {
                ProductId = id,
                WeightKg = weight,
                IsActive = true
            });

        await _db.SaveChangesAsync(cancellationToken);

        var updated = await FindProductAsync(id, cancellationToken);
        return Result<ProductDto>.Success(ToDto(updated!));
    }

    private async Task<Product?> FindProductAsync(int id, CancellationToken cancellationToken) =>
        await _db.Products
            .Include(p => p.Category)
            .Include(p => p.WeightOptions)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

    private static int GetOffset(PaginationParams pagination) =>
        (int)Math.Min((long)(pagination.Page - 1) * pagination.PageSize, int.MaxValue);

    private static Result<T> ValidationFailure<T>(string detail) =>
        Result<T>.Failure(
            "VALIDATION_ERROR",
            "بيانات الطلب غير صحيحة",
            new[] { $"VALIDATION_ERROR: {detail}" });

    private static ProductDto ToDto(Product p) => new(
        p.Id,
        p.CategoryId,
        p.Category.NameAr,
        p.NameAr,
        p.NameEn,
        p.Description,
        p.ImageUrl,
        p.PricingType,
        p.Unit,
        p.PricePerUnit,
        p.IsActive,
        p.IsAvailable,
        p.WeightOptions
            .Where(w => w.IsActive)
            .OrderBy(w => w.WeightKg)
            .Select(w => new ProductWeightOptionDto(
                w.WeightKg, w.IsActive, PriceForWeight(p, w.WeightKg)))
            .ToList());

    /// <summary>
    /// Price is calculated in the backend only (golden rule):
    /// weighed estimate = price per kg × requested preset weight.
    /// The final price is fixed at packing on the actual weight (Ordering module).
    /// </summary>
    private static decimal PriceForWeight(Product p, decimal weightKg) =>
        p.PricingType == PricingType.Weighed
            ? p.PricePerUnit * weightKg
            : p.PricePerUnit;

    private static string? ValidateProductInput(
        string nameAr, string unit, decimal pricePerUnit,
        PricingType pricingType, IReadOnlyList<decimal> weightKgOptions)
    {
        if (string.IsNullOrWhiteSpace(nameAr))
            return "Product name (Arabic) is required.";
        if (string.IsNullOrWhiteSpace(unit))
            return "Unit is required.";
        if (pricePerUnit <= 0)
            return "Price must be greater than zero.";
        if (pricingType == PricingType.Weighed)
            return ValidateWeightOptions(weightKgOptions);
        if (weightKgOptions.Count > 0)
            return "Fixed-price products do not have weight options.";
        return null;
    }

    private static string? ValidateWeightOptions(IReadOnlyList<decimal> weightKgOptions)
    {
        if (weightKgOptions.Count == 0)
            return "A weighed product needs at least one preset weight option.";
        if (weightKgOptions.Distinct().Count() != weightKgOptions.Count)
            return "Duplicate weight options are not allowed.";
        if (weightKgOptions.Any(w => !CatalogRules.AllowedWeightKg.Contains(w)))
            return "Weight options must be preset packs only: 0.25, 0.5, 1 or 2 kg.";
        return null;
    }
}
