using Dapper;
using Npgsql;
using SamalaCare.Api.Auth;
using SamalaCare.Api.Messaging;

namespace SamalaCare.Api.Care;

public record LocationPoint(double Lat, double Lng, double? Accuracy, DateTimeOffset? At);
public record LocationFence(string PlaceId, string Event, DateTimeOffset? At);
public record LocationRequest(List<LocationPoint>? Points, LocationFence? Fence);

/// <summary>
/// Ram's phone sends where it is (every few minutes while moving) and when it leaves or enters a
/// safe place. If Ram leaves a safe place while he is expected to be there, the family gets a text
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

    public record Place(string Id, string Name, double Lat, double Lng, int RadiusM, string? HoursFrom, string? HoursTo, string? Days);

    /// <summary>Is this place "watched" at this moment (inside its hours and days)?</summary>
    public static bool Watched(Place p, DateTimeOffset at, TimeZoneInfo zone) =>
        p.HoursFrom is null || p.HoursTo is null || ShiftWindowNoGrace(p.HoursFrom, p.HoursTo, p.Days, at, zone);

    private static bool ShiftWindowNoGrace(string from, string to, string? days, DateTimeOffset at, TimeZoneInfo zone)
    {
        var local = TimeZoneInfo.ConvertTime(at, zone);
        var keys = new[] { "sun", "mon", "tue", "wed", "thu", "fri", "sat" };
        if (!string.IsNullOrWhiteSpace(days) && !days.Split(',').Contains(keys[(int)local.DayOfWeek])) return false;
        if (!TimeSpan.TryParse(from, out var f) || !TimeSpan.TryParse(to, out var t)) return true;
        var now = local.TimeOfDay;
        return f <= t ? now >= f && now <= t : now >= f || now <= t;
    }

    public static void Map(WebApplication app)
    {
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
                "SELECT id AS Id, name AS Name, lat AS Lat, lng AS Lng, radius_m AS RadiusM, hours_from AS HoursFrom, hours_to AS HoursTo, days AS Days FROM place WHERE circle_id=@circleId AND active=1", new { circleId })).ToList();

            var points = (req.Points ?? new()).Where(p => Math.Abs(p.Lat) <= 90 && Math.Abs(p.Lng) <= 180).OrderBy(p => p.At ?? DateTimeOffset.UtcNow).Take(500).ToList();
            var prev = await c.QueryFirstOrDefaultAsync<(double Lat, double Lng, DateTime At)?>(
                "SELECT lat, lng, at FROM last_location WHERE id=@circleId", new { circleId });
            foreach (var p in points)
            {
                var at = p.At ?? DateTimeOffset.UtcNow;
                if (at > DateTimeOffset.UtcNow.AddMinutes(5)) at = DateTimeOffset.UtcNow;
                var inside = places.FirstOrDefault(pl => Metres(pl.Lat, pl.Lng, p.Lat, p.Lng) <= pl.RadiusM + Math.Min(p.Accuracy ?? 0, 100));
                await c.ExecuteAsync("INSERT INTO location_log(circle_id, lat, lng, accuracy_m, place_id, at) VALUES (@circleId, @Lat, @Lng, @acc, @placeId, @at)",
                    new { circleId, p.Lat, p.Lng, acc = (int?)p.Accuracy, placeId = inside?.Id, at });
                // Also catch a "left" from the pings, in case the phone's own fence did not fire.
                if (prev is not null)
                {
                    var was = places.FirstOrDefault(pl => Metres(pl.Lat, pl.Lng, prev.Value.Lat, prev.Value.Lng) <= pl.RadiusM);
                    if (was is not null && inside is null && Metres(was.Lat, was.Lng, p.Lat, p.Lng) > was.RadiusM + 75 && Watched(was, at, zone))
                        await FenceExitAsync(c, alerts, circleId, was, p.Lat, p.Lng, at);
                }
                prev = (p.Lat, p.Lng, at.UtcDateTime);
                await c.ExecuteAsync(@"INSERT INTO last_location(id, circle_id, lat, lng, accuracy_m, place_name, at) VALUES (@circleId, @circleId, @Lat, @Lng, @acc, @name, @at)
                    ON CONFLICT (id) DO UPDATE SET lat=@Lat, lng=@Lng, accuracy_m=@acc, place_name=@name, at=@at WHERE last_location.at <= @at",
                    new { circleId, p.Lat, p.Lng, acc = (int?)p.Accuracy, name = inside?.Name, at });
            }

            if (req.Fence is { Event: "exit" } fence)
            {
                var place = places.FirstOrDefault(pl => pl.Id == fence.PlaceId);
                var at = fence.At ?? DateTimeOffset.UtcNow;
                var last = points.LastOrDefault();
                if (place is not null && Watched(place, at, zone))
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
        var ram = await c.ExecuteScalarAsync<string?>("SELECT name FROM ram_profile WHERE circle_id=@circleId", new { circleId }) ?? "Ram";
        var text = $"{ram}'s phone left {place.Name}";
        await c.ExecuteAsync(@"INSERT INTO event(id, circle_id, kind, at, by_name, by_role, text, data, ram_visible, ref_id)
            VALUES (@id, @circleId, 'fence_exit', @at, 'SamalaCare', 'system', @text, @data, 0, @placeId)",
            new { id = Ids.New(), circleId, at, text, data = System.Text.Json.JsonSerializer.Serialize(new { lat, lng, place = place.Name }), placeId = place.Id });
        alerts.Fire(circleId, "fence_exit", null, place.Name, at, lat, lng);
    }
}
