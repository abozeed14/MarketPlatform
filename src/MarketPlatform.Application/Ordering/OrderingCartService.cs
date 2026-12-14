using MarketPlatform.Application.Common;
using MarketPlatform.Domain.Catalog;
using MarketPlatform.Domain.Common;
using MarketPlatform.Domain.Ordering;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Application.Ordering;

public sealed partial class OrderingService
{
    public async Task<Result<CartDto>> GetCartAsync(
        int? customerId,
        string? guestPhone,
        CancellationToken cancellationToken = default)
    {
        if (customerId is null && !TryNormalizePhone(guestPhone, out guestPhone))
            return ValidationFailure<CartDto>("رقم الهاتف المصري غير صحيح");

        var cart = await FindCartAsync(customerId, guestPhone, cancellationToken);
        return Result<CartDto>.Success(cart is null
            ? new CartDto(Array.Empty<CartItemDto>(), 0m, false, null)
            : await ToCartDtoAsync(cart, cancellationToken));
    }

    public async Task<Result<CartDto>> AddCartItemAsync(
        int? customerId,
        string? guestPhone,
        CartItemRequest request,
        CancellationToken cancellationToken = default)
    {
        if (customerId is null && !TryNormalizePhone(guestPhone, out guestPhone))
            return ValidationFailure<CartDto>("رقم الهاتف المصري غير صحيح");
        if (request.Quantity <= 0 || (request.ItemNote?.Length ?? 0) > 200)
            return ValidationFailure<CartDto>("بيانات المنتج في السلة غير صحيحة");

        var product = await _db.Products
            .Include(item => item.WeightOptions)
            .FirstOrDefaultAsync(item => item.Id == request.ProductId, cancellationToken);
        if (product is null)
            return NotFound<CartDto>();
        if (!product.IsActive || !product.IsAvailable)
            return ProductUnavailable<CartDto>();

        var priceFailure = ValidateRequestedPrice(product, request.WeightKg, weightedFailure: false);
        if (priceFailure is not null)
            return priceFailure;

        var cart = await GetOrCreateCartAsync(customerId, guestPhone, cancellationToken);
        cart.Items.Add(new CartItem
        {
            ProductId = product.Id,
            Qty = request.Quantity,
            RequestedWeightKg = request.WeightKg,
            EstimatedPrice = CalculateEstimatedLine(product, request.Quantity, request.WeightKg),
            ItemNote = string.IsNullOrWhiteSpace(request.ItemNote) ? null : request.ItemNote.Trim()
        });
        await _db.SaveChangesAsync(cancellationToken);
        return Result<CartDto>.Success(await ToCartDtoAsync(cart, cancellationToken));
    }

    public async Task<Result<CartDto>> UpdateCartItemAsync(
        int? customerId,
        string? guestPhone,
        int itemId,
        UpdateCartItemRequest request,
        CancellationToken cancellationToken = default)
    {
        if (customerId is null && !TryNormalizePhone(guestPhone, out guestPhone))
            return ValidationFailure<CartDto>("رقم الهاتف المصري غير صحيح");
        if (request.Quantity <= 0 || (request.ItemNote?.Length ?? 0) > 200)
            return ValidationFailure<CartDto>("بيانات المنتج في السلة غير صحيحة");

        var cart = await FindCartAsync(customerId, guestPhone, cancellationToken);
        var item = cart?.Items.FirstOrDefault(candidate => candidate.Id == itemId);
        if (cart is null || item is null)
            return NotFound<CartDto>();

        var product = await _db.Products
            .Include(candidate => candidate.WeightOptions)
            .FirstOrDefaultAsync(candidate => candidate.Id == item.ProductId, cancellationToken);
        if (product is null)
            return NotFound<CartDto>();
        if (!product.IsActive || !product.IsAvailable)
            return ProductUnavailable<CartDto>();

        var weight = request.WeightKg ?? item.RequestedWeightKg;
        var priceFailure = ValidateRequestedPrice(product, weight, weightedFailure: false);
        if (priceFailure is not null)
            return priceFailure;

        item.Qty = request.Quantity;
        item.RequestedWeightKg = weight;
        item.EstimatedPrice = CalculateEstimatedLine(product, item.Qty, weight);
        item.ItemNote = string.IsNullOrWhiteSpace(request.ItemNote) ? null : request.ItemNote.Trim();
        await _db.SaveChangesAsync(cancellationToken);
        return Result<CartDto>.Success(await ToCartDtoAsync(cart, cancellationToken));
    }

    public async Task<Result<CartDto>> RemoveCartItemAsync(
        int? customerId,
        string? guestPhone,
        int itemId,
        CancellationToken cancellationToken = default)
    {
        if (customerId is null && !TryNormalizePhone(guestPhone, out guestPhone))
            return ValidationFailure<CartDto>("رقم الهاتف المصري غير صحيح");

        var cart = await FindCartAsync(customerId, guestPhone, cancellationToken);
        var item = cart?.Items.FirstOrDefault(candidate => candidate.Id == itemId);
        if (cart is null || item is null)
            return NotFound<CartDto>();

        _db.CartItems.Remove(item);
        await _db.SaveChangesAsync(cancellationToken);
        cart.Items.Remove(item);
        return Result<CartDto>.Success(await ToCartDtoAsync(cart, cancellationToken));
    }

    public async Task<Result<CartDto>> ClearCartAsync(
        int? customerId,
        string? guestPhone,
        CancellationToken cancellationToken = default)
    {
        if (customerId is null && !TryNormalizePhone(guestPhone, out guestPhone))
            return ValidationFailure<CartDto>("رقم الهاتف المصري غير صحيح");

        var cart = await FindCartAsync(customerId, guestPhone, cancellationToken);
        if (cart is null)
            return Result<CartDto>.Success(new CartDto(Array.Empty<CartItemDto>(), 0m, false, null));

        _db.CartItems.RemoveRange(cart.Items);
        await _db.SaveChangesAsync(cancellationToken);
        return Result<CartDto>.Success(new CartDto(Array.Empty<CartItemDto>(), 0m, false, null));
    }

    private async Task<Cart?> FindCartAsync(
        int? customerId,
        string? guestPhone,
        CancellationToken cancellationToken)
    {
        var query = _db.Carts.Include(cart => cart.Items).AsQueryable();
        return customerId.HasValue
            ? await query.FirstOrDefaultAsync(cart => cart.CustomerId == customerId, cancellationToken)
            : await query.FirstOrDefaultAsync(
                cart => cart.CustomerId == null && cart.GuestPhone == guestPhone,
                cancellationToken);
    }

    private async Task<Cart> GetOrCreateCartAsync(
        int? customerId,
        string? guestPhone,
        CancellationToken cancellationToken)
    {
        var cart = await FindCartAsync(customerId, guestPhone, cancellationToken);
        if (cart is not null)
            return cart;

        cart = new Cart { CustomerId = customerId, GuestPhone = customerId is null ? guestPhone : null };
        _db.Carts.Add(cart);
        return cart;
    }

    private async Task<CartDto> ToCartDtoAsync(Cart cart, CancellationToken cancellationToken)
    {
        if (cart.Items.Count == 0)
            return new CartDto(Array.Empty<CartItemDto>(), 0m, false, null);

        var productIds = cart.Items.Select(item => item.ProductId).Distinct().ToArray();
        var products = await _db.Products
            .Where(product => productIds.Contains(product.Id))
            .ToDictionaryAsync(product => product.Id, cancellationToken);
        var items = cart.Items.OrderBy(item => item.Id).Select(item =>
        {
            var product = products[item.ProductId];
            return new CartItemDto(
                item.Id,
                item.ProductId,
                product.NameAr,
                product.ImageUrl,
                product.PricingType,
                product.PricePerUnit,
                item.Qty,
                item.RequestedWeightKg,
                item.ItemNote,
                item.EstimatedPrice);
        }).ToList();
        var containsWeighed = items.Any(item => item.WeightKg.HasValue);
        return new CartDto(
            items,
            Money(items.Sum(item => item.EstimatedLineTotal)),
            containsWeighed,
            containsWeighed
                ? "أسعار المنتجات الموزونة تقديرية، ويُحدد السعر النهائي بعد تسجيل الوزن الفعلي عند التجهيز"
                : null);
    }

    private static Result<CartDto>? ValidateRequestedPrice(
        Product product,
        decimal? weightKg,
        bool weightedFailure)
    {
        if (product.PricingType == PricingType.Fixed)
            return weightKg.HasValue
                ? ValidationFailure<CartDto>("لا يمكن تحديد وزن لمنتج بسعر ثابت")
                : null;

        if (!weightKg.HasValue ||
            !product.WeightOptions.Any(option => option.IsActive && option.WeightKg == weightKg.Value))
            return weightedFailure
                ? ProductUnavailable<CartDto>()
                : ValidationFailure<CartDto>("اختر وزناً متاحاً من الأوزان المحددة للمنتج");
        return null;
    }

    private static decimal CalculateEstimatedLine(Product product, int quantity, decimal? weightKg)
    {
        var unitCount = product.PricingType == PricingType.Weighed
            ? weightKg!.Value
            : 1m;
        return Money(product.PricePerUnit * unitCount * quantity);
    }
}
