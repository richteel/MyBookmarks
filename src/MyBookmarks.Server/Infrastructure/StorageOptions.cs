namespace MyBookmarks.Server;

/// <summary>Where the server keeps its files: the SQLite database and the cookie-signing keys.</summary>
public sealed class StorageOptions
{
    public const string SectionName = "Storage";

    /// <summary>A folder that survives restarts. In Kubernetes, the mounted volume.</summary>
    public string DataDirectory { get; set; } = "appdata";

    public string DatabasePath => Path.Combine(DataDirectory, "mybookmarks.db");

    public string KeysDirectory => Path.Combine(DataDirectory, "keys");
}
