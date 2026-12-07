# NEXVADORAQ HireHub — Play Store Upload Signing Setup

This guide prepares the upload key required by the manual GitHub Actions workflow at `.github/workflows/playstore-aab.yml`.

## Important before creating a key
- First check your own computer, backups, and any previous Android Studio release folder for an existing upload keystore.
- If this app has already been uploaded to Google Play, do not create a replacement key until you confirm the existing Play App Signing / upload-key arrangement in Play Console.
- Never commit a keystore, passwords, private key, or Base64 keystore data to this repository.
- Never paste passwords or secret values into ChatGPT, issues, or source files.

## Create a new upload keystore (only if no existing key is used)
On a trusted computer with Java JDK installed, open PowerShell and run:

```powershell
keytool -genkeypair -v -keystore "$HOME\nexvadoraq-upload-key.jks" -alias nexvadoraq-upload -keyalg RSA -keysize 2048 -validity 10000
```

Choose strong, unique passwords and store them securely in a password manager and an offline backup. Keep the keystore file safe. Do not lose it.

## Add GitHub Actions Secrets
Open: https://github.com/ashok16-cell/Nexvador/settings/secrets/actions

Create these repository Actions secrets:

1. `ANDROID_KEYSTORE_BASE64` — Base64 encoding of the keystore file.
2. `ANDROID_KEYSTORE_PASSWORD` — keystore password.
3. `ANDROID_KEY_ALIAS` — `nexvadoraq-upload` if you used the command above.
4. `ANDROID_KEY_PASSWORD` — key password.

To produce the Base64 value locally in PowerShell without uploading the keystore itself:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\nexvadoraq-upload-key.jks")) | Set-Clipboard
```

Paste the clipboard value directly into the GitHub Secret value field. Do not send it in chat or store it in the repository.

## Build
After all four required secrets exist, open:
https://github.com/ashok16-cell/Nexvador/actions/workflows/playstore-aab.yml

Choose **Run workflow**. The workflow should produce an artifact named `NEXVADORAQ-HireHub-PlayStore-AAB` if the signing and build steps succeed.

## What is not confirmed by this guide
- This guide does not create or upload a keystore for you.
- It does not confirm that the required GitHub secrets already exist.
- A successful GitHub build does not submit the AAB to Google Play.
- Google Play Console declarations, testing, review, and release remain separate steps.
