# Store submission

Panel Ferry 2.10.1 (build 15) is a free testing build. The APK is debug-signed and the Android App Bundle is unsigned. Build and verify a release package with the original Android signing identity before installing over an existing release or uploading to Google Play. Keep a copy of the old installation on your device while testing on an emulator or a separate phone.

## Google Play

1. Open the existing app record for `studio.panelferry.reader`, or create one if the app has never been enrolled. Configure Play App Signing and upload an AAB signed with the authorized upload key to the internal testing track. Keep the private PKCS12 upload key for later releases.
2. Verify an APK update over 2.4, a Play test install from the AAB, an English webpage translated to Russian, actual Korean and Japanese illustrated chapters, and interrupted translation. Check storage and battery behavior on a lower-end phone. Verify a live Firebase account, sync on a second phone, and in-app account removal.
3. Provide a public privacy notice and a webpage where readers can request cloud account deletion. Enter the deletion URL and your Data safety answers in Play Console. Supply a support address, content rating and permitted screenshots captured on the target devices. Review publisher catalog terms and content access before commercial distribution.
4. Increment the version code for future releases. Keep the app signing and upload identities recorded separately once Play App Signing is active.

[Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311)  
[App Bundle testing](https://developer.android.com/guide/app-bundle/test)  
[Android app signing](https://developer.android.com/studio/publish/app-signing)
[Google Play target API requirements](https://developer.android.com/google/play/requirements/target-sdk)
[Android 16 KB page support](https://developer.android.com/guide/practices/page-sizes)

## App Store

1. Register the bundle ID with your Apple Developer team. Set your team and the registered ID in ios/PanelFerry.xcodeproj. Use the current supported Xcode and SDK.
2. Verify the file picker, Apple Vision OCR, Apple Translation downloads, Firebase account verification and account deletion on an iPhone and an iPad. Run a signed archive through TestFlight before review.
3. Include your privacy and support addresses, content rating and actual device screenshots. Declare the linked email address, account ID, synced reading progress and other usage shown in the privacy manifest. Review the optional DeepL data flow.
4. An Apple developer certificate or App Store upload is separate from the Android signing kit.

[Upload builds to App Store Connect](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/)  
[Apple privacy manifests](https://developer.apple.com/documentation/technotes/tn3184-adding-data-collection-details-to-your-privacy-manifest)
[Apple submission requirements](https://developer.apple.com/app-store/submitting/)

## 2.10.0 release notes

- Add opt-in contextual AI translation through Cloudflare Workers AI with verified-account access, per-reader and service-wide daily limits, and on-device fallback.
- Automatically retry unknown-language browser OCR with Japanese and Simplified Chinese models when the initial scan finds no text.
- Offer image and CBZ import directly from the unavailable-page screen when a publisher blocks browser imports.

## 2.9.0 release notes

- Retry missing text lines in Korean speech bubbles and keep the original lettering visible when a complete repair is unavailable.
- Preserve repeated Korean dialogue and reject English or Russian translations that lose an explicit final question.
- Attach translations to their loaded publisher images and preserve position within a panel when switching readers.
- Improve filtering for delayed ad cards and add a separate setting for promotional artwork in the comic reader.
- Continue on-device after DeepL quota or response failures. Reprocessing uses the current recognizer and retains matching dialogue corrections.

## Draft store listing

**Panel Ferry**

Translate websites, manga and webtoons as you read. Paste a link or pick a series from the Library, select a language and start reading as translated dialogue appears. Follow series for new chapter updates or import your own comic images. Switch between captions and original artwork, compare translations, correct a line and save chapters offline. Verified accounts can opt into limited free contextual translation. Some language pairs require a model download or an optional DeepL account.

## Future paid products

The release ships free reading. There are no live subscriptions or ads. If you add paid features, use verified platform purchase entitlements and keep the Firebase owner entitlement independent from billing.

[Google Play Billing](https://developer.android.com/google/play/billing)  
[Apple StoreKit](https://developer.apple.com/storekit/)
