using SamalaCare.Api;
using SamalaCare.Api.Auth;
using SamalaCare.Api.Help;
using SamalaCare.Api.Care;
using SamalaCare.Api.Messaging;
using SamalaCare.Api.Sync;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<AppOptions>(builder.Configuration.GetSection("App"));
builder.Services.Configure<SmsOptions>(builder.Configuration.GetSection("Sms"));
builder.Services.Configure<EmailOptions>(builder.Configuration.GetSection("Email"));

builder.Services.AddSingleton<Db>();
builder.Services.AddSingleton<SigningKeys>();
builder.Services.AddSingleton<OtpService>();
builder.Services.AddSingleton<SessionService>();
builder.Services.AddSingleton<PinService>();
builder.Services.AddSingleton<SmsSender>();
builder.Services.AddSingleton<EmailSender>();
builder.Services.AddSingleton<AlertService>();
builder.Services.AddSingleton<UploadHandler>();
builder.Services.AddHttpClient();
builder.Services.AddHostedService<ShiftService>();
builder.Services.AddHostedService<TripService>();
builder.Services.AddHostedService<CleanupService>();

var origins = (builder.Configuration["App:AllowedOrigins"] ?? "")
    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
{
    if (origins.Length == 0 || origins.Contains("*")) p.AllowAnyOrigin(); else p.WithOrigins(origins);
    p.AllowAnyHeader().AllowAnyMethod();
}));

builder.Services.ConfigureHttpJsonOptions(o =>
{
    o.SerializerOptions.PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.SnakeCaseLower;
});

var app = builder.Build();

// Create or update the database tables on start.
await app.Services.GetRequiredService<Db>().MigrateAsync(app.Logger);
// Make sure a signing key exists before PowerSync asks for it.
app.Services.GetRequiredService<SigningKeys>();

app.UseCors();

app.MapGet("/api/health", async (Db db) =>
{
    await using var c = await db.OpenAsync();
    return Results.Ok(new { ok = true, time = DateTimeOffset.UtcNow });
});

// Public facts for the privacy page and the app's "Privacy and your data".
app.MapGet("/api/info", (Microsoft.Extensions.Options.IOptions<AppOptions> o) =>
    Results.Ok(new { product = o.Value.ProductName, @operator = o.Value.Operator, contact_email = o.Value.ContactEmail, location_days = 30 }));

app.MapGet("/.well-known/jwks.json", (SigningKeys keys) => Results.Json(keys.Jwks()));

AuthEndpoints.Map(app);
HelpEndpoints.Map(app);
MediaEndpoints.Map(app);
LocationEndpoints.Map(app);
DeskEndpoints.Map(app);
DeviceEndpoints.Map(app);
app.MapPost("/api/sync/upload", UploadHandler.Endpoint);

app.Run();

public partial class Program { }
