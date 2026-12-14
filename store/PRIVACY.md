# Panel Ferry privacy policy

Updated December 15, 2026

## Reading and importing

You can read as a guest. Panel Ferry requests the websites and publisher catalogs you choose. The original chapters feed requests recent titles, links and thumbnails from public listings. The publisher and its image hosts may see your IP address and use cookies in the publisher browser. If a web import uses the import service, the service receives the public URL and requests the content.

## Recognition and translation

The default scanner and translator run on your device. The device may download language models from the platform provider, Hugging Face or the Tesseract distribution. Those providers see the model requested and your IP address.

On Android, Google ML Kit collects device and app details, installation identifiers, language selections, recognized languages, input and output sizes, model events, performance and error data over HTTPS for diagnostics and usage analytics.

## Optional online AI

Online AI requires sign-in. AI Horde receives the chapter title, recognized text, nearby dialogue, previous translations and language choices. Volunteer server operators can read the submitted text. Panel Ferry uses anonymous access to AI Horde.

Context AI sends the chapter title, recognized text, nearby dialogue, previous translations and language choices to Cloudflare Workers AI. When you enter chapter notes or request a new translation of edited source text, the selected AI services receive that information. **All AI** can use both services. **Cloud image recognition** separately allows cropped artwork to go to Cloudflare. You can change these choices in **Settings → Translation**.

The Context AI relay verifies your Firebase sign-in. It keeps daily counts under a hash of the account ID and clears earlier counts on the next accepted request after the UTC day changes. The relay processes text, translations and crops in memory. Online providers manage their own systems and processing.

## Account and sync

Firebase Authentication processes your email address and password for sign-in, verification and recovery. Once verified, your account can sync reading settings, followed built-in titles, positions and bookmarks for catalog chapters. Firestore in Belgium stores this data under your user ID until account deletion. The operator manages a separate entitlement for the app owner.

Panel Ferry sends account requests over HTTPS. The mobile app protects the sign-in token with device storage. The web reader uses browser storage for its session, artwork, offline files and reading data. Sign out before giving someone else access to your device.

## Device storage and sharing

Imported images, private website links, saved corrections, offline chapters and translation history stay on the device until you remove them or clear storage. Use **Shelf → Remove** for a chapter or **Settings → Clear translation & OCR cache** for cached results. Your device may display chapter titles in notifications. When you save or share a chapter, the chosen destination receives the exported file.

Panel Ferry uses no advertising or in-app billing.

# Delete your Panel Ferry account

You can delete your cloud account from a web browser or the app. Open **Settings → Account** and sign in with the email you used for Panel Ferry. Choose **Sign in → Forgot password?** to request a password reset.

Select **Delete account**, enter your password again and confirm **Delete account**. If the connection breaks during deletion, sign in again and repeat those steps to finish.

## What gets deleted

On successful deletion, Panel Ferry erases synced settings, bookmarks, followed titles and reading positions and removes the Firebase sign-in account. For accounts with sync, an empty closed record with the former user ID stays in Firestore indefinitely to prevent older sessions from restoring deleted data.

## What stays on your device

Local chapters, corrections and downloads stay on each device. Remove chapters from **Shelf**, clear app or site storage and delete exported files separately where you saved them.
