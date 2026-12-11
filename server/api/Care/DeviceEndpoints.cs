using Dapper;
using SamalaCare.Api.Auth;

namespace SamalaCare.Api.Care;

public record DeviceReport(string Id, string? Platform, string? Model, string? OsVersion, double? RamGb, double? FreeGb, bool? Abi64, string? Tier, string? AppVersion, int? AiRuns, int? AiAvgMs, int? AiMaxMs);

/// <summary>Testers' phones (only with their yes): model, memory and how long the small AI takes, to set the minimum phone.</summary>
public static class DeviceEndpoints
{
    public static void Map(WebApplication app)
    {
        app.MapPost("/api/devices/report", async (DeviceReport r, HttpContext ctx, SessionService sessions, Db db) =>
        {
            var personId = await sessions.PersonAsync(ctx);
            if (personId is null) return Results.Unauthorized();
            if (string.IsNullOrWhiteSpace(r.Id) || r.Id.Length > 64) return Results.BadRequest(new { error = "bad id" });
            await using var c = await db.OpenAsync();
            await c.ExecuteAsync(@"INSERT INTO device_report(id, person_id, platform, model, os_version, ram_gb, free_gb, abi64, tier, app_version, ai_runs, ai_avg_ms, ai_max_ms, updated_at)
                VALUES (@Id, @personId, @Platform, @Model, @OsVersion, @RamGb, @FreeGb, @Abi64, @Tier, @AppVersion, @AiRuns, @AiAvgMs, @AiMaxMs, now())
                ON CONFLICT (id) DO UPDATE SET person_id=@personId, platform=@Platform, model=@Model, os_version=@OsVersion, ram_gb=@RamGb, free_gb=@FreeGb,
                  abi64=@Abi64, tier=@Tier, app_version=@AppVersion, ai_runs=@AiRuns, ai_avg_ms=@AiAvgMs, ai_max_ms=@AiMaxMs, updated_at=now()",
                new { r.Id, personId, r.Platform, r.Model, r.OsVersion, r.RamGb, r.FreeGb, r.Abi64, r.Tier, r.AppVersion, r.AiRuns, r.AiAvgMs, r.AiMaxMs });
            return Results.Ok(new { ok = true });
        });
    }
}

/// <summary>Every night: location history older than 30 days is deleted.</summary>
public class CleanupService(Db db, ILogger<CleanupService> log) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stop)
    {
        while (!stop.IsCancellationRequested)
        {
            try
            {
                await using var c = await db.OpenAsync();
                var n = await c.ExecuteAsync("DELETE FROM location_log WHERE at < now() - interval '30 days'");
                if (n > 0) log.LogInformation("Deleted {Count} old location points", n);
            }
            catch (Exception e) { log.LogWarning(e, "Cleanup failed"); }
            try { await Task.Delay(TimeSpan.FromHours(6), stop); } catch (TaskCanceledException) { }
        }
    }
}
