# Panel Ferry verification

## 2.14.0 · Covered scanning, vocabulary and lettering · December 16, 2026

Android build 47, scanner 54 and web. Baseline: 2.13.5. These measurements describe the listed fixtures, not a guarantee of accuracy, reading quality or capacity on other chapters.

- **Opening:** On an API 35 emulator, the English and Russian cards covered the automatic publisher scroll. Pepper & Carrot episode 2 in Spanish returned 124 items and a next link both after manual scanning and in a background preload. Retained and freshly loaded publisher layouts signaled ready; Android Back cancelled the foreground scan. The browser test checked Cancel, Escape, Back, late replies, reduced motion, narrow and landscape screens. A lazy test chapter with smooth CSS scrolling included its last image and restored its 205 px offset. A static chapter did not scroll. Editable fields were absent in both snapshots.
- **Recognition:** The five-language small-print fixture (10–18 px) went from 144 to 150 of 150 correctly located words ignoring case, punctuation and width variants, and 136 to 142 verbatim. One paired run went from 6.61 to 5.93 seconds. Independent word sets went from 92 to 109 of 120: repeated Korean 30/30, mixed Korean 24/30, Chinese 29/30, Spanish 26/30. Fourteen public pages retained the same OCR output hashes and took about 14.1 seconds in both runs. The Android emulator separately matched 15/15 short words in each OCR mode, including the small Japanese question and the repeated Korean impact. A different 15-line sample translated into Russian and fit the artwork; five reverse-direction checks retained their question and key noun.
- **Lettering:** On the same ten public Pepper & Carrot pages (episodes 1–3, EN/ES/JA/KO/ZH) and xkcd 1, 2 and 353, native OCR plus publisher text produced 78 regions, including 71 non-incomplete lines with Russian-script output. Eighteen had no position. Of the 53 positioned lines, accepted placements rose from 41 to 46 (40 + 6). Six masks and one collision/confidence check were rejected. Script and placement are not semantic accuracy. On synthetic tinted paper 2,970 glyph pixels were reconstructed with mean RGB error 0.40/255 and peak 2, with a crossing illustration excluded. Guide and reader tests found no surviving dark source fragments in the sample at 12 widths.
- **Translation:** Context tests used five synthetic ten-panel chapters, one per source language. Ten name calls were recovered after introductions with five simulated AI requests instead of ten. No live paid AI session or provider training was performed. Local checks covered 1,536 short replies and 5,900 sound translations across 20 targets. The separate 220-page vocabulary microbenchmark took 21 ms vs 212 ms before the source parse cache; this is not whole-chapter time.
- **Scope:** Browser checks included 1,512 guide views and 432 screens across Chromium, WebKit and Firefox. Backend tests used fixtures, not production load or multi-account sessions. No physical handset, Play submission, iOS package or universal handwritten-effects guarantee. Android release lint reported 0 errors and 7 warnings. APK, AAB and shared assets were checked locally.

Run `node tests/scan-cover.mjs`, `node tests/translation-context.mjs`, `node tests/lettering.mjs` and `node tests/guide.mjs`. With `PANELFERRY_OCR_MODELS=1`, run `node tests/recognition-balloons.mjs` and `node tests/recognition-tiny.mjs` with and without `ko-repeat ko-mixed zh-extra es-extra`. Use `node --experimental-websocket tests/android-models.mjs emulator-5554 --translate --small` on a test emulator with the debug reader open.

## 2.13.5 · Rounded balloon follow-up · December 16, 2026

Android build 46 and web. A native OCR crop that crosses the corners of a round balloon may now use a stroke-only repair after normal repair fails. The synthetic Japanese and English fixtures each cleared 1,944 glyph pixels without touching 2,821 rim and drawing pixels. Transparency, colored paper, a crossing line and a neighboring OCR region all prevented the fallback.

On the Android API 35 emulator, the same ten 1,200-pixel public Pepper & Carrot pages (episodes 1–3, EN/ES/JA/KO/ZH) returned 67 regions with transcript assistance. In both builds 61 non-incomplete lines had Russian-script output without a translation error. Of these, 18 were transcript-only without coordinates; the number accepted for direct replacement by the canvas renderer rose from 31 to 38 of the other 43. The other five lacked a safe mask. The metric checks script and placement, not whether the translated words are correct. In particular, some local translations distorted names, and a Japanese line had an unnatural reading. Each case needs review against the original before publication. The 2.13.4 run also exercised xkcd 1, 2 and 353 separately: 11 regions, ten Russian-script outputs and three accepted placements, including a page without detected words.

The local follow-up passed 29 checks, release lint, APK/AAB verification and web asset comparison. No cloud configuration, quota, account or billing changes were made.

## 2.13.4 Android and web test release · December 16, 2026

Android build 45, scanner 53. Comparison: 2.13.3 (build 44). The experiments below are limited to these inputs; neither the recognition score nor elapsed time is a general guarantee.

- **Rendering:** On the sample, 535 dark source pixels survived cleanup in the two speech balloons before this change. None survived the revised mask. In the rendered reader, two phone widths showed 25 (280 px) and 10 (360 px) stray pixels after scaling; all 12 tested widths from 280 to 1,200 px now measured zero below the test threshold. The guide preserves pixels outside the two lettering zones, fits all 20 sample editions and offers the original on tap. Four pointed-balloon color fixtures went from 84 altered edge pixels to none outside tolerance. Twenty redundant resize events refit 40 bubbles before and zero after. A deliberately rejected repair remained readable and editable under the picture and in the mixed illustrated PDF.
- **Scanner:** On 25 generated panels with 150 short words and sounds at 10, 12, 14, 16 and 18 px, correctly located words went from 116 to 144 (NFKC, case and punctuation ignored, accents preserved); verbatim matches went from 107 to 136. Normalized matches: English 30/30, Spanish 28/30, Japanese 30/30, Chinese 27/30, Korean 29/30. All six remaining errors were at 10 px. The separate Korean repeated-sound holdout scored 29/30; the difficult mixed-syllable control was unchanged at only 10/30. One paired run took 7.88 s before and 5.88 s after. Use the same fonts and machine for comparisons.
- **Live sites:** Ten HTML imports passed language, panel count and next-link checks on xkcd and Pepper & Carrot. On 14 public artwork samples across episodes 1–3 and five languages, one paired run took 19.34 s before and 15.54 s after, with identical returned text hashes. A separate order took 15.23 s and 13.87 s. The reader uses publisher transcripts where available. Hash equality checks regression, not correctness.
- **Translation:** Deterministic fixtures checked 59 sound families in 20 targets across five modes (5,900 lookups), plus 1,536 short replies across two local modes. Eight contextual AI positions needed only three distinct local fallback inputs. Verified-account fixtures checked opt-in phrase learning across reloads, language pairs, account changes, deletion and exclusion from cloud context. The live Workers AI binding with the reader's prompt and parser returned 30/30 synthetic lines across ten requests (five languages to Russian and back). This tested the model directly, not a signed-in production session or a human quality rating.
- **Android:** The API 35 emulator recognized, translated into Russian and placed all 15 generated lines, including small questions and sounds. Five reverse language checks passed. A separate local scan of nine already-translated reference pages found 36 regions; 21 accepted short probe lettering, including all five flagged effects. The originals were not uploaded. This is a placement diagnostic on mixed script artwork, not an accuracy test against the original publication.
- **Packaging and regression:** 33 local commands passed including 42 backend tests, the model reference, the web build and three browser engines (1,512 guide views and 432 screens at nine sizes and two text scales). Lint reported 0 errors and 7 warnings. APK/AAB contents, alignment and the 83 shared reader assets were checked. No iOS or Google Play release, physical handset check, production load test or live multi-account sync was performed. Existing AI allowance limits still apply.

Run `node tests/guide.mjs`, `node tests/lettering.mjs`, `node tests/effects.mjs`, `node tests/translation-context.mjs` and `node tests/reader-tools.mjs` for focused checks. Set `PANELFERRY_OCR_MODELS=1` for `node tests/recognition-tiny.mjs` on a machine with the named fonts. Pass `ko-repeat ko-mixed` to that command for Korean holdouts. The previous section's live test flags also apply; `PANELFERRY_PROFILE_OCR=1` adds per-page output hashes.

## 2.13.3 Android and web test release · December 16, 2026

Android 2.13.3 (build 44) and the web reader use the same source revision. The release workflow checks each tracked reader asset in the APK before web deployment. No iOS build or publication is part of this release. The Android package verifier checks the AAB against the APK.

The local build 44 passed Android release lint (0 errors, 7 warnings), APK/AAB verification, package alignment and an in-place debug update on the API 35 emulator. All 83 reader assets matched the local APK, and the static site matched all files except the two intentional build transforms (browser entry point and deployment endpoints). The emulator again passed the 15 generated recognition, translation and lettering cases and five reverse translations. Check the GitHub Actions run for the release commit to confirm web deployment and Android downloads. These local checks do not establish Google Play publication.

## Cloud and scanner follow-up · December 16, 2026

Test build 2.13.2 (43), scanner revision 52. This follow-up supersedes the earlier local-only cloud status below. Android debug APK and unsigned AAB are in `outputs/2.13.2-cloud/`. No store, web reader or iOS release was published.

### Results

- **Deployed:** Cloudflare Worker `panelferry-cloud-ai`, version `b1163e41-901f-4f8d-9b51-5e9983b7704f`. Both production routes returned 204 to Android preflights and 401 to unauthenticated POSTs. No reader password or private chapter was used.
- **Live model:** Called the real Workers AI binding with the reader worker's prompt and parser, using synthetic dialogue and generated test cards. Japanese, Korean, Chinese, English and Spanish to Russian, plus Russian to the same five languages, returned 35/35 expected entries. In the revised five image tests, each had one dialogue line and one small tilted sound: 10/10 regions returned with Russian text. This measures coverage, not literary quality. Russian pronouns and grammatical gender remain context-sensitive. Reruns improved a Japanese neutral reply and a Chinese rhetorical question, but a Chinese line still assumed a male speaker.
- **Reader:** 27 automated reader suites passed, plus the static web build, NumPy comparison (max logit error 0.0182) and 42 backend tests. The EN/RU responsive matrix covered 1,512 guide views and 432 screens across Chromium, WebKit and Firefox; Chromium reran after transcript integration. A mixed-language batch fixture reduced 15 interleaved lines from 10 requests to 5. A title and 15 website paragraphs took 2 rather than 3. These are request counts, not guaranteed network times.
- **Public websites:** 10 live HTML imports including xkcd 1, 2 and 353 and Pepper & Carrot episodes 1–3 (David Revoy and translators). Verified page count, artwork language and next links. xkcd went from 39 mixed site items to one comic per page. The Pepper & Carrot artwork filename determines the actual edition, including the Korean and Chinese publisher aliases. Tests only fetched public content; they did not run site scripts or upload artwork to a model.
- **Public artwork:** 14 sampled pages across the five languages. Raw OCR yielded regions on 13 pages; the publisher's matching transcript recovered the missing page. On Spanish episode 2 page 2 all 17 labels and sounds came from the transcript, with no fabricated coordinates. With transcript assistance, all 53 normalized reference phrases across the eight English/Spanish samples occurred in the source results. This is a containment check against the same publisher data, not independent OCR accuracy or a measure of translation quality. Japanese, Korean and Chinese pages were checked for language and nonempty output, not scored against a human reference.
- **Speed and cleanup:** A controlled 5-panel English scan used 10 OCR calls rather than 30 and one worker start rather than nine. On one Korean page a targeted retry reduced a desktop scan from about 35 s to 19 s; one uncertain line remained. A long lettering fixture dropped from 514 text measurements to 72. Color protection on chapter 74 page 6 reduced the adjacent saturated pixels changed by one mask from 157 to zero. Five-script lettering tests include protected colored marks and three heavy outline cases. Unknown artwork, unusual effects and missing positions still need human review.
- **Cloud shelf:** Local Cloudflare runtime stored, read and removed a 680,004-character encoded fixture. Synthetic SQLite traffic exercised 40 isolated reader objects, including four competing writes to each revision. The Chromium fixture covered opt-in, prepared and foreground saves, offline correction retry, transcript-only labels, sign-out isolation, mismatched image rejection and restore without another AI request. Account removal was tested against service fixtures including interruption. A verified Firebase account on two devices is still needed for a production save/restore test. No production capacity or stress test was performed.
- **Android:** Rebuilt, installed and exercised the final debug APK on Android API 35. All 15 generated lines (including questions and sounds) passed recognition, Russian output and artwork checks; all five reverse translations passed the train/question checks. APK/AAB contents and 16 KiB alignment verified. Lint: 0 errors, 7 warnings. No physical phone or signed iOS build was tested.

### Repeatable checks

Use Node 22 for SQLite. Run `node tests/cloud-chapters.mjs`, `node tests/publisher-transcript.mjs`, and `node --test backend/cloud-ai/index.test.mjs backend/cloud-ai/chapters.test.mjs`. Set `PANELFERRY_LIVE_CHAPTERS=1` for `node tests/public-chapters.mjs` and `PANELFERRY_LIVE_OCR=1` for `node tests/recognition-public.mjs` to opt in to live site requests. Set `PANELFERRY_OCR_MODELS=1` for the printed-language fixtures in `node tests/recognition.mjs`. Use `node --experimental-websocket tests/android-models.mjs emulator-5554 --translate` with the debug reader running.

Capacity remains bounded by the existing configuration: 120 model requests per reader, 300 service-wide, and 9,000 estimated Neurons per UTC day. These are maximums, not reservations for each reader. Review real throughput and storage usage before increasing the audience or changing service plans.

## Earlier reader and chapter queue check · December 16, 2026

Local test build: 2.13.2 (43), JDK 17.0.21.1, Android SDK 36, Build Tools 36.0.0, Android API 35 x86_64 emulator. This is a debug installation, not a Play release.

- **Android:** The debug APK and unsigned release bundle built successfully. Release lint found 0 errors and 7 warnings. The verification script checked the debug signature, matching APK and bundle assets, and 16 KiB alignment. Android has no Gradle unit-test sources. The emulator UI smoke test passed the guide, Russian sample, bookmark, guest plan and sign-in screens.
- **Languages:** The installed reader recognized, translated into Russian and produced lettering for 15 test lines: a sentence, a small question and a sound on each of five generated Japanese, Korean, Chinese, English and Spanish panels. It also translated a Russian question into each of those five languages. The native Chinese model initially confused 天 with 夫; the second pass recovered the intended character. These are sample checks, not a general accuracy score.
- **Chapter 74:** A local Android check used rendered pages 1, 6, 7, 8, 10, 14, 19, 22 and 23 of the supplied export with an explicit Spanish artwork hint. It checked the stacked banner boundary, six previously unplaced sound effects, and selected captions and balloons. Pages 7 and 8 were visually compared before and after lettering. The supplied export already has Russian lettering on many panels, so this cannot establish accuracy against the untranslated chapter. No user artwork was sent to a cloud model.
- **Preparation:** A browser fixture delayed the foreground job, queued three chapters, failed one import and retried it. Checks cover duplicate taps, circular links, the five-chapter cap, cancellation, progress in Shelf and offline reopening of stored artwork after restart. A real publisher can still require sign-in, block background loads or omit the next link.
- **Regression:** 25 shared-reader suites passed, including the optional five-language browser OCR run. Chromium covered 504 guide windows and 144 screens at nine viewport sizes and two text scales. All 38 backend tests passed with Node 22. NumPy reference max logit error: 0.0182. The static web build passed.
- **Throughput:** A 48-line fixture required two native bridge batches instead of four. A small desktop OPUS Spanish-to-English Quick benchmark decoded three sample sentences about 14% faster with identical output. This does not measure end-to-end wait time, network queues or other devices.
- **Limits:** AI provider replies in these suites are simulated. Cloudflare packaging passed a dry run; no production deployment or live AI translation was performed. No physical-device or new iOS build was tested. Full chapter contents are stored locally, not synced between devices.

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

## Historical reader architecture

Both apps load the shared reader from bundled assets and open publisher pages in a separate WebView. The shared pipeline recognizes image regions in overlapping tiles, groups dialogue using pixel and OCR evidence, and translates accepted passages through the configured provider. Layout code verifies the loaded image and atomically commits the lettering for each image after the publisher WebView reports readiness. When an area cannot be safely lettered, the reader keeps the original artwork and makes recognized text available under **Dialogue**.

The reader holds chapter progress in local storage between sessions. Firebase sync covers reading metadata for the supported built-in catalog. ML Kit on Android and Apple Translation on supported iOS versions are the no-key default. The optional DeepL relay stores server-side credentials and limits usage by verified Firebase identity.

## Historical release limits

The benchmark covers one reported screenshot and has no comparable timing baseline from the old APK. Chapter-wide OCR error rates, bilingual fluency scores, memory use, battery draw and time to first panel on a physical mobile device remain to be measured. Live DeepL, live Firebase account deletion, iOS WebKit, and publishing through either app store require separate verification. The app keeps unfamiliar artwork and ambiguous responsive image variants in their original form where it cannot safely link a translation. Visually embedded ads are handled separately in the comic reader. A site can insert new chapter images after the initial capture.

Android release signing requires the existing key. A signed iOS build requires Xcode and an Apple Developer signing identity. Cloud translation requires an authorized DeepL key, and shared access also requires deployment of the supplied relay. See the [release guide](RELEASE.md) and [relay setup](../backend/deepl-relay/README.md).
