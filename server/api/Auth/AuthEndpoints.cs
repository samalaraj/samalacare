using Dapper;
using Microsoft.Extensions.Options;

namespace SamalaCare.Api.Auth;

public record StartRequest(string Kind, string Value);
public record VerifyRequest(string Kind, string Value, string Code, string? DeviceLabel);
public record EmailRequest(string Email);
public record EmailVerifyRequest(string Email, string Code);
public record PairRequest(string Code, string? DeviceLabel);
public record MeUpdate(string? DisplayName, bool? SkipBackup);
public record LookupRequest(string Kind, string Value);
public record PinLoginRequest(string Kind, string Value, string Pin, string? DeviceLabel);
public record PinSetRequest(string Pin);

public static class AuthEndpoints
{
    private static (string? kind, string? value) Normalise(string? kind, string? value) =>
        kind == "email" ? ("email", OtpService.NormaliseEmail(value)) : ("mobile", OtpService.NormaliseMobile(value));

    public static void Map(WebApplication app)
    {
        // 1. Ask for a code by SMS or email.
        app.MapPost("/api/auth/start", async (StartRequest req, OtpService otp) =>
        {
            var (kind, value) = Normalise(req.Kind, req.Value);
            if (value is null)
                return Results.BadRequest(new { error = kind == "email" ? "That email address doesn't look right." : "That mobile number doesn't look right." });
            var r = await otp.StartAsync(kind!, value, "sign_in", null);
            return r.Ok ? Results.Ok(new { sent_to = r.SentTo, demo_code = r.DemoCode }) : Results.BadRequest(new { error = r.Error });
        });

        // 2. Check the code. Creates the person (with a permanent Person ID) the first time.
        app.MapPost("/api/auth/verify", async (VerifyRequest req, OtpService otp, SessionService sessions, Db db) =>
        {
            var (kind, value) = Normalise(req.Kind, req.Value);
            if (value is null || !await otp.VerifyAsync(kind!, value, "sign_in", req.Code))
                return Results.BadRequest(new { error = "That code didn't work. Check it, or ask for a new one." });

            await using var c = await db.OpenAsync();
            await using var tx = await c.BeginTransactionAsync();
            var personId = await c.ExecuteScalarAsync<string?>(
                "SELECT person_id FROM sign_in_method WHERE kind=@kind AND value=@value AND removed_at IS NULL", new { kind, value }, tx);
            var isNew = personId is null;
            if (isNew)
            {
                personId = Ids.New();
                // Someone may have added this number to their circle already; use the name they gave.
                var invitedName = kind == "mobile"
                    ? await c.ExecuteScalarAsync<string?>("SELECT display_name FROM membership WHERE invite_phone=@value AND status='invited' LIMIT 1", new { value }, tx)
                    : null;
                await c.ExecuteAsync("INSERT INTO person(id, person_code, display_name) VALUES (@personId, @code, @invitedName)",
                    new { personId, code = Ids.PersonCode(), invitedName }, tx);
                await c.ExecuteAsync("INSERT INTO sign_in_method(id, person_id, kind, value) VALUES (@id,@personId,@kind,@value)",
                    new { id = Ids.New(), personId, kind, value }, tx);
            }
            if (kind == "mobile")
            {
                // Accept any waiting invitations for this number.
                await c.ExecuteAsync(
                    "UPDATE membership SET person_id=@personId, status='active', phone=COALESCE(phone, @value) WHERE invite_phone=@value AND status='invited'",
                    new { personId, value }, tx);
            }
            await tx.CommitAsync();

            var token = await sessions.CreateAsync(personId!, req.DeviceLabel);
            return Results.Ok(new { session_token = token, is_new = isNew, person = await MeAsync(db, personId!) });
        });

        // Log in: is there an account for this number or email, and does it have a PIN?
        app.MapPost("/api/auth/lookup", async (LookupRequest req, Db db, PinService pins) =>
        {
            var (kind, value) = Normalise(req.Kind, req.Value);
            if (value is null)
                return Results.BadRequest(new { error = kind == "email" ? "That email address doesn't look right." : "That mobile number doesn't look right." });
            await using var c = await db.OpenAsync();
            var personId = await c.ExecuteScalarAsync<string?>(
                "SELECT person_id FROM sign_in_method WHERE kind=@kind AND value=@value AND removed_at IS NULL", new { kind, value });
            return Results.Ok(new { exists = personId is not null, has_pin = personId is not null && await pins.HasPinAsync(personId) });
        });

        // Log in with the PIN instead of a code.
        app.MapPost("/api/auth/pin", async (PinLoginRequest req, Db db, PinService pins, SessionService sessions) =>
        {
            var (kind, value) = Normalise(req.Kind, req.Value);
            if (value is null) return Results.BadRequest(new { error = "That doesn't look right. Check it and try again." });
            await using var c = await db.OpenAsync();
            var personId = await c.ExecuteScalarAsync<string?>(
                "SELECT person_id FROM sign_in_method WHERE kind=@kind AND value=@value AND removed_at IS NULL", new { kind, value });
            if (personId is null) return Results.BadRequest(new { error = "No account found. Tap Sign up to make one." });
            var problem = await pins.CheckAsync(personId, req.Pin ?? "");
            if (problem is not null) return Results.BadRequest(new { error = problem });
            var token = await sessions.CreateAsync(personId, req.DeviceLabel);
            return Results.Ok(new { session_token = token, is_new = false, person = await MeAsync(db, personId) });
        });

        // Set or change your PIN (you must be signed in).
        app.MapPost("/api/me/pin", async (PinSetRequest req, HttpContext ctx, SessionService sessions, PinService pins, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            if (!PinService.Valid(req.Pin)) return Results.BadRequest(new { error = "Please choose 4 to 6 numbers." });
            await pins.SetAsync(personId, req.Pin);
            return Results.Ok(await MeAsync(db, personId));
        });

        // Short-lived token that lets this device sync through PowerSync.
        app.MapPost("/api/auth/token", async (HttpContext ctx, SessionService sessions, SigningKeys keys, IOptions<AppOptions> opt) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            var (token, expires) = keys.SyncToken(personId);
            return Results.Ok(new { token, expires_at = expires, powersync_url = opt.Value.PowerSyncUrl });
        });

        app.MapPost("/api/auth/signout", async (HttpContext ctx, SessionService sessions) =>
        {
            await sessions.RevokeAsync(ctx);
            return Results.Ok(new { ok = true });
        });

        app.MapGet("/api/me", async (HttpContext ctx, SessionService sessions, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            return personId is null ? Results.Unauthorized() : Results.Ok(await MeAsync(db, personId));
        });

        // Your name, and "skip the backup email for now" (reminder after a week).
        app.MapPost("/api/me", async (MeUpdate req, HttpContext ctx, SessionService sessions, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            if (req.DisplayName is not null)
                await c.ExecuteAsync("UPDATE person SET display_name=@name, updated_at=now() WHERE id=@personId", new { name = req.DisplayName.Trim(), personId });
            if (req.SkipBackup == true)
                await c.ExecuteAsync("UPDATE person SET backup_skipped_at=COALESCE(backup_skipped_at, now()), updated_at=now() WHERE id=@personId", new { personId });
            return Results.Ok(await MeAsync(db, personId));
        });

        // Optional backup email, for when a phone or SIM is lost.
        app.MapPost("/api/me/backup-email/start", async (EmailRequest req, HttpContext ctx, SessionService sessions, OtpService otp) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            var email = OtpService.NormaliseEmail(req.Email);
            if (email is null) return Results.BadRequest(new { error = "That email address doesn't look right." });
            var r = await otp.StartAsync("email", email, "backup_email", personId);
            return r.Ok ? Results.Ok(new { sent_to = r.SentTo, demo_code = r.DemoCode }) : Results.BadRequest(new { error = r.Error });
        });

        app.MapPost("/api/me/backup-email/verify", async (EmailVerifyRequest req, HttpContext ctx, SessionService sessions, OtpService otp, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            var email = OtpService.NormaliseEmail(req.Email);
            if (email is null || !await otp.VerifyAsync("email", email, "backup_email", req.Code))
                return Results.BadRequest(new { error = "That code didn't work. Check it, or ask for a new one." });
            await using var c = await db.OpenAsync();
            var owner = await c.ExecuteScalarAsync<string?>(
                "SELECT person_id FROM sign_in_method WHERE kind='email' AND value=@email AND removed_at IS NULL", new { email });
            if (owner is not null && owner != personId)
                return Results.BadRequest(new { error = "That email is already used by another SamalaCare account." });
            await using var tx = await c.BeginTransactionAsync();
            await c.ExecuteAsync("UPDATE sign_in_method SET removed_at=now() WHERE person_id=@personId AND kind='email' AND is_backup AND removed_at IS NULL", new { personId }, tx);
            if (owner is null)
                await c.ExecuteAsync("INSERT INTO sign_in_method(id, person_id, kind, value, is_backup) VALUES (@id,@personId,'email',@email,true)",
                    new { id = Ids.New(), personId, email }, tx);
            await c.ExecuteAsync("UPDATE person SET backup_email=@masked, updated_at=now() WHERE id=@personId",
                new { personId, masked = OtpService.Mask("email", email) }, tx);
            await tx.CommitAsync();
            return Results.Ok(await MeAsync(db, personId));
        });

        // A parent makes a short code to set up Ram's own phone.
        app.MapPost("/api/circles/{circleId}/ram-pairing", async (string circleId, HttpContext ctx, SessionService sessions, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var role = await c.ExecuteScalarAsync<string?>(
                "SELECT role FROM membership WHERE circle_id=@circleId AND person_id=@personId AND status='active'", new { circleId, personId });
            if (role is not ("owner" or "family")) return Http.Denied();
            var ramId = await c.ExecuteScalarAsync<string?>("SELECT ram_person_id FROM circle WHERE id=@circleId", new { circleId });
            if (ramId is null) return Results.BadRequest(new { error = "The child's profile isn't ready yet. Try again in a moment." });
            var code = Ids.Digits(6);
            await c.ExecuteAsync(
                "INSERT INTO pairing_code(code_hash, circle_id, ram_person_id, created_by, expires_at) VALUES (@hash,@circleId,@ramId,@personId, now() + interval '15 minutes')",
                new { hash = Ids.Hash("pair:" + code), circleId, ramId, personId });
            return Results.Ok(new { code, expires_in_minutes = 15 });
        });

        // Ram's phone uses the code to sign in as Ram.
        app.MapPost("/api/auth/pair", async (PairRequest req, HttpContext ctx, SessionService sessions, Db db) =>
        {
            // The code is only 6 digits, so guessing is slowed down: 10 wrong codes per 15 minutes from one address.
            var ip = SamalaCare.Api.Help.HelpEndpoints.ClientIp(ctx);
            if (PairFails.Blocked(ip)) return Results.Json(new { error = "Too many tries. Please wait a few minutes and ask for a new code." }, statusCode: 429);
            await using var c = await db.OpenAsync();
            var ramId = await c.ExecuteScalarAsync<string?>(
                "UPDATE pairing_code SET used_at=now() WHERE code_hash=@hash AND used_at IS NULL AND expires_at > now() RETURNING ram_person_id",
                new { hash = Ids.Hash("pair:" + (req.Code ?? "").Trim()) });
            if (ramId is null) { PairFails.Add(ip); return Results.BadRequest(new { error = "That code didn't work. Ask Dad or Mum for a new one." }); }
            var token = await sessions.CreateAsync(ramId, req.DeviceLabel ?? "Child's phone");
            return Results.Ok(new { session_token = token, is_new = false, person = await MeAsync(db, ramId) });
        });
    }

    public static async Task<object> MeAsync(Db db, string personId)
    {
        await using var c = await db.OpenAsync();
        var p = await c.QueryFirstAsync<(string Id, string PersonCode, string? DisplayName, string Kind, string? BackupEmail)>(
            "SELECT id, person_code, display_name, kind, backup_email FROM person WHERE id=@personId", new { personId });
        var methods = (await c.QueryAsync<(string Kind, string Value, bool IsBackup)>(
            "SELECT kind, value, is_backup FROM sign_in_method WHERE person_id=@personId AND removed_at IS NULL ORDER BY verified_at", new { personId }))
            .Select(m => new { kind = m.Kind, masked = OtpService.Mask(m.Kind, m.Value), is_backup = m.IsBackup });
        var hasCircle = await c.ExecuteScalarAsync<bool>(
            "SELECT EXISTS(SELECT 1 FROM membership WHERE person_id=@personId AND status='active')", new { personId });
        var hasPin = await c.ExecuteScalarAsync<bool>("SELECT EXISTS(SELECT 1 FROM person_pin WHERE person_id=@personId)", new { personId });
        return new { id = p.Id, person_code = p.PersonCode, display_name = p.DisplayName, kind = p.Kind, backup_email = p.BackupEmail, sign_in_methods = methods, has_circle = hasCircle, has_pin = hasPin };
    }
}

/// <summary>Counts wrong pairing codes per address, so a 6-digit code cannot be guessed by trying them all.</summary>
internal static class PairFails
{
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, (DateTime Start, int Count)> Seen = new();
    private const int Max = 10;
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(15);

    public static bool Blocked(string ip) =>
        Seen.TryGetValue(ip, out var v) && DateTime.UtcNow - v.Start <= Window && v.Count >= Max;

    public static void Add(string ip)
    {
        var now = DateTime.UtcNow;
        Seen.AddOrUpdate(ip, _ => (now, 1), (_, old) => now - old.Start > Window ? (now, 1) : (old.Start, old.Count + 1));
        if (Seen.Count > 50_000) Seen.Clear();
    }
}
