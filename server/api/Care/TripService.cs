using Dapper;
using SamalaCare.Api.Messaging;

namespace SamalaCare.Api.Care;

/// <summary>
/// Every minute: a car trip ("In the car now") that has not reached its place 15 minutes after it
/// was due tells the family once. A trip still open 3 hours after it was due is closed.
/// </summary>
public class TripService(Db db, AlertService alerts, ILogger<TripService> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try
            {
                await using var c = await db.OpenAsync();
                await c.ExecuteAsync("UPDATE trip SET status='ended', ended_at=now() WHERE status IN ('on','late') AND due_at < now() - interval '3 hours'");
                var late = await c.QueryAsync<(string Id, string CircleId, string ToName)>(
                    "SELECT id, circle_id, to_name FROM trip WHERE status='on' AND due_at < now() - interval '15 minutes'");
                foreach (var t in late)
                {
                    var changed = await c.ExecuteAsync("UPDATE trip SET status='late' WHERE id=@Id AND status='on'", new { t.Id });
                    if (changed == 0) continue;
                    var ram = await c.ExecuteScalarAsync<string?>("SELECT name FROM ram_profile WHERE circle_id=@CircleId", new { t.CircleId }) ?? "your child";
                    var last = await c.QueryFirstOrDefaultAsync<(double Lat, double Lng)?>("SELECT lat, lng FROM last_location WHERE id=@CircleId", new { t.CircleId });
                    var at = DateTimeOffset.UtcNow;
                    await c.ExecuteAsync(@"INSERT INTO event(id, circle_id, kind, at, by_name, by_role, text, data, ram_visible, ref_id)
                        VALUES (@id, @CircleId, 'trip_late', @at, 'SamalaCare', 'system', @text, @data, 0, @Id)",
                        new { id = Ids.New(), t.CircleId, at, text = $"The car trip to {t.ToName} is taking longer than expected", data = System.Text.Json.JsonSerializer.Serialize(new { lat = last?.Lat, lng = last?.Lng, place = t.ToName }), t.Id });
                    alerts.Fire(t.CircleId, "trip_late", null, t.ToName, at, last?.Lat, last?.Lng);
                }
            }
            catch (Exception e) { log.LogWarning(e, "Trip check failed"); }
            try { await Task.Delay(TimeSpan.FromMinutes(1), stop); } catch (TaskCanceledException) { }
        }
    }
}
