using System.Net.Http.Headers;
using MarketPlatform.Application.Uploads;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace MarketPlatform.Infrastructure.Storage;

/// <summary>
/// Stores uploaded images in a Supabase Storage bucket through its REST API
/// (<c>POST /storage/v1/object/{bucket}/{path}</c>), authenticated with the
/// service-role key. Everything here is server-side only: the key is never
/// written to logs, responses or the client bundle.
///
/// When any of the three settings is missing the instance reports
/// <see cref="IsConfigured"/> = <c>false</c>; the upload service then answers
/// with a clear Arabic "not enabled" message instead of attempting a call.
/// </summary>
public sealed class SupabaseImageStorage : IImageStorage
{
    // A shared client is fine here: it is one long-lived, low-volume uploader.
    // PooledConnectionLifetime keeps DNS changes picked up without a factory.
    private static readonly HttpClient Http = new(new SocketsHttpHandler
    {
        PooledConnectionLifetime = TimeSpan.FromMinutes(2)
    });

    private readonly StorageOptions _options;
    private readonly ILogger<SupabaseImageStorage> _logger;

    public SupabaseImageStorage(
        IOptions<StorageOptions> options,
        ILogger<SupabaseImageStorage> logger)
    {
        _options = options.Value;
        _logger = logger;
    }

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(_options.SupabaseUrl) &&
        !string.IsNullOrWhiteSpace(_options.SupabaseServiceKey) &&
        !string.IsNullOrWhiteSpace(_options.Bucket);

    public async Task<string> UploadAsync(
        string objectName,
        byte[] content,
        string contentType,
        CancellationToken cancellationToken = default)
    {
        var baseUrl = _options.SupabaseUrl!.TrimEnd('/');
        var bucket = _options.Bucket!;

        using var request = new HttpRequestMessage(
            HttpMethod.Post,
            $"{baseUrl}/storage/v1/object/{bucket}/{objectName}");
        request.Headers.TryAddWithoutValidation("Authorization", $"Bearer {_options.SupabaseServiceKey}");
        request.Headers.TryAddWithoutValidation("apikey", _options.SupabaseServiceKey);
        request.Content = new ByteArrayContent(content);
        request.Content.Headers.ContentType = new MediaTypeHeaderValue(contentType);

        using var response = await Http.SendAsync(
            request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);

        if (!response.IsSuccessStatusCode)
        {
            // Status only — never the request headers, which carry the key.
            _logger.LogError(
                "Supabase Storage upload rejected with status {StatusCode}", (int)response.StatusCode);
            throw new InvalidOperationException(
                $"Supabase Storage upload failed with status {(int)response.StatusCode}.");
        }

        return $"{baseUrl}/storage/v1/object/public/{bucket}/{objectName}";
    }
}
