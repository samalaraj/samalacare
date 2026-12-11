using System.Security.Cryptography;
using Dapper;
using Microsoft.AspNetCore.WebUtilities;

namespace SamalaCare.Api.Auth;

/// <summary>Long-lived sign-in for one device. The app keeps the token; we keep only its hash.</summary>
public class SessionService(Db db)
{
    public async Task<string> CreateAsync(string personId, string? deviceLabel)
    {
        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        await using var c = await db.OpenAsync();
        await c.ExecuteAsync(
            "INSERT INTO app_session(id, person_id, token_hash, device_label) VALUES (@id,@personId,@hash,@deviceLabel)",
            new { id = Ids.New(), personId, hash = Ids.Hash(token), deviceLabel });
        return token;
    }

    /// <summary>Returns the person id for the Bearer token on the request, or null.</summary>
    public async Task<string?> PersonAsync(HttpContext ctx)
    {
        var h = ctx.Request.Headers.Authorization.ToString();
        if (!h.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return null;
        var hash = Ids.Hash(h[7..].Trim());
        await using var c = await db.OpenAsync();
        return await c.ExecuteScalarAsync<string?>(
            "UPDATE app_session SET last_used_at = now() WHERE token_hash=@hash AND revoked_at IS NULL RETURNING person_id",
            new { hash });
    }

    public async Task RevokeAsync(HttpContext ctx)
    {
        var h = ctx.Request.Headers.Authorization.ToString();
        if (!h.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase)) return;
        await using var c = await db.OpenAsync();
        await c.ExecuteAsync("UPDATE app_session SET revoked_at = now() WHERE token_hash=@hash", new { hash = Ids.Hash(h[7..].Trim()) });
    }
}
