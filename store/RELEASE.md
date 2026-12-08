# Store submission

Panel Ferry 2.8.1 is a free testing build. It validates public addresses for native image downloads and checks redirects before fetching media. The supplied APK is debug-signed for local evaluation, and the source tree has not been signed with the existing release identity. Build and verify a release package with the original signing key before installing over an existing release or uploading to Google Play. The bundle has not been reviewed by either store.

## Google Play

1. Create an app record using studio.panelferry.reader. Use the supplied signed AAB for internal testing and configure Play App Signing. Keep your private PKCS12 upload key for later versions.
2. Verify an APK update over 2.4, a Play test install from the AAB, an English webpage translated to Russian, actual Korean and Japanese illustrated chapters, and interrupted translation. Check storage and battery behavior on a lower-end phone. Verify a live Firebase account, sync on a second phone, and in-app account removal.
3. Provide a public privacy notice and a webpage where readers can request cloud account deletion. Enter the deletion URL and your Data safety answers in Play Console. Supply a support address, content rating and permitted screenshots captured on the target devices. Review publisher catalog terms and content access before commercial distribution.
4. Increment the version code for future releases. Keep the app signing and upload identities recorded separately once Play App Signing is active.

[Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311)  
[App Bundle testing](https://developer.android.com/guide/app-bundle/test)  
[Android app signing](https://developer.android.com/studio/publish/app-signing)

## App Store

1. Register the bundle ID with your Apple Developer team. Set your team and the registered ID in ios/PanelFerry.xcodeproj. Use the current supported Xcode and SDK.
2. Verify the file picker, Apple Vision OCR, Apple Translation downloads, Firebase account verification and account deletion on an iPhone and an iPad. Run a signed archive through TestFlight before review.
3. Include your privacy and support addresses, content rating and actual device screenshots. Declare the linked email address, account ID, synced reading progress and other usage shown in the privacy manifest. Review the optional DeepL data flow.
4. An Apple developer certificate or App Store upload is separate from the Android signing kit.

[Upload builds to App Store Connect](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/)  
[Apple privacy manifests](https://developer.apple.com/documentation/technotes/tn3184-adding-data-collection-details-to-your-privacy-manifest)

## Draft store listing

**Panel Ferry**

Translate websites, manga and webtoons as you read. Paste a link or pick a series from the Library, select a language and start reading as translated dialogue appears. Follow series for new chapter updates or import your own comic images. Switch between captions and original artwork, compare translations, correct a line and save chapters offline. Some language pairs require a model download or an optional DeepL account.

## Future paid products

The release ships free reading. There are no live subscriptions or ads. If you add paid features, use verified platform purchase entitlements and keep the Firebase owner entitlement independent from billing.

[Google Play Billing](https://developer.android.com/google/play/billing)  
[Apple StoreKit](https://developer.apple.com/storekit/)
