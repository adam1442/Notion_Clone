using System.IO.Compression;

namespace PaintApp.Core.Documents;

/// <summary>
/// The contract of the <c>.paintdoc</c> file (our design, version 1). The file is a ZIP archive:
/// <code>
/// mimetype            "application/vnd.paintapp.document"   (first entry, stored, like OpenRaster)
/// manifest.json       format, version, canvas, node tree, hashes
/// layers/0001.rgba    premultiplied RGBA8, row 0 = TOP, width*height*4 bytes (numbers follow the tree order, NOT the Guid)
/// masks/0001.rgba     same layout, one per mask
/// </code>
/// Every limit below exists because a file is INPUT FROM OUTSIDE: it may be damaged, from a newer version, or hostile.
/// </summary>
public static class DocumentFormat
{
    public const string FormatName = "paintapp.document";
    /// <summary>
    /// 3 since lesson 36c: a pixel reference has an "encoding" ("raw" = one whole-surface entry, "tiles" = only the non-empty 256-px tiles).
    /// 2 since lesson 22 (adds the optional "artboards" array). Version 1 is upgraded by <c>AddArtboardsMigration</c>, version 2 by <see cref="TilesMigration"/>;
    /// an old app refuses a newer file instead of reading "tiles" entries as if they were whole images.
    /// </summary>
    public const int Version = 3;
    public const string Extension = ".paintdoc";
    public const string MimeType = "application/vnd.paintapp.document";
    public const string MimeEntry = "mimetype";
    public const string ManifestEntry = "manifest.json";
    public const string PixelFormat = "rgba8-premultiplied";
    public const string RowOrder = "top-first";

    public const int MaxSide = 16384;
    public const int MaxNodes = 2000;
    public const int MaxDepth = 24;   // JSON allows 64 levels; a group costs two (object + array), so 24 levels stay well inside it
    public const int MaxManifestBytes = 8 * 1024 * 1024;

    /// <summary>Fixed time stamp for every entry, so saving the same document twice gives the same bytes (ZIP's earliest legal date).</summary>
    public static readonly DateTimeOffset FixedTime = new(1980, 1, 1, 0, 0, 0, TimeSpan.Zero);
}

/// <summary>The file is not a readable document. The message is meant for the user; the app shows it and keeps what is open.</summary>
public class DocumentFormatException(string message) : Exception(message);

/// <summary>One pixel entry failed its size or hash check. With <see cref="LoadOptions.RecoverCorrupt"/> the reader replaces that surface and goes on.</summary>
public sealed class CorruptEntryException(string message) : DocumentFormatException(message);

public sealed record SaveOptions(
    CompressionLevel Compression = CompressionLevel.Fastest,
    bool Verify = true,
    bool KeepBackup = true);

public sealed record LoadOptions(
    bool RecoverCorrupt = false,
    long MaxTotalPixelBytes = 2L * 1024 * 1024 * 1024,
    SurfaceRowOrder RowOrder = SurfaceRowOrder.TopFirst,
    IReadOnlyList<IDocumentMigration>? Migrations = null);

/// <summary>Upgrades a manifest one version up (<see cref="FromVersion"/> → <c>FromVersion + 1</c>); the reader sets the new version number itself.</summary>
public interface IDocumentMigration
{
    int FromVersion { get; }

    void Apply(System.Text.Json.Nodes.JsonObject manifest);
}
