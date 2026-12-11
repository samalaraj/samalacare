using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text.Json;
using Dapper;
using SamalaCare.Api.Auth;

namespace SamalaCare.Api.Help;

public record HelpLinkRequest(string? Action);
public record MobileStart(string Mobile);
public record MobileVerify(string Mobile, string Code);

/// <summary>
/// Ram's help card QR page: what a stranger (a shopkeeper, a bus conductor, the police)
/// sees when they scan the code on his phone or ID card. Only the "emergency tier" the family
/// wrote for this purpose is shown. The family can stop or replace the link at any time.
/// </summary>
public static class HelpEndpoints
{
    // Slows down anyone trying to guess links: 20 looks per 10 minutes from one address.
    private static readonly ConcurrentDictionary<string, (DateTime Start, int Count)> Hits = new();

    private static bool Allowed(string ip)
    {
        var now = DateTime.UtcNow;
        var v = Hits.AddOrUpdate(ip, _ => (now, 1), (_, old) => now - old.Start > TimeSpan.FromMinutes(10) ? (now, 1) : (old.Start, old.Count + 1));
        if (Hits.Count > 50_000) Hits.Clear();
        return v.Count <= 20;
    }

    private static string NewToken()
    {
        var b = RandomNumberGenerator.GetBytes(18);
        return Convert.ToBase64String(b).Replace('+', '-').Replace('/', '_').TrimEnd('=');
    }

    /// <summary>The visitor's address: the right-most public address in X-Forwarded-For (added by our own proxies).</summary>
    private static string ClientIp(HttpContext ctx)
    {
        var chain = string.Join(",", ctx.Request.Headers["X-Forwarded-For"].ToArray())
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        foreach (var raw in chain.Reverse())
            if (System.Net.IPAddress.TryParse(raw, out var ip) && !IsPrivate(ip)) return ip.ToString();
        return ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }

    private static bool IsPrivate(System.Net.IPAddress ip)
    {
        if (System.Net.IPAddress.IsLoopback(ip)) return true;
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        var b = ip.GetAddressBytes();
        if (b.Length == 4) return b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] <= 31) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254);
        return ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || (b[0] & 0xFE) == 0xFC;
    }

    public static void Map(WebApplication app)
    {
        // A parent makes (or replaces, or stops) the QR link. Making a new one stops the old one.
        app.MapPost("/api/circles/{circleId}/help-link", async (string circleId, HelpLinkRequest req, HttpContext ctx, SessionService sessions, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var role = await c.ExecuteScalarAsync<string?>(
                "SELECT role FROM membership WHERE circle_id=@circleId AND person_id=@personId AND status='active'", new { circleId, personId });
            if (role is not ("owner" or "family")) return Results.Forbid();
            var token = req.Action == "stop" ? null : NewToken();
            await c.ExecuteAsync(@"
                INSERT INTO help_card(id, circle_id, link_token, updated_by) VALUES (@circleId, @circleId, @token, @personId)
                ON CONFLICT (id) DO UPDATE SET link_token=@token, updated_by=@personId, updated_at=now(), version=help_card.version+1",
                new { circleId, token, personId });
            return Results.Ok(new { token });
        });

        // The public QR page asks for this. No sign-in; only the emergency tier.
        app.MapGet("/api/help/{token}", async (string token, HttpContext ctx, Db db) =>
        {
            var ip = ClientIp(ctx);
            if (!Allowed(ip)) return Results.Json(new { error = "Too many tries. Please wait a few minutes." }, statusCode: 429);
            if (string.IsNullOrWhiteSpace(token) || token.Length < 16) return Results.NotFound(new { error = "This help card link is not active." });
            await using var c = await db.OpenAsync();
            var card = await c.QueryFirstOrDefaultAsync<(string CircleId, string? Know, string? Helps, string? Avoid, string? Contacts, DateTime UpdatedAt)?>(
                "SELECT circle_id, know, helps, avoid, contacts, updated_at FROM help_card WHERE link_token=@token", new { token });
            if (card is null) return Results.NotFound(new { error = "This help card link is not active." });
            var h = card.Value;
            var name = await c.ExecuteScalarAsync<string?>("SELECT name FROM ram_profile WHERE circle_id=@CircleId", new { h.CircleId }) ?? "";
            var ids = new List<string>();
            try { ids = JsonSerializer.Deserialize<List<string>>(h.Contacts ?? "[]") ?? new(); } catch { /* ignore */ }
            var members = (await c.QueryAsync<(string Id, string DisplayName, string? Relation, string? Phone)>(
                "SELECT id, display_name, relation, phone FROM membership WHERE circle_id=@CircleId AND status <> 'removed' AND role <> 'ram' AND phone IS NOT NULL",
                new { h.CircleId })).ToList();
            // The people the family chose, in their order; if none chosen, the parents.
            var chosen = ids.Count > 0
                ? ids.Select(id => members.FirstOrDefault(m => m.Id == id)).Where(m => m.Id is not null).ToList()
                : members.Take(2).ToList();
            await c.ExecuteAsync("INSERT INTO help_view(circle_id, ip_hash) VALUES (@CircleId, @ipHash)", new { h.CircleId, ipHash = Ids.Hash("ip:" + ip) });
            return Results.Ok(new
            {
                name,
                know = h.Know,
                helps = h.Helps,
                avoid = h.Avoid,
                contacts = chosen.Select(m => new { name = m.DisplayName, relation = m.Relation, phone = m.Phone }),
                updated_at = h.UpdatedAt,
            });
        });

        // Change your own mobile number (a code goes to the new number first).
        app.MapPost("/api/me/mobile/start", async (MobileStart req, HttpContext ctx, SessionService sessions, OtpService otp, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            var mobile = OtpService.NormaliseMobile(req.Mobile);
            if (mobile is null) return Results.BadRequest(new { error = "That mobile number doesn't look right." });
            await using var c = await db.OpenAsync();
            var owner = await c.ExecuteScalarAsync<string?>("SELECT person_id FROM sign_in_method WHERE kind='mobile' AND value=@mobile AND removed_at IS NULL", new { mobile });
            if (owner is not null && owner != personId) return Results.BadRequest(new { error = "That number is already used by another SamalaCare account." });
            if (owner == personId) return Results.BadRequest(new { error = "That is already your number." });
            var r = await otp.StartAsync("mobile", mobile, "change_mobile", personId);
            return r.Ok ? Results.Ok(new { sent_to = r.SentTo, demo_code = r.DemoCode }) : Results.BadRequest(new { error = r.Error });
        });

        app.MapPost("/api/me/mobile/verify", async (MobileVerify req, HttpContext ctx, SessionService sessions, OtpService otp, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            var mobile = OtpService.NormaliseMobile(req.Mobile);
            if (mobile is null || !await otp.VerifyAsync("mobile", mobile, "change_mobile", req.Code))
                return Results.BadRequest(new { error = "That code didn't work. Check it, or ask for a new one." });
            await using var c = await db.OpenAsync();
            await using var tx = await c.BeginTransactionAsync();
            var taken = await c.ExecuteScalarAsync<string?>("SELECT person_id FROM sign_in_method WHERE kind='mobile' AND value=@mobile AND removed_at IS NULL", new { mobile }, tx);
            if (taken is not null && taken != personId) return Results.BadRequest(new { error = "That number is already used by another SamalaCare account." });
            var old = await c.ExecuteScalarAsync<string?>("SELECT value FROM sign_in_method WHERE person_id=@personId AND kind='mobile' AND NOT is_backup AND removed_at IS NULL LIMIT 1", new { personId }, tx);
            await c.ExecuteAsync("UPDATE sign_in_method SET removed_at=now() WHERE person_id=@personId AND kind='mobile' AND NOT is_backup AND removed_at IS NULL", new { personId }, tx);
            await c.ExecuteAsync("INSERT INTO sign_in_method(id, person_id, kind, value) VALUES (@id, @personId, 'mobile', @mobile)", new { id = Ids.New(), personId, mobile }, tx);
            // Calls and SOS texts go to the new number too.
            await c.ExecuteAsync("UPDATE membership SET phone=@mobile WHERE person_id=@personId AND (phone=@old OR phone IS NULL)", new { personId, mobile, old }, tx);
            await tx.CommitAsync();
            return Results.Ok(await AuthEndpoints.MeAsync(db, personId));
        });
    }
}
