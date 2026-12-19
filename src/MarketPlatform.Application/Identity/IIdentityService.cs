using MarketPlatform.Application.Common;
using MarketPlatform.Application.Common.Models;
using MarketPlatform.Application.Ordering;
using MarketPlatform.Domain.Identity;

namespace MarketPlatform.Application.Identity;

public interface IIdentityService
{
    Task<Result<CustomerProfileDto>> GetMyProfileAsync(
        int customerId,
        CancellationToken cancellationToken);

    Task<Result<PagedResult<OrderListItemDto>>> GetMyOrdersAsync(
        int customerId,
        PaginationParams pagination,
        CancellationToken cancellationToken);

    Task<Result<CheckPhoneResponse>> CheckPhoneAsync(
        CheckPhoneRequest request,
        CancellationToken cancellationToken);

    Task<Result<IdentityTokenDto>> RegisterAsync(
        RegisterRequest request,
        CancellationToken cancellationToken);

    Task<Result> VerifyPhoneAsync(
        VerifyPhoneRequest request,
        CancellationToken cancellationToken);

    Task<Result<IdentityTokenDto>> LoginAsync(
        LoginRequest request,
        CancellationToken cancellationToken);

    Task<Result<IdentityTokenDto>> RefreshAsync(
        string refreshToken,
        CancellationToken cancellationToken);

    Task<Result> LogoutAsync(
        int userId,
        IdentityUserType userType,
        CancellationToken cancellationToken);

    Task<Result> ForgotPasswordAsync(
        ForgotPasswordRequest request,
        CancellationToken cancellationToken);

    Task<Result> ResetPasswordAsync(
        ResetPasswordRequest request,
        CancellationToken cancellationToken);

    Task<Result<PagedResult<AddressDto>>> GetAddressesAsync(
        int customerId,
        PaginationParams pagination,
        CancellationToken cancellationToken);

    Task<Result<AddressDto>> CreateAddressAsync(
        int customerId,
        CreateAddressRequest request,
        CancellationToken cancellationToken);

    Task<Result<AddressDto>> UpdateAddressAsync(
        int customerId,
        int addressId,
        UpdateAddressRequest request,
        CancellationToken cancellationToken);

    Task<Result> DeleteAddressAsync(
        int customerId,
        int addressId,
        CancellationToken cancellationToken);

    Task<Result<LinkedGuestOrdersDto>> LinkPastOrdersAsync(
        int customerId,
        CancellationToken cancellationToken);
}
