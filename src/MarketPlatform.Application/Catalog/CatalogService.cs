using System.Linq.Expressions;
using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Catalog;

public class CatalogService : ICatalogService
{
    /// <summary>Minimum length (after normalization) of a query that is searched.</summary>
    private const int MinQueryLength = 2;

    /// <summary>Trigram word-similarity floor for the typo tier.</summary>
    private const double SearchSimilarityThreshold = 0.3;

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
                c.Id, c.NameAr, c.NameEn, c.ImageUrl, c.ParentId, c.SortOrder, c.IsActive,
                // Active products only — counted in the query (no N+1).
                _db.Products.Count(p => p.CategoryId == c.Id && p.IsActive)))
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

        var imageError = ValidateImageUrl(request.ImageUrl);
        if (imageError is not null)
            return ValidationFailure<CategoryDto>(imageError);

        if (request.ParentId is not null &&
            !await _db.Categories.AnyAsync(c => c.Id == request.ParentId, cancellationToken))
            return Result<CategoryDto>.Failure(
                "NOT_FOUND", "التصنيف الأب غير موجود", new[] { "NOT_FOUND" });

        var category = new Category
        {
            NameAr = request.NameAr.Trim(),
            NameEn = string.IsNullOrWhiteSpace(request.NameEn) ? null : request.NameEn.Trim(),
            ImageUrl = NormalizeImageUrl(request.ImageUrl),
            ParentId = request.ParentId,
            SortOrder = request.SortOrder,
            IsActive = true
        };

        _db.Categories.Add(category);
        await _db.SaveChangesAsync(cancellationToken);

        var created = await FindCategoryDtoAsync(category.Id, cancellationToken);
        return Result<CategoryDto>.Success(created!);
    }

    public async Task<Result<CategoryDto>> UpdateCategoryAsync(
        int id, UpdateCategoryRequest request, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(request.NameAr))
            return ValidationFailure<CategoryDto>("Category name (Arabic) is required.");

        var imageError = ValidateImageUrl(request.ImageUrl);
        if (imageError is not null)
            return ValidationFailure<CategoryDto>(imageError);

        var category = await _db.Categories.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (category is null)
            return NotFound<CategoryDto>();

        category.NameAr = request.NameAr.Trim();
        category.NameEn = string.IsNullOrWhiteSpace(request.NameEn)
            ? null
            : request.NameEn.Trim();
        category.ImageUrl = NormalizeImageUrl(request.ImageUrl);
        await _db.SaveChangesAsync(cancellationToken);

        var updated = await FindCategoryDtoAsync(category.Id, cancellationToken);
        return Result<CategoryDto>.Success(updated!);
    }

    public async Task<Result<CategoryDto>> SetCategoryActiveAsync(
        int id, bool isActive, CancellationToken cancellationToken = default)
    {
        var category = await _db.Categories.FirstOrDefaultAsync(
            item => item.Id == id, cancellationToken);
        if (category is null)
            return NotFound<CategoryDto>();

        category.IsActive = isActive;
        await _db.SaveChangesAsync(cancellationToken);

        var updated = await FindCategoryDtoAsync(category.Id, cancellationToken);
        return Result<CategoryDto>.Success(updated!);
    }

    public async Task<Result<PagedResult<ProductDto>>> ListProductsAsync(
        PaginationParams pagination, int? categoryId, string? search, bool includeUnavailable,
        ProductSort? sort = null,
        bool? availableOnly = null,
        PricingType? pricingType = null,
        CancellationToken cancellationToken = default)
    {
        var normalized = ArabicTextNormalizer.Normalize(search);
        var hasQuery = normalized.Length >= MinQueryLength;

        // A query that was supplied but folds to fewer than 2 characters (one
        // letter, only diacritics…) is a successful empty page — not an error.
        if (!string.IsNullOrEmpty(search) && !hasQuery)
            return SuccessPage([], pagination, 0);

        var query = _db.Products
            .Include(p => p.Category)
            .Include(p => p.WeightOptions)
            .AsQueryable();

        query = ApplyAvailability(query, includeUnavailable, availableOnly);

        if (categoryId is not null)
            query = query.Where(p => p.CategoryId == categoryId.Value);

        if (pricingType is not null)
            query = query.Where(p => p.PricingType == pricingType.Value);

        if (hasQuery)
            query = ApplyMatch(query, normalized);

        // With no new parameter sent at all, keep the legacy ordering exactly.
        var isLegacyListing = !hasQuery && sort is null && availableOnly is null && pricingType is null;
        var ordered = ApplyOrdering(query, sort, hasQuery, normalized, isLegacyListing);

        var totalCount = await ordered.CountAsync(cancellationToken);
        var productIds = await ordered
            .Skip(GetOffset(pagination))
            .Take(pagination.PageSize)
            .Select(p => p.Id)
            .ToListAsync(cancellationToken);
        var items = await LoadProductsInOrderAsync(productIds, cancellationToken);
        return SuccessPage(items, pagination, totalCount);
    }

    public async Task<Result<PagedResult<ProductDto>>> SearchProductsAsync(
        PaginationParams pagination, string? query, CancellationToken cancellationToken = default)
    {
        var normalized = ArabicTextNormalizer.Normalize(query);
        if (normalized.Length < MinQueryLength)
            return SuccessPage([], pagination, 0);

        // Global search spans the whole catalog. Unavailable products are kept
        // but ranked below available ones (same tier), per the approved design.
        var products = _db.Products
            .Include(p => p.Category)
            .Include(p => p.WeightOptions)
            .Where(p => p.IsActive);
        products = ApplyMatch(products, normalized);
        var ordered = ApplyOrdering(products, ProductSort.Popular, hasQuery: true, normalized, isLegacyListing: false);

        var totalCount = await ordered.CountAsync(cancellationToken);
        var productIds = await ordered
            .Skip(GetOffset(pagination))
            .Take(pagination.PageSize)
            .Select(p => p.Id)
            .ToListAsync(cancellationToken);
        var items = await LoadProductsInOrderAsync(productIds, cancellationToken);
        return SuccessPage(items, pagination, totalCount);
    }

    public async Task<Result<IReadOnlyList<SearchSuggestDto>>> SuggestProductsAsync(
        string? query, int limit = 8, CancellationToken cancellationToken = default)
    {
        var normalized = ArabicTextNormalizer.Normalize(query);
        if (normalized.Length < MinQueryLength)
            return Result<IReadOnlyList<SearchSuggestDto>>.Success([]);

        var products = _db.Products.Where(p => p.IsActive);
        products = ApplyMatch(products, normalized);
        var ordered = ApplyOrdering(products, ProductSort.Popular, hasQuery: true, normalized, isLegacyListing: false);

        var items = await ordered
            .Take(Math.Max(1, limit))
            .Select(p => new SearchSuggestDto(
                p.Id,
                p.NameAr,
                p.ImageUrl,
                p.PricePerUnit,
                p.Unit,
                p.PricingType,
                p.IsAvailable,
                p.Category.NameAr))
            .ToListAsync(cancellationToken);

        return Result<IReadOnlyList<SearchSuggestDto>>.Success(items);
    }

    /// <summary>
    /// Availability filter shared by every product list. An explicit
    /// <paramref name="availableOnly"/> wins; when it is absent the legacy
    /// <paramref name="includeUnavailable"/> behaviour is preserved so a request
    /// with no new parameters behaves exactly as before.
    /// </summary>
    private static IQueryable<Product> ApplyAvailability(
        IQueryable<Product> query, bool includeUnavailable, bool? availableOnly) =>
        availableOnly switch
        {
            true => query.Where(p => p.IsActive && p.IsAvailable),
            false => query.Where(p => p.IsActive),
            null => includeUnavailable ? query : query.Where(p => p.IsActive && p.IsAvailable)
        };

    /// <summary>
    /// Multi-word AND matching, order-independent: every word in the normalized
    /// query must appear in the folded name either as a substring or within a
    /// trigram word-similarity threshold (typos). Requires pg_trgm on PostgreSQL.
    /// </summary>
    private static IQueryable<Product> ApplyMatch(IQueryable<Product> query, string normalized)
    {
        foreach (var word in normalized.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            var term = word;
            query = query.Where(p =>
                p.SearchName.Contains(term) ||
                EF.Functions.TrigramsWordSimilarity(term, p.SearchName) >= SearchSimilarityThreshold);
        }
        return query;
    }

    private IQueryable<Product> ApplyOrdering(
        IQueryable<Product> query,
        ProductSort? sort,
        bool hasQuery,
        string normalized,
        bool isLegacyListing)
    {
        if (isLegacyListing)
            return query.OrderBy(p => p.Category.SortOrder).ThenBy(p => p.NameAr);

        // Tier first (search only): 1 prefix, 2 substring, 3 trigram/typo.
        IOrderedQueryable<Product> ordered = hasQuery
            ? query.OrderBy(p =>
                p.SearchName.StartsWith(normalized) || p.SearchName.Contains(" " + normalized)
                    ? 1
                    : p.SearchName.Contains(normalized) ? 2 : 3)
            : OrderBySort(query, sort ?? ProductSort.Popular);

        // When searching, the chosen sort breaks ties inside the tier; otherwise
        // it is already the primary order above.
        if (hasQuery)
            ordered = ThenBySort(ordered, sort ?? ProductSort.Popular);

        return ordered
            .ThenByDescending(p => p.IsAvailable)
            .ThenBy(p => p.NameAr)
            .ThenBy(p => p.Id);
    }

    private IOrderedQueryable<Product> OrderBySort(IQueryable<Product> query, ProductSort sort) =>
        sort switch
        {
            ProductSort.PriceAsc => query.OrderBy(PriceSortKey),
            ProductSort.PriceDesc => query.OrderByDescending(PriceSortKey),
            _ => query.OrderByDescending(PopularitySortKey())
        };

    private IOrderedQueryable<Product> ThenBySort(IOrderedQueryable<Product> query, ProductSort sort) =>
        sort switch
        {
            ProductSort.PriceAsc => query.ThenBy(PriceSortKey),
            ProductSort.PriceDesc => query.ThenByDescending(PriceSortKey),
            _ => query.ThenByDescending(PopularitySortKey())
        };

    /// <summary>The per-unit price the customer actually pays (offer-aware).</summary>
    private static readonly Expression<Func<Product, decimal>> PriceSortKey =
        p => p.DiscountPercent.HasValue
            ? p.PricePerUnit * (100m - p.DiscountPercent.Value) / 100m
            : p.PricePerUnit;

    /// <summary>Non-cancelled order-line count — the "Most Requested" definition.</summary>
    private Expression<Func<Product, int>> PopularitySortKey() =>
        p => _db.OrderItems.Count(orderItem =>
            orderItem.ProductId == p.Id &&
            _db.Orders.Any(order =>
                order.Id == orderItem.OrderId && order.Status != OrderStatus.Cancelled));

    public async Task<Result<PagedResult<ProductDto>>> ListFeaturedProductsAsync(
        PaginationParams pagination, CancellationToken cancellationToken = default)
    {
        var query = _db.Products.Where(product =>
            product.IsActive && product.IsFeatured);
        var totalCount = await query.CountAsync(cancellationToken);
        var products = await query
            .OrderByDescending(product => product.UpdatedAt ?? product.CreatedAt)
            .ThenByDescending(product => product.Id)
            .Skip(GetOffset(pagination))
            .Take(pagination.PageSize)
            .Select(product => product.Id)
            .ToListAsync(cancellationToken);
        var items = await LoadProductsInOrderAsync(products, cancellationToken);
        return SuccessPage(items, pagination, totalCount);
    }

    public async Task<Result<PagedResult<ProductDto>>> ListMostRequestedProductsAsync(
        PaginationParams pagination, CancellationToken cancellationToken = default)
    {
        var ranked = _db.Products
            .Where(product => product.IsActive)
            .Select(product => new
            {
                product.Id,
                product.NameAr,
                OrderLineCount = _db.OrderItems.Count(orderItem =>
                    orderItem.ProductId == product.Id &&
                    _db.Orders.Any(order =>
                        order.Id == orderItem.OrderId &&
                        order.Status != OrderStatus.Cancelled))
            });
        var totalCount = await ranked.CountAsync(cancellationToken);
        var productIds = await ranked
            .OrderByDescending(product => product.OrderLineCount)
            .ThenBy(product => product.NameAr)
            .ThenBy(product => product.Id)
            .Skip(GetOffset(pagination))
            .Take(pagination.PageSize)
            .Select(product => product.Id)
            .ToListAsync(cancellationToken);
        var items = await LoadProductsInOrderAsync(productIds, cancellationToken);
        return SuccessPage(items, pagination, totalCount);
    }

    public async Task<Result<PagedResult<ProductDto>>> ListOfferProductsAsync(
        PaginationParams pagination, CancellationToken cancellationToken = default)
    {
        var query = _db.Products.Where(product =>
            product.IsActive &&
            product.DiscountPercent.HasValue &&
            product.DiscountPercent.Value > 0);
        var totalCount = await query.CountAsync(cancellationToken);
        var products = await query
            .OrderByDescending(product => product.DiscountPercent)
            .ThenBy(product => product.NameAr)
            .ThenBy(product => product.Id)
            .Skip(GetOffset(pagination))
            .Take(pagination.PageSize)
            .Select(product => product.Id)
            .ToListAsync(cancellationToken);
        var items = await LoadProductsInOrderAsync(products, cancellationToken);
        return SuccessPage(items, pagination, totalCount);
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
            Unit = request.Unit,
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

        var boundsError = ValidateWeightBounds(request.MinWeightKg, request.MaxWeightKg);
        if (boundsError is not null)
            return ValidationFailure<ProductDto>(boundsError);

        var product = await FindProductAsync(id, cancellationToken);
        if (product is null)
            return Result<ProductDto>.Failure("NOT_FOUND", "المنتج غير موجود", new[] { "NOT_FOUND" });

        product.NameAr = request.NameAr.Trim();
        product.NameEn = string.IsNullOrWhiteSpace(request.NameEn) ? null : request.NameEn.Trim();
        product.Description = request.Description;
        product.ImageUrl = request.ImageUrl;
        product.Unit = request.Unit;
        product.PricePerUnit = request.PricePerUnit;
        product.IsActive = request.IsActive;
        product.MinWeightKg = request.MinWeightKg;
        product.MaxWeightKg = request.MaxWeightKg;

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

    public async Task<Result<ProductDto>> SetFeaturedAsync(
        int id, bool isFeatured, CancellationToken cancellationToken = default)
    {
        var product = await FindProductAsync(id, cancellationToken);
        if (product is null)
            return NotFound<ProductDto>();
        product.IsFeatured = isFeatured;
        await _db.SaveChangesAsync(cancellationToken);
        return Result<ProductDto>.Success(ToDto(product));
    }

    public async Task<Result<ProductDto>> SetOfferAsync(
        int id, decimal? discountPercent, CancellationToken cancellationToken = default)
    {
        var product = await FindProductAsync(id, cancellationToken);
        if (product is null)
            return NotFound<ProductDto>();
        if (discountPercent is < 0 or > 100)
            return ValidationFailure<ProductDto>(
                "Discount percent must be between 0 and 100.");
        product.DiscountPercent = discountPercent;
        await _db.SaveChangesAsync(cancellationToken);
        return Result<ProductDto>.Success(ToDto(product));
    }

    private async Task<Product?> FindProductAsync(int id, CancellationToken cancellationToken) =>
        await _db.Products
            .Include(p => p.Category)
            .Include(p => p.WeightOptions)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken);

    private async Task<List<ProductDto>> LoadProductsInOrderAsync(
        IReadOnlyList<int> ids, CancellationToken cancellationToken)
    {
        if (ids.Count == 0)
            return [];
        var products = await _db.Products
            .Include(product => product.Category)
            .Include(product => product.WeightOptions)
            .Where(product => ids.Contains(product.Id))
            .ToListAsync(cancellationToken);
        var byId = products.ToDictionary(product => product.Id);
        return ids.Where(byId.ContainsKey).Select(id => ToDto(byId[id])).ToList();
    }

    private static Result<PagedResult<ProductDto>> SuccessPage(
        List<ProductDto> items, PaginationParams pagination, int totalCount) =>
        Result<PagedResult<ProductDto>>.Success(new PagedResult<ProductDto>
        {
            Items = items,
            Page = pagination.Page,
            PageSize = pagination.PageSize,
            TotalCount = totalCount
        });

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
        p.IsFeatured,
        p.DiscountPercent,
        DiscountedPrice(p),
        p.WeightOptions
            .Where(w => w.IsActive)
            .OrderBy(w => w.WeightKg)
            .Select(w => new ProductWeightOptionDto(
                w.WeightKg, w.IsActive, PriceForWeight(p, w.WeightKg)))
            .ToList(),
        p.MinWeightKg,
        p.MaxWeightKg);

    /// <summary>
    /// Price is calculated in the backend only (golden rule):
    /// weighed estimate = price per kg × requested weight (preset or custom).
    /// The final price is fixed at packing on the actual weight (Ordering module).
    /// </summary>
    private static decimal PriceForWeight(Product p, decimal weightKg) =>
        p.PricingType == PricingType.Weighed
            ? decimal.Round(
                EffectivePricePerUnit(p) * weightKg, 2, MidpointRounding.AwayFromZero)
            : EffectivePricePerUnit(p);

    /// <summary>
    /// The price the customer actually pays per unit. Offers are applied here so
    /// the weight-option estimates never disagree with the discounted per-kg
    /// price shown on the card or charged by the cart.
    /// </summary>
    private static decimal EffectivePricePerUnit(Product p) =>
        DiscountedPrice(p) ?? p.PricePerUnit;

    private static decimal? DiscountedPrice(Product p) =>
        p.DiscountPercent.HasValue
            ? decimal.Round(
                p.PricePerUnit * (100m - p.DiscountPercent.Value) / 100m,
                2,
                MidpointRounding.AwayFromZero)
            : null;

    private async Task<CategoryDto?> FindCategoryDtoAsync(
        int id, CancellationToken cancellationToken) =>
        await _db.Categories
            .Where(c => c.Id == id)
            .Select(c => new CategoryDto(
                c.Id, c.NameAr, c.NameEn, c.ImageUrl, c.ParentId, c.SortOrder, c.IsActive,
                _db.Products.Count(p => p.CategoryId == c.Id && p.IsActive)))
            .FirstOrDefaultAsync(cancellationToken);

    /// <summary>Optional image URL — when provided it must be an absolute http/https URL.</summary>
    private static string? ValidateImageUrl(string? imageUrl)
    {
        var normalized = NormalizeImageUrl(imageUrl);
        if (normalized is null)
            return null;
        if (!Uri.TryCreate(normalized, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            return "Image URL must be an absolute http or https URL.";
        return null;
    }

    private static string? NormalizeImageUrl(string? imageUrl) =>
        string.IsNullOrWhiteSpace(imageUrl) ? null : imageUrl.Trim();

    private static Result<T> NotFound<T>() =>
        Result<T>.Failure("NOT_FOUND", "العنصر غير موجود", ["NOT_FOUND"]);

    private static string? ValidateProductInput(
        string nameAr, ProductUnit unit, decimal pricePerUnit,
        PricingType pricingType, IReadOnlyList<decimal> weightKgOptions)
    {
        if (string.IsNullOrWhiteSpace(nameAr))
            return "Product name (Arabic) is required.";
        if (!Enum.IsDefined(unit))
            return "Unit value is invalid.";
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

    /// <summary>
    /// Custom-weight bounds must be positive and ordered. Null is valid — it
    /// means "use the default 0.1 / 10 kg" (CatalogRules).
    /// </summary>
    private static string? ValidateWeightBounds(decimal? minWeightKg, decimal? maxWeightKg)
    {
        if (minWeightKg is <= 0 || maxWeightKg is <= 0)
            return "Weight bounds must be greater than zero.";
        if (minWeightKg.HasValue && maxWeightKg.HasValue &&
            minWeightKg.Value > maxWeightKg.Value)
            return "Minimum weight must not exceed maximum weight.";
        return null;
    }
}
