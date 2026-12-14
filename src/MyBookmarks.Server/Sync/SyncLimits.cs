namespace MyBookmarks.Server.Sync;

/// <summary>Size limits that keep one account from filling the server.</summary>
public sealed class SyncLimits
{
    public const string SectionName = "Sync";

    /// <summary>Largest single encrypted record. Thumbnails are the biggest records.</summary>
    public int MaxRecordBytes { get; set; } = 512 * 1024;

    public int MaxRecordsPerPush { get; set; } = 500;

    public int MaxRecordsPerPull { get; set; } = 1000;

    public int MaxKeyBundleBytes { get; set; } = 64 * 1024;

    public int MaxWrappedKeyBytes { get; set; } = 4 * 1024;

    public int MaxCollectionsPerUser { get; set; } = 1000;
}
