using Dapper;
using Microsoft.AspNetCore.Mvc;
using SamalaCare.Api.Auth;

namespace SamalaCare.Api.Care;

/// <summary>
/// "My space": photos, videos and music the family adds for Ram. Files are kept on the server
/// (in the same /data disk as the signing key) and each phone downloads its own copy for offline use.
/// </summary>
public static class MediaEndpoints
{
    public const long MaxBytes = 200L * 1024 * 1024;

    private static string Root(IConfiguration config) => config["App:MediaPath"] ?? "/data/media";

    private static string? KindOf(string contentType) =>
        contentType.StartsWith("image/") ? "photo" : contentType.StartsWith("video/") ? "video" : contentType.StartsWith("audio/") ? "audio" : null;

    public static void Map(WebApplication app)
    {
        app.MapPost("/api/circles/{circleId}/media", async (string circleId, HttpRequest request, HttpContext ctx, SessionService sessions, Db db, IConfiguration config) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var role = await c.ExecuteScalarAsync<string?>(
                "SELECT role FROM membership WHERE circle_id=@circleId AND person_id=@personId AND status='active'", new { circleId, personId });
            if (role is not ("owner" or "family")) return Results.Forbid();
            if (!request.HasFormContentType) return Results.BadRequest(new { error = "Please choose a photo, video or music file." });
            var form = await request.ReadFormAsync();
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0) return Results.BadRequest(new { error = "Please choose a photo, video or music file." });
            if (file.Length > MaxBytes) return Results.BadRequest(new { error = "That file is too big. Please choose one under 200 MB." });
            var type = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType;
            var kind = KindOf(type);
            if (kind is null) return Results.BadRequest(new { error = "Only photos, videos and music can be added." });

            var id = form["id"].FirstOrDefault() is { Length: >= 8 and <= 64 } given && given.All(ch => char.IsLetterOrDigit(ch) || ch == '-') ? given : Ids.New();
            var dir = Path.Combine(Root(config), circleId);
            Directory.CreateDirectory(dir);
            await using (var fs = File.Create(Path.Combine(dir, id)))
                await file.CopyToAsync(fs);
            var title = (form["title"].FirstOrDefault() ?? Path.GetFileNameWithoutExtension(file.FileName) ?? "").Trim();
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
            var m = await c.QueryFirstOrDefaultAsync<(string CircleId, string ContentType, int ForRam, int Removed)?>(
                "SELECT circle_id, content_type, for_ram, removed FROM media WHERE id=@id", new { id });
            if (m is null || m.Value.Removed == 1) return Results.NotFound();
            var member = await c.QueryFirstOrDefaultAsync<(string Role, int OnShift)?>(
                "SELECT role, on_shift FROM membership WHERE circle_id=@CircleId AND person_id=@personId AND status='active'", new { m.Value.CircleId, personId });
            if (member is null) return Results.Forbid();
            var (role, onShift) = member.Value;
            var allowed = role is "owner" or "family" || (m.Value.ForRam == 1 && (role == "ram" || (role == "caregiver" && onShift == 1)));
            if (!allowed) return Results.Forbid();
            var path = Path.Combine(Root(config), m.Value.CircleId, id);
            if (!File.Exists(path)) return Results.NotFound();
            return Results.File(path, m.Value.ContentType, enableRangeProcessing: true);
        });
    }
}
