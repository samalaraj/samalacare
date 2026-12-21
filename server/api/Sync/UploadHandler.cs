using System.Text.Json;
using Dapper;
using Npgsql;
using SamalaCare.Api.Auth;
using SamalaCare.Api.Care;
using SamalaCare.Api.Messaging;
using Microsoft.Extensions.Options;

namespace SamalaCare.Api.Sync;

public record CrudOp(string Op, string Type, string Id, Dictionary<string, JsonElement>? Data);
public record UploadRequest(List<CrudOp> Batch);

/// <summary>
/// Receives the changes a phone or browser made while it was offline, checks that the
/// person is allowed to make each one, and saves them. PowerSync then sends them on to
/// everyone else who should see them.
///
/// A change that is not allowed is skipped (and logged), never retried forever,
/// so one bad change can't block the rest of the queue on that device.
/// </summary>
public class UploadHandler(Db db, AlertService alerts, SmsSender sms, IOptions<SmsOptions> smsOpt, IOptions<AppOptions> appOpt, IConfiguration config, ILogger<UploadHandler> log)
{
    public static async Task<IResult> Endpoint(UploadRequest req, HttpContext ctx, SessionService sessions, UploadHandler h)
    {
        var personId = await sessions.PersonAsync(ctx);
        if (personId is null) return Results.Unauthorized();
        var skipped = await h.ApplyAsync(personId, req.Batch ?? new());
        return Results.Ok(new { ok = true, skipped });
    }

    private static readonly HashSet<string?> FamilyRoles = new() { "owner", "family" };
    private static readonly HashSet<string> RamEventKinds = new() { "routine_done", "star", "ram_says", "ram_help", "calm_open", "reward_reached", "ram_doing" };
    // What a caregiver may log during a shift, and what a centre or therapist may log.
    private static readonly HashSet<string> CaregiverEventKinds = new() { "log", "said", "note", "routine_done", "star", "hard_moment", "sos_open", "sos_step", "sos_close", "shift_start", "shift_end", "shift_summary", "session", "reward_reached" };
    private static readonly HashSet<string> CentreEventKinds = new() { "session", "note", "said", "log" };
    // Events from caregivers and centres that Ram's own phone may show.
    private static readonly HashSet<string> RamVisibleKinds = new() { "routine_done", "star", "sos_open", "sos_close", "reward_reached" };

    // Columns a device may write, per table. Anything else in the data is ignored.
    private static readonly Dictionary<string, string[]> Writable = new()
    {
        ["consent"] = new[] { "circle_id", "kind", "answer", "text_version", "created_at" },
        ["ram_profile"] = new[] { "circle_id", "name", "pronoun", "age", "about", "loves", "hard", "helps", "chimes", "location_on" },
        ["place"] = new[] { "circle_id", "name", "lat", "lng", "radius_m", "hours_from", "hours_to", "days", "active", "slots", "kind", "until", "drive_min" },
        ["trip"] = new[] { "circle_id", "to_place_id", "to_name", "started_at", "due_at", "status", "ended_at", "by_name" },
        ["passport_line"] = new[] { "circle_id", "section", "text", "sources", "status", "rule_key" },
        // link_token is never written by a device: the server makes it (see HelpEndpoints).
        ["help_card"] = new[] { "circle_id", "know", "helps", "avoid", "contacts", "on_lock" },
        ["routine_item"] = new[] { "circle_id", "time_hm", "label", "icon", "earns_star", "days", "active" },
        ["calm_plan"] = new[] { "circle_id", "early_signs", "steps", "avoid", "call_after_min" },
        ["reward"] = new[] { "circle_id", "name", "icon", "stars", "daily", "active" },
        ["event"] = new[] { "circle_id", "kind", "at", "by_name", "by_role", "text", "data", "ram_visible", "ref_id", "to_person_id", "created_at" },
        // Media rows are made by the upload endpoint; a device may only rename, share with Ram, or remove.
        ["media"] = new[] { "circle_id", "title", "for_ram", "removed" },
    };

    private static readonly HashSet<string> IntColumns = new() { "age", "earns_star", "active", "call_after_min", "stars", "daily", "ram_visible", "alerts_on", "chimes", "on_lock", "for_ram", "removed", "location_on", "radius_m", "active", "drive_min" };
    private static readonly HashSet<string> RealColumns = new() { "lat", "lng" };
    private static readonly HashSet<string> TimeColumns = new() { "at", "created_at", "backup_skipped_at", "until", "started_at", "due_at", "ended_at" };

    public async Task<int> ApplyAsync(string me, List<CrudOp> batch)
    {
        var skipped = 0;
        await using var c = await db.OpenAsync();
        foreach (var op in batch)
        {
            try
            {
                var ok = await ApplyOneAsync(c, me, op);
                if (!ok)
                {
                    skipped++;
                    log.LogWarning("Skipped {Op} {Type}/{Id} from {Person}: not allowed", op.Op, op.Type, op.Id, me);
                    await Reject(c, me, op, "not allowed");
                }
            }
            catch (PostgresException e)
            {
                skipped++;
                log.LogWarning("Skipped {Op} {Type}/{Id}: {Message}", op.Op, op.Type, op.Id, e.MessageText);
                await Reject(c, me, op, e.MessageText);
            }
            catch (Exception e) when (e is FormatException or InvalidOperationException or OverflowException or KeyNotFoundException or ArgumentException or JsonException or NullReferenceException)
            {
                // A change the server cannot read (for example text where a number belongs). Skip it
                // and keep a copy, so one bad change can never block the rest of that phone's queue.
                skipped++;
                log.LogWarning(e, "Skipped {Op} {Type}/{Id}: could not read it", op.Op, op.Type, op.Id);
                await Reject(c, me, op, "could not read: " + e.Message);
            }
        }
        return skipped;
    }

    /// <summary>Keeps a copy of every change that was not saved, so support can recover it.</summary>
    private async Task Reject(NpgsqlConnection c, string me, CrudOp op, string reason)
    {
        try
        {
            await c.ExecuteAsync("INSERT INTO upload_rejected(person_id, op, table_name, row_id, data, reason) VALUES (@me, @op, @type, @rowId, @data::jsonb, @reason)",
                new { me, op = op.Op, type = op.Type, rowId = op.Id, data = JsonSerializer.Serialize(op.Data ?? new()), reason });
        }
        catch (Exception e) { log.LogError(e, "Could not record rejected change"); }
    }

    private static object? Value(string column, JsonElement v)
    {
        if (v.ValueKind == JsonValueKind.Null || v.ValueKind == JsonValueKind.Undefined) return null;
        if (RealColumns.Contains(column))
            return v.ValueKind == JsonValueKind.Number ? v.GetDouble() : double.TryParse(v.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var dbl) ? dbl : 0d;
        if (IntColumns.Contains(column))
        {
            // Whole numbers; a decimal (such as a 200.7 m radius) is rounded rather than refused.
            if (v.ValueKind == JsonValueKind.Number) return v.TryGetInt64(out var whole) ? whole : (long)Math.Round(v.GetDouble());
            if (long.TryParse(v.ToString(), out var n)) return n;
            if (double.TryParse(v.ToString(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var dd)) return (long)Math.Round(dd);
            return v.ValueKind == JsonValueKind.True ? 1L : 0L;
        }
        if (TimeColumns.Contains(column))
            return DateTimeOffset.TryParse(v.ToString(), out var t) ? t.ToUniversalTime() : DateTimeOffset.UtcNow;
        return v.ValueKind == JsonValueKind.String ? v.GetString() : v.GetRawText();
    }

    private async Task<string?> RoleAsync(NpgsqlConnection c, string me, string? circleId) => circleId is null ? null :
        await c.ExecuteScalarAsync<string?>("SELECT role FROM membership WHERE circle_id=@circleId AND person_id=@me AND status='active'", new { circleId, me });

    private static string? Str(Dictionary<string, JsonElement>? d, string k) =>
        d is not null && d.TryGetValue(k, out var v) && v.ValueKind != JsonValueKind.Null ? (v.ValueKind == JsonValueKind.String ? v.GetString() : v.GetRawText()) : null;

    private async Task<bool> ApplyOneAsync(NpgsqlConnection c, string me, CrudOp op)
    {
        var type = op.Type;
        var d = op.Data ?? new();

        switch (type)
        {
            case "person":
            {
                if (op.Id != me || op.Op == "DELETE") return false;
                var name = Str(d, "display_name");
                if (d.ContainsKey("display_name"))
                    await c.ExecuteAsync("UPDATE person SET display_name=@name, updated_at=now() WHERE id=@me", new { name, me });
                if (d.TryGetValue("backup_skipped_at", out var skip))
                    await c.ExecuteAsync("UPDATE person SET backup_skipped_at=@at, updated_at=now() WHERE id=@me", new { at = Value("backup_skipped_at", skip), me });
                return true;
            }

            case "circle":
            {
                if (op.Op == "PUT")
                {
                    var exists = await c.ExecuteScalarAsync<string?>("SELECT created_by FROM circle WHERE id=@Id", new { op.Id });
                    if (exists is not null) return exists == me;
                    // A new circle: also make Ram's own person and his place in the circle.
                    await using var tx = await c.BeginTransactionAsync();
                    var ramId = Ids.New();
                    await c.ExecuteAsync("INSERT INTO person(id, person_code, kind, display_name) VALUES (@ramId, @code, 'ram', 'Child')",
                        new { ramId, code = Ids.PersonCode() }, tx);
                    await c.ExecuteAsync("INSERT INTO circle(id, name, ram_person_id, created_by) VALUES (@circleId, @name, @ramId, @me)",
                        new { circleId = op.Id, name = Str(d, "name") ?? "Family circle", ramId, me }, tx);
                    await c.ExecuteAsync("INSERT INTO membership(id, circle_id, person_id, role, display_name, alerts_on) VALUES (@memberId, @circleId, @ramId, 'ram', 'Child', 0)",
                        new { memberId = Ids.New(), circleId = op.Id, ramId }, tx);
                    await tx.CommitAsync();
                    return true;
                }
                if (op.Op == "PATCH" && await RoleAsync(c, me, op.Id) == "owner")
                {
                    await c.ExecuteAsync("UPDATE circle SET name=COALESCE(@name, name) WHERE id=@Id", new { op.Id, name = Str(d, "name") });
                    return true;
                }
                return false;
            }

            case "membership":
                return await MembershipAsync(c, me, op, d);

            case "event":
            {
                if (op.Op != "PUT") return false; // events are never changed or removed
                var circleId = Str(d, "circle_id");
                var role = await RoleAsync(c, me, circleId);
                if (role is null) return false;
                var kind = Str(d, "kind") ?? "note";
                if (role == "ram" && !RamEventKinds.Contains(kind)) return false;
                if (role == "centre" && !CentreEventKinds.Contains(kind)) return false;
                if (role == "caregiver")
                {
                    if (!CaregiverEventKinds.Contains(kind)) return false;
                    // Only during their shift window (checked by when it happened, so offline notes still arrive later).
                    var shift = await c.QueryFirstAsync<(string? S, string? E, string? D)>(
                        "SELECT shift_start, shift_end, shift_days FROM membership WHERE circle_id=@circleId AND person_id=@me AND status='active'", new { circleId, me });
                    var when = d.TryGetValue("at", out var atCheck) ? (DateTimeOffset)Value("at", atCheck)! : DateTimeOffset.UtcNow;
                    if (!ShiftWindow.Contains(shift.S, shift.E, shift.D, when, ShiftWindow.Zone(config))) return false;
                }
                if (kind == "reply" && !FamilyRoles.Contains(role)) return false;
                var byName = Str(d, "by_name");
                var at = d.TryGetValue("at", out var atEl) ? (DateTimeOffset)Value("at", atEl)! : DateTimeOffset.UtcNow;
                var asked = d.TryGetValue("ram_visible", out var rv) ? (long)(Value("ram_visible", rv) ?? 0L) : 0L;
                var ramVisible = role == "ram" ? 1L : FamilyRoles.Contains(role) ? asked : (RamVisibleKinds.Contains(kind) ? asked : 0L);
                var inserted = await c.ExecuteAsync(@"
                    INSERT INTO event(id, circle_id, kind, at, by_person_id, by_name, by_role, text, data, ram_visible, ref_id, to_person_id)
                    VALUES (@id, @circleId, @kind, @at, @me, @byName, @role, @text, @data, @ramVisible, @refId, @toPerson)
                    ON CONFLICT (id) DO NOTHING",
                    new
                    {
                        id = op.Id, circleId, kind, at, me, byName, role,
                        text = Str(d, "text"), data = Str(d, "data"),
                        ramVisible,
                        refId = Str(d, "ref_id"),
                        toPerson = Str(d, "to_person_id"),
                    });
                if (inserted > 0 && kind is "sos_open" or "ram_help")
                    alerts.Fire(circleId!, kind, me, byName, at);
                return true;
            }

            case "consent":
            {
                if (op.Op != "PUT") return false;
                var circleId = Str(d, "circle_id");
                if (!FamilyRoles.Contains(await RoleAsync(c, me, circleId))) return false;
                await c.ExecuteAsync(@"INSERT INTO consent(id, circle_id, person_id, kind, answer, text_version)
                    VALUES (@id, @circleId, @me, @kind, @answer, @version) ON CONFLICT (id) DO NOTHING",
                    new { id = op.Id, circleId, me, kind = Str(d, "kind"), answer = Str(d, "answer"), version = Str(d, "text_version") ?? "v1" });
                return true;
            }

            case "ram_profile":
            case "routine_item":
            case "calm_plan":
            case "reward":
            case "help_card":
            case "place":
            case "trip":
            case "passport_line":
                return await FamilyRecordAsync(c, me, op, d);

            case "media":
            {
                // Rows are made by the upload endpoint; here only changes to an existing one.
                var exists = await c.ExecuteScalarAsync<string?>("SELECT circle_id FROM media WHERE id=@Id", new { op.Id });
                if (exists is null || op.Op == "PUT" || !FamilyRoles.Contains(await RoleAsync(c, me, exists))) return false;
                if (op.Op == "DELETE") { await c.ExecuteAsync("UPDATE media SET removed=1 WHERE id=@Id", new { op.Id }); return true; }
                var p = new DynamicParameters();
                p.Add("id", op.Id);
                var sets = new List<string>();
                foreach (var k in new[] { "title", "for_ram", "removed" })
                    if (d.ContainsKey(k)) { sets.Add($"{k}=@{k}"); p.Add(k, Value(k, d[k])); }
                if (sets.Count > 0) await c.ExecuteAsync($"UPDATE media SET {string.Join(",", sets)} WHERE id=@id", p);
                return true;
            }
        }
        return false;
    }

    /// <summary>Profile, routine, calm plan and rewards: written by parents and family only.</summary>
    private async Task<bool> FamilyRecordAsync(NpgsqlConnection c, string me, CrudOp op, Dictionary<string, JsonElement> d)
    {
        var table = op.Type;
        var existingCircle = await c.ExecuteScalarAsync<string?>($"SELECT circle_id FROM {table} WHERE id=@Id", new { op.Id });
        var circleId = existingCircle ?? Str(d, "circle_id");
        if (!FamilyRoles.Contains(await RoleAsync(c, me, circleId))) return false;
        var versioned = table is "ram_profile" or "calm_plan" or "routine_item" or "help_card";
        var hasUpdatedBy = table is "ram_profile" or "calm_plan" or "help_card";

        if (op.Op == "DELETE")
        {
            if (table is "routine_item" or "reward" or "place")
                await c.ExecuteAsync($"UPDATE {table} SET active=0 WHERE id=@Id", new { op.Id });
            if (table is "passport_line")
                await c.ExecuteAsync("UPDATE passport_line SET status='removed' WHERE id=@Id", new { op.Id });
            return table is "routine_item" or "reward" or "place" or "passport_line";
        }

        var cols = Writable[table].Where(k => d.ContainsKey(k) && k != "circle_id").ToList();
        // Pronouns are one of three words, or empty.
        if (table == "ram_profile" && d.TryGetValue("pronoun", out var pr) && pr.ValueKind == JsonValueKind.String
            && pr.GetString() is not ("he" or "she" or "they")) return false;

        // Calm plan edited on two phones while offline: keep the one already saved, and put the
        // other beside it so a parent can see both and pick one. The phone sends the version it
        // started from as edit_base ("<version>|<random>").
        if (table == "calm_plan" && existingCircle is not null && op.Op == "PATCH" && cols.Count > 0
            && d.TryGetValue("edit_base", out var eb) && eb.ValueKind == JsonValueKind.String
            && int.TryParse((eb.GetString() ?? "").Split('|')[0], out var baseVersion))
        {
            var cur = await c.QueryFirstAsync<(int Version, string? UpdatedBy, string? EarlySigns, string? Steps, string? Avoid, int? CallAfterMin)>(
                "SELECT version, updated_by, early_signs, steps, avoid, call_after_min FROM calm_plan WHERE id=@Id", new { op.Id });
            if (baseVersion < cur.Version && cur.UpdatedBy != me)
            {
                string? S(string k, string? fallback) => d.TryGetValue(k, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : fallback;
                int? I(string k, int? fallback) => d.TryGetValue(k, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetInt32() : fallback;
                var proposed = new
                {
                    early_signs = S("early_signs", cur.EarlySigns),
                    steps = S("steps", cur.Steps),
                    avoid = S("avoid", cur.Avoid),
                    call_after_min = I("call_after_min", cur.CallAfterMin),
                    base_version = baseVersion,
                    saved_version = cur.Version,
                };
                var name = await c.ExecuteScalarAsync<string?>(
                    "SELECT COALESCE(m.display_name, p.display_name) FROM person p LEFT JOIN membership m ON m.person_id=p.id AND m.circle_id=@circleId WHERE p.id=@me", new { me, circleId });
                var role = await RoleAsync(c, me, circleId);
                await c.ExecuteAsync(@"INSERT INTO event(id, circle_id, kind, at, by_person_id, by_name, by_role, text, data, ram_visible, ref_id)
                    VALUES (@id, @circleId, 'plan_conflict', now(), @me, @name, @role, @text, @data, 0, @planId)",
                    new { id = Ids.New(), circleId, me, name, role, text = $"{name ?? "Someone"} changed the calm plan offline", data = System.Text.Json.JsonSerializer.Serialize(proposed), planId = op.Id });
                return true;
            }
        }

        var p = new DynamicParameters();
        p.Add("id", op.Id);
        p.Add("circle_id", circleId);
        p.Add("me", me);
        foreach (var k in cols) p.Add(k, Value(k, d[k]));

        if (existingCircle is null)
        {
            if (op.Op != "PUT") return false;
            var names = new List<string> { "id", "circle_id" }.Concat(cols).ToList();
            var extra = hasUpdatedBy ? ", updated_by" : "";
            var extraVal = hasUpdatedBy ? ", @me" : "";
            await c.ExecuteAsync($"INSERT INTO {table}({string.Join(",", names)}{extra}) VALUES ({string.Join(",", names.Select(n => "@" + n))}{extraVal})", p);
        }
        else
        {
            if (cols.Count == 0) return true;
            var sets = cols.Select(k => $"{k}=@{k}").ToList();
            if (versioned) sets.Add("version = version + 1");
            if (hasUpdatedBy) { sets.Add("updated_by=@me"); }
            if (versioned || table == "passport_line") sets.Add("updated_at=now()");
            await c.ExecuteAsync($"UPDATE {table} SET {string.Join(",", sets)} WHERE id=@id", p);
        }

        // Keep Ram's own name in step with his profile.
        if (table == "ram_profile" && cols.Contains("name"))
        {
            var name = p.Get<string?>("name");
            await c.ExecuteAsync(@"UPDATE person SET display_name=@name WHERE id=(SELECT ram_person_id FROM circle WHERE id=@circle_id);
                                   UPDATE membership SET display_name=@name WHERE circle_id=@circle_id AND role='ram'",
                new { name, circle_id = circleId });
        }
        return true;
    }

    private async Task<bool> MembershipAsync(NpgsqlConnection c, string me, CrudOp op, Dictionary<string, JsonElement> d)
    {
        var existing = await c.QueryFirstOrDefaultAsync<(string CircleId, string? PersonId, string Role)?>(
            "SELECT circle_id, person_id, role FROM membership WHERE id=@Id", new { op.Id });

        if (existing is null)
        {
            if (op.Op != "PUT") return false;
            var circleId = Str(d, "circle_id");
            var role = Str(d, "role");
            var createdBy = await c.ExecuteScalarAsync<string?>("SELECT created_by FROM circle WHERE id=@circleId", new { circleId });
            var myRole = await RoleAsync(c, me, circleId);

            if (role == "owner")
            {
                // Only the person who made the circle can be its first owner.
                if (createdBy != me || myRole is not null) return false;
                // Their own mobile number is used for calls and SOS alerts unless they gave another.
                var phone = OtpService.NormaliseMobile(Str(d, "phone"))
                    ?? await c.ExecuteScalarAsync<string?>("SELECT value FROM sign_in_method WHERE person_id=@me AND kind='mobile' AND removed_at IS NULL LIMIT 1", new { me });
                await c.ExecuteAsync(@"INSERT INTO membership(id, circle_id, person_id, role, display_name, relation, phone, alerts_on)
                    VALUES (@id, @circleId, @me, 'owner', @name, @relation, @phone, 1)",
                    new { id = op.Id, circleId, me, name = Str(d, "display_name") ?? "Parent", relation = Str(d, "relation"), phone });
                return true;
            }
            if (role is "family" or "caregiver" or "centre" && myRole == "owner")
            {
                var invite = OtpService.NormaliseMobile(Str(d, "invite_phone"));
                if (invite is null) return false;
                // Already a SamalaCare user? Then they join straight away.
                var existingPerson = await c.ExecuteScalarAsync<string?>(
                    "SELECT person_id FROM sign_in_method WHERE kind='mobile' AND value=@invite AND removed_at IS NULL", new { invite });
                var name = Str(d, "display_name") ?? (role == "family" ? "Family" : role == "centre" ? "Therapist" : "Caregiver");
                await c.ExecuteAsync(@"INSERT INTO membership(id, circle_id, person_id, role, display_name, relation, phone, invite_phone, alerts_on, status, shift_start, shift_end, shift_days)
                    VALUES (@id, @circleId, @existingPerson, @role, @name, @relation, @invite, @invite, @alerts, @status, @shiftStart, @shiftEnd, @shiftDays)",
                    new
                    {
                        id = op.Id, circleId, existingPerson, role, name, relation = Str(d, "relation"), invite,
                        alerts = d.TryGetValue("alerts_on", out var a) ? (long)(Value("alerts_on", a) ?? 1L) : (role == "family" ? 1L : 0L),
                        status = existingPerson is null ? "invited" : "active",
                        shiftStart = role == "caregiver" ? Str(d, "shift_start") : null,
                        shiftEnd = role == "caregiver" ? Str(d, "shift_end") : null,
                        shiftDays = role == "caregiver" ? Str(d, "shift_days") : null,
                    });
                await SendInviteAsync(c, me, circleId!, invite);
                return true;
            }
            return false;
        }

        var (cid, personId, existingRole) = existing.Value;
        var mine = await RoleAsync(c, me, cid);
        var isOwner = mine == "owner";
        var isSelf = personId == me;
        if (!isOwner && !isSelf) return false;

        if (op.Op == "DELETE")
        {
            if (!isOwner || existingRole is "owner" or "ram") return false;
            await c.ExecuteAsync("UPDATE membership SET status='removed' WHERE id=@Id", new { op.Id });
            return true;
        }

        var p = new DynamicParameters();
        p.Add("id", op.Id);
        var sets = new List<string>();
        foreach (var k in new[] { "display_name", "relation", "alerts_on" })
            if (d.ContainsKey(k)) { sets.Add($"{k}=@{k}"); p.Add(k, Value(k, d[k])); }
        // Shift hours: set by a parent only.
        if (isOwner && existingRole == "caregiver")
            foreach (var k in new[] { "shift_start", "shift_end", "shift_days" })
            if (d.ContainsKey(k)) { sets.Add($"{k}=@{k}"); p.Add(k, Value(k, d[k])); }
        string? newInvite = null;
        if (d.ContainsKey("phone"))
        {
            var phone = OtpService.NormaliseMobile(Str(d, "phone"));
            sets.Add("phone=@phone"); p.Add("phone", phone);
            // Someone who has not signed in yet: the new number is the one that claims their place.
            var status = await c.ExecuteScalarAsync<string?>("SELECT status FROM membership WHERE id=@Id", new { op.Id });
            if (isOwner && status == "invited" && phone is not null)
            {
                var claimed = await c.ExecuteScalarAsync<string?>(
                    "SELECT person_id FROM sign_in_method WHERE kind='mobile' AND value=@phone AND removed_at IS NULL", new { phone });
                if (claimed is not null) { sets.Add("person_id=@claimed, status='active'"); p.Add("claimed", claimed); }
                sets.Add("invite_phone=@phone");
                newInvite = claimed is null ? phone : null;
            }
        }
        if (isOwner && Str(d, "status") == "removed" && existingRole is not ("owner" or "ram")) sets.Add("status='removed', on_shift=0");
        if (sets.Count > 0) await c.ExecuteAsync($"UPDATE membership SET {string.Join(",", sets)} WHERE id=@id", p);
        if (newInvite is not null) await SendInviteAsync(c, me, cid, newInvite);
        return true;
    }

    private async Task SendInviteAsync(NpgsqlConnection c, string me, string circleId, string invite)
    {
        var inviter = await c.ExecuteScalarAsync<string?>("SELECT display_name FROM membership WHERE circle_id=@circleId AND person_id=@me", new { circleId, me });
        var ram = await c.ExecuteScalarAsync<string?>("SELECT name FROM ram_profile WHERE circle_id=@circleId", new { circleId }) ?? "your child";
        var text = smsOpt.Value.InviteTemplate.Replace("{who}", inviter ?? "Your family").Replace("{ram}", ram).Replace("{link}", appOpt.Value.PublicUrl);
        _ = sms.SendAsync(invite, text.Trim(), SmsPurpose.Invite);
    }
}
