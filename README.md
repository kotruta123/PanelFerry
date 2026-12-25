# Panel Ferry: Manga Translator 2.15.16

Panel Ferry 2.15.16 targets Android (build 65) and the web. It reads translated websites, manga and webtoons from supported publisher links and opens local images or ZIP/CBZ comics.

Guests can translate offline for free without registering or a daily chapter limit. Download the required language packs once while online; opening a website also needs the internet. Sign in for online AI translation that uses story context, with up to two free chapters per UTC day. Retries and language changes on the same chapter that day count once. Panel Ferry Plus removes the AI chapter cap and app ads. Translation services have their own capacity limits. The Android store price is configured in Google Play. [Google Play setup and store listing](store/GOOGLE-PLAY.md)

**Testing** · Both Android test packages omit the ad and consent SDKs. To enable ad-free testing on the web and unlimited Panel Ferry AI use on the same account, open the organizer’s invitation, sign in, verify your email and use **Settings → Reading plan → Redeem a code**. The plan will show **Tester access**. The [Google Group](https://groups.google.com/g/panelferry-testers) is for the separate Play closed test. A direct APK install does not count as a Play opt-in.

The first visit opens a skippable interactive guide in English and Russian. Replay it from the home screen or Settings. The verified admin uses the same sign-in and can open **Settings → Reading plan → Admin dashboard → Manage readers** to search by reader ID, record a reason for a block or restore access. The server pins the admin identity and protects it against in-app deletion. [Rules and appeals](store/TERMS.md) · [Privacy](store/PRIVACY.md)

Try the [Panel Ferry web reader](https://kotruta123.github.io/PanelFerry/). It uses the same reader, account and library sync as the Android app. Choose **Open Korean test chapter** to exercise browser import, OCR, ad filtering, and translation with a same-origin fixture. See the [web deployment guide](web/README.md) for supported sites and cloud configuration.

## Choosing a translation mode

Google Translate powers Android’s ML Kit translation path. Tap the Google Translate badge in the translation settings or chapter header to view the provider notice. A chapter can also contain local corrections or other providers. See [Google’s translation information](https://cloud.google.com/translate) and [full disclaimer](https://cloud.google.com/translate/attribution#disclaimer).

| Priority | Recommended choice |
| --- | --- |
| Everyday dialogue | **AI translation → Standard** uses chapter context and chooses among available AI Horde workers. Tap a translated line to see its source. |
| Difficult scenes | **Multiple AI checks** compares drafts when Cloud AI and another worker are available. Cloud AI requires a verified account and remaining allowance. |
| Shorter waits | **Fast** offers one job to compatible workers. Public queues can still be slow. |
| No chapter limit on Android | **On-device → Fast** reuses the phone's language packs. **Adaptive** rechecks suspected omissions with the existing language packs. **Double-check** can compare alternate readings of difficult dialogue and recover a dropped sentence. Leave Cloud first and cloud image recognition off for local processing. |
| Privacy or unreliable internet | **On-device** with Cloud first and cloud image review disabled. Download the language packs before disconnecting. |

With **Finish on device** enabled on Android, the reader can show a draft from already installed language packs while an online model is working. Missing lines can use a phone translation after the online checks. Only the fallback can download a missing language pack. Choose **Keep original** to disable these previews and fallbacks. Online chapter allowances still apply. The model shown when tapping a line describes its source. It does not certify the translation.

The phone uses [ML Kit translation](https://developers.google.com/ml-kit/language/translation) and [text recognition](https://developers.google.com/ml-kit/vision/text-recognition/v2/android). Offline translation between non-English languages can lose meaning in the English pivot. [Gemini Nano](https://developers.google.com/ml-kit/genai) has device, quota and foreground restrictions. [Cloud Translation](https://cloud.google.com/translate/pricing), [Vision](https://cloud.google.com/vision/pricing) and the [Gemini API](https://ai.google.dev/gemini-api/docs/rate-limits) have metering or quotas. None is required for offline reading. [AI Horde queue estimates](https://haidra-org.github.io/AI-Horde/explanation/request_feasibility_and_queue_pressure/) vary with worker availability.

The reader retries temporary failures and checks missed text at higher detail. If repeated attempts fail, use **Review sections** to inspect the remaining text. Manual edits, quota limits and the Pause action take priority. See the [test report](store/VERIFICATION.md) for the measured results.

## Repository layout

Android is in `android/`, the shared reader in `reader/`, browser packaging in `web/` and backend services in `backend/`. Tests, build tools and store documents are in `tests/`, `tools/` and `store/`. The legacy `ios/` source is retained but excluded from current builds and publishing. Generated build outputs, Gradle caches, and node_modules are excluded.

## Install and use

For chapters saved with an older scanner, use **Reprocess chapter** to run scanner 63 on the originals. Existing installed models are reused. In continuous comics, unplaced translations are available through **Page text** in mobile navigation, a speech icon in the desktop margin, or the fullscreen controls while the affected panel is visible. Tap a line there to review or edit it. Compare mode retains the expandable transcript.

- The loading card hides automatic scrolling when you open a chapter. If a site needs interaction on Android, tap **View website**, navigate to the chapter, then **Scan page**. Automatic scanning stops while you're browsing manually. **Prepare next** runs behind the current chapter.
- Get the Android debug APK from the matching GitHub Actions workflow run and install it on a test device or emulator. An in-place update that retains reading history requires the existing Android signing identity. The package identifier is `studio.panelferry.reader`, version 2.15.16 (build 65).
- Paste a link, choose a title in **Library**, or open **New original chapters** for recent releases from NAVER WEBTOON and Shōnen Jump+. Pick a target language. The default **On-device** option prepares the language packs it needs on first use and caches them. No account is required. Android uses ML Kit for supported languages. English, Russian and Romanian are among the choices. Model availability varies with the device and language pair.
- Android includes OCR models for common Latin, Chinese, Japanese, Korean and Devanagari scripts. The lightweight English, Spanish and Korean Tesseract models are also included as a fallback. The reader groups detected speech and recognizes isolated Hangul inside bubbles as well as large captions. Offline dialogue uses nearby lines to disambiguate short Korean exchanges. Edit a repeated line to apply the correction to other unedited exact matches in that chapter. Less common script models may be fetched automatically.
- In **Translation options**, signed-in readers can select **Multiple AI checks** under **AI translation**. It uses a second online draft when Cloud AI is available. Add optional **Chapter context** to give the selected services names, relationships and narrative perspective.
- Use **Review sections** to locate and correct missing dialogue. **Retry remaining** runs a detailed scan on affected panels. In the online modes, use **Edit dialogue → Translate this line again** to preview a correction in context.
- Verified readers can select **Remember this translation** while editing dialogue. The correction applies to the same words, punctuation, case and language pair in later chapters on this device. Review or remove it in **Settings → Reader tools → Saved translations**. The dictionary is not uploaded to train an AI model.
- The reader can also reuse an explicitly introduced name or a consistently translated sign within one chapter. Conflicting readings, uncertain scans and private corrections are excluded. This temporary vocabulary is distinct from your saved translations.
- The guide and sample include all 20 reading languages offline. If the scanner cannot safely remove an original word, look under **Text on this page** below the panel to read and edit its translation.
- In supported Pepper & Carrot editions, the scanner matches the publisher's page transcript to detected words. Look under **Text on this page** or **Dialogue** for translated signs, labels and sounds without a reliable position. These appear after their original page in the PDF, without erasing unverified areas.
- **Download or share** prepares a translated PDF or a text transcript. Check the preview and review warnings before saving. **Save offline** keeps the chapter available inside the app.
- Comics open in the shared reader on Android and the web. Use **Website layout** on Android to switch to the publisher’s view. Tap **Reader** for the chapter tools or **Show original** to switch lettering while staying in place. The **Website layout** setting controls this preference. **Retry remaining** runs just the passages that need attention.
- **Settings → Reading → Website ad blocker** controls ad requests and identifiable website banners. **Hide promotional images** controls recognized promotional panels and strips in the comic reader. Switch to **Original** or **Compare** to see the complete source image.
- Open an older chapter and tap **Reprocess chapter** to run the new recognizer on its original images. Use **Page details & source language** to set the chapter’s artwork language when its lettering was misdetected. Earlier models and saved chapters are retained.
- **More → Prepare next** queues the next chapter after the current translation. Choose **Prepare one more** for each additional chapter (up to five per queue). Progress appears above and below the chapter, on the home screen and on **Shelf**. Preparation follows publisher links one chapter at a time and stops on a missing link, loop or access limit. Each new online AI chapter needs its own allowance.
- Completed translations are stored in the device's **Shelf**. Prepared chapters reuse the image files from OCR for offline reading when all images are available, the chapter fits the 96 MiB image budget, and there is room on the device. Otherwise, the translation is saved without downloading another copy of the artwork. Use **Save offline** later if needed.
- **Settings → Account → Enable chapter sync** backs up new translations, prepared chapters and edits to your private Cloudflare shelf. For just one chapter use **More → Save translation to cloud**. Each translation language counts separately. Limits: 50 copies, 5 MiB combined, 90 days since last save per copy. Keep a local copy. Turn off sync to stop automatic uploads; remove existing cloud copies separately.
- **Shelf → Cloud chapters → Read text** opens the transcript on another device. For the lettering, open the same website chapter or reimport the same files, let the scanner verify the pages, select the language and tap **Restore cloud translation**. Restore checks the original text and image fingerprints before applying the saved edition. It uses no AI chapter allowance. Sync never transfers image files or publisher links. If a cloud copy changed on another device, review it before replacing either edition.

## Language models and optional cloud translation

**On-device** manages language-pack downloads. Typical ML Kit language models are about 30 MB per language. Offline translation uses cached packs without signing in, checking a plan or spending an AI chapter allowance. Only online AI translation requires sign-in and a short online plan check. **Offline language packs** prepares larger portable OPUS-MT models automatically where available.

Sign in to Panel Ferry and choose **Translation options → AI translation** for online translation. **Standard** uses the preferred available model. **Fast** lets the queue assign one request to the first available compatible model. In **Second opinion**, a second available model checks dialogue against the source, with the original draft as a fallback. External model operators can read the chapter title, recognized text, nearby dialogue and earlier translations. Model availability, queue times and provider rate limits vary. **Retry remaining** requests unfinished passages again. [AI Horde chat API](https://haidra-org.github.io/AI-Horde/how-to/send_chat_completions/)

Choose **Enable Cloud first** on the chapter screen or in translation settings to use Gemma 4 through Cloudflare Workers AI before translating locally. This option needs a verified Panel Ferry account and uses the AI chapter allowance. When the cloud service is unavailable or the allowance is exhausted, Cloud first can continue locally. Choose **Cloud AI** instead to request cloud-only translation. **Cloud image recognition** is a separate choice. It also applies to AI translation in Standard and Fast when enabled for this account. It sends crops and nearby dialogue when a local scan needs review. Cloud translation, cloud artwork recovery and chapter backup have separate sharing controls. [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

Korean artwork uses [PP-OCRv5 mobile detection and Korean recognition](https://huggingface.co/Rheechan/paddleocr-v5-korean-onnx/tree/02ece2d4bb944e9b398a04470a672fc7d5fa4acb) with ONNX Runtime Web 1.17.3. The models and runtime ship with the shared reader. Tesseract provides a second reading for Hanja and a fallback on devices without the required worker features.

Sign in under **Settings → Account**. A verified account can sync catalog progress. **Settings → Reading plan** shows the daily allowance or Plus status. The verified administrator uses this same form to open the dashboard, view aggregate counts and issue one-time codes for 1, 3 or 6 months. [Membership setup](backend/membership/README.md)

## Build

- Android uses application ID `studio.panelferry.reader`, version 2.15.16, build 65, minimum Android 9 (API 28), target API 36 and build tools 36.0.0. Use JDK 17 and Android SDK 36. Run `gradlew.bat :app:assembleDebug :app:bundleRelease` from `android` to build locally.
- Set PANELFERRY_KEYSTORE and PANELFERRY_STORE_PASSWORD to the existing private release credentials. Use :app:bundleRelease for the Play bundle and :app:assembleRelease for a universal APK. Pass -PpanelFerryInstallerAbi=arm64-v8a to build only the ARM64 installer.
- Web: from the repository root, run `node tools/build_pages.mjs` with Node.js 22. Serve `outputs/pages/` over HTTP for local testing. The Pages workflow builds the web reader and Android downloads from one commit.
- See [store/RELEASE.md](store/RELEASE.md) and [backend/README.md](backend/README.md) for store and Firebase details.

## Checks

See the [verification report](store/VERIFICATION.md) for the screenshot benchmark, provider checks, emulator results, and release gaps. Google Play distribution requires a signed Android App Bundle.

```sh
node tests/lettering.mjs
node tests/recognition.mjs
node tests/effects.mjs
node tests/preparation.mjs
node tests/translation-context.mjs
node tests/hangul.mjs
node tests/translation.mjs
node tests/reader.mjs
node tests/progressive.mjs
node tests/sync.mjs
node tests/import.mjs
node tests/website-layout.mjs
node tests/web-account.mjs
node tests/web-import.mjs
node tests/platform-parity.mjs
node tests/guest-access.mjs
node tests/localization.mjs
python3 tests/reference_model.py
npm --prefix backend/deepl-relay ci
npm --prefix backend/deepl-relay test
```

Set `PANELFERRY_OCR_MODELS=1` for the extra Japanese, Chinese and Korean browser OCR fixtures (language packs and matching fonts required). With the debug APK open on an isolated Android emulator, run `node tests/android-models.mjs emulator-5554 --translate` using Node 22. The optional translation run downloads missing ML Kit packs on that emulator. It verifies the complete reader pipeline in five source languages into Russian and checks the reverse directions. It does not require an AI account.

[ML Kit text recognition](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)  
[ML Kit model downloading](https://developers.google.com/ml-kit/language/translation/android)
