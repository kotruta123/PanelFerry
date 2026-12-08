# Panel Ferry 2.8.1

Panel Ferry reads translated websites, manga and webtoons from publisher links and opens local images or ZIP/CBZ comics. Version 2.8.1 validates public network addresses for native image downloads and rechecks each redirect before connecting. Version 2.8.0 recovered incomplete Korean words and repeated dialogue, added a website ad blocker, and added optional DeepL selection.

## Repository layout

The source code is checked in directly using its project folder structure. Android is in android/, iOS is in ios/PanelFerry/, the reader application is in reader/, backend sources are in backend/, and tests, build tools, and store documents are in tests/, tools/, and store/. Generated build outputs, Gradle caches, and node_modules are excluded.

## Install and use

- The supplied 2.8.1 debug APK is signed with the Android debug certificate and is intended for testing. It cannot update an installation signed with the existing release key. Build a release APK or AAB with the original signing credentials to deliver an in-place update. The package identifier remains studio.panelferry.reader, and the version is 2.8.1 (build 12).
- Paste a link, choose a title in **Library**, or open **New original chapters** for recent releases from NAVER WEBTOON and Shōnen Jump+. Pick a target language. The default **Automatic** engine prepares the models it needs on first use and caches them. Android uses ML Kit for supported languages. English, Russian and Romanian are among the choices. Model availability varies with the device and language pair.
- Android includes OCR models for common Latin, Chinese, Japanese, Korean and Devanagari scripts. The lightweight English, Spanish and Korean Tesseract models are also included as a fallback. The reader groups detected speech and filters isolated fragments before translation. Less common script models may be fetched automatically.
- Translated dialogue replaces the original lettering inside a speech bubble when the repair and text fit checks pass. Tap the arrow by a bubble if the artwork needs to stay intact. Use **Dialogue → Add missed dialogue** to select and correct a passage the recognizer missed.
- Online chapters open in the publisher’s layout after you pick a language. Tap **Reader** for the chapter tools or **Show original** to switch lettering while staying in place. The **Website layout** setting controls this preference. **Retry remaining** runs just the passages that need attention.
- **Settings → Reading → Website ad blocker** controls ad filtering for websites and online chapters. It starts enabled and applies to the next opened website. The blocker filters ad requests and hides identifiable website banners. Recognition can also skip known promotional strips in comic images.
- Open an older chapter and tap **Reprocess chapter** to run the new recognizer on its original images. Use **Page details & source language** to set the chapter’s artwork language when its lettering was misdetected. Earlier models and saved chapters are retained.
- Follow a title for updates, prepare the next chapter, edit dialogue, or save artwork for offline reading. Completed panels appear as the rest of the chapter processes.

## Language models and optional cloud translation

Automatic mode manages model downloads. Typical ML Kit language models are about 30 MB per language. After the required models are cached in the app, they work without an internet connection. System translation on iOS uses Apple’s installed or on-demand languages. Expanded offline mode prepares larger portable OPUS-MT models automatically where available.

**Settings → Translation → DeepL API key** lets you add, test, replace or remove a personal key. The native dialog verifies a key with DeepL before saving it in the device’s secure storage. Approve **Use DeepL by default** to use it for new chapters automatically. The app sends recognized text and surrounding lines for context. If DeepL reaches its limit or cannot respond, the device translates the remaining text. [Get a DeepL Developer key.](https://www.deepl.com/en/developers)

The source includes an optional [shared DeepL relay](backend/deepl-relay/README.md). It can give verified readers access to a publisher-owned key after deployment. Personal keys take priority on the reader’s device.

Read as a guest or sign in under **Settings → Account** to sync reading progress. Firebase Spark handles account and reading sync. The verified owner email unlocks owner access through the same sign-in form. Image recognition runs on the device.

## Build

- Android uses application ID studio.panelferry.reader, version 2.8.1, build 12, minimum Android 9 (API 28), target API 36 and build tools 36.0.0. Use JDK 17 and Android SDK 36.
- Set PANELFERRY_KEYSTORE and PANELFERRY_STORE_PASSWORD to the existing private release credentials. Use :app:bundleRelease for the Play bundle and :app:assembleRelease for a universal APK. Pass -PpanelFerryInstallerAbi=arm64-v8a to build only the ARM64 installer.
- The iOS and iPadOS 18 project is in ios/PanelFerry.xcodeproj. Build and sign it with your Apple Developer team in Xcode, then test on a phone or tablet before distribution.
- See [store/RELEASE.md](store/RELEASE.md) and [backend/README.md](backend/README.md) for store and Firebase details.

## Checks

All eight documented automated regression scripts passed in the local environment. The debug APK passed ZIP alignment and v2 signature verification. No physical-device testing was performed. Mobile language downloads and output from ML Kit on a physical phone should be tested before store submission. The AAB attached to the test release is unsigned and needs the owner’s authorized signing key before Play submission.

```sh
node tests/lettering.mjs
node tests/hangul.mjs
node tests/translation.mjs
node tests/reader.mjs
node tests/progressive.mjs
node tests/sync.mjs
node tests/import.mjs
python3 tests/reference_model.py
```

[ML Kit text recognition](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)  
[ML Kit model downloading](https://developers.google.com/ml-kit/language/translation/android)
