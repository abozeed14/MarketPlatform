using MarketPlatform.Application.Identity;
using MarketPlatform.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace MarketPlatform.Infrastructure.Identity;

public sealed class GuestOrderLinker : IGuestOrderLinker
{
    private readonly MarketDbContext _database;

    public GuestOrderLinker(MarketDbContext database) => _database = database;

    public async Task<int> LinkGuestOrdersAsync(
        int registeredCustomerId,
        string normalizedPhone,
        CancellationToken cancellationToken)
    {
        var guestCustomerIds = await _database.Customers
            .Where(customer => customer.IsGuest && customer.Phone == normalizedPhone)
            .Select(customer => customer.Id)
            .ToListAsync(cancellationToken);
        return await _database.Orders
            .Where(order =>
                order.CustomerId.HasValue && guestCustomerIds.Contains(order.CustomerId.Value) ||
                !order.CustomerId.HasValue &&
                order.CustomerPhoneSnapshot == normalizedPhone)
            .ExecuteUpdateAsync(
                update => update.SetProperty(
                    order => order.CustomerId, (int?)registeredCustomerId),
                cancellationToken);
    }
}
