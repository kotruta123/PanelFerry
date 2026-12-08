# Panel Ferry 2.10.0

Panel Ferry reads translated websites, manga and webtoons from publisher links and opens local images or ZIP/CBZ comics. Version 2.10.0 adds opt-in contextual AI translation, broader automatic browser OCR for Japanese and Chinese, and a file-import fallback when a publisher blocks browser access.

Try the [Panel Ferry web reader](https://kotruta123.github.io/PanelFerry/). It uses the same reader, account, and library sync as the mobile apps. Choose **Open Korean test chapter** to exercise browser import, OCR, ad filtering, and translation with a same-origin fixture. See the [web deployment guide](web/README.md) for supported sites and cloud configuration.

## Repository layout

The source code is checked in directly using its project folder structure. Android is in android/, iOS is in ios/PanelFerry/, the reader application is in reader/, backend sources are in backend/, and tests, build tools, and store documents are in tests/, tools/, and store/. Generated build outputs, Gradle caches, and node_modules are excluded.

## Install and use

- Install `PanelFerry-2.10.0-debug.apk` on a test device or emulator. It uses a debug certificate. Install it on a separate test device if your phone already has the release installed. An in-place update that retains reading history requires the existing release signing identity. The package identifier is `studio.panelferry.reader`, version 2.10.0 (build 14).
- Paste a link, choose a title in **Library**, or open **New original chapters** for recent releases from NAVER WEBTOON and Shōnen Jump+. Pick a target language. The default **Automatic** engine prepares the models it needs on first use and caches them. Android uses ML Kit for supported languages. English, Russian and Romanian are among the choices. Model availability varies with the device and language pair.
- Android includes OCR models for common Latin, Chinese, Japanese, Korean and Devanagari scripts. The lightweight English, Spanish and Korean Tesseract models are also included as a fallback. The reader groups detected speech and filters isolated fragments before translation. Less common script models may be fetched automatically.
- Translated dialogue replaces the original lettering inside a speech bubble when the repair and text fit checks pass. Tap the arrow by a bubble if the artwork needs to stay intact. Use **Dialogue → Add missed dialogue** to select and correct a passage the recognizer missed.
- Online chapters open in the publisher’s layout after you pick a language. Tap **Reader** for the chapter tools or **Show original** to switch lettering while staying in place. The **Website layout** setting controls this preference. **Retry remaining** runs just the passages that need attention.
- **Settings → Reading → Website ad blocker** controls ad requests and identifiable website banners. **Hide promotional images** controls recognized promotional panels and strips in the comic reader. Switch to **Original** or **Compare** to see the complete source image.
- Open an older chapter and tap **Reprocess chapter** to run the new recognizer on its original images. Use **Page details & source language** to set the chapter’s artwork language when its lettering was misdetected. Earlier models and saved chapters are retained.
- Follow a title for updates, prepare the next chapter, edit dialogue, or save artwork for offline reading. Completed panels appear as the rest of the chapter processes.

## Language models and optional cloud translation

Automatic mode manages model downloads. Typical ML Kit language models are about 30 MB per language. After the required models are cached in the app, they work without an internet connection. System translation on iOS uses Apple’s installed or on-demand languages. Expanded offline mode prepares larger portable OPUS-MT models automatically where available.

**Settings → Translation → DeepL API key** lets you add, test, replace or remove a personal key. The native dialog verifies a key with DeepL before saving it in the device’s secure storage. Approve **Use DeepL by default** to use it for new chapters automatically. The app sends recognized text and surrounding lines for context. If DeepL reaches its limit or cannot respond, the device translates the remaining text. [Get a DeepL Developer key.](https://www.deepl.com/en/developers)

The source includes an optional [shared DeepL relay](backend/deepl-relay/README.md). It can give verified readers access to a publisher-owned key after deployment. Personal keys take priority on the reader’s device. The DeepL API Developer plan includes a one-time allowance of 1,000,000 characters. [DeepL API plans](https://support.deepl.com/hc/en-us/articles/360021200939-DeepL-API-plans)

**Settings → Translation → Context AI** opts verified Panel Ferry accounts into free contextual translation through Cloudflare Workers AI with Gemma 4. Only recognized dialogue and nearby text are sent. Images and publisher URLs stay on the device. The worker limits use to 10 requests per reader and 15 per day across the service, then the app falls back to local translation. The Cloudflare Workers Free plan includes a shared daily AI allowance. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

Read as a guest or sign in under **Settings → Account** to sync reading progress. Firebase Spark handles account and reading sync. The verified owner email unlocks owner access through the same sign-in form. Image recognition runs on the device.

## Build

- Android uses application ID `studio.panelferry.reader`, version 2.10.0, build 14, minimum Android 9 (API 28), target API 36 and build tools 36.0.0. Use JDK 17 and Android SDK 36. Run `gradlew.bat :app:assembleDebug :app:bundleRelease` from `android` to build locally.
- Set PANELFERRY_KEYSTORE and PANELFERRY_STORE_PASSWORD to the existing private release credentials. Use :app:bundleRelease for the Play bundle and :app:assembleRelease for a universal APK. Pass -PpanelFerryInstallerAbi=arm64-v8a to build only the ARM64 installer.
- The iOS and iPadOS 18 project is in ios/PanelFerry.xcodeproj. Build and sign it with your Apple Developer team in Xcode, then test on a phone or tablet before distribution.
- See [store/RELEASE.md](store/RELEASE.md) and [backend/README.md](backend/README.md) for store and Firebase details.

## Checks

See the [verification report](store/VERIFICATION.md) for the screenshot benchmark, provider checks, emulator results, and release gaps. The APK uses a debug certificate and the provided App Bundle is unsigned.

```sh
node tests/lettering.mjs
node tests/hangul.mjs
node tests/translation.mjs
node tests/reader.mjs
node tests/progressive.mjs
node tests/sync.mjs
node tests/import.mjs
node tests/website-layout.mjs
python3 tests/reference_model.py
npm --prefix backend/deepl-relay ci
npm --prefix backend/deepl-relay test
```

[ML Kit text recognition](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)  
[ML Kit model downloading](https://developers.google.com/ml-kit/language/translation/android)
