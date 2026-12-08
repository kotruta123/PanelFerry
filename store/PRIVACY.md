# Panel Ferry privacy notice

Panel Ferry requests the website or publisher catalog you choose. The publisher and its image hosts receive the requests required to show that content and may see your IP address or use cookies in the publisher browser.

Recognition and the default translator run on your device. Android includes its primary ML Kit recognition models. Its translation engine automatically fetches and caches the models it needs. Model downloads tell the platform provider, Hugging Face or the Tesseract distribution which model the device requests. The app stores imported images, offline chapters, corrections, OCR results and translation history on the device.

## Optional Firebase account

Guest reading works without an account. The original chapters feed requests recent titles, episode links and thumbnails from public publisher listings.

If you create an account, Firebase Authentication processes your email address and password for sign-in, verification and password recovery. Firestore in Belgium stores a versioned record identified by your Firebase user ID. It contains followed starter series, reading preferences, and positions and bookmarks for public chapters from the built-in catalog. Sync leaves artwork, translated text, custom feed addresses and arbitrary pasted websites on the device. Your verified account controls access to its sync document.

Use Settings to sign out or choose **Delete cloud account**. Deletion clears synced data and removes the Firebase Auth account. An empty record keyed by a Firebase ID prevents older sessions from restoring deleted content. Local files and reading data remain on the device until you remove them or clear app storage. App operators maintain a private account entitlement for the owner.

## Optional DeepL translation

If you choose DeepL for a chapter or enable it by default, the app sends text, nearby dialogue and language codes directly to DeepL over HTTPS using your own API key. The key is verified with DeepL and stored in device-protected storage. Use the Translation section in Settings to change your preference, test, replace or remove the key. Illustrations remain on your device. DeepL applies its own plan limits and privacy terms.

If the publisher enables shared DeepL, the app sends the same text and a Firebase ID token to the publisher’s relay. The relay validates the token, records character counts and forwards the text to DeepL. Its quota records contain a Firebase user ID, the usage date and character totals.

## Optional Context AI and web imports

If you enable Context AI, Panel Ferry sends recognized text, nearby lines and language choices to Cloudflare Workers AI. The relay checks your Firebase sign-in and keeps daily quota counts keyed by a hash of your account ID. Chapter images, publisher URLs and personal account details are outside the model request.

The web reader uses IndexedDB for accounts, offline artwork and local reading data. It caches app files in your browser for offline launch. If an enabled publisher import service is used, it receives the public publisher URL and requests that content. Account sync uses the same project and access controls as the mobile app.

## Device controls

Use **Shelf → Remove** to remove a chapter. **Settings → Clear translation & OCR cache** clears reusable recognition and translation results. Use the Offline translation packs section for model storage. Use app storage controls to clear other local reading data. Sign out before transferring a device. The app uses no advertising or in-app billing.

## Publisher checklist

Before publication, add the publisher’s legal name, support contact, date and externally accessible account deletion and privacy URLs. Review the final Google Play and App Store disclosures with those details.
