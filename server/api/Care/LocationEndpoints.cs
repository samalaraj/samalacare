using Dapper;
using Npgsql;
using SamalaCare.Api.Auth;
using SamalaCare.Api.Messaging;

namespace SamalaCare.Api.Care;

public record LocationPoint(double Lat, double Lng, double? Accuracy, DateTimeOffset? At);
public record LocationFence(string PlaceId, string Event, DateTimeOffset? At);
public record LocationRequest(List<LocationPoint>? Points, LocationFence? Fence);

/// <summary>
/// Ram's phone sends where it is when the family asks ("Find Ram's phone now", since 0.8.3 there is
/// no moving trail) and when it leaves or enters a safe place. If Ram leaves a safe place while he is expected to be there, the family gets a text
/// and the support desk gets an alert. History is kept 30 days.
/// </summary>
public static class LocationEndpoints
{
    public static double Metres(double lat1, double lng1, double lat2, double lng2)
    {
        const double R = 6371000;
        double rad(double d) => d * Math.PI / 180;
        var dLat = rad(lat2 - lat1);
        var dLng = rad(lng2 - lng1);
        var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) + Math.Cos(rad(lat1)) * Math.Cos(rad(lat2)) * Math.Sin(dLng / 2) * Math.Sin(dLng / 2);
        return 2 * R * Math.Asin(Math.Sqrt(a));
    }

    public record Place(string Id, string Name, double Lat, double Lng, int RadiusM, string? HoursFrom, string? HoursTo, string? Days,
        string? Slots = null, string? Kind = null, DateTime? Until = null)
    {
        public bool Live(DateTimeOffset at) => Kind != "out" || Until is null || at <= UntilUtc;
        public DateTimeOffset? UntilUtc => Until is null ? null : new DateTimeOffset(DateTime.SpecifyKind(Until.Value, DateTimeKind.Utc));
    }

    public record Slot(string? From, string? To, string? Days);

    public const string PlaceColumns = "id AS Id, name AS Name, lat AS Lat, lng AS Lng, radius_m AS RadiusM, hours_from AS HoursFrom, hours_to AS HoursTo, days AS Days, slots AS Slots, kind AS Kind, until AS Until";

    public static List<Slot> SlotsOf(Place p)
    {
        if (!string.IsNullOrWhiteSpace(p.Slots))
        {
            try
            {
                var list = System.Text.Json.JsonSerializer.Deserialize<List<Slot>>(p.Slots, new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                if (list is not null) return list.Where(x => !string.IsNullOrWhiteSpace(x.From) && !string.IsNullOrWhiteSpace(x.To)).ToList();
            }
            catch (System.Text.Json.JsonException) { /* fall back to the single window */ }
        }
        return p.HoursFrom is null || p.HoursTo is null ? new() : new() { new Slot(p.HoursFrom, p.HoursTo, p.Days) };
    }

    /// <summary>
    /// Is this place "watched" at this moment? A "We're out" place: until it ends. A usual place:
    /// inside any of its time slots (no slots = any time).
    /// </summary>
    public static bool Watched(Place p, DateTimeOffset at, TimeZoneInfo zone)
    {
        if (p.Kind == "out") return p.Live(at);
        var slots = SlotsOf(p);
        return slots.Count == 0 || slots.Any(s => ShiftWindowNoGrace(s.From!, s.To!, s.Days, at, zone));
    }

    /// <summary>
    /// Should leaving this place tell the family right now? Not while a car trip is on. While a
    /// "We're out" place is on, only that place counts. When two usual places' times overlap, the
    /// overlap is travel time between them, so leaving one is fine.
    /// </summary>
    public static bool AlertOnExit(Place left, IReadOnlyList<Place> places, DateTimeOffset at, TimeZoneInfo zone, bool onTrip)
    {
        if (onTrip || !Watched(left, at, zone)) return false;
        var outNow = places.Where(p => p.Kind == "out" && Watched(p, at, zone)).ToList();
        if (outNow.Count > 0) return left.Kind == "out";
        if (left.Kind == "out") return true;
        return !places.Any(p => p.Id != left.Id && p.Kind != "out" && SlotsOf(p).Count > 0 && Watched(p, at, zone));
    }

    private static bool ShiftWindowNoGrace(string from, string to, string? days, DateTimeOffset at, TimeZoneInfo zone)
    {
        var local = TimeZoneInfo.ConvertTime(at, zone);
        var keys = new[] { "sun", "mon", "tue", "wed", "thu", "fri", "sat" };
        if (!TimeSpan.TryParse(from, out var f) || !TimeSpan.TryParse(to, out var t)) return true;
        var now = local.TimeOfDay;
        bool DayOk(DateTimeOffset d) => string.IsNullOrWhiteSpace(days) || days.Split(',').Contains(keys[(int)d.DayOfWeek]);
        if (f <= t) return DayOk(local) && now >= f && now <= t;
        // Past midnight (such as 9 pm to 7 am): the morning part belongs to the day before.
        return (now >= f && DayOk(local)) || (now <= t && DayOk(local.AddDays(-1)));
    }

    public static void Map(WebApplication app)
    {
        // A parent (owner or family) asks where Ram's phone is. His phone answers through sync at once
        // when the app is open, or within about 15 minutes when it is closed.
        app.MapPost("/api/location/ask", async (HttpContext ctx, SessionService sessions, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var circleId = await c.ExecuteScalarAsync<string?>(
                "SELECT m.circle_id FROM membership m JOIN ram_profile r ON r.circle_id=m.circle_id WHERE m.person_id=@personId AND m.role IN ('owner','family') AND m.status='active' AND r.location_on=1 ORDER BY m.circle_id LIMIT 1", new { personId });
            if (circleId is null) return Results.Json(new { error = "Location from the phone is off, or you are not in this family." }, statusCode: 403);
            // Once every 20 seconds at most, so repeated taps do not keep waking the phone.
            var at = await c.ExecuteScalarAsync<DateTime?>(
                @"UPDATE ram_profile SET location_ask_at = now() WHERE circle_id=@circleId AND (location_ask_at IS NULL OR location_ask_at < now() - interval '20 seconds') RETURNING location_ask_at", new { circleId })
                ?? await c.ExecuteScalarAsync<DateTime?>("SELECT location_ask_at FROM ram_profile WHERE circle_id=@circleId", new { circleId });
            return Results.Ok(new { ok = true, asked_at = at });
        });

        // Ram's phone: is there an open question? (Checked about every 15 minutes when the app is closed.)
        app.MapGet("/api/location/ask", async (HttpContext ctx, SessionService sessions, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var ask = await c.ExecuteScalarAsync<bool>(
                @"SELECT EXISTS(SELECT 1 FROM membership m JOIN ram_profile r ON r.circle_id=m.circle_id
                  WHERE m.person_id=@personId AND m.role='ram' AND m.status='active' AND r.location_on=1
                    AND r.location_ask_at > now() - interval '1 hour' AND r.location_ask_at > COALESCE(r.location_answered_at, '-infinity'))", new { personId });
            return Results.Ok(new { ask });
        });

        app.MapPost("/api/location", async (LocationRequest req, HttpContext ctx, SessionService sessions, Db db, AlertService alerts, IConfiguration config) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            await using var c = await db.OpenAsync();
            var circleId = await c.ExecuteScalarAsync<string?>(
                "SELECT m.circle_id FROM membership m JOIN ram_profile r ON r.circle_id=m.circle_id WHERE m.person_id=@personId AND m.role='ram' AND m.status='active' AND r.location_on=1 LIMIT 1", new { personId });
            if (circleId is null) return Results.Ok(new { ok = false, reason = "location is off" });
            var zone = ShiftWindow.Zone(config);
            var places = (await c.QueryAsync<Place>(
                $"SELECT {PlaceColumns} FROM place WHERE circle_id=@circleId AND active=1 AND (until IS NULL OR until > now() - interval '1 day')", new { circleId })).ToList();
            var trip = await c.QueryFirstOrDefaultAsync<(string Id, string? ToPlaceId, DateTime DueAt)?>(
                "SELECT id, to_place_id, due_at FROM trip WHERE circle_id=@circleId AND status IN ('on','late') AND due_at > now() - interval '3 hours' ORDER BY started_at DESC LIMIT 1", new { circleId });

            var points = (req.Points ?? new()).Where(p => Math.Abs(p.Lat) <= 90 && Math.Abs(p.Lng) <= 180).OrderBy(p => p.At ?? DateTimeOffset.UtcNow).Take(500).ToList();
            var prev = await c.QueryFirstOrDefaultAsync<(double Lat, double Lng, DateTime At)?>(
                "SELECT lat, lng, at FROM last_location WHERE id=@circleId", new { circleId });
            foreach (var p in points)
            {
                var at = p.At ?? DateTimeOffset.UtcNow;
                if (at > DateTimeOffset.UtcNow.AddMinutes(5)) at = DateTimeOffset.UtcNow;
                var inside = places.FirstOrDefault(pl => pl.Live(at) && Metres(pl.Lat, pl.Lng, p.Lat, p.Lng) <= pl.RadiusM + Math.Min(p.Accuracy ?? 0, 100));
                await c.ExecuteAsync("INSERT INTO location_log(circle_id, lat, lng, accuracy_m, place_id, at) VALUES (@circleId, @Lat, @Lng, @acc, @placeId, @at)",
                    new { circleId, p.Lat, p.Lng, acc = (int?)p.Accuracy, placeId = inside?.Id, at });
                // Also catch a "left" from the pings, in case the phone's own fence did not fire.
                if (prev is not null)
                {
                    var was = places.FirstOrDefault(pl => pl.Live(at) && Metres(pl.Lat, pl.Lng, prev.Value.Lat, prev.Value.Lng) <= pl.RadiusM);
                    if (was is not null && inside is null && Metres(was.Lat, was.Lng, p.Lat, p.Lng) > was.RadiusM + 75 && AlertOnExit(was, places, at, zone, trip is not null))
                        await FenceExitAsync(c, alerts, circleId, was, p.Lat, p.Lng, at);
                }
                // A car trip ends when the phone reaches the place it was going to.
                if (trip is { ToPlaceId: not null } tr && places.FirstOrDefault(pl => pl.Id == tr.ToPlaceId) is { } dest
                    && Metres(dest.Lat, dest.Lng, p.Lat, p.Lng) <= dest.RadiusM + Math.Min(p.Accuracy ?? 0, 100))
                {
                    await c.ExecuteAsync("UPDATE trip SET status='arrived', ended_at=@at WHERE id=@Id", new { tr.Id, at });
                    trip = null;
                }
                prev = (p.Lat, p.Lng, at.UtcDateTime);
                await c.ExecuteAsync(@"INSERT INTO last_location(id, circle_id, lat, lng, accuracy_m, place_name, at) VALUES (@circleId, @circleId, @Lat, @Lng, @acc, @name, @at)
                    ON CONFLICT (id) DO UPDATE SET lat=@Lat, lng=@Lng, accuracy_m=@acc, place_name=@name, at=@at WHERE last_location.at <= @at",
                    new { circleId, p.Lat, p.Lng, acc = (int?)p.Accuracy, name = inside?.Name, at });
            }

            if (points.Count > 0)
                await c.ExecuteAsync("UPDATE ram_profile SET location_answered_at = now() WHERE circle_id=@circleId", new { circleId });

            if (req.Fence is { Event: "exit" } fence)
            {
                var place = places.FirstOrDefault(pl => pl.Id == fence.PlaceId);
                var at = fence.At ?? DateTimeOffset.UtcNow;
                var last = points.LastOrDefault();
                if (place is not null && AlertOnExit(place, places, at, zone, trip is not null))
                    await FenceExitAsync(c, alerts, circleId, place, last?.Lat, last?.Lng, at);
            }
            return Results.Ok(new { ok = true });
        });
    }

    /// <summary>One alert per place per 30 minutes: a timeline entry, a text to the family, and the support desk.</summary>
    private static async Task FenceExitAsync(NpgsqlConnection c, AlertService alerts, string circleId, Place place, double? lat, double? lng, DateTimeOffset at)
    {
        if (at < DateTimeOffset.UtcNow.AddMinutes(-30)) return; // old news after a long time offline
        var recent = await c.ExecuteScalarAsync<bool>(
            "SELECT EXISTS(SELECT 1 FROM event WHERE circle_id=@circleId AND kind='fence_exit' AND ref_id=@Id AND at > @since)",
            new { circleId, place.Id, since = at.AddMinutes(-30) });
        if (recent) return;
        var ram = await c.ExecuteScalarAsync<string?>("SELECT name FROM ram_profile WHERE circle_id=@circleId", new { circleId }) ?? "Your child";
        var text = $"{ram}'s phone left {place.Name}";
        await c.ExecuteAsync(@"INSERT INTO event(id, circle_id, kind, at, by_name, by_role, text, data, ram_visible, ref_id)
            VALUES (@id, @circleId, 'fence_exit', @at, 'SamalaCare', 'system', @text, @data, 0, @placeId)",
            new { id = Ids.New(), circleId, at, text, data = System.Text.Json.JsonSerializer.Serialize(new { lat, lng, place = place.Name }), placeId = place.Id });
        alerts.Fire(circleId, "fence_exit", null, place.Name, at, lat, lng);
    }
}
