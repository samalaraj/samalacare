# SamalaCare deployment guide (phase 1)

This guide is written so that someone comfortable with a computer can follow it, step by step. Your helpers can do it in about two hours the first time.

There are three things to set up:

1. **The server.** One computer on the internet (Azure or your own) that runs everything: the database, the sync service, the middle layer and the browser version of the app.
2. **The Android app.** An install file (APK) that GitHub builds for you.
3. **The iPhone app.** GitHub builds it and sends it to TestFlight, Apple's testing app.

You can start in **demo mode**: sign-in codes show on the screen and no SMS or email is sent. That lets you and Ram try everything before connecting SMS and email.

---

## Part 1. Get a server

### Option A: Azure (recommended)

1. Sign in at https://portal.azure.com.
2. Choose **Create a resource**, then **Virtual machine**.
3. Fill in:
   - **Region:** Central India (keeps the data in India and close to you).
   - **Image:** Ubuntu Server 24.04 LTS.
   - **Size:** B2s (2 CPUs, 4 GB memory) is enough for testing. Use B2ms (8 GB) once more families join.
   - **Authentication:** SSH public key. Azure will let you download the key file. Keep it safe.
   - **Inbound ports:** allow SSH (22), HTTP (80) and HTTPS (443).
4. Under **Disks**, choose a 64 GB Premium SSD.
5. Click **Review + create**, then **Create**.
6. When it is ready, open the machine and note its **Public IP address**. Click the IP and set it to **Static** so it never changes.

### Option B: Your own server

Any Linux server with Ubuntu 22.04 or 24.04, at least 2 CPUs, 4 GB memory and 40 GB disk. It needs a fixed public IP address, and ports 80 and 443 open to the internet.

---

## Part 2. Point a web address at the server

Choose the address families will use, for example `care.yourcompany.in`.

At the company where you bought your domain (GoDaddy, Hostinger, Azure DNS and so on), add a DNS record:

| Type | Name | Value |
|---|---|---|
| A | `care` | the server's public IP address |

It can take from a few minutes to an hour to work. You can check by opening a command prompt and typing `ping care.yourcompany.in`. It should show the server's IP.

---

## Part 3. Install the software on the server

Connect to the server (your helper will know: `ssh azureuser@<IP>` with the key file). Then copy and paste these lines one block at a time.

**Install Docker:**

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
```

Log out and connect again so the change takes effect.

**Download SamalaCare:**

```bash
sudo mkdir -p /opt/samalacare && sudo chown $USER /opt/samalacare
git clone https://github.com/samalaraj/samalacare.git /opt/samalacare
cd /opt/samalacare/deploy
cp .env.example .env
```

---

## Part 4. Fill in the settings

Open the settings file:

```bash
nano .env
```

Change these lines (the file explains each one):

| Setting | What to put |
|---|---|
| `DOMAIN` | your address, e.g. `care.yourcompany.in` |
| `PUBLIC_URL` | the same with `https://` in front |
| `DB_PASSWORD` | a long random password. Run `openssl rand -hex 20` to make one |
| `POWERSYNC_DB_PASSWORD` | another long random password, made the same way |
| `DEMO_CODES` | `true` for testing (codes appear on screen). `false` for real families |
| `SMS_MODE` | `demo` for now. `http` once SMS is connected (see Part 7) |

Save with **Ctrl+O**, **Enter**, then **Ctrl+X**.

> Keep the `.env` file private. It holds your passwords. Never upload it to GitHub.

---

## Part 5. Start everything

```bash
docker compose up -d --build
```

The first time takes 5 to 10 minutes because it builds the app. When it finishes, check that all four parts are running:

```bash
docker compose ps
```

You should see `postgres`, `api`, `powersync` and `caddy`, all **Up** (or **running**).

Now open `https://care.yourcompany.in` in a browser. You should see the SamalaCare sign-in screen. The padlock in the address bar shows the https certificate was set up automatically.

**Quick health check:** open `https://care.yourcompany.in/api/health`. It should show `"ok":true`.

If something is wrong, look at the messages:

```bash
docker compose logs --tail 100 api
docker compose logs --tail 100 powersync
docker compose logs --tail 100 caddy
```

If you see **"address already in use"** for port 80 or 443, another website is already running on this server. Follow Part 5b below.

The most common problem is the web address not pointing at the server yet (Part 2). Caddy cannot get the certificate until it does. Wait, then run `docker compose restart caddy`.

### Part 5b. If the server already runs nginx (another website on the same server)

If `docker compose up` shows **"failed to bind host port 0.0.0.0:80: address already in use"**, another web server (usually nginx) is already using the web ports for another website. You don't need to stop it. SamalaCare can sit behind it: nginx keeps serving the other website, and passes everything for the SamalaCare address on to SamalaCare.

You still need SamalaCare's own address (for example `care.yourcompany.in`) pointing at this server (Part 2).

**0. Get the latest SamalaCare files** (they include the nginx file):

```bash
cd /opt/samalacare && git pull && cd deploy
```

**1. Tell SamalaCare to stay off ports 80 and 443.** Open `.env` (`nano .env`), go to the end, and add these three lines (if they are already there with a `#` in front, just remove the `#`):

```
SITE_ADDRESS=:80
HTTP_PORT=127.0.0.1:8088
HTTPS_PORT=127.0.0.1:8443
```

Save, then start again:

```bash
docker compose up -d --build
docker compose ps
```

All four parts should now be **Up**. SamalaCare is now listening only inside the server, on port 8088. You can check: `curl http://127.0.0.1:8088/api/health` should show `"ok":true`.

**2. Add SamalaCare to nginx.** Copy the ready-made nginx file and put your address in it:

```bash
sudo cp /opt/samalacare/deploy/nginx/samalacare.conf /etc/nginx/sites-available/samalacare
sudo sed -i 's/care.example.in/care.yourcompany.in/' /etc/nginx/sites-available/samalacare
sudo ln -s /etc/nginx/sites-available/samalacare /etc/nginx/sites-enabled/samalacare
sudo nginx -t
```

(Put your real address in place of `care.yourcompany.in`. If your server has no `sites-available` folder, copy the file to `/etc/nginx/conf.d/samalacare.conf` instead and skip the `ln` line.)

`nginx -t` must say **syntax is ok** and **test is successful**. If it complains about `[::]:80`, delete the line `listen [::]:80;` from the file and try again. Then load it. This does not interrupt the other website:

```bash
sudo systemctl reload nginx
```

**3. Turn on https with a free certificate (certbot).**

```bash
sudo apt install -y certbot python3-certbot-nginx     # skip if certbot is already installed
sudo certbot --nginx -d care.yourcompany.in
```

Give an email when asked and agree to the terms. Certbot adds https to the SamalaCare part of nginx only, and renews it by itself.

**4. Check.** Open `https://care.yourcompany.in/api/health` (it should show `"ok":true`), then `https://care.yourcompany.in` for the sign-in screen. Also open the other website to confirm it is still fine.

From here on, continue with Part 6. When updating later (Part 10), the same commands work. Nothing in nginx needs to change.

---

## Part 6. The small AI model (optional)

The app understands what you say with a built-in reader that always works. It can also use a small AI, Google's **Gemma 3 1B**, which runs on the device itself, works offline and is free:

- **Android phones:** newer phones (about 6 GB memory or more, Android 11 or later).
- **Browsers on a computer:** Chrome or Edge on a computer that supports WebGPU (most laptops from the last few years).
- iPhone comes in a later phase.

Each phone or browser downloads its model from your server once. The phone and browser versions are two different files:

| For | File to download from Hugging Face | Save it on the server as | Size |
|---|---|---|---|
| Android | `gemma3-1b-it-int4.litertlm` | `deploy/models/samalacare-model.litertlm` | about 530 MB |
| Browser | `gemma3-1b-it-int4-web.task` | `deploy/models/samalacare-model-web.task` | about 700 MB |

1. Create a free account at https://huggingface.co and open https://huggingface.co/litert-community/Gemma3-1B-IT
2. Click to **accept Google's Gemma terms** (needed once).
3. Under **Files**, download the two files above, and copy them to the server into `/opt/samalacare/deploy/models/` with the exact new names.
   From your computer: `scp gemma3-1b-it-int4-web.task azureuser@<IP>:/opt/samalacare/deploy/models/samalacare-model-web.task`

No restart is needed. In the app, go to **More**, then **Small AI on this phone** (or **Small AI in this browser**), and tap **Download**.

If you skip this step, everything still works with the built-in reader.

---

## Part 7. Connect real SMS and email (when you are ready)

### Email (your own mail account)

In `.env`:

```
SMTP_HOST=smtp.gmail.com          # or smtp.office365.com for Microsoft 365
SMTP_PORT=587
SMTP_USER=you@yourcompany.in
SMTP_PASSWORD=the-app-password
SMTP_FROM=SamalaCare <you@yourcompany.in>
```

For Gmail or Google Workspace, create an **app password** at https://myaccount.google.com/apppasswords (two-step verification must be on) and use it instead of your normal password.

### SMS (your existing providers)

See [SMS_PROVIDERS.md](SMS_PROVIDERS.md). In short: you put your provider's web address and message format into `.env`, set `SMS_MODE=http`, and the app uses provider 1, falling back to provider 2 if provider 1 fails.

**India (DLT):** the four message texts must be registered with your provider as DLT templates, word for word. The texts are in `.env.example` (lines starting `# Sms__`). Put the template IDs your provider gives you into `SMS1_OTP_TEMPLATE_ID`, `SMS1_ALERT_TEMPLATE_ID` and `SMS1_INVITE_TEMPLATE_ID`.

### Turn off demo mode

When SMS and email both work, set `DEMO_CODES=false`. Then apply the changes:

```bash
docker compose up -d
```

---

## Part 8. Build the Android app

GitHub builds the app for you. This needs to be done once in the GitHub website.

1. Open the repository on GitHub, then **Settings**, then **Secrets and variables**, then **Actions**, then the **Variables** tab.
2. Click **New repository variable**. Name: `SERVER_URL`. Value: `https://care.yourcompany.in`.
3. Go to the **Actions** tab, choose **Android app** on the left, then **Run workflow**.
4. After about 15 to 20 minutes, open the finished run. At the bottom under **Artifacts**, download **SamalaCare-android**. It is a zip file with the `.apk` inside.
5. Send the `.apk` to the Android phone (WhatsApp to yourself, Google Drive, or a USB cable). Tap it on the phone. Android will ask you to allow installing from this source. Allow it, then tap **Install**.

**Updates:** run the workflow again and install the new APK over the old one. Data stays.

**Signing key (for the Play Store later):** the testing APK is signed with a test key. Before publishing on the Play Store, your helper creates a real key and adds it as the secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`. Not needed for testing.

---

## Part 9. Build the iPhone app (TestFlight)

### One-time setup (about 30 minutes)

**a. Create the app in App Store Connect**

1. Sign in at https://appstoreconnect.apple.com.
2. **Apps**, then the **+** button, then **New App**.
3. Platform: iOS. Name: SamalaCare (or another name if this one is taken). Language: English (India).
4. **Bundle ID:** if `com.samalacare.app` is not in the list, open https://developer.apple.com/account/resources/identifiers in another tab, click **+**, choose **App IDs**, then **App**, enter the description `SamalaCare` and the bundle ID `com.samalacare.app`, then **Continue** and **Register**. Come back and pick it.
   If you need a different bundle ID, add a GitHub variable `IOS_BUNDLE_ID` with it.
5. SKU: `samalacare`. Click **Create**.

**b. Create an API key so GitHub can upload builds**

1. In App Store Connect: **Users and Access**, then **Integrations**, then **App Store Connect API**, then **Team Keys**.
2. Click **+**. Name: `GitHub`. Access: **App Manager**. Click **Generate**.
3. Note the **Issuer ID** (shown above the list) and the **Key ID**.
4. Click **Download API Key**. You get a file ending in `.p8`. You can only download it once, so keep it safe.

**c. Find your Team ID**

At https://developer.apple.com/account, scroll to **Membership details**. Note the **Team ID** (10 letters and numbers).

**d. Add them to GitHub**

In the repository: **Settings**, then **Secrets and variables**, then **Actions**.

On the **Secrets** tab, add four secrets:

| Name | Value |
|---|---|
| `APPLE_TEAM_ID` | your Team ID |
| `ASC_KEY_ID` | the Key ID |
| `ASC_ISSUER_ID` | the Issuer ID |
| `ASC_KEY_P8` | open the `.p8` file in Notepad and paste all of it, including the BEGIN and END lines |

On the **Variables** tab, make sure `SERVER_URL` is there (from Part 8).

### Each build

1. **Actions** tab, choose **iPhone app (TestFlight)**, then **Run workflow**.
2. It takes about 30 to 40 minutes. Apple then processes the build for another 10 to 30 minutes.
3. In App Store Connect, open the app, then **TestFlight**. The build appears there. The first time, answer the export compliance question: the app uses only standard encryption (https), so choose **None of the algorithms mentioned above**.
4. Under **Internal Testing**, create a group, add yourself (and anyone in your Apple team), and add the build.
5. On the iPhone, install **TestFlight** from the App Store. You get an email invitation. Open it and tap **Install**.

**On the iPhone:** voice uses Apple's own speech recognition. On iPhones with about 6 GB of memory or more (iPhone 13 Pro, 14, 15 and newer), More → Small AI downloads the same small AI as Android (about 550 MB, over Wi-Fi). Other iPhones use the built-in reader, which works fully offline.

---

## Part 10. Day-to-day care of the server

### Back up the data

A backup script is included. Run it once to try it:

```bash
cd /opt/samalacare/deploy && ./backup.sh
```

To back up every night at 2 am, type `crontab -e` and add this line:

```
0 2 * * * cd /opt/samalacare/deploy && ./backup.sh >> backups/backup.log 2>&1
```

It keeps the last 14 backups in `deploy/backups/`. Also copy them off the server now and then. On Azure, you can also turn on **Backup** for the virtual machine in the portal, which saves the whole machine every day.

**To restore** a backup onto a fresh server (after Part 5, before anyone uses it):

```bash
docker compose stop api powersync
gunzip -c backups/<file>.sql.gz | docker compose exec -T postgres psql -U samalacare -d samalacare
docker compose start api powersync
```

### Update to a new version

When we deliver a new phase:

```bash
cd /opt/samalacare
./deploy/backup.sh
git pull
cd deploy && docker compose up -d --build
docker compose restart powersync
```

Database changes apply automatically when the middle layer starts. PowerSync is restarted after it, so it
picks up any change to what each phone receives (`server/powersync/sync-config.yaml`).

### Things worth knowing

- **Restart everything:** `docker compose restart`
- **Stop everything:** `docker compose down` (data is kept)
- **Never run** `docker compose down -v`. The `-v` deletes all data.
- The https certificate renews itself.
- The server's signing key (which keeps people signed in) is kept in the `apikeys` volume. If it is lost, everyone simply signs in again.

---

## Part 11. Google Play internal testing (for the pilot families)

Internal testing lets up to 100 people you invite install SamalaCare from Google Play, with automatic updates. It works straight away on a new developer account. A public release (Production) needs a closed test with 12 testers for 14 days first; that is not needed for the pilot.

### a. Make your own signing key (once, about 5 minutes)

Every Play Store build must be signed with the same key, for ever. Run this on your server (it uses Docker, which is already there):

```bash
mkdir -p ~/samalacare-key && cd ~/samalacare-key
docker run --rm -it -v "$PWD":/k -w /k eclipse-temurin:17 keytool -genkeypair -v \
  -keystore samalacare-upload.keystore -alias samalacare -keyalg RSA -keysize 2048 -validity 10000
```

It asks for a password (type one you will keep, twice) and your name and organisation (any answers are fine). Then:

```bash
base64 -w0 samalacare-upload.keystore > keystore-base64.txt
cat keystore-base64.txt
```

**Keep `samalacare-upload.keystore` and the password safe, with a copy off the server** (for example on a USB stick). Without them you cannot update the app on Google Play.

### b. Add the key to GitHub

Repository **Settings**, then **Secrets and variables**, then **Actions**, **Secrets** tab, **New repository secret**:

| Name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the long text that `cat keystore-base64.txt` printed |
| `ANDROID_KEYSTORE_PASSWORD` | the password you typed |
| `ANDROID_KEY_ALIAS` | `samalacare` |
| `ANDROID_KEY_PASSWORD` | the same password |

From the next build on, each Android run makes two files: the usual APK, and `SamalaCare-android-v<version>-build<number>-playstore` (an `.aab` file inside a zip).

**Note:** phones that have the earlier test APK installed must uninstall it once before installing a build signed with your key. Nothing is lost: sign in again and everything comes back from the server.

### c. Create the app in Google Play Console

1. Go to https://play.google.com/console and create a developer account if you don't have one (one-time fee, identity check by Google, which can take a few days).
2. **Create app**. Name: SamalaCare. Default language: English (United Kingdom). App. Free. Tick the declarations, then **Create app**.
3. **Testing**, then **Internal testing**, then **Create new release**.
4. If asked about app signing, choose **Use Google-generated key** (Play App Signing). Your key from part a is then your "upload key".
5. Upload the `-playstore.aab` file (unzip the download from GitHub first). Release name: the version, for example 0.6.0 (18). **Save**, then **Review release**, then **Start rollout to Internal testing**.
6. **Testers** tab: create an email list with the pilot families' Gmail addresses. Copy the **join link** and send it to them.
7. Google asks you to fill in **App content** (privacy policy, data safety, target audience, content rating). Use:
   - Privacy policy URL: `https://care.revalerp.com/privacy`
   - Data safety: collects name, phone number, email (optional), approximate and precise location (optional, only if a parent turns it on), photos and videos (only those the family adds), app activity (the family's own entries). Data is encrypted in transit. Users can ask for deletion (by email, the address shown in the app under More).
   - Target audience: 18 and over (the app is used by parents and carers; the cared-for person's phone is set up by them).
   - Ads: no ads.

### Each new version

When a new build is ready, open Internal testing, **Create new release**, upload the new `-playstore.aab`, and roll out. Families get the update automatically from Google Play.
