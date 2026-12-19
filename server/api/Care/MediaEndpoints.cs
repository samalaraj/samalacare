using Dapper;
using Microsoft.AspNetCore.Mvc;
using SamalaCare.Api.Auth;

namespace SamalaCare.Api.Care;

/// <summary>
/// "My space": photos, videos, music and documents the family adds for Ram. Files are kept on the server
/// (in the same /data disk as the signing key) and each phone downloads its own copy for offline use.
/// </summary>
public static class MediaEndpoints
{
    public const long MaxBytes = 200L * 1024 * 1024;

    private static string Root(IConfiguration config) => config["App:MediaPath"] ?? "/data/media";

    // Programs and scripts are never stored: they could harm a phone or the site.
    private static readonly string[] Blocked = { ".apk", ".exe", ".msi", ".bat", ".cmd", ".com", ".scr", ".sh", ".ps1", ".js", ".jar", ".vbs", ".html", ".htm", ".svg", ".xhtml", ".dll", ".so", ".dmg", ".app" };

    /// <summary>photo | video | audio, or file for any other document (PDF, Word, Excel, text, ...). Null if blocked.</summary>
    public static string? KindOf(string contentType, string? fileName)
    {
        var ext = Path.GetExtension(fileName ?? "").ToLowerInvariant();
        if (Blocked.Contains(ext) || contentType.Contains("html") || contentType.Contains("javascript") || contentType.Contains("android.package") || contentType.Contains("msdownload") || contentType.Contains("x-sh") || contentType.Contains("executable")) return null;
        if (contentType == "image/svg+xml") return null;
        return contentType.StartsWith("image/") ? "photo" : contentType.StartsWith("video/") ? "video" : contentType.StartsWith("audio/") ? "audio" : "file";
    }

    /// <summary>Documents keep a known type (so the phone can pick an app to open it), never one a browser would run.</summary>
    private static string SafeDocType(string t) =>
        t.StartsWith("text/") && t != "text/plain" && t != "text/csv" ? "text/plain"
        : t.Contains("html") || t.Contains("javascript") || t.Contains("xml") && !t.Contains("officedocument") ? "application/octet-stream" : t;

    public static void Map(WebApplication app)
    {
        app.MapPost("/api/circles/{circleId}/media", async (string circleId, HttpRequest request, HttpContext ctx, SessionService sessions, Db db, IConfiguration config) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var role = await c.ExecuteScalarAsync<string?>(
                "SELECT role FROM membership WHERE circle_id=@circleId AND person_id=@personId AND status='active'", new { circleId, personId });
            if (role is not ("owner" or "family")) return Http.Denied();
            if (!request.HasFormContentType) return Results.BadRequest(new { error = "Please choose a file." });
            var form = await request.ReadFormAsync();
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0) return Results.BadRequest(new { error = "Please choose a file." });
            if (file.Length > MaxBytes) return Results.BadRequest(new { error = "That file is too big. Please choose one under 200 MB." });
            var type = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType;
            var kind = KindOf(type, file.FileName);
            if (kind is null) return Results.BadRequest(new { error = "Programs and web pages can't be added. Photos, videos, music and documents are fine." });
            // A document is always sent back as a download with a plain type, so it can never run in the browser.
            if (kind == "file") type = SafeDocType(type);

            var id = form["id"].FirstOrDefault() is { Length: >= 8 and <= 64 } given && given.All(ch => char.IsLetterOrDigit(ch) || ch == '-') ? given : Ids.New();
            var dir = Path.Combine(Root(config), circleId);
            Directory.CreateDirectory(dir);
            await using (var fs = File.Create(Path.Combine(dir, id)))
                await file.CopyToAsync(fs);
            var title = (form["title"].FirstOrDefault() ?? (kind == "file" ? Path.GetFileName(file.FileName) : Path.GetFileNameWithoutExtension(file.FileName)) ?? "").Trim();
            var forRam = form["for_ram"].FirstOrDefault() == "0" ? 0 : 1;
            await c.ExecuteAsync(@"INSERT INTO media(id, circle_id, kind, title, content_type, bytes, for_ram, created_by)
                VALUES (@id, @circleId, @kind, @title, @type, @bytes, @forRam, @personId) ON CONFLICT (id) DO NOTHING",
                new { id, circleId, kind, title = title.Length > 80 ? title[..80] : title, type, bytes = file.Length, forRam, personId });
            return Results.Ok(new { id, kind });
        }).WithMetadata(new RequestSizeLimitAttribute(MaxBytes + 1_000_000))
          .WithMetadata(new RequestFormLimitsAttribute { MultipartBodyLengthLimit = MaxBytes + 1_000_000 });

        // Download a file. Ram's phone and caregivers only get files meant for Ram (caregivers only around their shift).
        app.MapGet("/api/media/{id}/file", async (string id, HttpContext ctx, SessionService sessions, Db db, IConfiguration config) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var m = await c.QueryFirstOrDefaultAsync<(string CircleId, string ContentType, int ForRam, int Removed, string Kind, string? Title)?>(
                "SELECT circle_id, content_type, for_ram, removed, kind, title FROM media WHERE id=@id", new { id });
            if (m is null || m.Value.Removed == 1) return Results.NotFound();
            var member = await c.QueryFirstOrDefaultAsync<(string Role, int OnShift)?>(
                "SELECT role, on_shift FROM membership WHERE circle_id=@CircleId AND person_id=@personId AND status='active'", new { m.Value.CircleId, personId });
            if (member is null) return Http.Denied();
            var (role, onShift) = member.Value;
            var allowed = role is "owner" or "family" || (m.Value.ForRam == 1 && (role == "ram" || (role == "caregiver" && onShift == 1)));
            if (!allowed) return Http.Denied();
            var path = Path.Combine(Root(config), m.Value.CircleId, id);
            if (!File.Exists(path)) return Results.NotFound();
            ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
            if (m.Value.Kind == "file")
                return Results.File(path, SafeDocType(m.Value.ContentType), fileDownloadName: string.IsNullOrWhiteSpace(m.Value.Title) ? "document" : m.Value.Title, enableRangeProcessing: true);
            return Results.File(path, m.Value.ContentType, enableRangeProcessing: true);
        });
    }
}
