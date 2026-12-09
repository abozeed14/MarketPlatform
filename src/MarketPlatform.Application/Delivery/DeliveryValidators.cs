using FluentValidation;
using MarketPlatform.Application.Identity;

namespace MarketPlatform.Application.Delivery;

public sealed class CreateZoneRequestValidator : AbstractValidator<CreateZoneRequest>
{
    public CreateZoneRequestValidator()
    {
        RuleFor(request => request.Name).NotEmpty().WithMessage("اسم المنطقة مطلوب");
        RuleFor(request => request.DeliveryFee).GreaterThanOrEqualTo(0)
            .WithMessage("رسوم التوصيل يجب ألا تكون أقل من صفر");
        RuleFor(request => request.DeliveryFee).LessThanOrEqualTo(9_999_999_999_999_999.99m)
            .WithMessage("رسوم التوصيل تتجاوز الحد المالي المسموح");
    }
}

public sealed class UpdateStoreSettingsRequestValidator
    : AbstractValidator<UpdateStoreSettingsRequest>
{
    public UpdateStoreSettingsRequestValidator() =>
        RuleFor(request => request.FreeDeliveryThreshold)
            .GreaterThanOrEqualTo(0)
            .WithMessage("حد التوصيل المجاني يجب ألا يقل عن صفر");
}

public sealed class UpdateZoneRequestValidator : AbstractValidator<UpdateZoneRequest>
{
    public UpdateZoneRequestValidator()
    {
        RuleFor(request => request)
            .Must(request =>
                !string.IsNullOrWhiteSpace(request.Name) || request.DeliveryFee.HasValue)
            .WithMessage("أدخل اسم المنطقة أو رسوم التوصيل");
        RuleFor(request => request.Name)
            .Must(name => name is null || !string.IsNullOrWhiteSpace(name))
            .WithMessage("اسم المنطقة لا يمكن أن يكون فارغاً");
        RuleFor(request => request.DeliveryFee)
            .Must(fee => !fee.HasValue ||
                fee.Value >= 0 && fee.Value <= 9_999_999_999_999_999.99m)
            .WithMessage("رسوم التوصيل خارج النطاق المالي المسموح");
    }
}

public sealed class CreateDeliverySlotTemplateRequestValidator
    : AbstractValidator<CreateDeliverySlotTemplateRequest>
{
    public CreateDeliverySlotTemplateRequestValidator()
    {
        RuleFor(request => request.Label).NotEmpty().WithMessage("اسم الموعد مطلوب");
        RuleFor(request => request.StartTime)
            .Must((request, start) =>
                start < request.EndTime &&
                start >= new TimeOnly(12, 0) &&
                request.EndTime <= new TimeOnly(20, 0))
            .WithMessage("الموعد يجب أن يكون بين الساعة 12 والساعة 20");
        RuleFor(request => request.MaxOrdersPerSlot).GreaterThanOrEqualTo(1)
            .WithMessage("سعة الموعد يجب أن تكون واحداً على الأقل");
    }
}

public sealed class UpdateDeliverySlotTemplateRequestValidator
    : AbstractValidator<UpdateDeliverySlotTemplateRequest>
{
    public UpdateDeliverySlotTemplateRequestValidator()
    {
        RuleFor(request => request.Label).NotEmpty().WithMessage("اسم الموعد مطلوب");
        RuleFor(request => request.StartTime)
            .Must((request, start) =>
                start < request.EndTime &&
                start >= new TimeOnly(12, 0) &&
                request.EndTime <= new TimeOnly(20, 0))
            .WithMessage("الموعد يجب أن يكون بين الساعة 12 والساعة 20");
        RuleFor(request => request.MaxOrdersPerSlot).GreaterThanOrEqualTo(1)
            .WithMessage("سعة الموعد يجب أن تكون واحداً على الأقل");
    }
}

public sealed class CreateCourierRequestValidator : AbstractValidator<CreateCourierRequest>
{
    public CreateCourierRequestValidator()
    {
        RuleFor(request => request.Name).NotEmpty().WithMessage("اسم المندوب مطلوب");
        RuleFor(request => request.Phone)
            .Must(phone => PhoneNumberNormalizer.TryNormalizeEgyptianMobile(phone, out _))
            .WithMessage("رقم الهاتف المصري غير صحيح");
    }
}

public sealed class UpdateCourierRequestValidator : AbstractValidator<UpdateCourierRequest>
{
    public UpdateCourierRequestValidator()
    {
        RuleFor(request => request.Name).NotEmpty().WithMessage("اسم المندوب مطلوب");
        RuleFor(request => request.Phone)
            .Must(phone => PhoneNumberNormalizer.TryNormalizeEgyptianMobile(phone, out _))
            .WithMessage("رقم الهاتف المصري غير صحيح");
    }
}

public sealed class AssignCourierRequestValidator : AbstractValidator<AssignCourierRequest>
{
    public AssignCourierRequestValidator() =>
        RuleFor(request => request.CourierId).GreaterThan(0)
            .WithMessage("المندوب مطلوب");
}

public sealed class CollectPaymentRequestValidator : AbstractValidator<CollectPaymentRequest>
{
    public CollectPaymentRequestValidator()
    {
        RuleFor(request => request.AmountCollected).GreaterThanOrEqualTo(0)
            .WithMessage("المبلغ المحصل يجب ألا يكون أقل من صفر");
        RuleFor(request => request.CollectedByCourierId).GreaterThan(0)
            .WithMessage("المندوب المحصل مطلوب");
    }
}

public sealed class DeliveryFailedRequestValidator : AbstractValidator<DeliveryFailedRequest>
{
    public DeliveryFailedRequestValidator() =>
        RuleFor(request => request.DeliveryFailureReasonId).GreaterThan(0)
            .WithMessage("سبب تعذر التوصيل مطلوب");
}
