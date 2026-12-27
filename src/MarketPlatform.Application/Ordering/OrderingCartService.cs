using MarketPlatform.Application.Catalog;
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

        var (mode, unitValue) = ResolveRequestSelection(product, request);
        var selectionFailure = ValidateSelection(product, mode, unitValue);
        if (selectionFailure is not null)
            return selectionFailure;

        var cart = await GetOrCreateCartAsync(customerId, guestPhone, cancellationToken);

        // The same product chosen the same way (same mode, same unit) grows the
        // existing line; a different mode or unit is a separate line — a ½ kg
        // line and a 50 EGP line are never merged.
        var existing = cart.Items.FirstOrDefault(
            item => IsSameSelection(item, product.Id, mode, unitValue));
        if (existing is not null)
        {
            existing.Qty += request.Quantity;
            (existing.RequestedWeightKg, existing.EstimatedPrice) =
                CalculateSelectionLine(product, mode, unitValue, existing.Qty);
            if (!string.IsNullOrWhiteSpace(request.ItemNote))
                existing.ItemNote = request.ItemNote.Trim();
        }
        else
        {
            var (unitWeight, lineTotal) =
                CalculateSelectionLine(product, mode, unitValue, request.Quantity);
            cart.Items.Add(new CartItem
            {
                ProductId = product.Id,
                Qty = request.Quantity,
                RequestedWeightKg = unitWeight,
                EstimatedPrice = lineTotal,
                ItemNote = string.IsNullOrWhiteSpace(request.ItemNote) ? null : request.ItemNote.Trim(),
                SelectionMode = mode,
                SelectionUnitValue = unitValue
            });
        }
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

        var (mode, unitValue) = ResolveUpdateSelection(product, item, request);
        var selectionFailure = ValidateSelection(product, mode, unitValue);
        if (selectionFailure is not null)
            return selectionFailure;

        // Recompute the line server-side from its selection (never trust a
        // client amount): pieces add a unit price, weights a per-kg slice, and
        // an amount line stays exact (50 → 100, never 49.8).
        var (unitWeight, lineTotal) =
            CalculateSelectionLine(product, mode, unitValue, request.Quantity);
        item.Qty = request.Quantity;
        item.RequestedWeightKg = unitWeight;
        item.EstimatedPrice = lineTotal;
        item.ItemNote = string.IsNullOrWhiteSpace(request.ItemNote) ? null : request.ItemNote.Trim();
        item.SelectionMode = mode;
        item.SelectionUnitValue = unitValue;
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
            var (mode, unitValue) = ResolveSelection(product, item);
            var unitWeight = UnitWeightKg(product, mode, unitValue);
            return new CartItemDto(
                item.Id,
                item.ProductId,
                product.NameAr,
                product.ImageUrl,
                product.PricingType,
                EffectiveUnitPrice(product),
                item.Qty,
                unitWeight,
                item.ItemNote,
                item.EstimatedPrice,
                mode,
                unitValue,
                unitWeight * item.Qty,
                product.PricingType == PricingType.Weighed
                    ? CatalogRules.MaxWeightKg(product.MaxWeightKg)
                    : null);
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

    /// <summary>
    /// The customer's selection for an add request. An explicit mode wins; a
    /// legacy caller (no mode) that sends a weight is read as weight mode, and a
    /// fixed product is read as a piece.
    /// </summary>
    private static (SelectionMode Mode, decimal UnitValue) ResolveRequestSelection(
        Product product,
        CartItemRequest request)
    {
        if (request.SelectionMode is { } mode)
        {
            var unit = mode switch
            {
                SelectionMode.Piece => 1m,
                SelectionMode.Weight => request.SelectionUnitValue ?? request.WeightKg ?? 0m,
                _ => request.SelectionUnitValue ?? 0m
            };
            return (mode, unit);
        }

        return product.PricingType == PricingType.Weighed
            ? (SelectionMode.Weight, request.SelectionUnitValue ?? request.WeightKg ?? 0m)
            : (SelectionMode.Piece, 1m);
    }

    /// <summary>
    /// The selection to apply on update. An explicit request selection wins,
    /// otherwise the line keeps what it already carries, and a legacy row with
    /// no selection is read as piece or weight from its current fields.
    /// </summary>
    private static (SelectionMode Mode, decimal UnitValue) ResolveUpdateSelection(
        Product product,
        CartItem item,
        UpdateCartItemRequest request)
    {
        if (request.SelectionMode is { } mode)
        {
            var unit = mode switch
            {
                SelectionMode.Piece => 1m,
                SelectionMode.Weight => request.SelectionUnitValue ?? request.WeightKg
                    ?? item.SelectionUnitValue ?? item.RequestedWeightKg ?? 0m,
                _ => request.SelectionUnitValue ?? 0m
            };
            return (mode, unit);
        }

        if (item.SelectionMode is { } stored && item.SelectionUnitValue is { } storedValue)
            return (stored, storedValue);

        return product.PricingType == PricingType.Weighed
            ? (SelectionMode.Weight, request.WeightKg ?? item.RequestedWeightKg ?? 0m)
            : (SelectionMode.Piece, 1m);
    }

    /// <summary>
    /// The selection a stored line carries: its recorded mode/unit when present,
    /// otherwise read back as piece (fixed) or weight (weighed) so old carts
    /// keep working unchanged.
    /// </summary>
    private static (SelectionMode Mode, decimal UnitValue) ResolveSelection(
        Product product,
        CartItem item)
    {
        if (item.SelectionMode is { } mode && item.SelectionUnitValue is { } unit)
            return (mode, unit);

        return product.PricingType == PricingType.Weighed
            ? (SelectionMode.Weight, item.RequestedWeightKg ?? 0m)
            : (SelectionMode.Piece, 1m);
    }

    /// <summary>True when a line already holds the same product chosen the same way.</summary>
    private static bool IsSameSelection(
        CartItem item,
        int productId,
        SelectionMode mode,
        decimal unitValue) =>
        item.ProductId == productId &&
        item.SelectionMode == mode &&
        item.SelectionUnitValue is { } unit &&
        Math.Abs(unit - unitValue) < 0.0001m;

    /// <summary>
    /// The per-unit weight a selection adds: the chosen kg in weight mode, the
    /// weight an amount buys in amount mode, and <c>null</c> for a piece.
    /// </summary>
    private static decimal? UnitWeightKg(Product product, SelectionMode mode, decimal unitValue) =>
        mode switch
        {
            SelectionMode.Weight => unitValue,
            SelectionMode.Amount => AmountToWeightKg(product, unitValue),
            _ => null
        };

    /// <summary>
    /// The weight a custom EGP amount buys, rounded to the nearest 10 g — the
    /// same estimate the client previews, so the two never disagree.
    /// </summary>
    private static decimal AmountToWeightKg(Product product, decimal amount)
    {
        var perKg = EffectiveUnitPrice(product);
        return perKg <= 0m ? 0m : Money(amount / perKg);
    }

    /// <summary>
    /// The per-unit weight and the whole line's estimated price for a selection.
    /// An amount line is priced exactly (<c>amount × units</c>); pieces and
    /// weights use the effective per-unit price.
    /// </summary>
    private static (decimal? UnitWeightKg, decimal LineTotal) CalculateSelectionLine(
        Product product,
        SelectionMode mode,
        decimal unitValue,
        int quantity)
    {
        var unitWeight = UnitWeightKg(product, mode, unitValue);
        var lineTotal = mode == SelectionMode.Amount
            ? Money(unitValue * quantity)
            : Money(EffectiveUnitPrice(product) * (unitWeight ?? 1m) * quantity);
        return (unitWeight, lineTotal);
    }

    /// <summary>
    /// The order snapshot's line estimate, from the raw requested weight the
    /// checkout carries (unchanged behaviour — the order keeps snapshotting
    /// weight/price exactly as before, with no selection metadata).
    /// </summary>
    private static decimal CalculateEstimatedLine(Product product, int quantity, decimal? weightKg)
    {
        var unitCount = product.PricingType == PricingType.Weighed
            ? weightKg!.Value
            : 1m;
        return Money(EffectiveUnitPrice(product) * unitCount * quantity);
    }

    /// <summary>
    /// Rejects a selection that does not fit the product: a piece for a weighed
    /// product, a weight/amount for a fixed one, or a weight (or the weight an
    /// amount buys) outside the product's bounds. Exceeding the bound is a
    /// rejection, never a silent clamp.
    /// </summary>
    private static Result<CartDto>? ValidateSelection(
        Product product,
        SelectionMode mode,
        decimal unitValue)
    {
        switch (mode)
        {
            case SelectionMode.Piece:
                return product.PricingType == PricingType.Fixed
                    ? null
                    : ValidationFailure<CartDto>("لا يمكن إضافة منتج موزون بعدد القطع");
            case SelectionMode.Weight:
                if (product.PricingType != PricingType.Weighed)
                    return ValidationFailure<CartDto>("لا يمكن تحديد وزن لمنتج بسعر ثابت");
                return IsValidRequestedWeight(product, unitValue)
                    ? null
                    : ValidationFailure<CartDto>(WeightOutOfRangeMessage(product));
            case SelectionMode.Amount:
                if (product.PricingType != PricingType.Weighed)
                    return ValidationFailure<CartDto>("لا يمكن تحديد مبلغ لمنتج بسعر ثابت");
                return IsValidRequestedWeight(product, AmountToWeightKg(product, unitValue))
                    ? null
                    : ValidationFailure<CartDto>(WeightOutOfRangeMessage(product));
            default:
                return ValidationFailure<CartDto>("طريقة الاختيار غير صحيحة");
        }
    }
}
