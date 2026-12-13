using Dapper;
using SamalaCare.Api.Auth;

namespace SamalaCare.Api.Care;

public record DeskAction(string? Note);

/// <summary>
/// The support desk: one list of alerts from every family (Ram left a safe place, SOS, "I need help"),
/// with Ram's name, who to call, and where his phone was last seen. Only the people listed in
/// DESK_USERS can open it.
/// </summary>
public static class DeskEndpoints
{
    private static async Task<string?> DeskPersonAsync(HttpContext ctx, SessionService sessions, Db db, IConfiguration config)
    {
        var personId = await sessions.PersonAsync(ctx);
        if (personId is null) return null;
        var allowed = (config["App:DeskUsers"] ?? "").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(v => v.Contains('@') ? OtpService.NormaliseEmail(v) : OtpService.NormaliseMobile(v)).Where(v => v is not null).ToHashSet();
        if (allowed.Count == 0) return null;
        await using var c = await db.OpenAsync();
        var mine = await c.QueryAsync<string>("SELECT value FROM sign_in_method WHERE person_id=@personId AND removed_at IS NULL", new { personId });
        return mine.Any(allowed.Contains) ? personId : null;
    }

    public static void Map(WebApplication app)
    {
        app.MapGet("/api/desk/me", async (HttpContext ctx, SessionService sessions, Db db, IConfiguration config) =>
            await DeskPersonAsync(ctx, sessions, db, config) is null ? Results.Json(new { error = "This account is not on the support desk list." }, statusCode: 403) : Results.Ok(new { ok = true }));

        app.MapGet("/api/desk/alerts", async (HttpContext ctx, SessionService sessions, Db db, IConfiguration config) =>
        {
            if (await DeskPersonAsync(ctx, sessions, db, config) is null) return Results.Json(new { error = "Not allowed" }, statusCode: 403);
            await using var c = await db.OpenAsync();
            var rows = await c.QueryAsync(@"
                SELECT a.id, a.circle_id, a.kind, a.text, a.lat, a.lng, a.status, a.note, a.created_at, a.seen_at, a.closed_at,
                       (SELECT display_name FROM person WHERE id=a.seen_by) AS seen_by_name,
                       r.name AS ram_name,
                       l.lat AS last_lat, l.lng AS last_lng, l.at AS last_at, l.place_name AS last_place
                FROM desk_alert a
                LEFT JOIN ram_profile r ON r.circle_id=a.circle_id
                LEFT JOIN last_location l ON l.id=a.circle_id
                WHERE a.status <> 'closed' OR a.created_at > now() - interval '24 hours'
                ORDER BY (a.status='open') DESC, a.created_at DESC LIMIT 100");
            var circles = rows.Select(r => (string)r.circle_id).Distinct().ToArray();
            var people = (await c.QueryAsync<(string CircleId, string Name, string? Relation, string Phone, string Role)>(
                "SELECT circle_id, display_name, relation, phone, role FROM membership WHERE circle_id = ANY(@circles) AND status='active' AND phone IS NOT NULL AND role IN ('owner','family')",
                new { circles })).GroupBy(p => p.CircleId).ToDictionary(g => g.Key, g => g.Select(p => new { name = p.Name, relation = p.Relation, phone = p.Phone }).ToList());
            return Results.Ok(rows.Select(r => new
            {
                r.id, r.kind, r.text, r.lat, r.lng, r.status, r.note, r.created_at, r.seen_at, r.closed_at, r.seen_by_name, r.ram_name,
                last = r.last_lat is null ? null : new { lat = r.last_lat, lng = r.last_lng, at = r.last_at, place = r.last_place },
                call = people.TryGetValue((string)r.circle_id, out var list) ? list : new(),
            }));
        });

        app.MapPost("/api/desk/alerts/{id}/seen", async (string id, DeskAction req, HttpContext ctx, SessionService sessions, Db db, IConfiguration config) =>
        {
            var me = await DeskPersonAsync(ctx, sessions, db, config);
            if (me is null) return Results.Json(new { error = "Not allowed" }, statusCode: 403);
            await using var c = await db.OpenAsync();
            await c.ExecuteAsync("UPDATE desk_alert SET status='seen', seen_by=@me, seen_at=now(), note=COALESCE(@note, note) WHERE id=@id AND status='open'", new { id, me, note = req.Note });
            return Results.Ok(new { ok = true });
        });

        app.MapPost("/api/desk/alerts/{id}/close", async (string id, DeskAction req, HttpContext ctx, SessionService sessions, Db db, IConfiguration config) =>
        {
            var me = await DeskPersonAsync(ctx, sessions, db, config);
            if (me is null) return Results.Json(new { error = "Not allowed" }, statusCode: 403);
            await using var c = await db.OpenAsync();
            await c.ExecuteAsync("UPDATE desk_alert SET status='closed', closed_by=@me, closed_at=now(), seen_by=COALESCE(seen_by, @me), seen_at=COALESCE(seen_at, now()), note=COALESCE(@note, note) WHERE id=@id", new { id, me, note = req.Note });
            return Results.Ok(new { ok = true });
        });
    }
}
