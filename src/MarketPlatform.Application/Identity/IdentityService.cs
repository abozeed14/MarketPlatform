using System.Security.Cryptography;
using System.Text;
using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Interfaces;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Ordering;
using MarketPlatform.Domain.Delivery;
using MarketPlatform.Domain.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace MarketPlatform.Application.Identity;

public sealed class IdentityService : IIdentityService
{
    private const string RegistrationPurpose = "Registration";
    private const string PasswordResetPurpose = "PasswordReset";
    private const int LoginFailureLimit = 5;
    private const int OtpMaxAttempts = 5;
    private static readonly TimeSpan LoginLockoutDuration = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan OtpLifetime = TimeSpan.FromMinutes(10);

    private readonly IApplicationDbContext _database;
    private readonly IPasswordHashService _passwords;
    private readonly IPhoneOtpSender _otpSender;
    private readonly ITokenService _tokens;
    private readonly IGuestOrderLinker _guestOrderLinker;
    private readonly TimeProvider _timeProvider;
    private readonly ILogger<IdentityService> _logger;

    public IdentityService(
        IApplicationDbContext database,
        IPasswordHashService passwords,
        IPhoneOtpSender otpSender,
        ITokenService tokens,
        IGuestOrderLinker guestOrderLinker,
        TimeProvider timeProvider,
        ILogger<IdentityService> logger)
    {
        _database = database;
        _passwords = passwords;
        _otpSender = otpSender;
        _tokens = tokens;
        _guestOrderLinker = guestOrderLinker;
        _timeProvider = timeProvider;
        _logger = logger;
    }

    public async Task<Result<CheckPhoneResponse>> CheckPhoneAsync(
        CheckPhoneRequest request,
        CancellationToken cancellationToken)
    {
        if (!PhoneNumberNormalizer.TryNormalizeEgyptianMobile(request.Phone, out var phone))
            return Result<CheckPhoneResponse>.Failure(
                "VALIDATION_ERROR", "رقم الهاتف المصري غير صحيح",
                ["VALIDATION_ERROR: رقم الهاتف المصري غير صحيح"]);

        // Any account that can sign in through the shared login endpoint counts as
        // existing: a registered (non-guest) customer, or an Admin/Staff account.
        // The admin case matters for the customer app — it routes Admin/Staff to the
        // password step, where the login screen refuses them and stores no tokens,
        // instead of falling through to register and creating a same-phone customer.
        var registeredCustomer = await _database.Customers.AnyAsync(
            customer => customer.Phone == phone && !customer.IsGuest,
            cancellationToken);
        var staffAccount = !registeredCustomer && await _database.AdminUsers.AnyAsync(
            admin => admin.Phone == phone,
            cancellationToken);
        return Result<CheckPhoneResponse>.Success(
            new CheckPhoneResponse(registeredCustomer || staffAccount));
    }

    public async Task<Result<IdentityTokenDto>> RegisterAsync(
        RegisterRequest request,
        CancellationToken cancellationToken)
    {
        if (!PhoneNumberNormalizer.TryNormalizeEgyptianMobile(request.Phone, out var phone))
            return Result<IdentityTokenDto>.Failure(
                "VALIDATION_ERROR", "بيانات التسجيل غير صحيحة",
                ["VALIDATION_ERROR: رقم الهاتف المصري غير صحيح"]);

        var customer = await _database.Customers.SingleOrDefaultAsync(
            existing => existing.Phone == phone,
            cancellationToken);
        if (customer is { IsGuest: false })
        {
            return Result<IdentityTokenDto>.Failure(
                "PHONE_ALREADY_REGISTERED", "رقم الهاتف مسجل بالفعل");
        }

        // A phone owned by an Admin/Staff account is taken too: without this, a
        // customer row with the same phone would shadow the admin on the shared
        // login (customers are matched first), locking the admin out.
        if (await _database.AdminUsers.AnyAsync(
                admin => admin.Phone == phone, cancellationToken))
        {
            return Result<IdentityTokenDto>.Failure(
                "PHONE_ALREADY_REGISTERED", "رقم الهاتف مسجل بالفعل");
        }
        var convertingGuest = customer is not null;

        var username = string.IsNullOrWhiteSpace(request.Username)
            ? null
            : request.Username.Trim();
        if (username is not null && await UsernameExistsAsync(username, cancellationToken))
        {
            return Result<IdentityTokenDto>.Failure(
                "CONFLICT", "اسم المستخدم مستخدم بالفعل");
        }

        // Name is optional now: a guest conversion keeps the name captured at
        // checkout, and a brand-new account is allowed to leave it blank.
        var providedName = string.IsNullOrWhiteSpace(request.Name) ? null : request.Name.Trim();

        customer ??= new Customer
        {
            Phone = phone,
        };
        customer.Name = providedName
            ?? (string.IsNullOrWhiteSpace(customer.Name) ? string.Empty : customer.Name.Trim());
        customer.IsGuest = false;
        customer.PasswordHash = _passwords.Hash(request.Password);
        customer.Username = username;
        // No OTP: the account is created unverified-but-allowed. The flag stays
        // for a possible future verification feature — never faked.
        customer.IsPhoneVerified = false;

        if (!convertingGuest)
            _database.Customers.Add(customer);
        try
        {
            await _database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException)
        {
            if (await _database.Customers.AnyAsync(
                    existing => existing.Phone == phone && !existing.IsGuest,
                    cancellationToken))
            {
                return Result<IdentityTokenDto>.Failure(
                    "PHONE_ALREADY_REGISTERED", "رقم الهاتف مسجل بالفعل");
            }

            if (username is not null && await UsernameExistsAsync(username, cancellationToken))
            {
                return Result<IdentityTokenDto>.Failure(
                    "CONFLICT", "اسم المستخدم مستخدم بالفعل");
            }

            throw;
        }

        // Register and log in in one response — the caller receives tokens directly.
        var issued = _tokens.Issue(customer.Id, "Customer", customer.Phone);
        _database.RefreshTokens.Add(new RefreshToken
        {
            TokenHash = issued.RefreshTokenHash,
            UserId = customer.Id,
            UserType = IdentityUserType.Customer,
            FamilyId = issued.FamilyId,
            ExpiresAt = issued.RefreshTokenExpiresAt
        });
        await _database.SaveChangesAsync(cancellationToken);

        return Result<IdentityTokenDto>.Success(ToTokenDto(issued));
    }

    public async Task<Result> VerifyPhoneAsync(
        VerifyPhoneRequest request,
        CancellationToken cancellationToken)
    {
        if (!PhoneNumberNormalizer.TryNormalizeEgyptianMobile(request.Phone, out var phone))
            return ValidationFailure("بيانات التحقق غير صحيحة",
                "VALIDATION_ERROR: رقم الهاتف المصري غير صحيح");

        var customer = await _database.Customers.SingleOrDefaultAsync(
            item => item.Phone == phone && !item.IsGuest, cancellationToken);
        if (customer is null)
            return Result.Failure("NOT_FOUND", "الحساب غير موجود");

        var verificationResult = await ConsumeOtpAsync(
            phone, RegistrationPurpose, request.Code, cancellationToken);
        if (!verificationResult.IsSuccess)
            return verificationResult;

        customer.IsPhoneVerified = true;
        await _database.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }

    public async Task<Result<IdentityTokenDto>> LoginAsync(
        LoginRequest request,
        CancellationToken cancellationToken)
    {
        var normalizedPhone = PhoneNumberNormalizer.TryNormalizeEgyptianMobile(
            request.Login, out var phone)
            ? phone
            : null;

        Customer? customer = null;
        AdminUser? admin = null;
        if (normalizedPhone is not null)
        {
            customer = await _database.Customers.SingleOrDefaultAsync(
                item => item.Phone == normalizedPhone && !item.IsGuest,
                cancellationToken);
            if (customer is null)
            {
                admin = await _database.AdminUsers.SingleOrDefaultAsync(
                    item => item.Phone == normalizedPhone,
                    cancellationToken);
            }
        }
        else
        {
            var username = request.Login.Trim().ToLowerInvariant();
            customer = await _database.Customers.SingleOrDefaultAsync(
                item => !item.IsGuest && item.Username != null &&
                        item.Username.ToLower() == username,
                cancellationToken);
        }

        var loginKey = normalizedPhone
            ?? (customer is not null && PhoneNumberNormalizer.TryNormalizeEgyptianMobile(
                customer.Phone, out var customerPhone)
                ? customerPhone
                : admin is not null && PhoneNumberNormalizer.TryNormalizeEgyptianMobile(
                    admin.Phone, out var adminPhone)
                    ? adminPhone
                    : request.Login.Trim().ToUpperInvariant());
        var loginKeyHash = HashLoginKey(loginKey);
        var now = UtcNow;
        var attempt = await _database.LoginAttempts.SingleOrDefaultAsync(
            item => item.LoginKeyHash == loginKeyHash, cancellationToken);

        if (attempt?.LockedUntil > now)
            return InvalidCredentials();

        if (attempt?.LockedUntil <= now)
        {
            attempt.FailedAttempts = 0;
            attempt.LockedUntil = null;
            attempt.ConcurrencyStamp = Guid.NewGuid();
        }

        var passwordValid = customer is not null &&
                            !string.IsNullOrEmpty(customer.PasswordHash) &&
                            _passwords.Verify(customer.PasswordHash, request.Password);
        if (!passwordValid && admin is not null)
        {
            passwordValid = admin.IsActive &&
                            admin.Role is "Admin" or "Staff" &&
                            _passwords.Verify(admin.PasswordHash, request.Password);
        }

        if (!passwordValid)
        {
            await RecordFailedLoginAsync(loginKeyHash, attempt, now, cancellationToken);
            return InvalidCredentials();
        }

        if (attempt is not null)
            _database.LoginAttempts.Remove(attempt);

        // No phone-verification gate: without OTP an unverified account (including
        // every account created under the old OTP regime) is allowed to log in.
        var userId = customer?.Id ?? admin!.Id;
        var userType = customer is not null
            ? IdentityUserType.Customer
            : IdentityUserType.AdminUser;
        var role = customer is not null ? "Customer" : admin!.Role;
        var userPhone = customer?.Phone ?? admin!.Phone;
        var issued = _tokens.Issue(userId, role, userPhone);

        _database.RefreshTokens.Add(new RefreshToken
        {
            TokenHash = issued.RefreshTokenHash,
            UserId = userId,
            UserType = userType,
            FamilyId = issued.FamilyId,
            ExpiresAt = issued.RefreshTokenExpiresAt
        });
        await _database.SaveChangesAsync(cancellationToken);

        return Result<IdentityTokenDto>.Success(ToTokenDto(issued));
    }

    public async Task<Result<IdentityTokenDto>> RefreshAsync(
        string refreshToken,
        CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(refreshToken))
            return InvalidRefreshToken();

        var tokenHash = _tokens.HashRefreshToken(refreshToken);
        var stored = await _database.RefreshTokens.SingleOrDefaultAsync(
            token => token.TokenHash == tokenHash, cancellationToken);
        if (stored is null)
            return InvalidRefreshToken();

        var now = UtcNow;
        if (stored.RevokedAt is not null)
        {
            await RevokeFamilyAsync(stored.FamilyId, now, cancellationToken);
            return InvalidRefreshToken();
        }

        if (stored.ExpiresAt <= now)
        {
            stored.RevokedAt = now;
            stored.ConcurrencyStamp = Guid.NewGuid();
            await _database.SaveChangesAsync(cancellationToken);
            return InvalidRefreshToken();
        }

        var (role, phone, active) = await GetTokenOwnerAsync(
            stored.UserType, stored.UserId, cancellationToken);
        if (!active || role is null || phone is null)
        {
            stored.RevokedAt = now;
            stored.ConcurrencyStamp = Guid.NewGuid();
            await _database.SaveChangesAsync(cancellationToken);
            return InvalidRefreshToken();
        }

        var issued = _tokens.Issue(stored.UserId, role, phone, stored.FamilyId);
        stored.RevokedAt = now;
        stored.ReplacedByTokenHash = issued.RefreshTokenHash;
        stored.ConcurrencyStamp = Guid.NewGuid();
        _database.RefreshTokens.Add(new RefreshToken
        {
            TokenHash = issued.RefreshTokenHash,
            UserId = stored.UserId,
            UserType = stored.UserType,
            FamilyId = stored.FamilyId,
            ExpiresAt = issued.RefreshTokenExpiresAt
        });

        try
        {
            await _database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            await RevokeFamilyAsync(stored.FamilyId, now, cancellationToken);
            return InvalidRefreshToken();
        }

        return Result<IdentityTokenDto>.Success(ToTokenDto(issued));
    }

    public async Task<Result> LogoutAsync(
        int userId,
        IdentityUserType userType,
        CancellationToken cancellationToken)
    {
        var now = UtcNow;
        var stamp = Guid.NewGuid();
        await _database.RefreshTokens
            .Where(token => token.UserId == userId &&
                            token.UserType == userType &&
                            token.RevokedAt == null)
            .ExecuteUpdateAsync(update => update
                .SetProperty(token => token.RevokedAt, now)
                .SetProperty(token => token.ConcurrencyStamp, stamp), cancellationToken);
        return Result.Success();
    }

    public async Task<Result> ForgotPasswordAsync(
        ForgotPasswordRequest request,
        CancellationToken cancellationToken)
    {
        var genericSuccess = Result.Success();
        if (!PhoneNumberNormalizer.TryNormalizeEgyptianMobile(request.Phone, out var phone))
            return genericSuccess;

        var customer = await _database.Customers.SingleOrDefaultAsync(
            item => item.Phone == phone && !item.IsGuest, cancellationToken);
        var admin = customer is null
            ? await _database.AdminUsers.SingleOrDefaultAsync(
                item => item.Phone == phone && item.IsActive, cancellationToken)
            : null;
        if (customer is null && admin is null)
            return genericSuccess;

        var (verification, code) = await CreateOtpAsync(
            phone, PasswordResetPurpose, cancellationToken);
        try
        {
            await _otpSender.SendAsync(phone, code, cancellationToken);
        }
        catch (Exception exception)
        {
            verification.IsUsed = true;
            await _database.SaveChangesAsync(cancellationToken);
            _logger.LogError(exception, "Password-reset OTP delivery failed.");
        }

        return genericSuccess;
    }

    public async Task<Result> ResetPasswordAsync(
        ResetPasswordRequest request,
        CancellationToken cancellationToken)
    {
        if (!PhoneNumberNormalizer.TryNormalizeEgyptianMobile(request.Phone, out var phone))
            return ValidationFailure("بيانات استعادة كلمة المرور غير صحيحة",
                "VALIDATION_ERROR: رقم الهاتف المصري غير صحيح");

        var verificationResult = await ConsumeOtpAsync(
            phone, PasswordResetPurpose, request.Code, cancellationToken);
        if (!verificationResult.IsSuccess)
            return verificationResult;

        var customer = await _database.Customers.SingleOrDefaultAsync(
            item => item.Phone == phone && !item.IsGuest, cancellationToken);
        if (customer is not null)
        {
            customer.PasswordHash = _passwords.Hash(request.NewPassword);
            await _database.SaveChangesAsync(cancellationToken);
            await RevokeUserTokensAsync(
                customer.Id, IdentityUserType.Customer, cancellationToken);
            return Result.Success();
        }

        var admin = await _database.AdminUsers.SingleOrDefaultAsync(
            item => item.Phone == phone && item.IsActive, cancellationToken);
        if (admin is null)
            return Result.Failure("NOT_FOUND", "الحساب غير موجود");

        admin.PasswordHash = _passwords.Hash(request.NewPassword);
        await _database.SaveChangesAsync(cancellationToken);
        await RevokeUserTokensAsync(
            admin.Id, IdentityUserType.AdminUser, cancellationToken);
        return Result.Success();
    }

    public async Task<Result<PagedResult<AddressDto>>> GetAddressesAsync(
        int customerId,
        PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var customer = await _database.Customers.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == customerId, cancellationToken);
        if (customer is null)
            return Result<PagedResult<AddressDto>>.Failure("NOT_FOUND", "الحساب غير موجود");
        if (customer.IsGuest)
            return Result<PagedResult<AddressDto>>.Failure("FORBIDDEN", "هذه الخدمة متاحة للحسابات المسجلة فقط");

        var addresses = _database.Addresses.AsNoTracking()
            .Where(address => address.CustomerId == customerId);
        var totalCount = await addresses.CountAsync(cancellationToken);
        var items = await addresses.OrderBy(address => address.Id)
            .Skip((pagination.Page - 1) * pagination.PageSize)
            .Take(pagination.PageSize)
            .Select(address => new AddressDto(
                address.Id, address.ZoneId, address.Details, address.Label, address.IsDefault))
            .ToListAsync(cancellationToken);

        return Result<PagedResult<AddressDto>>.Success(new PagedResult<AddressDto>
        {
            Items = items,
            Page = pagination.Page,
            PageSize = pagination.PageSize,
            TotalCount = totalCount
        });
    }

    public async Task<Result<AddressDto>> CreateAddressAsync(
        int customerId,
        CreateAddressRequest request,
        CancellationToken cancellationToken)
    {
        var customerResult = await GetRegisteredCustomerAsync(customerId, cancellationToken);
        if (!customerResult.IsSuccess)
            return Result<AddressDto>.Failure(
                customerResult.ErrorCode!, customerResult.ErrorMessage!);

        var zoneIsActive = await _database.Zones.AnyAsync(
            zone => zone.Id == request.ZoneId && zone.IsActive, cancellationToken);
        if (!zoneIsActive)
            return Result<AddressDto>.Failure(
                "VALIDATION_ERROR", "المنطقة غير متاحة",
                ["VALIDATION_ERROR: المنطقة غير موجودة أو غير نشطة"]);

        var count = await _database.Addresses.CountAsync(
            address => address.CustomerId == customerId, cancellationToken);
        if (count >= 5)
            return Result<AddressDto>.Failure(
                "ADDRESS_LIMIT_REACHED", "وصلت إلى الحد الأقصى للعناوين");

        if (request.IsDefault)
            await ClearDefaultAddressAsync(customerId, null, cancellationToken);

        var address = new Address
        {
            CustomerId = customerId,
            ZoneId = request.ZoneId,
            Details = request.Details.Trim(),
            Label = NormalizeOptional(request.Label),
            IsDefault = request.IsDefault
        };
        _database.Addresses.Add(address);
        await _database.SaveChangesAsync(cancellationToken);
        return Result<AddressDto>.Success(ToAddressDto(address));
    }

    public async Task<Result<AddressDto>> UpdateAddressAsync(
        int customerId,
        int addressId,
        UpdateAddressRequest request,
        CancellationToken cancellationToken)
    {
        var customerResult = await GetRegisteredCustomerAsync(customerId, cancellationToken);
        if (!customerResult.IsSuccess)
            return Result<AddressDto>.Failure(
                customerResult.ErrorCode!, customerResult.ErrorMessage!);

        var address = await _database.Addresses.SingleOrDefaultAsync(
            item => item.Id == addressId && item.CustomerId == customerId,
            cancellationToken);
        if (address is null)
            return Result<AddressDto>.Failure("NOT_FOUND", "العنوان غير موجود");

        var zoneIsActive = await _database.Zones.AnyAsync(
            zone => zone.Id == request.ZoneId && zone.IsActive, cancellationToken);
        if (!zoneIsActive)
            return Result<AddressDto>.Failure(
                "VALIDATION_ERROR", "المنطقة غير متاحة",
                ["VALIDATION_ERROR: المنطقة غير موجودة أو غير نشطة"]);

        if (request.IsDefault)
            await ClearDefaultAddressAsync(customerId, addressId, cancellationToken);

        address.ZoneId = request.ZoneId;
        address.Details = request.Details.Trim();
        address.Label = NormalizeOptional(request.Label);
        address.IsDefault = request.IsDefault;
        await _database.SaveChangesAsync(cancellationToken);
        return Result<AddressDto>.Success(ToAddressDto(address));
    }

    public async Task<Result> DeleteAddressAsync(
        int customerId,
        int addressId,
        CancellationToken cancellationToken)
    {
        var customerResult = await GetRegisteredCustomerAsync(customerId, cancellationToken);
        if (!customerResult.IsSuccess)
            return Result.Failure(customerResult.ErrorCode!, customerResult.ErrorMessage!);

        var address = await _database.Addresses.SingleOrDefaultAsync(
            item => item.Id == addressId && item.CustomerId == customerId,
            cancellationToken);
        if (address is null)
            return Result.Failure("NOT_FOUND", "العنوان غير موجود");

        var wasDefault = address.IsDefault;
        _database.Addresses.Remove(address);
        if (wasDefault)
        {
            var replacement = await _database.Addresses
                .Where(item => item.CustomerId == customerId && item.Id != addressId)
                .OrderBy(item => item.Id)
                .FirstOrDefaultAsync(cancellationToken);
            if (replacement is not null)
                replacement.IsDefault = true;
        }

        await _database.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }

    public async Task<Result<LinkedGuestOrdersDto>> LinkPastOrdersAsync(
        int customerId,
        CancellationToken cancellationToken)
    {
        var customer = await _database.Customers.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == customerId, cancellationToken);
        if (customer is null)
            return Result<LinkedGuestOrdersDto>.Failure("NOT_FOUND", "الحساب غير موجود");
        // No OTP, so a registered (non-guest) account may link its past guest
        // orders without a verification step.
        if (customer.IsGuest)
            return Result<LinkedGuestOrdersDto>.Failure(
                "FORBIDDEN", "هذه الخدمة متاحة للحسابات المسجلة فقط");

        var normalizedPhone = PhoneNumberNormalizer.TryNormalizeEgyptianMobile(
            customer.Phone, out var phone)
            ? phone
            : customer.Phone;
        var count = await _guestOrderLinker.LinkGuestOrdersAsync(
            customerId, normalizedPhone, cancellationToken);
        return Result<LinkedGuestOrdersDto>.Success(new LinkedGuestOrdersDto(count));
    }

    private async Task<(PhoneVerification Verification, string Code)> CreateOtpAsync(
        string phone,
        string purpose,
        CancellationToken cancellationToken)
    {
        var now = UtcNow;
        await _database.PhoneVerifications
            .Where(item => item.Phone == phone && item.Purpose == purpose && !item.IsUsed)
            .ExecuteUpdateAsync(update => update.SetProperty(item => item.IsUsed, true),
                cancellationToken);

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        var verification = new PhoneVerification
        {
            Phone = phone,
            CodeHash = _passwords.Hash(code),
            ExpiresAt = now.Add(OtpLifetime),
            Attempts = 0,
            IsUsed = false,
            Purpose = purpose
        };
        _database.PhoneVerifications.Add(verification);
        await _database.SaveChangesAsync(cancellationToken);
        return (verification, code);
    }

    private async Task<Result> ConsumeOtpAsync(
        string phone,
        string purpose,
        string code,
        CancellationToken cancellationToken)
    {
        var verification = await _database.PhoneVerifications
            .Where(item => item.Phone == phone && item.Purpose == purpose && !item.IsUsed)
            .OrderByDescending(item => item.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (verification is null)
            return Result.Failure("OTP_INVALID", "رمز التحقق غير صحيح");

        if (verification.Attempts >= OtpMaxAttempts)
        {
            verification.IsUsed = true;
            await _database.SaveChangesAsync(cancellationToken);
            return Result.Failure("OTP_INVALID", "رمز التحقق غير صحيح");
        }

        if (verification.ExpiresAt <= UtcNow)
        {
            verification.IsUsed = true;
            await _database.SaveChangesAsync(cancellationToken);
            return Result.Failure("OTP_EXPIRED", "انتهت صلاحية رمز التحقق");
        }

        if (!_passwords.Verify(verification.CodeHash, code))
        {
            verification.Attempts++;
            if (verification.Attempts >= OtpMaxAttempts)
                verification.IsUsed = true;

            await _database.SaveChangesAsync(cancellationToken);
            return Result.Failure("OTP_INVALID", "رمز التحقق غير صحيح");
        }

        verification.IsUsed = true;
        await _database.SaveChangesAsync(cancellationToken);
        return Result.Success();
    }

    private async Task RecordFailedLoginAsync(
        string loginKeyHash,
        LoginAttempt? attempt,
        DateTime now,
        CancellationToken cancellationToken)
    {
        if (attempt is null)
        {
            attempt = new LoginAttempt
            {
                LoginKeyHash = loginKeyHash,
                FailedAttempts = 1
            };
            _database.LoginAttempts.Add(attempt);
        }
        else
        {
            attempt.FailedAttempts++;
            attempt.ConcurrencyStamp = Guid.NewGuid();
        }

        if (attempt.FailedAttempts >= LoginFailureLimit)
            attempt.LockedUntil = now.Add(LoginLockoutDuration);

        try
        {
            await _database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException) when (_database.LoginAttempts.Entry(attempt).State == EntityState.Added)
        {
            _database.LoginAttempts.Entry(attempt).State = EntityState.Detached;
            var concurrentAttempt = await _database.LoginAttempts.SingleOrDefaultAsync(
                item => item.LoginKeyHash == loginKeyHash, cancellationToken);
            if (concurrentAttempt is null)
                throw;

            concurrentAttempt.FailedAttempts++;
            concurrentAttempt.ConcurrencyStamp = Guid.NewGuid();
            if (concurrentAttempt.FailedAttempts >= LoginFailureLimit)
                concurrentAttempt.LockedUntil = now.Add(LoginLockoutDuration);
            await _database.SaveChangesAsync(cancellationToken);
        }
    }

    private async Task<(string? Role, string? Phone, bool Active)> GetTokenOwnerAsync(
        IdentityUserType userType,
        int userId,
        CancellationToken cancellationToken)
    {
        if (userType == IdentityUserType.Customer)
        {
            var customer = await _database.Customers.AsNoTracking()
                .SingleOrDefaultAsync(item => item.Id == userId, cancellationToken);
            // Registered with a password — phone verification is no longer required.
            return customer is { IsGuest: false } &&
                   !string.IsNullOrEmpty(customer.PasswordHash)
                ? ("Customer", customer.Phone, true)
                : (null, null, false);
        }

        var admin = await _database.AdminUsers.AsNoTracking()
            .SingleOrDefaultAsync(item => item.Id == userId, cancellationToken);
        return admin is { IsActive: true } && admin.Role is "Admin" or "Staff"
            ? (admin.Role, admin.Phone, true)
            : (null, null, false);
    }

    private async Task<Result<Customer>> GetRegisteredCustomerAsync(
        int customerId,
        CancellationToken cancellationToken)
    {
        var customer = await _database.Customers.SingleOrDefaultAsync(
            item => item.Id == customerId, cancellationToken);
        if (customer is null)
            return Result<Customer>.Failure("NOT_FOUND", "الحساب غير موجود");
        if (customer.IsGuest)
            return Result<Customer>.Failure(
                "FORBIDDEN", "هذه الخدمة متاحة للحسابات المسجلة فقط");
        return Result<Customer>.Success(customer);
    }

    private async Task<bool> UsernameExistsAsync(
        string username,
        CancellationToken cancellationToken)
    {
        var normalized = username.ToLowerInvariant();
        return await _database.Customers.AnyAsync(
            customer => customer.Username != null &&
                        customer.Username.ToLower() == normalized,
            cancellationToken);
    }

    private async Task ClearDefaultAddressAsync(
        int customerId,
        int? exceptAddressId,
        CancellationToken cancellationToken)
    {
        var defaults = await _database.Addresses
            .Where(address => address.CustomerId == customerId &&
                              address.IsDefault &&
                              (exceptAddressId == null || address.Id != exceptAddressId))
            .ToListAsync(cancellationToken);
        foreach (var address in defaults)
            address.IsDefault = false;
    }

    private async Task RevokeFamilyAsync(
        Guid familyId,
        DateTime now,
        CancellationToken cancellationToken)
    {
        var stamp = Guid.NewGuid();
        await _database.RefreshTokens
            .Where(token => token.FamilyId == familyId && token.RevokedAt == null)
            .ExecuteUpdateAsync(update => update
                .SetProperty(token => token.RevokedAt, now)
                .SetProperty(token => token.ConcurrencyStamp, stamp), cancellationToken);
    }

    private async Task RevokeUserTokensAsync(
        int userId,
        IdentityUserType userType,
        CancellationToken cancellationToken)
    {
        var now = UtcNow;
        var stamp = Guid.NewGuid();
        await _database.RefreshTokens
            .Where(token => token.UserId == userId &&
                            token.UserType == userType &&
                            token.RevokedAt == null)
            .ExecuteUpdateAsync(update => update
                .SetProperty(token => token.RevokedAt, now)
                .SetProperty(token => token.ConcurrencyStamp, stamp), cancellationToken);
    }

    private static string HashLoginKey(string value) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private static string? NormalizeOptional(string? value) =>
        string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private static AddressDto ToAddressDto(Address address) =>
        new(address.Id, address.ZoneId, address.Details, address.Label, address.IsDefault);

    private static Result<T> NotFound<T>() =>
        Result<T>.Failure("NOT_FOUND", "الحساب غير موجود", ["NOT_FOUND"]);

    private static Result<T> Forbidden<T>() =>
        Result<T>.Failure(
            "FORBIDDEN", "هذه الخدمة متاحة للحسابات المسجلة فقط", ["FORBIDDEN"]);

    private static IdentityTokenDto ToTokenDto(IssuedTokenSet issued) =>
        new(issued.AccessToken, issued.RefreshToken, 3600);

    private static Result<IdentityTokenDto> InvalidCredentials() =>
        Result<IdentityTokenDto>.Failure("INVALID_CREDENTIALS", "بيانات الدخول غير صحيحة");

    private static Result<IdentityTokenDto> InvalidRefreshToken() =>
        Result<IdentityTokenDto>.Failure("UNAUTHORIZED", "رمز التجديد غير صالح");

    private static Result ValidationFailure(string message, string error) =>
        Result.Failure("VALIDATION_ERROR", message, [error]);

    private DateTime UtcNow => _timeProvider.GetUtcNow().UtcDateTime;

    public async Task<Result<CustomerProfileDto>> GetMyProfileAsync(
        int customerId,
        CancellationToken cancellationToken)
    {
        var customer = await _database.Customers.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == customerId, cancellationToken);
        if (customer is null)
            return NotFound<CustomerProfileDto>();
        if (customer.IsGuest)
            return Forbidden<CustomerProfileDto>();

        var defaultAddressId = await _database.Addresses.AsNoTracking()
            .Where(address => address.CustomerId == customerId && address.IsDefault)
            .Select(address => (int?)address.Id)
            .FirstOrDefaultAsync(cancellationToken);
        return Result<CustomerProfileDto>.Success(new CustomerProfileDto(
            customer.Id,
            customer.Name,
            customer.Phone,
            customer.Username,
            customer.IsPhoneVerified,
            defaultAddressId));
    }

    public async Task<Result<PagedResult<OrderListItemDto>>> GetMyOrdersAsync(
        int customerId,
        PaginationParams pagination,
        CancellationToken cancellationToken)
    {
        var customer = await _database.Customers.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == customerId, cancellationToken);
        if (customer is null)
            return NotFound<PagedResult<OrderListItemDto>>();
        if (customer.IsGuest)
            return Forbidden<PagedResult<OrderListItemDto>>();

        var query = _database.Orders.AsNoTracking()
            .Where(order => order.CustomerId == customerId);
        var totalCount = await query.CountAsync(cancellationToken);
        var items = await query
            .OrderByDescending(order => order.CreatedAt)
            .ThenByDescending(order => order.Id)
            .Skip((int)Math.Min((long)(pagination.Page - 1) * pagination.PageSize, int.MaxValue))
            .Take(pagination.PageSize)
            .Select(order => new OrderListItemDto(
                order.OrderNumber,
                order.CustomerNameSnapshot,
                order.CustomerPhoneSnapshot,
                order.Status,
                order.DeliveryType,
                order.Total,
                order.CreatedAt,
                order.ScheduledFor))
            .ToListAsync(cancellationToken);
        return Result<PagedResult<OrderListItemDto>>.Success(new PagedResult<OrderListItemDto>
        {
            Items = items,
            Page = pagination.Page,
            PageSize = pagination.PageSize,
            TotalCount = totalCount
        });
    }
}
