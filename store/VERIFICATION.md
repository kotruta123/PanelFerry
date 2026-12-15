# Panel Ferry verification

## 2.13.2 review

Version 2.13.2 uses build 43 on Android and iOS. The review covers the simpler home illustration, English and Russian controls, guest offline access and the updated first-run guide.

- All 19 shared-reader JavaScript suites pass, including Chromium tests for the guide, localization, account dialogs and offline translation entry.
- The home illustration is a bundled SVG. English and Russian layouts pass at widths of 320, 390, 768 and 1280 pixels without horizontal overflow. Desktop and phone screenshots were also inspected.
- Guest tests exercise both offline engines without membership requests or sign-in. Offline access also remains available for unverified accounts, unavailable plans, exhausted AI allowances and blocked online accounts.
- The browser test starts with saved AI preferences, verifies the guest falls back to on-device translation and completes a simulated translation with the network offline. AI controls open sign-in without changing the selected offline engine. Signed-in AI mode descriptions, screen-reader language labels, live counters and language switching are covered.
- All 36 backend tests pass with Node.js 22. The independent NumPy reference passes with a maximum logit error of 0.0182. The web build and whitespace checks pass.
- The synchronized GitHub Actions run for commit `da47b8d` passed Android lint, APK and AAB builds, package checks, the Android emulator smoke test, iOS simulator and device builds, and web deployment. An initial Maven Central rate limit required a retry.

Translation responses in the access and localization fixtures are simulated. These checks establish account behavior and interface wording. Real chapter translation quality, signed physical-device installs and app-store submission require separate verification. The test APK uses a CI debug certificate. The Android App Bundle and device IPA require release signing.

## Historical 2.10.2 verification

Version 2.10.2 used build 16 on Android and iOS. Earlier live checks confirmed origin and verified-account enforcement for the contextual AI Worker. The measurements below describe those earlier builds. Automated Context AI translation tests use mocked model responses.

## Earlier build verification

The Android APK and AAB built successfully. The APK passed v2 signature and 16 KB alignment checks, then installed as an in-place update over 2.9.0 without clearing test reading data. A targeted emulator check confirmed that Context AI appears as configured and requires a verified account. The AAB passed bundletool validation and remains unsigned for release signing. A Chromium test confirmed that a blocked browser link offers and opens the local image/CBZ import dialog.

The legacy Android smoke script was not completed on the prepopulated emulator because its first-run sample selection path is unavailable when the sample chapter is already saved. I left the existing emulator data in place and separately verified the updated app and Context AI screen.

The baseline was the 2.8.1 source. The earlier 64-second recording shows delayed ad cards, overlapping lettering, and a “Translated” indicator while passages remain in the original language. The two screenshots show the Korean and translated versions of the same bubble.

## Screenshot benchmark

The test used a 930 × 1500 crop of the supplied original screenshot, Windows on an Intel Core i9-13900HX, headless Chromium, and the app’s bundled Korean Tesseract model. Timing starts at image analysis and excludes browser startup, translation, and lettering. The crop is kept outside the source archive.

| Scenario | OCR result | Cold | Warm median |
| --- | --- | ---: | ---: |
| Bundled OCR alone | Both lines in one bubble in five runs | 579 ms | 493 ms |
| First native pass simulated as second-line-only, then bundled OCR | Both lines in one bubble in five runs | 1,037 ms | 635 ms |

The lettering check supplied an English translation so it could measure rendering independently of translation quality. A partial reading was rejected. The complete patch covered all 6,008 high-contrast source pixels counted inside the two recognized line boxes. Pixels outside the patch matched the original.

The final APK recognized `스, 슬아… 왔어…?` as one bubble with two line boxes in 2,002 ms on the Android API 35 emulator. The path used the Android WebView and native bridge with the bundled fallback for missing text. Direct ML Kit translation returned an incorrect name and speaker in English and Russian. The release checks explicit Korean name stutters and final questions before showing the output. Rejected output leaves the original visible. Arbitrary dialogue still requires semantic review.

The real OPUS-MT Korean → English model took 38.06 seconds to prepare on desktop Node.js. The reported bubble took 803 ms in quick mode and 2,693 ms in best mode. The model lost the name and question. The repeated clause translated to “I put it in, I took it out.” in 653 ms and 1,958 ms, respectively. The reader’s repeated-line handling was exercised with mocked provider outputs.

## Automated coverage

- `tests/lettering.mjs` and `tests/hangul.mjs` exercise complete line grouping, partial-bubble rejection, repeated Korean lettering, cancellation, and the fallback recognizer path.
- `tests/reader.mjs`, `tests/translation.mjs`, and `tests/reference_model.py` exercise unsupported languages, complete Korean questions, mocked provider fallback, cache isolation, and portable inference.
- `tests/progressive.mjs` verifies first-panel delivery before the next panel completes, saved-session resume, and preservation of overlapping manual corrections.
- `tests/website-layout.mjs` exercises a mocked native bridge with 430 patches and a real Chromium fixture for scrolling, resizing, source changes, original mode, and delayed ad cards.
- `tests/sync.mjs` and `tests/import.mjs` cover a simulated Firebase service and local image/archive import. Relay tests verify signed test identities, quota accounting, context handling and error paths against mocked upstream responses.
- Android was built with JDK 17 and SDK 36. The test APK passed APK Signature Scheme v2 verification and 16 KB ZIP alignment. The AAB passed bundletool validation. All six ARM64/x86-64 native libraries had 16 KB load-segment alignment.
- `tools/android_smoke.py` passed on the Android API 35 emulator. It exercised app launch, chapter discovery entry, the pretranslated Russian sample, bookmarking, the shelf, and the guest account screen.
- An in-place update from the 2.8.1 debug APK to 2.9.0 preserved the bookmark and its Russian sample edition on the emulator. Release-signed updates and live cloud accounts require separate verification.

## Reader architecture

Both apps load the shared reader from bundled assets and open publisher pages in a separate WebView. The shared pipeline recognizes image regions in overlapping tiles, groups dialogue using pixel and OCR evidence, and translates accepted passages through the configured provider. Layout code verifies the loaded image and atomically commits the lettering for each image after the publisher WebView reports readiness. When an area cannot be safely lettered, the reader keeps the original artwork and makes recognized text available under **Dialogue**.

The reader holds chapter progress in local storage between sessions. Firebase sync covers reading metadata for the supported built-in catalog. ML Kit on Android and Apple Translation on supported iOS versions are the no-key default. The optional DeepL relay stores server-side credentials and limits usage by verified Firebase identity.

## Release limits

The benchmark covers one reported screenshot and has no comparable timing baseline from the old APK. Chapter-wide OCR error rates, bilingual fluency scores, memory use, battery draw and time to first panel on a physical mobile device remain to be measured. Live DeepL, live Firebase account deletion, iOS WebKit, and publishing through either app store require separate verification. The app keeps unfamiliar artwork and ambiguous responsive image variants in their original form where it cannot safely link a translation. Visually embedded ads are handled separately in the comic reader. A site can insert new chapter images after the initial capture.

Android release signing requires the existing key. A signed iOS build requires Xcode and an Apple Developer signing identity. Cloud translation requires an authorized DeepL key, and shared access also requires deployment of the supplied relay. See the [release guide](RELEASE.md) and [relay setup](../backend/deepl-relay/README.md).
