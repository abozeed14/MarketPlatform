using FluentValidation;
using MarketPlatform.Application.Identity;
using MarketPlatform.Domain.Common;

namespace MarketPlatform.Application.Ordering;

public sealed class CartItemRequestValidator : AbstractValidator<CartItemRequest>
{
    public CartItemRequestValidator()
    {
        RuleFor(request => request.ProductId).GreaterThan(0).WithMessage("معرف المنتج غير صحيح");
        RuleFor(request => request.Quantity).GreaterThan(0).WithMessage("الكمية يجب أن تكون أكبر من صفر");
        RuleFor(request => request.WeightKg).GreaterThan(0).When(request => request.WeightKg.HasValue)
            .WithMessage("الوزن يجب أن يكون أكبر من صفر");
        RuleFor(request => request.ItemNote).MaximumLength(200).WithMessage("ملاحظة المنتج لا تتجاوز 200 حرف");
        RuleFor(request => request.SelectionMode).IsInEnum()
            .When(request => request.SelectionMode.HasValue)
            .WithMessage("طريقة الاختيار غير صحيحة");
        RuleFor(request => request.SelectionUnitValue).GreaterThan(0)
            .When(request => request.SelectionUnitValue.HasValue)
            .WithMessage("قيمة الاختيار يجب أن تكون أكبر من صفر");
    }
}

public sealed class UpdateCartItemRequestValidator : AbstractValidator<UpdateCartItemRequest>
{
    public UpdateCartItemRequestValidator()
    {
        RuleFor(request => request.Quantity).GreaterThan(0).WithMessage("الكمية يجب أن تكون أكبر من صفر");
        RuleFor(request => request.WeightKg).GreaterThan(0).When(request => request.WeightKg.HasValue)
            .WithMessage("الوزن يجب أن يكون أكبر من صفر");
        RuleFor(request => request.ItemNote).MaximumLength(200).WithMessage("ملاحظة المنتج لا تتجاوز 200 حرف");
        RuleFor(request => request.SelectionMode).IsInEnum()
            .When(request => request.SelectionMode.HasValue)
            .WithMessage("طريقة الاختيار غير صحيحة");
        RuleFor(request => request.SelectionUnitValue).GreaterThan(0)
            .When(request => request.SelectionUnitValue.HasValue)
            .WithMessage("قيمة الاختيار يجب أن تكون أكبر من صفر");
    }
}

public sealed class CreateOrderRequestValidator : AbstractValidator<CreateOrderRequest>
{
    public CreateOrderRequestValidator()
    {
        RuleFor(request => request.Phone)
            .Must(phone => PhoneNumberNormalizer.TryNormalizeEgyptianMobile(phone, out _))
            .WithMessage("رقم الهاتف المصري غير صحيح");
        RuleFor(request => request.Items).NotEmpty().WithMessage("السلة فارغة");
        RuleFor(request => request.DeliveryType).IsInEnum().WithMessage("نوع التوصيل غير صحيح");

        // The only mandatory checkout data is phone + delivery zone. Name and the
        // address details are optional; a saved address (AddressId) and a new
        // address (ZoneId) are still mutually exclusive.
        RuleFor(request => request.Address)
            .Must(address => address is not null &&
                (address.AddressId.HasValue
                    ? !address.ZoneId.HasValue
                    : address.ZoneId.HasValue))
            .WithMessage("أدخل عنواناً محفوظاً أو حدّد منطقة التوصيل");

        RuleFor(request => request.SlotId)
            .NotNull().When(request => request.DeliveryType == DeliveryType.Scheduled)
            .WithMessage("اختر موعد التوصيل");
        RuleFor(request => request.SlotId)
            .Null().When(request => request.DeliveryType == DeliveryType.Asap)
            .WithMessage("لا يمكن اختيار موعد مع التوصيل السريع");

        RuleForEach(request => request.Items).SetValidator(new CartItemRequestValidator());
    }
}

public sealed class AdminUpdateOrderItemRequestValidator : AbstractValidator<AdminUpdateOrderItemRequest>
{
    public AdminUpdateOrderItemRequestValidator() =>
        RuleFor(request => request.Quantity).GreaterThan(0).WithMessage("الكمية يجب أن تكون أكبر من صفر");
}

public sealed class OrderItemDecisionRequestValidator : AbstractValidator<OrderItemDecisionRequest>
{
    public OrderItemDecisionRequestValidator()
    {
        RuleFor(request => request.Choice)
            .Must(choice => choice is "Delete" or "Substitute")
            .WithMessage("اختر الحذف أو الاستبدال صراحةً");
        RuleFor(request => request.SubstituteProductId)
            .NotNull().GreaterThan(0).When(request => request.Choice == "Substitute")
            .WithMessage("اختر المنتج البديل");
        RuleFor(request => request.SubstituteProductId)
            .Null().When(request => request.Choice == "Delete")
            .WithMessage("لا ترسل منتجاً بديلاً عند اختيار الحذف");
    }
}

public sealed class FixOrderWeightRequestValidator : AbstractValidator<FixOrderWeightRequest>
{
    public FixOrderWeightRequestValidator()
    {
        RuleFor(request => request.ItemId).GreaterThan(0).WithMessage("معرف المنتج غير صحيح");
        RuleFor(request => request.ActualWeightKg).GreaterThan(0).WithMessage("الوزن الفعلي يجب أن يكون أكبر من صفر");
    }
}

public sealed class CancelOrderRequestValidator : AbstractValidator<CancelOrderRequest>
{
    public CancelOrderRequestValidator() =>
        RuleFor(request => request.Reason).NotEmpty().WithMessage("سبب الإلغاء مطلوب");
}

public sealed class TrackByPhoneRequestValidator : AbstractValidator<TrackByPhoneRequest>
{
    public TrackByPhoneRequestValidator() =>
        RuleFor(request => request.Phone)
            .Must(phone => PhoneNumberNormalizer.TryNormalizeEgyptianMobile(phone, out _))
            .WithMessage("رقم الهاتف المصري غير صحيح");
}
