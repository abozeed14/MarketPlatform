namespace MarketPlatform.Application.Common.Models;

public sealed class PaginationParams
{
    public const int DefaultPage = 1;
    public const int DefaultPageSize = 30;
    public const int MaxPageSize = 100;

    private int _page = DefaultPage;
    private int _pageSize = DefaultPageSize;

    public int Page
    {
        get => _page;
        set => _page = Math.Max(DefaultPage, value);
    }

    public int PageSize
    {
        get => _pageSize;
        set => _pageSize = Math.Clamp(value, 1, MaxPageSize);
    }
}
