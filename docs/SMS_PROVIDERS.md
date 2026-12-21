# Connecting your SMS providers

SamalaCare does not tie you to one SMS company. It sends a normal web request to whichever provider you already use, in the format that provider expects. You describe that format once in the `.env` file on the server.

SMS is used for:

| What | When |
|---|---|
| Sign-in codes | someone signs in with a mobile number |
| SOS alert | a parent opens Meltdown SOS (sent to the rest of the family) |
| Help alert | Ram presses "I need help" |
| Invite | a parent adds a family member |

When a phone has no internet, the app does not use your provider. It opens the phone's own SMS app with the alert already written, so the parent just presses Send.

## How to fill it in

Ask your provider (or look in their API documentation) for "send a single SMS". You need:

1. The **web address** to send to (`SMS1_URL`).
2. Whether it is **GET** or **POST** (`SMS1_METHOD`).
3. For POST, the **body** they expect (`SMS1_BODY`) and its type (`SMS1_CONTENT_TYPE`): `application/json` or `application/x-www-form-urlencoded`.
4. Any **headers**, such as an API key (`SMS1_HEADERS`). Separate several headers with `;;`.
5. Some word that appears in their reply only when sending worked, such as `success` (`SMS1_SUCCESS_CONTAINS`). Optional. Without it, any "200 OK" reply counts as sent.

In the address, body and headers you can use these placeholders. SamalaCare fills them in for each message:

| Placeholder | Becomes |
|---|---|
| `{to}` | the mobile number with country code, e.g. `+919876543210` |
| `{to_no_plus}` | the same without the plus, e.g. `919876543210` |
| `{message}` | the message text |
| `{template_id}` | the DLT template ID for this kind of message (from `SMS1_OTP_TEMPLATE_ID`, `SMS1_ALERT_TEMPLATE_ID` or `SMS1_INVITE_TEMPLATE_ID`) |
| `{sender}` | your sender ID (`SMS1_SENDER`), e.g. `SAMALA` |

Put values that contain spaces or braces inside single quotes in `.env`, as in the examples below.

Provider 2 (`SMS2_...`) is filled in the same way and is used only if provider 1 fails. Leave it empty if you have one provider.

After changing `.env`, set `SMS_MODE=http` and run `docker compose up -d` in the `deploy` folder.

## Example 1: a provider that uses a simple web address (GET)

Many Indian bulk SMS providers work like this:

```
SMS_MODE=http
SMS1_NAME=MyProvider
SMS1_METHOD=GET
SMS1_URL='https://api.myprovider.in/send?apikey=YOUR_KEY&sender={sender}&numbers={to_no_plus}&message={message}&template_id={template_id}'
SMS1_SENDER=SAMALA
SMS1_OTP_TEMPLATE_ID=1107xxxxxxxxxxxxxxx
SMS1_ALERT_TEMPLATE_ID=1107xxxxxxxxxxxxxxx
SMS1_INVITE_TEMPLATE_ID=1107xxxxxxxxxxxxxxx
SMS1_SUCCESS_CONTAINS=success
```

## Example 2: a provider that takes JSON (POST)

```
SMS_MODE=http
SMS1_NAME=MyProvider
SMS1_METHOD=POST
SMS1_URL=https://api.myprovider.in/v1/sms
SMS1_CONTENT_TYPE=application/json
SMS1_HEADERS='Authorization: Bearer YOUR_KEY'
SMS1_BODY='{"to":"{to_no_plus}","sender":"{sender}","text":"{message}","dlt_template_id":"{template_id}"}'
SMS1_SENDER=SAMALA
SMS1_OTP_TEMPLATE_ID=1107xxxxxxxxxxxxxxx
SMS1_ALERT_TEMPLATE_ID=1107xxxxxxxxxxxxxxx
SMS1_INVITE_TEMPLATE_ID=1107xxxxxxxxxxxxxxx
```

## Example 3: Twilio (international)

```
SMS_MODE=http
SMS1_NAME=Twilio
SMS1_METHOD=POST
SMS1_URL=https://api.twilio.com/2010-04-01/Accounts/YOUR_ACCOUNT_SID/Messages.json
SMS1_CONTENT_TYPE=application/x-www-form-urlencoded
SMS1_HEADERS='Authorization: Basic BASE64_OF_SID_COLON_TOKEN'
SMS1_BODY='To={to}&From={sender}&Body={message}'
SMS1_SENDER=+1XXXXXXXXXX
```

(`BASE64_OF_SID_COLON_TOKEN`: run `echo -n 'ACxxxx:yourtoken' | base64` and paste the result.)

## India: DLT templates

Every SMS in India must match a template registered on the DLT portal. Register these four texts with your provider, exactly as written (the parts in braces are the variable parts):

```
{code} is your SamalaCare code. It expires in {minutes} minutes. Do not share it.
SamalaCare: {who} opened SOS for {ram} at {time}. Open the app for the calm plan.
SamalaCare: {ram} pressed I need help at {time}. Please check on {ram}.
{who} added you to {ram}'s circle on SamalaCare. Sign in with this mobile number at {link}
```

If your approved wording differs, copy it into `.env` using the `Sms__OtpTemplate`, `Sms__SosTemplate`, `Sms__HelpTemplate` and `Sms__InviteTemplate` lines (see `.env.example`), keeping the brace words where the variable parts go. The SOS and help alerts share one template ID (`SMS1_ALERT_TEMPLATE_ID`); if your provider registered them separately, tell us and we will split them.

## Checking it works

1. Sign in on the browser app with your own mobile number. You should get the code by SMS.
2. See what happened on the server:

```bash
docker compose logs --tail 50 api
```

Every SMS attempt is also recorded in the database table `outbound_message`, with the provider's reply when it failed:

```bash
docker compose exec postgres psql -U samalacare -c "select created_at, provider, ok, error from outbound_message order by created_at desc limit 10;"
```
