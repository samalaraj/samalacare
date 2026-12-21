namespace SamalaCare.Api;

public class AppOptions
{
    /// <summary>Public address of the PowerSync service, as phones and browsers reach it.</summary>
    public string PowerSyncUrl { get; set; } = "http://localhost:8080";
    /// <summary>Public address of SamalaCare, used in invitation texts.</summary>
    public string PublicUrl { get; set; } = "";
    /// <summary>Where the signing key is kept. Must be on a persistent disk.</summary>
    public string KeyPath { get; set; } = "/data/keys/signing-key.json";
    public string AllowedOrigins { get; set; } = "*";
    /// <summary>
    /// Demo mode: sign-in codes are shown on screen instead of being sent.
    /// Only for trying the app before SMS and email are connected. Never for real families.
    /// </summary>
    public bool DemoCodes { get; set; }
    public string ProductName { get; set; } = "SamalaCare";
    /// <summary>Who runs this server, shown on the privacy page.</summary>
    public string Operator { get; set; } = "";
    /// <summary>Where families write to get a copy of their data or have it deleted.</summary>
    public string ContactEmail { get; set; } = "";
    public int OtpMinutes { get; set; } = 10;
}

public class SmsOptions
{
    /// <summary>demo | http</summary>
    public string Mode { get; set; } = "demo";
    /// <summary>One or more providers, tried in order (failover).</summary>
    public List<SmsProviderOptions> Providers { get; set; } = new();
    /// <summary>Message texts. Must match the templates registered on DLT in India.</summary>
    public string OtpTemplate { get; set; } = "{code} is your SamalaCare code. It expires in {minutes} minutes. Do not share it.";
    public string SosTemplate { get; set; } = "SamalaCare: {who} opened SOS for {ram} at {time}. Open the app for the calm plan.";
    public string HelpTemplate { get; set; } = "SamalaCare: {ram} pressed I need help at {time}. Please check on {ram}.";
    public string FenceTemplate { get; set; } = "SamalaCare: {ram}'s phone left {place} at {time}. Last seen: {map}";
    public string TripTemplate { get; set; } = "SamalaCare: the car trip to {place} with {ram} is taking longer than expected ({time}). Last seen: {map}";
    public string InviteTemplate { get; set; } = "{who} added you to {ram}'s circle on SamalaCare. Sign in with this mobile number at {link}";
}

public class SmsProviderOptions
{
    public string Name { get; set; } = "provider";
    /// <summary>Full URL. Placeholders: {to}, {to_no_plus}, {message}, {template_id}, {sender}</summary>
    public string Url { get; set; } = "";
    public string Method { get; set; } = "POST";
    /// <summary>Request body. Same placeholders. Leave empty for GET providers.</summary>
    public string Body { get; set; } = "";
    public string ContentType { get; set; } = "application/json";
    /// <summary>Extra headers, "Name: value" separated by ";;"</summary>
    public string Headers { get; set; } = "";
    public string Sender { get; set; } = "";
    public string OtpTemplateId { get; set; } = "";
    public string AlertTemplateId { get; set; } = "";
    public string InviteTemplateId { get; set; } = "";
    /// <summary>Text that must appear in the response for it to count as sent. Empty = any 2xx.</summary>
    public string SuccessContains { get; set; } = "";
}

public class EmailOptions
{
    public string Host { get; set; } = "";
    public int Port { get; set; } = 587;
    public string User { get; set; } = "";
    public string Password { get; set; } = "";
    public string From { get; set; } = "";
    public string FromName { get; set; } = "SamalaCare";
    /// <summary>auto | ssl | starttls | none</summary>
    public string Security { get; set; } = "auto";
}
