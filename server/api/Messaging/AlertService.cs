using Dapper;
using Microsoft.Extensions.Options;

namespace SamalaCare.Api.Messaging;

/// <summary>
/// When an SOS or "I need help" reaches the server, text the people who asked to be told.
/// The phones themselves never depend on this: with no data, the phone opens a ready-to-send SMS.
/// </summary>
public class AlertService(Db db, SmsSender sms, IOptions<SmsOptions> smsOpt, IConfiguration config, ILogger<AlertService> log)
{
    private TimeZoneInfo Zone()
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(config["App:TimeZone"] ?? "Asia/Kolkata"); }
        catch { return TimeZoneInfo.CreateCustomTimeZone("IST", TimeSpan.FromMinutes(330), "IST", "IST"); }
    }

    public void Fire(string circleId, string kind, string? byPersonId, string? byName, DateTimeOffset at)
    {
        // Don't hold up the phone's upload; send in the background.
        _ = Task.Run(async () =>
        {
            try { await SendAsync(circleId, kind, byPersonId, byName, at); }
            catch (Exception e) { log.LogError(e, "Alert for circle {Circle} failed", circleId); }
        });
    }

    private async Task SendAsync(string circleId, string kind, string? byPersonId, string? byName, DateTimeOffset at)
    {
        // Old events arriving after a long time offline are not alerted again.
        if (at < DateTimeOffset.UtcNow.AddMinutes(-30)) return;

        await using var c = await db.OpenAsync();
        var ram = await c.ExecuteScalarAsync<string?>("SELECT name FROM ram_profile WHERE circle_id=@circleId LIMIT 1", new { circleId }) ?? "Ram";
        var people = await c.QueryAsync<(string? PersonId, string Phone)>(
            "SELECT person_id, phone FROM membership WHERE circle_id=@circleId AND status='active' AND alerts_on=1 AND phone IS NOT NULL AND role <> 'ram'",
            new { circleId });

        var time = TimeZoneInfo.ConvertTime(at, Zone()).ToString("h:mm tt");
        var text = (kind == "sos_open" ? smsOpt.Value.SosTemplate : smsOpt.Value.HelpTemplate)
            .Replace("{who}", byName ?? "Someone").Replace("{ram}", ram).Replace("{time}", time);

        foreach (var p in people)
        {
            if (p.PersonId == byPersonId) continue;
            await sms.SendAsync(p.Phone, text, SmsPurpose.Alert);
        }
    }
}
