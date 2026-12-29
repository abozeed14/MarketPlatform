using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using ImageMagick;
using MarketPlatform.Application.Identity;
using MarketPlatform.Application.Uploads;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Xunit;

namespace MarketPlatform.Api.Tests;

/// <summary>
/// Covers <c>POST /api/v1/admin/uploads/image</c> end to end through the HTTP
/// pipeline. No test touches Supabase: the "happy path" swaps in an in-memory
/// storage double, and the "unconfigured" case uses the real implementation
/// with empty settings, which must answer with a clear Arabic error.
/// </summary>
public sealed class ImageUploadTests
{
    private const string ImageEndpoint = "/api/v1/admin/uploads/image";

    [Fact]
    public async Task AnonymousUploadReturnsUnauthorized()
    {
        using var factory = new UploadApiFactory();
        using var client = factory.CreateClient();

        using var response = await client.PostAsync(
            ImageEndpoint, Multipart(ValidJpeg(160, 90), "photo.jpg", "image/jpeg"));

        await AssertFailureAsync(response, HttpStatusCode.Unauthorized, "UNAUTHORIZED");
    }

    [Fact]
    public async Task CustomerTokenReturnsForbidden()
    {
        using var factory = new UploadApiFactory();
        using var client = factory.CreateClient();
        Authorize(client, factory, "Customer");

        using var response = await client.PostAsync(
            ImageEndpoint, Multipart(ValidJpeg(160, 90), "photo.jpg", "image/jpeg"));

        await AssertFailureAsync(response, HttpStatusCode.Forbidden, "FORBIDDEN");
    }

    [Fact]
    public async Task OversizeFileReturnsValidationError()
    {
        using var factory = new UploadApiFactory();
        using var client = factory.CreateClient();
        Authorize(client, factory, "Admin");

        // 6 MB of zeros — above the 5 MB limit. The size guard fires first, so
        // the bytes do not need to be a real image.
        var oversize = new byte[6 * 1024 * 1024];
        using var response = await client.PostAsync(
            ImageEndpoint, Multipart(oversize, "big.jpg", "image/jpeg"));

        var body = await AssertFailureAsync(response, HttpStatusCode.BadRequest, "VALIDATION_ERROR");
        Assert.Contains("أكبر من", body.Message);
        Assert.Equal(0, factory.Storage.UploadCount);
    }

    [Fact]
    public async Task NonImageFileReturnsValidationError()
    {
        using var factory = new UploadApiFactory();
        using var client = factory.CreateClient();
        Authorize(client, factory, "Admin");

        // A text file disguised with an image name and image content type — the
        // sniffer must reject it, and nothing may reach storage.
        var notAnImage = System.Text.Encoding.UTF8.GetBytes("this is definitely not an image");
        using var response = await client.PostAsync(
            ImageEndpoint, Multipart(notAnImage, "fake.png", "image/png"));

        var body = await AssertFailureAsync(response, HttpStatusCode.BadRequest, "VALIDATION_ERROR");
        Assert.Contains("مش صورة صالحة", body.Message);
        Assert.Equal(0, factory.Storage.UploadCount);
    }

    [Fact]
    public async Task UnconfiguredStorageReturnsClearArabicErrorWithoutCrashing()
    {
        // The real SupabaseImageStorage with empty settings: no fake, no config.
        using var factory = new AuthorizationApiFactory();
        using var client = factory.CreateClient();
        Authorize(client, factory, "Admin");

        using var response = await client.PostAsync(
            ImageEndpoint, Multipart(ValidJpeg(160, 90), "photo.jpg", "image/jpeg"));

        var body = await AssertFailureAsync(
            response, HttpStatusCode.ServiceUnavailable, "UPLOAD_NOT_CONFIGURED");
        Assert.Equal("رفع الصور غير مفعّل حاليًا", body.Message);
    }

    [Fact]
    public async Task SuccessfulUploadReturnsUrlAndStoresWebpWithinBounds()
    {
        using var factory = new UploadApiFactory();
        using var client = factory.CreateClient();
        Authorize(client, factory, "Admin");

        // 1600x900 landscape JPEG: must be downscaled to fit 800x800 → 800x450.
        using var response = await client.PostAsync(
            ImageEndpoint, Multipart(ValidJpeg(1600, 900), "photo.jpg", "image/jpeg"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = json.RootElement;
        Assert.True(root.GetProperty("success").GetBoolean());
        var url = root.GetProperty("data").GetProperty("url").GetString();
        Assert.False(string.IsNullOrWhiteSpace(url));
        Assert.Contains("products/", url);

        Assert.Equal(1, factory.Storage.UploadCount);
        Assert.Equal("image/webp", factory.Storage.LastContentType);
        Assert.StartsWith("products/", factory.Storage.LastObjectName);
        Assert.EndsWith(".webp", factory.Storage.LastObjectName);

        using var stored = new MagickImage(factory.Storage.LastContent!);
        Assert.Equal(MagickFormat.WebP, stored.Format);
        Assert.True(stored.Width <= 800, $"width {stored.Width}");
        Assert.True(stored.Height <= 800, $"height {stored.Height}");
        Assert.Equal(800u, stored.Width);
        Assert.Equal(450u, stored.Height);
    }

    [Fact]
    public void ProcessorNeverUpscalesSmallImages()
    {
        var processor = new MarketPlatform.Infrastructure.Storage.MagickImageProcessor();

        var result = processor.Process(ValidJpeg(100, 50));

        Assert.True(result.IsSuccess);
        Assert.Equal(100, result.Value!.Width);
        Assert.Equal(50, result.Value.Height);
        Assert.Equal("image/webp", result.Value.ContentType);
    }

    [Fact]
    public void ProcessorRejectsNonImageBytes()
    {
        var processor = new MarketPlatform.Infrastructure.Storage.MagickImageProcessor();

        var result = processor.Process(System.Text.Encoding.UTF8.GetBytes("nope"));

        Assert.False(result.IsSuccess);
        Assert.Equal("VALIDATION_ERROR", result.ErrorCode);
    }

    // --- helpers ------------------------------------------------------------

    private static void Authorize(HttpClient client, WebApplicationFactory<Program> factory, string role)
    {
        var tokenService = factory.Services.GetRequiredService<ITokenService>();
        var tokens = tokenService.Issue(123, role, "+201012345678");
        client.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", tokens.AccessToken);
    }

    private static MultipartFormDataContent Multipart(byte[] bytes, string fileName, string contentType)
    {
        var fileContent = new ByteArrayContent(bytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue(contentType);
        return new MultipartFormDataContent { { fileContent, "file", fileName } };
    }

    private static byte[] ValidJpeg(uint width, uint height)
    {
        using var image = new MagickImage(MagickColors.SkyBlue, width, height);
        return image.ToByteArray(MagickFormat.Jpeg);
    }

    private static async Task<Envelope> AssertFailureAsync(
        HttpResponseMessage response,
        HttpStatusCode expectedStatus,
        string expectedCode)
    {
        Assert.Equal(expectedStatus, response.StatusCode);
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        var root = json.RootElement;
        Assert.False(root.GetProperty("success").GetBoolean());
        var message = root.GetProperty("message").GetString() ?? string.Empty;
        Assert.False(string.IsNullOrWhiteSpace(message));
        Assert.Contains(
            root.GetProperty("errors").EnumerateArray().Select(error => error.GetString()),
            error => error is not null && error.Contains(expectedCode, StringComparison.Ordinal));
        Assert.False(string.IsNullOrWhiteSpace(root.GetProperty("traceId").GetString()));
        return new Envelope(message);
    }

    private sealed record Envelope(string Message);
}

/// <summary>
/// Test host with the real upload pipeline but an in-memory storage double, so
/// no test ever reaches Supabase.
/// </summary>
internal sealed class UploadApiFactory : WebApplicationFactory<Program>
{
    public FakeImageStorage Storage { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] =
                    "Host=localhost;Port=5432;Database=market_platform_test;Username=test;Password=test",
                ["Jwt:SigningKey"] = "catalog-auth-tests-signing-key-32-bytes-minimum",
                ["Jwt:Issuer"] = "MarketPlatform.Tests",
                ["Jwt:Audience"] = "MarketPlatform.Tests"
            });
        });
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IImageStorage>();
            services.AddSingleton<IImageStorage>(Storage);
        });
    }
}

internal sealed class FakeImageStorage : IImageStorage
{
    public bool IsConfigured => true;
    public int UploadCount { get; private set; }
    public string? LastObjectName { get; private set; }
    public byte[]? LastContent { get; private set; }
    public string? LastContentType { get; private set; }

    public Task<string> UploadAsync(
        string objectName,
        byte[] content,
        string contentType,
        CancellationToken cancellationToken = default)
    {
        UploadCount++;
        LastObjectName = objectName;
        LastContent = content;
        LastContentType = contentType;
        return Task.FromResult($"https://example.test/storage/v1/object/public/product-images/{objectName}");
    }
}
