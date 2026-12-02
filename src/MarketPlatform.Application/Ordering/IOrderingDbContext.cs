using MarketPlatform.Application.Common.Interfaces;

namespace MarketPlatform.Application.Ordering;

public interface IOrderingDbContext : IApplicationDbContext
{
    Task<IOrderingTransaction> BeginOrderingTransactionAsync(
        CancellationToken cancellationToken = default);

    Task LockSlotTemplateAsync(int templateId, CancellationToken cancellationToken = default);

    Task<int> NextOrderNumberAsync(int year, CancellationToken cancellationToken = default);
}

public interface IOrderingTransaction : IAsyncDisposable
{
    Task CommitAsync(CancellationToken cancellationToken = default);
    Task RollbackAsync(CancellationToken cancellationToken = default);
}
