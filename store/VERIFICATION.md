# Panel Ferry verification

## 2.15.15 · Android 64 and web · December 23, 2026

The signed Android bundle, release APK and debug APK passed package, asset and ad exclusion checks. The release lint report contained 0 errors and 7 warnings. Membership tests cover shared invitation redemption, cross-device authorization, revocation, unverified accounts, moderation and deletion. The Android bridge test covers hiding an existing ad when the account changes. The invitation page is checked at 320 pixels in English and Russian. These automated tests do not establish Google Play approval or the availability of upstream AI providers.

## 2.15.14 backend release · December 23, 2026

The membership Worker and Cloud AI Worker now support a server-side `TESTER_EMAILS` allowlist. Verified tester accounts receive unlimited chapter reservations and bypass Panel Ferry's Cloud AI request quota. The allowlist is configured separately from Google Groups. Provider capacity, safety limits and failures still apply. Membership and Cloud AI unit suites pass 17/17 and 18/18 tests. The signed build 63 was subsequently published to the internal track.

## 2.15.14 · Android 63 and web · December 21, 2026

The Android phone option now shows the [official Google Translate badge](https://cloud.google.com/translate/attribution) and opens a provider explanation with links to the service and its disclaimer. The bundled color badge comes unchanged from the official package. It sits outside the lettering layer. Tests cover English and Russian controls, original mode, saved phone results, mixed-provider fallbacks and account cancellation. The reader keeps legacy cache strings without claiming their provider.

Run `node tests/localization.mjs`, `node tests/offline-review.mjs` and `node tests/responsive.mjs` for the relevant UI and cache tests. These checks do not certify legal or Google Play compliance. The production upload key, account path, phone testing and Play review remain separate requirements. Scanner 62 and the multilingual corpus introduced in 2.15.13 are unchanged.

## 2.15.13 · Android 62 and web · December 21, 2026

**New holdout pages.** Extending the corpus from episodes 1–5 to 1–9 exposed a missing accent in Spanish episode 6, page 2. The scanner split a sentence across two regions. It also read an opening exclamation mark as a letter, duplicating a phrase in Page text. Both are now covered by `tests/publisher-transcript.mjs` and the live `tests/recognition-public.mjs --extended` check with `PANELFERRY_LIVE_OCR=1`.

The new run processed 106 Pepper & Carrot page variants in nine languages and five xkcd pages. All 183 normalized reference phrases on 36 comparable pages were available with transcript assistance, up from 182 in the first expanded run. The comparable pages covered English, Spanish, Korean, French and German. Japanese, Chinese, Russian and Italian had no comparable phrase scores. The reader kept 105 Pepper & Carrot and two xkcd passages in Page text. Three additional historical newspaper scans from Wikimedia Commons still had recognition errors. These results do not establish full OCR or translation accuracy.

**Provider comparison.** Four invented scenes with a departure time or platform number, a prohibition, a question and a sound were translated on the API 35 emulator and through public AI Horde using a simulated session. In the first complete run of this build, all four Horde scenes preserved the number, negation, question and sound. Each took 11–75 seconds including queue time. Five shorter live scenes took 6–35 seconds each. Enable `PANELFERRY_LIVE_HORDE=1` and run `node tests/live-horde.mjs --extended` to repeat these checks. Volunteer worker availability, wording and timings vary.

The phone kept the distinction between time until departure and travel duration, recognized a last train from the platform context and restored a Spanish impact sound. Its phrasing was still less natural in some exchanges. Fast and Double-check returned the same wording for those four longer scenes. AI translation → Standard is the recommended starting point for context. No individual worker has been established as the most accurate. Cloud AI responses and account checks were simulated. No live purchase or Play upload was made.

## 2.15.12 · Android 61 and web · December 21, 2026

**Recommended starting point.** Choose **AI translation → Standard** for signed-in manga dialogue. It uses scene context and avoids workers that repeatedly miss lines for that language pair. **Multiple AI checks** is useful when comparing a difficult passage. No test establishes a universally most accurate model. Choose **On-device → Fast** for the shortest waits after setup, or **Double-check** for another reading of difficult local dialogue. These phone modes do not consume online chapter allowances when cloud options are off.

**Image-only checks.** On an API 35 Android emulator, Pepper & Carrot episode 3, page 2 in English, Spanish, Japanese, Chinese and Korean yielded 43 detected regions. All 43 produced Russian output and passed the placement check. The preceding build placed 40 of 42. A second local OCR engine recovered a weak Chinese caption, two stacked Korean replies were separated, and the cleanup stopped removing a neighboring sleeve. Offline translations still contain errors in names, idioms and narrative meaning. Placement does not measure translation quality.

**Background operation.** After leaving the Android app and turning the emulator screen off, six generated panels finished scanning and translating. In a separate run, episode 3 pages 1–2 in those five languages completed in the background. All 67 detected regions produced output. The first Japanese and Chinese pages still requested review after automatic rescanning. This cannot establish that every region of the original artwork was found. Android can end work under system limits, and a suspended browser tab has different behavior.

**Publisher and lettering checks.** The web reader processed 66 Pepper & Carrot page variants from episodes 1–5 in nine languages and five xkcd pages. All 121 normalized reference phrases on 18 Pepper & Carrot pages with comparable transcripts were present with transcript assistance. Across both publishers, 69 passages stayed in the transcript because their artwork positions were unconfirmed. Three additional historical Little Nemo scans from Wikimedia Commons all needed review and contained broken words. Synthetic tests at 10–18 px located 300/300 words in each scan mode, with 287/300 verbatim matches in each. All 40 generated lettering comparisons rendered. The largest measured channel difference from the clean background was 11 out of 255.

**AI and access.** Five four-line scenes using invented dialogue and live public AI Horde workers passed the short checks in 15–106 seconds per scene, including local sound translations. The session was simulated. A separate set of four longer scenes took up to 135 seconds. Two number checks failed because the worker spelled out 15 and 8 correctly instead of using digits. The longer translations still had awkward phrasing. Tests for Cloud AI, account permissions and online replies in the Android preview used controlled responses. Production sign-in, Play billing, real phones and background execution under vendor battery savers remain unverified.

**Reproduction.** Run `node tests/offline-review.mjs`, `node tests/translation-context.mjs`, `node tests/lettering.mjs` and `node tests/recognition.mjs`. On an emulator with the debug app open, run `node tests/android-models.mjs emulator-5554 --translate --small --public` and `node tests/android-lifecycle.mjs emulator-5554 --real --screen-off`. The commands for the opt-in live tests are documented below. Release lint found zero errors and seven warnings. The verified APK is a debug build and the AAB has no upload signature.

## 2.15.11 · Android 60 and web · December 20, 2026

Inspecting the source, erasure and translated layers side by side exposed issues that a simple count of non-empty translations missed. In the Japanese edition of Pepper & Carrot episode 3, a detached pause remained beside a short reaction. In Chinese, the scanner omitted leading dots on two captions. In Korean, two separate replies shared a single translated block. Scanner 60 recovered the punctuation and separated those replies.

On the API 35 emulator, image-only checks on five editions of page 2 detected 42 regions, up from 41 after the split. Of these, 41 produced Russian text, and 40 passed the lettering check. One Chinese translation remained outside the artwork. One merged Korean passage contained a damaged handwritten syllable and was flagged for review. The previous renderer had overpainted the gap in that passage. Preserving it for review avoids losing source art. Offline translation still misinterprets some names, idioms and register.

Run `node tests/recognition.mjs` for detached-dot controls and `node tests/lettering.mjs` for grouping, review flags and cleanup. Live website and Android test commands are in the 2.15.9 section below.

## 2.15.10 · Android 59 and web · December 20, 2026

The local lettering comparison used eight strings in seven source languages with five treatments per string. Each case compared the repaired canvas with a clean copy of the same balloon. Before the fix, one Chinese example retained eight shadow pixels with a channel difference of at least 18 on a scale of 255. After the fix, no case had a difference that large, and the maximum was 11. All eight shadowed samples were identified, with no shadows added to the 32 plain controls. This measures a generated set. Text over characters, fine artwork, elaborate handwriting and exact font matching still need visual review. The Chromium suite in `tests/lettering.mjs` includes the narrow-panel regression.

For Android, the image-only public test used the five editions of episode 3 page 2. All 41 detected regions produced Russian text, and 40 passed the lettering check. This test reused translation memory. The earlier first read could take over 90 seconds when a portable language pack was required. The background work test checks that new progress can renew a timed lock while repeated status messages do not.

Live public AI Horde testing used invented dialogue. The initial harder set included a Spanish timeout and a Chinese countdown that two workers interpreted as leaving a ship. A later test with the new checks recovered the intended departure and preserved the bicycle owner, recipient and 15-minute deadline in Spanish. The two repaired examples took 53.4 and 35.5 seconds, respectively. A spelled-out number can be correct even if a digit-only comparison fails. These examples were used to develop the checks. They do not establish which model is most accurate on unseen material.

## 2.15.9 · Android 58 and web · December 20, 2026

The five-language Android image test for [Pepper & Carrot episode 3](https://www.peppercarrot.com/cn/webcomic/ep03_The-secret-ingredients.html) caught a clipped Chinese name on page 2. The standard and detailed scans in 2.15.8 both flagged it. Scanner 59 recovered the complete line from the image on an API 35 emulator. The test supplies no publisher transcript. The extra crops run through native OCR on the device. Automated checks also reject conflicting crops, changed digits, nearby balloons, lost lines and manual edits.

To repeat the Android checks, start the debug reader on a test emulator with the language packs available. Run `node tests/android-models.mjs emulator-5554 --small --public --translate`. The public cases measure recognized regions, incomplete text, output with Russian characters and regions eligible for lettering. Those counts cannot establish semantic accuracy or prove that every word on the page was detected.

### Additional live checks

Set `PANELFERRY_LIVE_OCR=1` and run `node tests/recognition-public.mjs --extended` to scan 66 page variants across episodes 1–5 in nine languages plus five xkcd pages. The extended browser run on 2.15.8 combined OCR and publisher text. It found 121/121 normalized phrases on 18 pages with a comparable transcript. There were 67 transcript-only regions on Pepper & Carrot and two on xkcd. Page variants include the same art in different languages. On episode 5, one snow drawing triggered an incomplete reading that could not be painted. A small cursive inscription on the snow globe still went unread in four editions. Never assume a page with no detected words is silent.

The chapter-level Horde test on 2.15.8 completed all 20 invented lines across five language pairs using live public workers and local translation memory. The four-line batches took 13.8–128.0 seconds. The Chinese-to-English batch took three requests. Production login and live Cloud AI still need verification. Run `node tests/live-horde.mjs` with `PANELFERRY_LIVE_HORDE=1` for another live sample.

## 2.15.8 · Android 57 and web · December 20, 2026

An additional scan of xkcd 1 found that the standard scanner had missed the opening dialogue. The follow-up checks a publisher's transcript against the visible print and retries an isolated block from the source image. Tests cover the shared mobile and web importers, 2× image variants, malformed transcripts, ambiguous matches and changed numbers.

With `PANELFERRY_LIVE_OCR=1`, run `node tests/recognition-public.mjs xkcd` for the five xkcd pages and omit `xkcd` for the 14 Pepper & Carrot pages. The live checks use images in memory.

| Public check | Result with scanner 58 |
| --- | --- |
| xkcd 1, 2, 303, 327 and 353 | 20 of 22 publisher dialogue lines matched image positions. The opening line on 1 matched both printed rows. The silent sketch on 2 remained empty. Two short lines on 353 stayed in Page text. |
| Pepper & Carrot episodes 1–3 | All 53 reference phrases were available on eight English and Spanish pages, with 25 transcript-only regions, down from 27. Six Japanese, Korean and Chinese pages were scanned without a reference score. |
| Generated small print | Both strict runs passed with 300/300 normalized words, 287/300 verbatim and zero unmatched readings per mode. |
| Android | The API 35 background test completed all six scans and translations after leaving the Activity. Local package verification passed for the test APK and unsigned bundle. |

Coordinates alone do not establish that a balloon can be repainted cleanly. The renderer can still leave original art in place when the background or the fit is unsafe.

### Automatic recovery and Android

The API 35 emulator completed a simulated network timeout and retry after switching to Home. The test checked that the CPU lock was active during background work and released on completion. It also ran six real OCR and on-device translation tasks with the emulator screen off. Run `node tests/android-lifecycle.mjs emulator-5554 --real --screen-off` with the debug build and English/Russian packs on a test emulator. The [timed wake lock](https://developer.android.com/develop/background-work/background-tasks/awake/wakelock/set) expires after 90 seconds without renewed progress. Android can still stop a service, especially at a [background time limit](https://developer.android.com/develop/background-work/services/fgs/timeout). Web browsers may suspend hidden tabs.

Recovery tests include a failed image load, a missed line recovered after a failed cloud review, a temporary translation outage, persistent failures, manual pause, quota exhaustion and an empty rescan after a manual edit. An incomplete page gets one automatic detailed pass. Temporary failures get up to two additional recovery attempts per affected item. The app leaves persistent issues for review. A verified repair can populate the local cache for identical image bytes. Horde keeps a three-minute rejection history by language pair and model in memory. No model is trained or installed on the desktop.

One direct provider test returned four empty values. Another returned the source text for Japanese during an intermediate test of the translation layer. Neither counts as a successful translation. The opt-in live test now exercises the chapter controller, including recovery, language checks and sound handling. Synthetic tests use a simulated session and cannot establish production account access or guarantee worker availability.

### AI Horde comparison

The same six invented Japanese lines were translated into Russian by three available public workers. All three kept the name, location, 12-second countdown, negative command, click and brief reaction. Gemma 4 E4B took 14.9 s, Gemma 4 12B took 48.6 s and Mistral Small 24B took 83.5 s. These times include the public queue and represent one scene per model. Qwen Flash had a crowded queue and a subsequent model listing failed, so neither Qwen model was scored. The results support showing the selected model and retaining an automatic choice. No live signed-in Cloud AI comparison was possible.

## 2.15.7 · Android 56 and web · December 20, 2026

### Scanning and lettering

| Check | Observations |
| --- | --- |
| Small print at 10, 12, 14, 16 and 18 px | Standard mode improved from 259/270 to 270/270 located words on the original nine generated sets. The new Spanish accent controls added 30 more cases. Both standard and detailed mode located 300/300 in the expanded set, with 287/300 verbatim and no extra readings. Eight differences were letter case and five were question mark width. |
| Public chapters | Imported ten URLs from xkcd and Pepper & Carrot in English, Spanish, Japanese, Korean and Chinese. Scanned 14 Pepper & Carrot pages from episodes 1–3. The eight English and Spanish pages contained all 53 normalized reference phrases after combining OCR with publisher text. Six other pages had no comparable score. |
| Placement | 27 regions came from transcripts without reliable coordinates. All 17 labels on Spanish episode 2 page 2 remained in the transcript. Painting guessed positions would risk covering the illustration. |
| Cleanup | Chromium fixtures covered five scripts, colored and faint outlines, shadows, lettering slant, balloon tails, overlapping text and protected art. Complex backgrounds and hand lettering still need visual review. |
| Speed | In 25 alternating timed samples of an 896 × 1472 raster, median Paddle tensor preparation fell from 8.39 to 4.29 ms with byte-identical float arrays. This measures one step. The final 14-page run took 0.31–4.21 seconds per page on this PC, with mixed changes across pages compared with 2.15.6. |

To reproduce the generated set on a machine with the test fonts, set `PANELFERRY_OCR_MODELS=1` and run the following command twice, adding `--detailed` on the second run.

```sh
node tests/recognition-tiny.mjs en es es-extra ko-mixed ko ko-repeat zh zh-extra ja es-control --strict
```

The score compares words in the expected positions after normalizing case, character width and punctuation. It retains accents. These fixtures were used during development. They cannot establish accuracy on unfamiliar lettering.

### Translation and app switching

The opt-in `PANELFERRY_LIVE_HORDE=1` test sent only invented dialogue to public AI Horde workers. Each batch included a pause, a negative command, a question and a sound. All 20 answers retained those meanings on review. The five batches took 3.0–62.8 seconds. Gemma 4 12B, Gemma 4 E4B and Mistral Small 24B handled different batches, so the results cannot establish a model ranking. Signed-in sessions, cloud replies, provider selection, cache attribution and access controls used test doubles. Production sign-in and Cloud AI quality still need end-to-end verification.

The Android API 35 emulator completed six generated panels in the background using real OCR and on-device English-to-Russian translation. A separate test switched away before target selection. The upgrade smoke test retained app data. Five-language model tests covered standard and detailed scans, offline translation into Russian and five reverse directions. The native-only Chinese trace confused 明天 with 明夫 on one example that the chapter pipeline recovered. Android [foreground service limits](https://developer.android.com/develop/background-work/services/fgs/timeout), forced stops and device-specific power controls still apply.

Local checks covered 32 reader and import suites, 42 backend tests, Chromium, Firefox and WebKit layouts, Android release lint, debug APK assembly, unsigned AAB assembly, matching reader assets and 16 KB alignment. See the [Play checklist](PLAY-SUBMISSION-CHECKLIST.md) for signing and production checks.

### Implementation references and cost

The scanner uses targeted rereads for small regions. [Google's text recognition guide](https://developers.google.com/ml-kit/vision/text-recognition/v2/android) explains how character dimensions affect recognition. [PaddleOCR's slicing guide](https://www.paddleocr.ai/latest/en/version2.x/ppocr/blog/slice.html) discusses overlapping regions. The [manga-image-translator settings](https://github.com/zyddnys/manga-image-translator/blob/main/manga_translator/config.py) separate detection, mask expansion, inpainting and rendering. Panel Ferry limits edge cleanup to connected pixels on smooth paper. [AI Horde's queue guide](https://haidra-org.github.io/AI-Horde/explanation/request_feasibility_and_queue_pressure/) explains why a listed model can still be slow.

The Android app already includes [Google ML Kit](https://developers.google.com/ml-kit/guides) for free on-device processing. [ML Kit translation](https://developers.google.com/ml-kit/language/translation) may translate through English between two other languages. [Cloud Vision](https://cloud.google.com/vision/pricing) and [Cloud Translation](https://cloud.google.com/translate) have limited free usage and charge beyond those allowances. This release adds no paid Google service and sends no new categories of reader data to Google.

## 2.15.6 · Horde routing and Android background verification · December 19, 2026

AI Horde standard routing now skips preferred model queues beyond the advertised capacity threshold when a compatible model has room. The Android CI workflow includes a device test for background translation. No OCR or lettering production code changed. Emulator/API 35 checks passed for generated Japanese, Korean, Chinese, English and Spanish text, including short signs and sounds in standard and detailed modes; offline Russian translations and lettering placement passed. The direct native OCR trace misread one Chinese character (`明天` → `明夫`) while the chapter-analysis path recovered the intended text. The Android UI smoke flow passed, and `tests/android-lifecycle.mjs` confirmed a synthetic scan and translation finished after switching to the Android home screen.

The 33 automatic `.mjs` suites passed, along with browser tests in Chromium, WebKit and Firefox (1,512 guide views and 432 app screens), all three backend package suites, the independent NumPy decoder reference (maximum logit error 0.0182), Android release lint, debug assembly and unsigned AAB build. APK/AAB validation passed matching reader assets and 16 KB native alignment. On a fresh API 35 emulator install, the UI smoke test, `android-models.mjs --small --translate` and `android-lifecycle.mjs` passed. The device tests covered five source languages into Russian, five reverse directions, and a synthetic translation continuing after switching to the home screen. Translation took 182 seconds on the first Japanese cold run while the portable pack downloaded, then 7–8 seconds for several subsequent cold directions; cache hits were under 15 ms. Public import checks passed on 10 chapter URLs spanning five languages. OCR completed on 14 public Pepper & Carrot pages. English and Spanish transcript phrases scored 8/8 pages fully, including 17/17 phrases on Spanish episode 2 page 2. The Japanese, Korean and Chinese pages had no matching transcript score.

Small-print holdouts still fail: standard OCR scored Spanish 26/30, Chinese 29/30 and mixed Korean 24/30, while a repeated-syllable Korean control scored 30/30. Detailed mode did not fix the mixed Hangul result and scored 19/30 on the Spanish extra holdout and 26/30 on the Chinese extra holdout. A temporary 2× Paddle scale experiment kept mixed Korean at 24/30 and nearly doubled its runtime, so it was discarded. These generated fixtures and publisher pages do not demonstrate universal OCR accuracy.

Direct unauthenticated AI Horde probes confirmed that a compatible model can answer a short Russian translation request, but did not establish signed-in app quality. The preferred Qwen requests encountered long public queues, and a generic mixed-language batch from a smaller model included Spanish punctuation in one Russian line and rendered similar sounds inconsistently. The actual chapter prompts have more context and validation, but live signed-in chapters were not tested. Cloudflare deployment and Play upload remain separate. Do not treat the synthetic request as a quality score.

## 2.15.5 · Translation order and cloud image limits · December 19, 2026

Android build 54 and web. Cloud AI now checks decoded JPEG size before model execution, and a translation response is matched to its original OCR row before it is saved. The emulator recognized generated Japanese, Korean, Chinese, English and Spanish text in standard and detailed scan modes. A public OCR run covered 14 Pepper & Carrot pages. The 8 English and Spanish pages matched their printed transcript phrases, including 17/17 on Spanish episode 2 page 2. Four Japanese, Korean and Chinese pages completed OCR without a local transcript score. Separate English and Spanish tiny-text holdouts found misses at 10–12 px and mixed Korean syllable combinations. Public chapter import passed on 10 xkcd and Pepper & Carrot URLs across five languages. Reader, progression and backend AI tests passed after a rejected Horde parser edit was reverted. The Android debug build succeeded and installed on an API 35 emulator, where five-language OCR and offline translations ran. This is a bounded test set, not proof of perfect recognition or translation. The new commit is local; CI publication, Cloudflare deployment, signed Play distribution and wider licensed-chapter review are pending.

## 2.15.4 · OCR, cloud image bounds and bridge hardening · December 19, 2026

Android build 53 and web. Cloud vision now retries dense crops at smaller rasters before sending them, ambiguous OCR corrections stay attached to their original bubbles, duplicate AI IDs are rejected, and native bridge payloads are bounded. Reader, OCR, multilingual, translation-context, responsive browser, backend cloud AI, Android lint and debug assembly checks passed. Live publisher OCR, production Play signing and physical-device validation remain environment-dependent release steps.

## 2.15.3 · OCR and release synchronization · December 18, 2026

Android build 52 and web. This follow-up covers the partial-stride OCR fix, stale chapter overlay cleanup, multilingual name/context safeguards and synchronized release metadata. The focused OCR, lettering, translation-context and website-layout suites passed, the broader 26-suite reader matrix passed, the web bundle was rebuilt, and Android release lint plus the debug APK build passed. The optional printed-language OCR fixtures still require `PANELFERRY_OCR_MODELS=1`; production Play signing and physical-device validation remain release steps.

## 2.15.1 · Early shelf opening · December 17, 2026

The deployed 2.15.0 sample could beat the initial IndexedDB shelf read in a fresh Chromium profile. With the shelf opening deliberately delayed, `node tests/shelf-startup.mjs` reproduced the lost entry before this fix and passed afterward, including a reload and an existing bookmark. The on-device guest shelf is independent of account startup. The scanner, lettering and model data are identical to 2.15.0.

The 2.15.0 progressive translation pipeline also completed the same 50-strip fixture below with OPUS Best in 67.47 seconds after pack installation, with first draft at 2.80 seconds, 47 ready, three partial and zero failed strips. The local Android emulator independently produced the complete captions, correctly spelled uniform label and four translated diagonal impacts. These test results do not guarantee fluent handling of slang or effects across all art styles.

## 2.15.0 · Continuous comics and offline packs · December 17, 2026

Android build 49 and web, scanner 55. Baseline 2.14.1 (71711411). Numbers below describe specific fixtures, not a human translation score, a comprehensive security review or a guarantee that every word was detected.

- **Recording replay:** Compared the first 50 public image strips of Naver title 858390, episode 1, in Chromium using the actual Korean and Russian OPUS packs, with the original artwork supplied locally. No recording, chapter images or OCR transcripts are in the repository. The scanner kept the full caption instead of isolated 게 or 내, picked up the verdict next to a heart, separated a dark sign from narration and found a door creak, a swish and four slanted impacts. Masks were spot-checked on strips 8, 12, 18 and 31. A cropped uniform tag is kept for review rather than painted as ordinary speech.
- **Timing:** In a same-browser, baseline-first pass on the 50 strips, OCR went from 76.61 to 64.43 seconds, repeat OCR from 19.11 to 11.84 seconds, and Quick translation from 10.06 to 7.75 seconds with model files already installed. No recognized text or box changed on the cache repeat. This was an intermediate 2.15 run, before the final low-confidence and idiom checks. Independent two-order OCR checks on eight strips averaged 10.51 → 7.71 seconds at 690 px width and 7.89 → 5.16 seconds at 345 px. Device load and chapter composition matter.
- **Best mode:** The final 50-strip Chromium run produced 84 region records including continued halves. 81 accepted a rendered patch. Two cropped or uncertain tags needed review, and a tiny label had no safe replacement. One impact across strips 43–44 was not resolved, and some slang, insults and speaker references are still mistranslated. Neither placement counts nor a high OCR confidence measure semantic accuracy. The chapter was tested as a local batch, not as a signed-in publisher session.
- **Other sources:** Real public checks included 14 Pepper & Carrot OCR pages and live chapter and transcript extraction. An Android development pass on 20 pages across episodes 1–4 and 6 in English, Spanish, Japanese, Korean and Chinese plus xkcd 1, 2 and 353 produced 168 regions. Of 149 non-incomplete lines with Cyrillic output, 39 were transcript-only and 94 of the remaining 110 had accepted placements. The rest were withheld for mask, collision or confidence checks. These are different pages and metrics from the recording replay.
- **Languages:** 150/150 located words in the main five-language 10–18 px browser set, 142 verbatim, with remaining width and case differences. Harder holdout samples still miss some 10 px characters. All 15 short-word samples passed both Android scan presets; a second 15 translated lines fit their artwork. On an API 35 emulator, 25 station-location questions retained the expected noun and question across the five sources and Russian as an additional destination. All five real OPUS routes to Russian retained the door and closure in a sentence probe. A cached reread made no new decoding calls. Cloud translation, accounts and vision were tested with fixtures, not paid requests.
- **Regression:** 35 local checks plus three opt-in live checks, including 42 backend cases, guide (1,512 views) and app screens (432) across Chromium, WebKit and Firefox. Pack tests read 26 miniature tensors in five transactions and covered four memory profiles, atomic resume checkpoints and data limits. Android release lint: 0 errors, 7 warnings. Verified test APK, 16 KB alignment, unsigned AAB, and 83 shared reader assets. No Play submission, physical-device or production-load testing.

Reproduce with the commands below for 2.14 and also run `node tests/pack-store.mjs`, `node tests/strip-cache.mjs` and `node tests/translation.mjs --portable-all` (large opt-in model downloads). Live fixtures depend on publisher availability. Rescan older saved chapters explicitly. Editing a line or saving an exact phrase remains available.

## 2.14.1 · Korean offline reading follow-up · December 16, 2026

The second Korean test balloon also exposed a renderer failure: matching outer edges were sky, not paper. A new Chromium regression replays the Android geometry on the actual fixture and checks the decoded publisher patch as well as the raw cleanup. The available frame narrowed from 99.58% of the panel to 65.14%. None of the 10,971 dark lettering pixels counted by the test remained, and the measured sky and outline pixels were unchanged. On the Android emulator the complete Russian text fit inside on three lines. This test exercises both English and Russian display strings.

On the Android API 35 emulator the public Korean test chapter opened behind the cover and both lines were painted, but reviewing the resulting words exposed an error missed by the geometry checks: a reported departure had become an arrival. The revised translation retained the stammered addressee and reported a departure in both English and Russian. The full Russian reader journey showed the correct title and boarding action. Repeating the visit reused the local OCR and translation caches. Tests cover other names and modes of travel, different weather and meeting places, negation, already correct drafts, private edits and an automatic AI fallback without a connected session. These are language-specific safeguards, not a general guarantee of fluent offline translation.

Additional public checks on scanner 54 followed Pepper & Carrot episodes 3–6 across five languages (20 editions, 170 page references). Ten additional Android pages from episodes 4 and 6 produced 90 regions and 74 non-incomplete lines with Russian-script output. Twenty had no coordinates; 46 of the remaining 54 were accepted for placement. Together with the 13 public pages below, this is 92 of 107 positioned lines placed and 38 transcript-only lines. This is coverage, not a human quality rating.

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
