using FluentValidation;

namespace MarketPlatform.Application.Catalog;

public sealed class SetOfferRequestValidator : AbstractValidator<SetOfferRequest>
{
    public SetOfferRequestValidator() =>
        RuleFor(request => request.DiscountPercent)
            .Must(discount => !discount.HasValue ||
                discount.Value >= 0 && discount.Value <= 100)
            .WithMessage("نسبة الخصم يجب أن تكون بين صفر و100");
}
