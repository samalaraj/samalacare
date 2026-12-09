using System.Text;
using Dapper;
using Microsoft.Extensions.Options;
using SamalaCare.Api.Auth;

namespace SamalaCare.Api.Messaging;

public enum SmsPurpose { Otp, Alert, Invite }

/// <summary>
/// The SMS adapter. It plugs into your existing SMS providers through plain HTTP
/// settings (no code change per provider), and tries the next provider if one fails.
/// In "demo" mode nothing is sent; messages are written to the log instead.
/// </summary>
public class SmsSender(IOptions<SmsOptions> opt, IHttpClientFactory http, Db db, ILogger<SmsSender> log)
{
    private List<SmsProviderOptions> Providers => opt.Value.Providers.Where(p => !string.IsNullOrWhiteSpace(p.Url)).ToList();

    public bool IsDemo => !string.Equals(opt.Value.Mode, "http", StringComparison.OrdinalIgnoreCase) || Providers.Count == 0;

    public async Task<bool> SendAsync(string to, string message, SmsPurpose purpose)
    {
        if (IsDemo)
        {
            log.LogInformation("[demo SMS, not sent] to {To}: {Message}", OtpService.Mask("mobile", to), purpose == SmsPurpose.Otp ? "(code hidden)" : message);
            await Record(to, purpose, "demo", true, null);
            return true;
        }

        foreach (var p in Providers)
        {
            try
            {
                var templateId = purpose switch
                {
                    SmsPurpose.Otp => p.OtpTemplateId,
                    SmsPurpose.Alert => p.AlertTemplateId,
                    _ => p.InviteTemplateId,
                };
                string Fill(string s, bool forUrl) => s
                    .Replace("{to}", Enc(to, forUrl, p.ContentType))
                    .Replace("{to_no_plus}", Enc(to.TrimStart('+'), forUrl, p.ContentType))
                    .Replace("{message}", Enc(message, forUrl, p.ContentType))
                    .Replace("{template_id}", Enc(templateId, forUrl, p.ContentType))
                    .Replace("{sender}", Enc(p.Sender, forUrl, p.ContentType));

                var req = new HttpRequestMessage(new HttpMethod(p.Method.ToUpperInvariant()), Fill(p.Url, true));
                if (!string.IsNullOrEmpty(p.Body))
                    req.Content = new StringContent(Fill(p.Body, false), Encoding.UTF8, p.ContentType);
                foreach (var h in p.Headers.Split(";;", StringSplitOptions.RemoveEmptyEntries))
                {
                    var i = h.IndexOf(':');
                    if (i > 0) req.Headers.TryAddWithoutValidation(h[..i].Trim(), h[(i + 1)..].Trim());
                }

                using var client = http.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(15);
                var res = await client.SendAsync(req);
                var body = await res.Content.ReadAsStringAsync();
                var ok = res.IsSuccessStatusCode && (string.IsNullOrEmpty(p.SuccessContains) || body.Contains(p.SuccessContains, StringComparison.OrdinalIgnoreCase));
                await Record(to, purpose, p.Name, ok, ok ? null : $"{(int)res.StatusCode}: {Trim(body)}");
                if (ok) return true;
                log.LogWarning("SMS provider {Name} failed ({Status}), trying next", p.Name, (int)res.StatusCode);
            }
            catch (Exception e)
            {
                await Record(to, purpose, p.Name, false, e.Message);
                log.LogWarning(e, "SMS provider {Name} failed, trying next", p.Name);
            }
        }
        return false;
    }

    private static string Enc(string s, bool forUrl, string contentType)
    {
        if (forUrl) return Uri.EscapeDataString(s);
        if (contentType.Contains("json")) return System.Text.Json.JsonEncodedText.Encode(s).ToString();
        if (contentType.Contains("form")) return Uri.EscapeDataString(s);
        return s;
    }

    private static string Trim(string s) => s.Length > 300 ? s[..300] : s;

    private async Task Record(string to, SmsPurpose purpose, string provider, bool ok, string? error)
    {
        try
        {
            await using var c = await db.OpenAsync();
            await c.ExecuteAsync("INSERT INTO outbound_message(channel, to_masked, purpose, provider, ok, error) VALUES ('sms', @m, @p, @provider, @ok, @error)",
                new { m = OtpService.Mask("mobile", to), p = purpose.ToString().ToLowerInvariant(), provider, ok, error });
        }
        catch (Exception e) { log.LogWarning(e, "Could not record outbound SMS"); }
    }
}
