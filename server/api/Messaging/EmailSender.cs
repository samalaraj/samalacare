using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using SamalaCare.Api.Auth;

namespace SamalaCare.Api.Messaging;

/// <summary>Sends email through your own mail account (SMTP). Without settings, it only logs.</summary>
public class EmailSender(IOptions<EmailOptions> opt, ILogger<EmailSender> log)
{
    public bool IsDemo => string.IsNullOrWhiteSpace(opt.Value.Host);

    public async Task<bool> SendAsync(string to, string subject, string text)
    {
        var o = opt.Value;
        if (IsDemo)
        {
            log.LogInformation("[demo email, not sent] to {To}: {Subject}", OtpService.Mask("email", to), "(subject hidden)");
            return true;
        }
        try
        {
            var msg = new MimeMessage();
            msg.From.Add(new MailboxAddress(o.FromName, string.IsNullOrEmpty(o.From) ? o.User : o.From));
            msg.To.Add(MailboxAddress.Parse(to));
            msg.Subject = subject;
            msg.Body = new TextPart("plain") { Text = text };

            using var smtp = new SmtpClient();
            var security = o.Security.ToLowerInvariant() switch
            {
                "ssl" => SecureSocketOptions.SslOnConnect,
                "starttls" => SecureSocketOptions.StartTls,
                "none" => SecureSocketOptions.None,
                _ => SecureSocketOptions.Auto,
            };
            await smtp.ConnectAsync(o.Host, o.Port, security);
            if (!string.IsNullOrEmpty(o.User)) await smtp.AuthenticateAsync(o.User, o.Password);
            await smtp.SendAsync(msg);
            await smtp.DisconnectAsync(true);
            return true;
        }
        catch (Exception e)
        {
            log.LogError(e, "Email could not be sent");
            return false;
        }
    }
}
