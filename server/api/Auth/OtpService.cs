using System.Text.RegularExpressions;
using Dapper;
using Microsoft.Extensions.Options;
using SamalaCare.Api.Messaging;

namespace SamalaCare.Api.Auth;

public record OtpStart(bool Ok, string? Error, string? DemoCode, string? SentTo);

/// <summary>One-time codes by SMS or email. Only a hash of each code is stored.</summary>
public class OtpService(Db db, SmsSender sms, EmailSender email, IOptions<AppOptions> app, IOptions<SmsOptions> smsOpt)
{
    public static string? NormaliseMobile(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var digits = Regex.Replace(raw, "[^0-9+]", "");
        if (digits.StartsWith("00")) digits = "+" + digits[2..];
        if (!digits.StartsWith('+'))
        {
            digits = digits.TrimStart('0');
            if (digits.Length == 10) digits = "+91" + digits;       // India by default
            else if (digits.Length == 12 && digits.StartsWith("91")) digits = "+" + digits;
            else digits = "+" + digits;
        }
        return Regex.IsMatch(digits, @"^\+[1-9][0-9]{7,14}$") ? digits : null;
    }

    public static string? NormaliseEmail(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var e = raw.Trim().ToLowerInvariant();
        return Regex.IsMatch(e, @"^[^@\s]+@[^@\s]+\.[^@\s]+$") ? e : null;
    }

    public static string Mask(string kind, string value)
    {
        if (kind == "mobile")
            return value.Length > 7 ? value[..5] + "•••••" + value[^3..] : value;
        var at = value.IndexOf('@');
        return at > 1 ? value[0] + "•••" + value[(at - 1)..] : value;
    }

    public async Task<OtpStart> StartAsync(string kind, string value, string purpose, string? personId)
    {
        await using var c = await db.OpenAsync();
        var recent = await c.ExecuteScalarAsync<int>(
            "SELECT count(*) FROM otp_challenge WHERE kind=@kind AND value=@value AND created_at > now() - interval '1 hour'",
            new { kind, value });
        if (recent >= 6) return new OtpStart(false, "Too many codes. Please wait an hour and try again.", null, null);

        var code = Ids.Digits(6);
        var minutes = app.Value.OtpMinutes;
        await c.ExecuteAsync(
            "INSERT INTO otp_challenge(id, kind, value, purpose, person_id, code_hash, expires_at) VALUES (@id,@kind,@value,@purpose,@personId,@hash, now() + make_interval(mins => @minutes))",
            new { id = Ids.New(), kind, value, purpose, personId, hash = Ids.Hash(value + ":" + code), minutes });

        bool sent;
        if (kind == "mobile")
        {
            var text = smsOpt.Value.OtpTemplate.Replace("{code}", code).Replace("{minutes}", minutes.ToString());
            sent = await sms.SendAsync(value, text, SmsPurpose.Otp);
        }
        else
        {
            sent = await email.SendAsync(value, $"{code} is your SamalaCare code",
                $"Your SamalaCare code is {code}.\n\nIt expires in {minutes} minutes. If you did not ask for it, you can ignore this email.");
        }

        var demo = app.Value.DemoCodes && (kind == "mobile" ? sms.IsDemo : email.IsDemo);
        if (!sent && !demo) return new OtpStart(false, "We couldn't send the code just now. Please try again in a minute.", null, null);
        return new OtpStart(true, null, demo ? code : null, Mask(kind, value));
    }

    /// <summary>Checks a code. Returns true once, then the code is used up.</summary>
    public async Task<bool> VerifyAsync(string kind, string value, string purpose, string code)
    {
        await using var c = await db.OpenAsync();
        var row = await c.QueryFirstOrDefaultAsync<(string Id, string CodeHash, int Attempts)>(
            "SELECT id, code_hash, attempts FROM otp_challenge WHERE kind=@kind AND value=@value AND purpose=@purpose AND used_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1",
            new { kind, value, purpose });
        if (row.Id is null || row.Attempts >= 5) return false;
        var ok = row.CodeHash == Ids.Hash(value + ":" + (code ?? "").Trim());
        await c.ExecuteAsync(ok
            ? "UPDATE otp_challenge SET used_at = now() WHERE id=@Id"
            : "UPDATE otp_challenge SET attempts = attempts + 1 WHERE id=@Id", new { row.Id });
        return ok;
    }
}
