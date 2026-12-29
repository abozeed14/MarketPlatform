using FluentValidation;

namespace MarketPlatform.Application.Identity;

public sealed class RegisterRequestValidator : AbstractValidator<RegisterRequest>
{
    public RegisterRequestValidator()
    {
        RuleFor(request => request.Phone)
            .Must(IsEgyptianMobile)
            .WithMessage("رقم الهاتف المصري غير صحيح");
        RuleFor(request => request.Password)
            .NotEmpty()
            .WithMessage("كلمة المرور مطلوبة")
            .MinimumLength(8)
            .WithMessage("كلمة المرور يجب ألا تقل عن 8 أحرف");
        // Name is optional now — checkout collects it when the account has none.
        RuleFor(request => request.Username)
            .Must(username => string.IsNullOrWhiteSpace(username) ||
                              username.Trim().Length is >= 3 and <= 20)
            .WithMessage("اسم المستخدم يجب أن يكون بين 3 و20 حرفاً");
    }

    internal static bool IsEgyptianMobile(string? phone) =>
        PhoneNumberNormalizer.TryNormalizeEgyptianMobile(phone, out _);
}

public sealed class CheckPhoneRequestValidator : AbstractValidator<CheckPhoneRequest>
{
    public CheckPhoneRequestValidator() =>
        RuleFor(request => request.Phone)
            .Must(RegisterRequestValidator.IsEgyptianMobile)
            .WithMessage("رقم الهاتف المصري غير صحيح");
}

public sealed class VerifyPhoneRequestValidator : AbstractValidator<VerifyPhoneRequest>
{
    public VerifyPhoneRequestValidator()
    {
        RuleFor(request => request.Phone)
            .Must(RegisterRequestValidator.IsEgyptianMobile)
            .WithMessage("رقم الهاتف المصري غير صحيح");
        RuleFor(request => request.Code)
            .NotEmpty()
            .Matches(@"^[0-9]{6}$")
            .WithMessage("رمز التحقق يجب أن يتكون من 6 أرقام");
    }
}

public sealed class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(request => request.Login).NotEmpty().WithMessage("رقم الهاتف أو اسم المستخدم مطلوب");
        RuleFor(request => request.Password).NotEmpty().WithMessage("كلمة المرور مطلوبة");
    }
}

public sealed class RefreshTokenRequestValidator : AbstractValidator<RefreshTokenRequest>
{
    public RefreshTokenRequestValidator() =>
        RuleFor(request => request.RefreshToken).NotEmpty().WithMessage("رمز التجديد مطلوب");
}

public sealed class ForgotPasswordRequestValidator : AbstractValidator<ForgotPasswordRequest>
{
    public ForgotPasswordRequestValidator()
    {
        RuleFor(request => request.Phone)
            .Must(RegisterRequestValidator.IsEgyptianMobile)
            .WithMessage("رقم الهاتف المصري غير صحيح");
    }
}

public sealed class ResetPasswordRequestValidator : AbstractValidator<ResetPasswordRequest>
{
    public ResetPasswordRequestValidator()
    {
        RuleFor(request => request.Phone)
            .Must(RegisterRequestValidator.IsEgyptianMobile)
            .WithMessage("رقم الهاتف المصري غير صحيح");
        RuleFor(request => request.Code)
            .NotEmpty()
            .Matches(@"^[0-9]{6}$")
            .WithMessage("رمز التحقق يجب أن يتكون من 6 أرقام");
        RuleFor(request => request.NewPassword)
            .NotEmpty()
            .WithMessage("كلمة المرور مطلوبة")
            .MinimumLength(8)
            .WithMessage("كلمة المرور يجب ألا تقل عن 8 أحرف");
    }
}

public sealed class CreateAddressRequestValidator : AbstractValidator<CreateAddressRequest>
{
    public CreateAddressRequestValidator()
    {
        RuleFor(request => request.ZoneId).GreaterThan(0).WithMessage("المنطقة مطلوبة");
        RuleFor(request => request.Details).NotEmpty().WithMessage("العنوان مطلوب");
    }
}

public sealed class UpdateAddressRequestValidator : AbstractValidator<UpdateAddressRequest>
{
    public UpdateAddressRequestValidator()
    {
        RuleFor(request => request.ZoneId).GreaterThan(0).WithMessage("المنطقة مطلوبة");
        RuleFor(request => request.Details).NotEmpty().WithMessage("العنوان مطلوب");
    }
}
