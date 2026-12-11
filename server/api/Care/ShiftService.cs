using Dapper;

namespace SamalaCare.Api.Care;

/// <summary>
/// Caregiver shift windows. Ram's information is on a caregiver's phone from 2 hours before
/// their shift starts until 1 hour after it ends, so they can sync at home and then work all day
/// with no internet. Outside that window PowerSync takes it off their phone.
/// </summary>
public static class ShiftWindow
{
    public static readonly TimeSpan Before = TimeSpan.FromHours(2);
    public static readonly TimeSpan After = TimeSpan.FromHours(1);
    private static readonly string[] DayKeys = { "sun", "mon", "tue", "wed", "thu", "fri", "sat" };

    public static TimeZoneInfo Zone(IConfiguration config)
    {
        try { return TimeZoneInfo.FindSystemTimeZoneById(config["App:TimeZone"] ?? "Asia/Kolkata"); }
        catch { return TimeZoneInfo.CreateCustomTimeZone("IST", TimeSpan.FromMinutes(330), "IST", "IST"); }
    }

    private static TimeSpan? Hm(string? s) =>
        TimeSpan.TryParse(s ?? "", out var t) && t >= TimeSpan.Zero && t < TimeSpan.FromDays(1) ? t : null;

    /// <summary>True if this moment is inside the caregiver's window. No hours set means always.</summary>
    public static bool Contains(string? start, string? end, string? days, DateTimeOffset at, TimeZoneInfo zone)
    {
        var s = Hm(start);
        var e = Hm(end);
        if (s is null || e is null) return true;
        var dayList = string.IsNullOrWhiteSpace(days) ? DayKeys : days.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var local = TimeZoneInfo.ConvertTime(at, zone);
        // Check the shift that started today and the one that started yesterday (night shifts).
        foreach (var back in new[] { 0, 1 })
        {
            var day = local.Date.AddDays(-back);
            if (!dayList.Contains(DayKeys[(int)day.DayOfWeek])) continue;
            var from = day + s.Value - Before;
            var to = day + e.Value + (e.Value <= s.Value ? TimeSpan.FromDays(1) : TimeSpan.Zero) + After;
            if (local.DateTime >= from && local.DateTime <= to) return true;
        }
        return false;
    }
}

/// <summary>Every minute: turns each caregiver's on_shift on or off.</summary>
public class ShiftService(Db db, IConfiguration config, ILogger<ShiftService> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        var zone = ShiftWindow.Zone(config);
        while (!stop.IsCancellationRequested)
        {
            try
            {
                await using var c = await db.OpenAsync();
                var rows = await c.QueryAsync<(string Id, string? ShiftStart, string? ShiftEnd, string? ShiftDays, int OnShift)>(
                    "SELECT id, shift_start, shift_end, shift_days, on_shift FROM membership WHERE role='caregiver' AND status <> 'removed'");
                var now = DateTimeOffset.UtcNow;
                foreach (var r in rows)
                {
                    var want = ShiftWindow.Contains(r.ShiftStart, r.ShiftEnd, r.ShiftDays, now, zone) ? 1 : 0;
                    if (want != r.OnShift)
                        await c.ExecuteAsync("UPDATE membership SET on_shift=@want WHERE id=@Id", new { want, r.Id });
                }
            }
            catch (Exception e) { log.LogWarning(e, "Shift check failed"); }
            try { await Task.Delay(TimeSpan.FromMinutes(1), stop); } catch (TaskCanceledException) { }
        }
    }
}
