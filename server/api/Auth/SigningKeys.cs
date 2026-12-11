using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace SamalaCare.Api.Auth;

/// <summary>
/// The key the API uses to sign short-lived sync tokens. PowerSync checks the
/// signature using the public half, published at /.well-known/jwks.json.
/// The key is created on first start and kept on disk.
/// </summary>
public class SigningKeys
{
    private readonly RSA _rsa;
    private readonly string _kid;
    private readonly AppOptions _opt;

    public SigningKeys(IOptions<AppOptions> opt, ILogger<SigningKeys> log)
    {
        _opt = opt.Value;
        _rsa = RSA.Create();
        var path = _opt.KeyPath;
        if (File.Exists(path))
        {
            var stored = JsonSerializer.Deserialize<StoredKey>(File.ReadAllText(path))!;
            _rsa.ImportRSAPrivateKey(Convert.FromBase64String(stored.Pkcs1), out _);
            _kid = stored.Kid;
        }
        else
        {
            _rsa.KeySize = 2048;
            _kid = "sc-" + Ids.Digits(8);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, JsonSerializer.Serialize(new StoredKey(_kid, Convert.ToBase64String(_rsa.ExportRSAPrivateKey()))));
            log.LogInformation("Created a new signing key at {Path}", path);
        }
    }

    private record StoredKey(string Kid, string Pkcs1);

    public object Jwks()
    {
        var p = _rsa.ExportParameters(false);
        return new
        {
            keys = new[]
            {
                new Dictionary<string, string>
                {
                    ["kty"] = "RSA", ["alg"] = "RS256", ["use"] = "sig", ["kid"] = _kid,
                    ["n"] = Base64UrlEncoder.Encode(p.Modulus), ["e"] = Base64UrlEncoder.Encode(p.Exponent),
                }
            }
        };
    }

    public (string Token, DateTimeOffset ExpiresAt) SyncToken(string personId)
    {
        var expires = DateTimeOffset.UtcNow.AddMinutes(60);
        var handler = new JsonWebTokenHandler();
        var token = handler.CreateToken(new SecurityTokenDescriptor
        {
            Subject = new System.Security.Claims.ClaimsIdentity(new[] { new System.Security.Claims.Claim("sub", personId) }),
            Audience = "powersync",
            Issuer = "samalacare-api",
            IssuedAt = DateTime.UtcNow,
            NotBefore = DateTime.UtcNow.AddSeconds(-30),
            Expires = expires.UtcDateTime,
            SigningCredentials = new SigningCredentials(new RsaSecurityKey(_rsa) { KeyId = _kid }, SecurityAlgorithms.RsaSha256),
        });
        return (token, expires);
    }
}
