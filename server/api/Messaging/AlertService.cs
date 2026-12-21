using Dapper;
using Microsoft.Extensions.Options;

namespace SamalaCare.Api.Messaging;

/// <summary>
/// When an SOS, "I need help" or a safe-place alert reaches the server: text the people who asked
/// to be told, and put it on the support desk's list. The phones never depend on this: with no
/// data, the phone opens a ready-to-send SMS instead.
/// </summary>
public class AlertService(Db db, SmsSender sms, IOptions<SmsOptions> smsOpt, IConfiguration config, ILogger<AlertService> log)
{
    private TimeZoneInfo Zone()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(config["App:TimeZone"] ?? "Asia/Kolkata"); }
        catch { return TimeZoneInfo.CreateCustomTimeZone("IST", TimeSpan.FromMinutes(330), "IST", "IST"); }
    }

    /// <summary>kind: sos_open | ram_help | fence_exit | trip_late. For fence_exit, byName is the place's name.</summary>
    public void Fire(string circleId, string kind, string? byPersonId, string? byName, DateTimeOffset at, double? lat = null, double? lng = null)
    {
        // Don't hold up the phone's upload; send in the background.
        _ = Task.Run(async () =>
        {
            try { await SendAsync(circleId, kind, byPersonId, byName, at, lat, lng); }
            catch (Exception e) { log.LogError(e, "Alert for circle {Circle} failed", circleId); }
        });
    }

    private async Task SendAsync(string circleId, string kind, string? byPersonId, string? byName, DateTimeOffset at, double? lat, double? lng)
    {
        // Old events arriving after a long time offline are not alerted again.
        if (at < DateTimeOffset.UtcNow.AddMinutes(-30)) return;

        await using var c = await db.OpenAsync();
        var child = await c.QueryFirstOrDefaultAsync<(string? Name, string? Pronoun)?>("SELECT name, pronoun FROM ram_profile WHERE circle_id=@circleId LIMIT 1", new { circleId });
        var ram = child?.Name ?? "your child";
        // An operator's own wording may use the child's pronouns: {he} {him} {his}.
        var (he, him, his) = child?.Pronoun switch { "he" => ("he", "him", "his"), "she" => ("she", "her", "her"), _ => ("they", "them", "their") };
        var time = TimeZoneInfo.ConvertTime(at, Zone()).ToString("h:mm tt");
        var map = lat is not null && lng is not null ? $"https://maps.google.com/?q={lat:0.######},{lng:0.######}" : "";
        var template = kind switch
        {
            "sos_open" => smsOpt.Value.SosTemplate,
            "fence_exit" => smsOpt.Value.FenceTemplate,
            "trip_late" => smsOpt.Value.TripTemplate,
            _ => smsOpt.Value.HelpTemplate,
        };
        var text = template.Replace("{who}", byName ?? "Someone").Replace("{ram}", ram).Replace("{him}", him).Replace("{his}", his).Replace("{he}", he).Replace("{time}", time)
            .Replace("{place}", byName ?? "a safe place").Replace("{map}", map).Trim();

        // The support desk sees every alert straight away.
        var deskText = kind switch
        {
            "sos_open" => $"SOS opened for {ram} by {byName ?? "someone"}",
            "fence_exit" => $"{ram}'s phone left {byName ?? "a safe place"}",
            "trip_late" => $"The car trip to {byName ?? "a place"} with {ram} is taking longer than expected",
            _ => $"{ram} pressed \"I need help\"",
        };
        await c.ExecuteAsync("INSERT INTO desk_alert(id, circle_id, kind, text, lat, lng, created_at) VALUES (@id, @circleId, @kind, @deskText, @lat, @lng, @at)",
            new { id = Ids.New(), circleId, kind, deskText, lat, lng, at });

        var people = await c.QueryAsync<(string? PersonId, string Phone)>(
            "SELECT person_id, phone FROM membership WHERE circle_id=@circleId AND status='active' AND alerts_on=1 AND phone IS NOT NULL AND role <> 'ram'",
            new { circleId });
        foreach (var p in people)
        {
            if (p.PersonId == byPersonId) continue;
            await sms.SendAsync(p.Phone, text, SmsPurpose.Alert);
        }
    }
}
