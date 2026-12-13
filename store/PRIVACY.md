# Panel Ferry privacy notice

Panel Ferry requests the website or publisher catalog you choose. The publisher and its image hosts receive the requests required to show that content and may see your IP address or use cookies in the publisher browser.

Recognition and the default translator run on your device. Android includes its primary ML Kit recognition models. Its translation engine automatically fetches and caches the models it needs. Model downloads tell the platform provider, Hugging Face or the Tesseract distribution which model the device requests. The app stores imported images, offline chapters, corrections, OCR results and translation history on the device.

## Optional Firebase account

Guest reading works without an account. The original chapters feed requests recent titles, episode links and thumbnails from public publisher listings.

If you create an account, Firebase Authentication processes your email address and password for sign-in, verification and password recovery. Firestore in Belgium stores a versioned record identified by your Firebase user ID. It contains followed starter series, reading preferences, and positions and bookmarks for public chapters from the built-in catalog. Sync leaves artwork, translated text, custom feed addresses and arbitrary pasted websites on the device. Your verified account controls access to its sync document.

Use Settings to sign out or choose **Delete cloud account**. Deletion clears synced data and removes the Firebase Auth account. An empty record keyed by a Firebase ID prevents older sessions from restoring deleted content. Local files and reading data remain on the device until you remove them or clear app storage. App operators maintain a private account entitlement for the owner.

## Optional AI Horde translation

Panel Ferry checks your sign-in before using **AI Horde**. After you select this option and confirm, the reader sends recognized text, the chapter title, language choices, nearby dialogue and earlier translations directly to AI Horde. Volunteer server operators can read that text. The reader uses anonymous access to AI Horde and keeps your Firebase credentials and artwork on your device for this mode. Change the engine under **Settings → Translation** to stop using this provider.

## Optional Context AI and web imports

If you enable Context AI, Panel Ferry sends recognized text, nearby lines and language choices to Cloudflare Workers AI. The separate **Cloud image recognition** option also sends cropped comic artwork with nearby recognized dialogue and language choices. With that option off, Panel Ferry keeps artwork on your device during translation. The relay checks your Firebase sign-in and keeps daily quota counts keyed by a hash of your account ID. The relay does not store the submitted crops, OCR text, or translations, and the model request omits publisher URLs and account details. You can turn off either option in **Settings → Translation**.

The web reader uses IndexedDB for accounts, offline artwork and local reading data. It caches app files in your browser for offline launch. If an enabled publisher import service is used, it receives the public publisher URL and requests that content. Account sync uses the same project and access controls as the mobile app.

## Device controls

Use **Shelf → Remove** to remove a chapter. **Settings → Clear translation & OCR cache** clears reusable recognition and translation results. Use the Offline translation packs section for model storage. Use app storage controls to clear other local reading data. Sign out before transferring a device. The app uses no advertising or in-app billing.

## Publisher checklist

Before publication, add the publisher’s legal name, support contact, date and externally accessible account deletion and privacy URLs. Review the final Google Play and App Store disclosures with those details.
