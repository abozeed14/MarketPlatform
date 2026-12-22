namespace MarketPlatform.Infrastructure.Storage;

/// <summary>
/// Supabase Storage settings for the admin image-upload endpoint. The values
/// are supplied at runtime only — user-secrets locally and environment
/// variables on the host (<c>Storage__SupabaseUrl</c> etc.). The repo ships
/// empty placeholders. <see cref="SupabaseServiceKey"/> is the service-role
/// key and must stay server-side; it is never logged or returned to clients.
/// </summary>
public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    /// <summary>Project base URL, e.g. <c>https://xxxxxxxx.supabase.co</c>.</summary>
    public string? SupabaseUrl { get; set; }

    /// <summary>Service-role key. Secret: server-side only.</summary>
    public string? SupabaseServiceKey { get; set; }

    /// <summary>Public bucket that holds the uploaded images, e.g. <c>product-images</c>.</summary>
    public string? Bucket { get; set; }
}
