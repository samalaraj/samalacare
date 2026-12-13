using System.Security.Cryptography;
using Dapper;

namespace SamalaCare.Api.Auth;

/// <summary>Quick log-in PIN (4 to 6 digits). Hashed with PBKDF2; five wrong tries lock it for 15 minutes.</summary>
public class PinService(Db db)
{
    public const int MaxTries = 5;

    public static bool Valid(string? pin) => pin is { Length: >= 4 and <= 6 } && pin.All(char.IsAsciiDigit);

    private static string Hash(string pin, byte[]? salt = null)
    {
        salt ??= RandomNumberGenerator.GetBytes(16);
        var key = Rfc2898DeriveBytes.Pbkdf2(pin, salt, 150_000, HashAlgorithmName.SHA256, 32);
        return $"{Convert.ToBase64String(salt)}.{Convert.ToBase64String(key)}";
    }

    private static bool Matches(string pin, string stored)
    {
        var parts = stored.Split('.');
        if (parts.Length != 2) return false;
        var expected = Convert.FromBase64String(parts[1]);
        var key = Rfc2898DeriveBytes.Pbkdf2(pin, Convert.FromBase64String(parts[0]), 150_000, HashAlgorithmName.SHA256, 32);
        return CryptographicOperations.FixedTimeEquals(key, expected);
    }

    public async Task SetAsync(string personId, string pin)
    {
        await using var c = await db.OpenAsync();
        await c.ExecuteAsync(
            """
            INSERT INTO person_pin(person_id, pin_hash) VALUES (@personId, @hash)
            ON CONFLICT (person_id) DO UPDATE SET pin_hash=EXCLUDED.pin_hash, failed=0, locked_until=NULL, updated_at=now()
            """, new { personId, hash = Hash(pin) });
    }

    public async Task<bool> HasPinAsync(string personId)
    {
        await using var c = await db.OpenAsync();
        return await c.ExecuteScalarAsync<bool>("SELECT EXISTS(SELECT 1 FROM person_pin WHERE person_id=@personId)", new { personId });
    }

    /// <summary>Checks the PIN. Returns null when it matches, otherwise a message for the person.</summary>
    public async Task<string?> CheckAsync(string personId, string pin)
    {
        await using var c = await db.OpenAsync();
        var row = await c.QueryFirstOrDefaultAsync<(string PinHash, int Failed, DateTimeOffset? LockedUntil)>(
            "SELECT pin_hash, failed, locked_until FROM person_pin WHERE person_id=@personId", new { personId });
        if (row.PinHash is null) return "No PIN is set for this account yet. Use a code instead.";
        if (row.LockedUntil is { } until && until > DateTimeOffset.UtcNow)
            return "Too many wrong tries. Use a code instead, or try the PIN again in 15 minutes.";
        if (Valid(pin) && Matches(pin, row.PinHash))
        {
            await c.ExecuteAsync("UPDATE person_pin SET failed=0, locked_until=NULL WHERE person_id=@personId", new { personId });
            return null;
        }
        var failed = row.Failed + 1;
        if (failed >= MaxTries)
        {
            await c.ExecuteAsync("UPDATE person_pin SET failed=0, locked_until=now() + interval '15 minutes' WHERE person_id=@personId", new { personId });
            return "Too many wrong tries. Use a code instead, or try the PIN again in 15 minutes.";
        }
        await c.ExecuteAsync("UPDATE person_pin SET failed=@failed, locked_until=NULL WHERE person_id=@personId", new { personId, failed });
        var left = MaxTries - failed;
        return $"That PIN didn't match. {left} {(left == 1 ? "try" : "tries")} left before it locks for 15 minutes.";
    }
}
