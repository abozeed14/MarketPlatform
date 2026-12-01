using MarketPlatform.Application.Common.Models;
using Xunit;

namespace MarketPlatform.Application.Tests;

public class PaginationParamsTests
{
    [Fact]
    public void DefaultsToFirstPageAndThirtyItems()
    {
        var pagination = new PaginationParams();

        Assert.Equal(1, pagination.Page);
        Assert.Equal(30, pagination.PageSize);
    }

    [Fact]
    public void ClampsPageAndPageSizeToSupportedRange()
    {
        var pagination = new PaginationParams
        {
            Page = 0,
            PageSize = 500
        };

        Assert.Equal(1, pagination.Page);
        Assert.Equal(100, pagination.PageSize);
    }
}
