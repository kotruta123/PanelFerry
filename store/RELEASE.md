# Store submission

Panel Ferry 2.15.16 (build 65) is a synchronized Play-readiness release for Android and the web only. GitHub Actions prepares a debug APK, an unsigned Android App Bundle and the web reader from the same commit. The legacy iOS source is retained; no iOS package is built or published. The CI debug certificate can differ between APK builds. Preserve local reading data before changing signing identities.

## Google Play

Use the [Play Console setup and bilingual listing](GOOGLE-PLAY.md) to prepare billing, ad consent, signing and store materials.

1. Open the existing app record for `studio.panelferry.reader`, or create one if the app has never been enrolled. Configure Play App Signing and upload an AAB signed with the authorized upload key to the internal testing track. Keep the private PKCS12 upload key for later releases.
2. Verify an APK update over 2.4, a Play test install from the AAB, an English webpage translated to Russian, actual Korean and Japanese illustrated chapters, and interrupted translation. Check storage and battery behavior on a lower-end phone. Verify a live Firebase account, sync on a second phone, and in-app account removal.
3. Check the [privacy notice](https://kotruta123.github.io/PanelFerry/privacy/) and [account deletion page](https://kotruta123.github.io/PanelFerry/account-deletion/). Enter their URLs and Data safety answers in Play Console. Supply a support address, content rating and permitted screenshots captured on the target devices. Declare the dataSync foreground service with a demonstration of a reader starting and stopping a background translation. Review publisher catalog terms and content access before commercial distribution.
4. Increment the version code for future releases. Keep the app signing and upload identities recorded separately once Play App Signing is active.

[Google Play User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311)  
[App Bundle testing](https://developer.android.com/guide/app-bundle/test)  
[Android app signing](https://developer.android.com/studio/publish/app-signing)
[Google Play target API requirements](https://developer.android.com/google/play/requirements/target-sdk)
[Android 16 KB page support](https://developer.android.com/guide/practices/page-sizes)

## 2.15.16 release notes

- Scanner 63 separates ruled fields and paragraphs in Korean letters. It checks weak regions at a different size and can ask Android's local recognizer for a second reading. Reprocess older chapters to update the scan.
- On Android, choose **On-device → Adaptive** to check likely omissions without a back-translation. **AI translation → Standard** remains the starting point for dialogue. **Fast** with **Finish on device** limits the time spent on missing replies. Cloud image recognition works in these modes only after you enable it for your account.
- The Android service can deliver translation and retry timers when the hidden WebView stalls. You can still pause from the notification. System restrictions still apply.
- Chapter actions stack on small screens. The reader checks pink titles and credits against the surrounding paper before covering them. Uncertain placements stay in page text.
- Both Android test packages keep advertising disabled. The web and Android reader share the same scanner, cloud validation and translation changes.

## 2.15.15 release notes

- The Android test builds omit the advertising and consent SDKs and the advertising ID permission. Ad-enabled builds only show banners for signed-in free readers outside chapters.
- Redeem the organizer’s invitation from **Settings → Reading plan** once per verified account. The tester plan removes app ads, daily chapter limits and Panel Ferry Cloud AI quotas across devices. Providers can still restrict requests. A test invitation does not start, change or cancel a subscription.
- Open the private invitation for the matching APK, web reader and Play group. APKs from GitHub use a different signature from Play. Joining the group and opting in to a published Play closed test are separate steps.

## 2.15.14 release notes

- Tap the Google Translate badge in the Android translation settings, chapter header or line details for information about automatic translations. The badge stays outside comic artwork. New phone translation cache entries retain the provider. Older plain text entries continue to appear as translation memory.
- Removed stray closing punctuation in some English contractions translated to Russian. The reader keeps legitimate parentheses.
- Android build 63 and the web reader include scanner 62 and all previous fixes. The debug APK and unsigned AAB are for testing. Review the [submission checklist](PLAY-SUBMISSION-CHECKLIST.md) before uploading a signed bundle to Play.

## 2.15.13 release notes

- Scanner 62 uses matching publisher text to restore accents across a split sentence while keeping each balloon in place. It also checks unique Spanish exclamations for a misread opening mark.
- The reader recognizes the isolated Spanish impact **¡CRAC!** before sending dialogue to a translator. It keeps ordinary words and ambiguous bare labels available for context.
- Android and web readers share new checks for train and boat departure times, tickets, lending and time limits. AI Horde receives cues to keep written numbers and check the reading of Chinese forms of address.
- Use **AI translation → Standard** for signed-in dialogue, or **On-device → Fast** for local reading without an online chapter allowance. The Android preview and **Double-check** options from 2.15.12 remain available. Reprocess older chapters to run the new scanner.

## 2.15.12 release notes

- On Android, choose **On-device → Double-check** to compare tricky dialogue using local language packs. The free offline modes have no chapter allowance. Fast stays the default.
- For signed-in reading, start with **AI translation → Standard**. Use **Multiple AI checks** when an independent review matters more than speed. The reader learns which workers repeatedly miss lines for the current language pair during this session.
- **Finish on device** previews installed phone translations while online AI works. If lines remain missing, they can be filled locally. Tap a line to inspect its source. **Keep original** leaves unfinished lines for review.
- Scanner 61 checks weak Chinese and Japanese captions with a second OCR engine, separates touching Korean speech balloons, and protects colored artwork beside lettering. Use **Reprocess chapter** to update old scans.
- Chapter work on Android can now time out and recover from a missing scanner or translator reply while another app is open. Manual pauses, account checks and Android service limits still apply.
- Android build 61 and the web reader share the same source. The additional phone modes need Android's translation bridge. The APK is for testing and the AAB still requires the Play upload signature.

## 2.15.11 release notes

- Scanner 60 looks for evenly spaced dots just outside Japanese and Chinese text boxes and includes confirmed pauses in the replacement.
- Separated Korean replies with their own pauses keep distinct positions. If handwritten Korean contains a suspicious mix of characters, the reader requests another pass and keeps the original artwork when still uncertain.
- The reader recognizes a drawn Japanese hesitation and checks stray punctuation, forms of address and some quantity and fantasy terms in Russian output.
- Android build 60 and the web reader share the same scanner. Use **Reprocess chapter** for older scans. **AI translation → Standard** is the recommended starting point for everyday dialogue.

## 2.15.10 release notes

- Short panels can use the original lettering size when there is room. Verified drop shadows follow the replacement lettering. Cleanup follows faint corners of a shadow without extending the mask over a balloon outline.
- When a chapter is running in the background on Android, progress inside long downloads and image strips can renew CPU protection. Pausing or finishing releases it.
- AI Horde spends less time waiting on stalled requests. Standard recovery can offer one job to several compatible models. The reader checks for conflicting numbers and distinguishes a boat departure from getting off a boat in Chinese countdowns.
- Android build 59 and the web reader share scanner 59 and the updated lettering and translation logic.

## 2.15.9 release notes

- Scanner 59 rereads a cut-off Chinese or Japanese caption on Android at twice its original size. Two crops must agree on the longer text, preserve the visible beginning and fit the same lines without overlapping another balloon.
- The recovery pass checks up to three incomplete captions per page. It skips complete lines and never sends the crops to a cloud provider. Use **Reprocess chapter** to refresh a saved scan.
- The web reader and Android build 58 share the updated scanner. The extra image check uses Android's existing native OCR.

## 2.15.8 release notes

- Android protects background processing while a chapter is active. The screen may turn off. Progress renews the temporary CPU lock, which ends on completion, pause or return to the reader.
- A missed line gets a detailed reread. Temporary scan and translation failures get up to two automatic recovery attempts after the normal provider checks. The reader keeps successful work and leaves unresolved passages available for review.
- Choose Standard for everyday dialogue, Multiple AI checks for difficult passages or Fast for a shorter queue. AI Horde uses public wait estimates when available. A rejected batch can move a different model ahead for that language pair.
- Scanner 58 checks the publisher’s English dialogue against handwritten text. When a single speech block is hard to read, it retries that area from the original image.
- On numbered xkcd pages, the reader can use speaker-labelled dialogue from the publisher. The reader shows lines with no reliable position in Page text. It skips scene directions and title notes.
- Reprocess an older chapter to use the new scanner. The web reader, test APK and unsigned Android bundle share the same source revision.

## 2.15.7 release notes

- Android starts its foreground service during panel recognition, including while you choose a language. The notification switches to translation progress when you start translating.
- Scanner 57 improves small Spanish and Chinese replies and distinguishes similar Korean sound effects. Reprocess a saved chapter to refresh its lettering.
- The reader cleans faint fringes on smooth backgrounds, measures short Latin lettering and keeps repeated publisher lines separate.
- AI Horde adapts to slow workers, checks duplicate response IDs and shows the model used in the dialogue view. Multiple AI checks compares complete sentences and preserves numbers when drafts disagree. Chapter memory recognizes more introductions, including greetings.
- The Android test APK, unsigned bundle and web reader use the same sources at build 56. See [verification](VERIFICATION.md) for coverage and limits.

## 2.15.6 release notes

- AI Horde standard routing avoids preferred model queues beyond the published capacity threshold when another compatible model is available.
- Android CI verifies that a synthetic scan and translation continue while the reader app is backgrounded.
- Keeps app and store metadata synchronized at version 2.15.6, build 55.

## 2.15.5 release notes

- Keeps each translation attached to the matching OCR bubble even when a provider returns results in a different order. Ambiguous repeated lines and incomplete provider responses keep the original text rather than risking swapped lettering.
- Rejects cloud vision payloads above a decoded 384 KiB JPEG limit before model execution, with malformed-base64 coverage.
- Keeps Android, web, store metadata and release verification synchronized at version 2.15.5, build 54.

## 2.15.4 release notes

- Bounds cloud vision JPEGs below the request limit by retrying at smaller rasters before upload.
- Rejects ambiguous OCR edit matches and duplicate AI translation IDs so text and saved corrections cannot move between bubbles.
- Bounds Android bridge payloads, keeps background translation observable, and adds a reduced-motion-safe progress pulse.
- Keeps Android, web, store metadata and release verification synchronized at version 2.15.4, build 53.

## 2.15.3 release notes

- Fixes detector input handling for image heights that end between OCR strides, preventing shifted boxes and undefined padded rows.
- Clears stale translated text, masks and artwork overlays when a publisher view changes chapters, while preserving active patches for the same snapshot.
- Learns multi-part names with diacritics and surname connectors more reliably and gives cloud translation explicit guidance to preserve short particles, negation, honorifics and reactions.
- Keeps the release artifacts, web cache version and Android package metadata synchronized at version 2.15.3 (build 52).

## 2.15.2 release notes

- Increments the Android version to build 51 for the first Play upload or the next Play update.
- Adds the Play submission preflight and keeps the release artifact, privacy links, account deletion flow, and data-safety inventory aligned with the Android build.
- No scanner, translation, lettering, cloud, or shelf behavior was removed from 2.15.1.

## Web release

Run `node tools/build_pages.mjs` from the repository root with Node.js 22 to build `outputs/pages/`. For a synchronized release, run the Pages workflow on `main`. Verify the deployed reader and the matching Android downloads in the GitHub prerelease. This workflow does not submit to Google Play.

## 2.15.1 release notes

- Fixes a startup ordering issue found in the deployed reader. If an edition was opened before the shelf database returned its initial contents, the first save could disappear or an existing bookmark could reset. The reader now loads prior editions before choosing what to open or save. This does not wait for account or cloud services.
- Includes the same scanner, translation and lettering updates as 2.15.0. The sample, progressive chapters, prepared editions and original artwork use the same local shelf.

## 2.15.0 release notes

- Scanner 55 checks overlapping OCR candidates against the full line before accepting a shorter, higher-confidence crop. It separates dark signs from narration and gives stretched cries, slanted impacts, squeaks and other drawn sounds another chance at recognition. Decorative hearts and title art are protected.
- Replacement lettering follows the source size and weight in oversized captions. The eraser checks the edge of the paper, dark signs and uniform labels separately. The reader keeps split captions continuous and no longer inserts a transcript bar between two parts of a drawing. Use **Page text** while a panel is visible, including from the fullscreen controls. New control animations honor reduced motion.
- Offline changes include repetition guards, short multi-sentence balloons, Korean subjects, names, negation, ages and commands. New introduction patterns also inform AI scenes. Saved phrases and manual edits still take precedence. These are translation and context rules, not a retrained model.
- Pack installation now validates metadata and tensor data and writes each checkpoint atomically. Weight reads are batched. Large desktops can keep both sides of an English pivot in memory until idle; mobile keeps one decoder. The reader only reuses a joined scan for matching artwork. AI requests opt out of browser caching, cookies and referrers.
- Choose **Reprocess chapter** on older saved editions, or reopen a source. No need to reinstall packs or erase the shelf. Some difficult effects, low-confidence crops and speech with ambiguous speakers can still need review. See [verification](VERIFICATION.md) for measurements and limits.

## 2.14.1 release notes

- When the scanner sees the same scenery on both sides of a white balloon, it now checks the actual interior before erasing ink or sizing the translation. This fixes a blue patch and words placed across the balloon outline in the second Korean test panel.
- Includes the covered scan, lettering and OCR updates from 2.14.0. A follow-up Android reading test caught a lost speaker address and a departure translated as an arrival. For English and Russian, the local reader can now repair these specific Korean constructions after checking the draft. It also distinguishes a planned meeting from a completed one and keeps the transport noun in short headings when nearby text supports it.
- The same checks apply to offline fallback after an automatic cloud request. A successful cloud translation, an explicit saved phrase or a manual correction takes priority. Open the source again to produce a new translation; previously saved chapters are not silently rewritten.

## 2.14.0 release notes

- Automatic chapter discovery stays behind an opaque loading card. Android keeps Cancel, Back and manual website browsing available, and waits for the restored reading position before showing the website layout. Static pages can skip the scroll pass. Background chapter preparation does not take over the screen.
- Scanner 54 improves very small lettering, repeated Korean sounds and short Japanese questions. Tinted balloons use the paper around individual strokes; nearby speakers, clipped punctuation and lettering weight get additional checks. When placement is unsafe, the illustration stays intact and the translation is available below the panel.
- Temporary chapter vocabulary carries explicitly introduced names and confirmed labels between scenes. Offline translation distinguishes replies to thanks and apologies. Recognized sounds can use a local translation when the image model copies the original. Existing private phrase memory, corrections and AI consent settings remain in effect.
- Publisher capture skips editable fields. Android limits the data that can cross from the website into the reader and suppresses website dialogs while the site is hidden. Loading and options animations respect reduced motion.

## 2.13.5 release notes

- The reader, guide, website view and PDF export can now replace more multi-line dialogue inside rounded white balloons. The extra pass checks the actual lettering and leaves angled borders and surrounding illustrations in place. It runs only if normal repair cannot handle the crop.
- This build includes all 2.13.4 changes. The app keeps the original visible and offers **Text on this page** when a translated line cannot be placed reliably.

## 2.13.4 release notes

- The guide and reader remove colored fragments left by antialiased letters and scaling on small screens. Replacement lettering adapts to the original weight, slant, ink color and balloon shape. Both sample balloons and the narration are available offline in all 20 reading languages.
- Scanner revision 53 improves tiny words, repeated sounds and East Asian lettering. The reader skips unchanged panel layouts and reuses duplicate local translations while retaining separate speakers in AI requests.
- The sound dictionary covers 59 sound families and the short-reply dictionary covers 33 intents in 20 target languages. Chapter context remembers more introductions. Verified readers can choose to remember a correction for the same language pair on this device.
- When a line would damage the drawing, open **Text on this page** below the picture. Mixed illustrated PDF exports keep these translations after the panel; the text-only fallback is still available.
- The existing Prepare Next queue, cloud shelf, consent controls and free offline translation remain available. No change to cloud quotas or billing.

## 2.13.3 release notes

- Android and the web share the same reader and translation workflow. Cloud first is an opt-in for verified accounts: it translates with nearby dialogue and falls back locally when offline or out of allowance. Cloud image review is a separate choice. Guests can still translate offline.
- Prepare Next queues up to five chapters, reports progress and retries failed imports. Prepared chapters can reuse scanned artwork for offline reading. Enable chapter sync under Settings → Account to save new editions and corrections for 90 days. The private shelf stores up to 50 editions or 5 MiB. It does not store image files.
- The scanner reads small replies, vertical text, tinted balloons and tilted sounds. It reuses identical images and limits expensive retries. Lettering repairs protect colored details and remove more of the original outlines. Supported publisher transcripts provide labels and sounds when OCR cannot locate the letters safely.
- English and Russian onboarding, reader controls, translation presets and saved phrases are included. Updates to settings and the public privacy pages explain which features send text or image crops online.

Install the debug APK on a test device or open the [web reader](https://kotruta123.github.io/PanelFerry/). The unsigned AAB is for signing before Play distribution, not direct installation.

## 2.13.2 release notes

- The home page and guide use a simpler vector ferry illustration that stays sharp on phones and larger screens.
- English and Russian controls, translation options, settings and account messages use clearer wording. The revised guide appears once for existing readers.
- Guests can translate offline without an account or a daily chapter limit. Download language packs once while online. Sign in for AI translation with story context; website loading and AI need the internet.

## 2.13.1 release notes

- The offline reader preserves the subject of Korean rhetorical questions, separates orders from replies and handles polite speech split across panels.
- Small tilted labels can retain their angle and ink color. The scanner checks for clusters of disconnected background print before treating them as speech.

## 2.13.0 release notes

- **Panel Ferry: Manga Translator** opens with an interactive five-step guide in English and Russian. Switch languages and try the original sample, skip at any time or replay it from Settings.
- The Korean scanner reads isolated speech and large captions, separates overlapping effects, and uses a new scan revision for saved chapters. Offline translation uses nearby dialogue for short exchanges. Apply a correction to unedited exact matches in the same chapter.
- The reader filters more publisher overlays and unsolicited navigation. Information about sharing text with online models appears beside the controls.
- Admins can search by reader ID, select a rule violation, and restore access. The service protects the admin account from in-app deletion. Blocking pauses translation access while Play billing is managed separately.
- Review [Privacy](https://kotruta123.github.io/PanelFerry/privacy/) and [Rules and appeals](https://kotruta123.github.io/PanelFerry/terms/) in English or Russian.

## 2.12.0 release notes

- Try the first-run guide, adjust appearance and translation language, and reopen the guide from Settings.
- Check daily chapter usage, reuse same-day reservations across devices and apply a complimentary Plus code on web or Android.
- Manage Plus through Google Play when configured. Test APKs use demonstration ad units. The reader and dialogs stay clear of app banners.
- Protect chapter claims, account roles, subscription checks and code issuance on the membership service. The cloud relay requires the new reader's chapter header.
- Android now shrinks release resources and code, restricts backups and supports a production signing certificate allowlist.

## 2.11.16 release notes

- Review missed lines and jump straight to the affected panels. Keep completed translations when retrying individual failures.
- Recover large lettering, repeated replies, Korean shorthand and more hand-drawn effects. Use chapter history for Context AI and AI Horde.
- Switch to Context AI directly in translation settings. Cloud image recognition has its own opt-in.
- Find chapters in a series, open followed updates from the header and filter the shelf to reading in progress.
- Check Android release warnings, package alignment and bundled reader files before publishing test builds.

## 2.11.15 release notes

- Fast mode can use more compatible online workers and avoids slow queues when other models are available.
- If the live worker pool loses a required feature, the reader refreshes availability and sends the scene again with a plain JSON instruction.

## 2.11.14 release notes

- Download and share translated chapters as illustrated PDF files or plain text.
- Follow a series from a saved website and turn on alerts for new chapters or finished translations. Sources refresh while reading and on return.
- Android keeps active translations running when switching apps. iOS requests background time and resumes interrupted work on return.
- The scanner reads additional drawn sounds and short reactions. All AI compares online drafts when available and uses chapter context for dialogue across panels.

## 2.11.13 release notes

- The reader checks punctuation where English and Russian sentences continue into another speech bubble. It also checks agreement in Russian dialogue before accepting a revised translation.
- Large incomplete replies get a second pass in smaller batches to reduce the number of online requests.

## 2.11.12 release notes

- The scanner reads outlined brush lettering and large reactions in speech balloons. Sound effects follow the original position, angle and outline.
- English and Russian translation keeps split sentences together and distinguishes martial arts titles from names. Chapter headings can translate while images are being scanned.
- Signed-in readers can select Fast or AI team under AI Horde. AI team uses a second available model to review dialogue. Service queues can delay either pass.

## 2.11.11 release notes

- The Korean scanner checks oversized and angled text, glowing letters, sound effects and dialogue that straddles two images.
- The reader removes more of the original strokes on shaded paper and uses the color and angle of illustrated lettering for replacements.
- English and Russian translation keeps earlier dialogue in reading order, checks measurements, and keeps sound effects out of the conversation. The reader retries temporary AI Horde delays.

## 2.11.10 release notes

- Switch the interface between English and Russian at the top of the reader. The chapter language is a separate choice.
- AI Horde and Context AI controls appear after sign-in. Saved chapters use surrounding dialogue during translation.
- Improved Korean title, watermark and split-balloon handling. Recognized handwritten reactions can be lettered in place in color.

## 2.11.9 release notes

- The scanner reads italic lettering in gray and touching balloons, keeps Spanish lines together on English sites, and reports progress inside tall sections.
- Android checks gaps in Spanish lettering against the shared scanner. Retries reuse available panels.
- English and Russian translations keep echoed words and names in context and recheck shifted answers. Lettering leaves room for balloon tails and colored decorations.

## 2.11.8 release notes

- Online AI translation requires a Panel Ferry sign-in. Context AI and cloud image recognition require a verified account. Guests can read and translate on their devices.
- The scanner checks narrow reactions at a wider scale and distinguishes gaps in black type from outlined text. Bubbles across image boundaries follow the same desktop font limit as other dialogue.
- English and Russian translation rechecks unfinished possessive questions. Russian dialogue receives additional checks for grammatical agreement.

## 2.11.7 release notes

- The reader joins Korean and Spanish sentence fragments for online translation into English and Russian. It checks each part before placing the text back in the corresponding bubble.
- Korean recognition handles large tilted shouts on white paper and text that ends at an image boundary. Silent pauses and identified staff credit blocks keep their original lettering.
- Chapter context retains earlier introductions when a name appears inside a longer word.

## 2.11.6 release notes

- Small phone and native image overlays account for the width of long translated words.
- Korean lifespan comparisons retain the direction of the comparison in the translation prompt. Spanish prompts clarify first-person verb forms.

## 2.11.5 release notes

- AI Horde rechecks Korean forms of address in English and Russian to prevent a mistranslated title from spreading through later scenes.

## 2.11.4 release notes

- Korean OCR rechecks glowing and outlined lettering, including short replies across panel borders.
- English and Russian translation rechecks contradictory Korean counts. Historical time units have explicit context.
- Spanish dialogue gets a second scan for uncertain lines. Story mode opens numbered Pepper & Carrot pages and skips site navigation and comments.
- Small balloons use the native-resolution lettering when the browser cannot fit text at phone width.
- Select **Reprocess chapter** on older saved chapters to apply the updated scanner.

## 2.11.3 release notes

- English and Russian lettering keeps both parts of a Korean follow-up question when the service drops the second question mark.

## 2.11.2 release notes

- The scanner reads across image cuts in dark and light balloons. It rechecks overlapping words, tilted handwriting, short reactions and ellipses.
- The reader uses the shape of the lettering to protect balloon outlines and panel borders during replacement.
- Spanish scans cover inverted colors, short replies and accents. English and Russian translations use the latest exchanges and earlier occurrences of names and terms.
- AI Horde retries lines that failed validation and can use a second available model for individual lines. It also waits and retries once when the service reports a short queue delay.
- Select **Reprocess chapter** on a saved chapter to run the updated scanner and translator.

## 2.11.1 release notes

- The Korean scanner rechecks short reactions and tightly spaced lines. It keeps the strongest readings from both scans and recognizes circled age ratings.
- Lettering follows the edges of curved and pointed bubbles. It blends the background around the original strokes, including dialogue split across images.
- AI Horde retries Korean dialogue that still contains untranslated words in English or Russian output.
- Select **Reprocess chapter** on a saved chapter to update its scan.

## 2.11.0 release notes

- Choose **Translation options → AI Horde** to translate online for free with chapter context. External servers process the text. Availability and queue times vary. Panel Ferry applies no daily limit to this engine.
- Select **Context AI** for cloud-only translation with the shared daily allowance. **Automatic** still offers on-device fallback.
- Read Korean speech with PaddleOCR, including white letters on gradients and dialogue split between images. Open a saved chapter and select **Reprocess chapter** to rescan it.

## 2.10.8 release notes

- Clear the colored glow around bright lettering on shaded speech bubbles.
- Improve Korean martial arts terminology, time units and Russian number agreement in Context AI.

## 2.10.7 release notes

- Keep valid Russian translations of Korean place names when the model also supplies a romanization.
- Check the margin around possible lettering before reporting an unread bubble on a textured illustration.
- Straighten and reread italic Korean lines when a low-confidence digit or a misread question ending appears.

## 2.10.6 release notes

- Read Korean dialogue across adjacent comic strips and fit one translation across both halves of a verified white bubble.
- Improve recognition of glowing type, short Korean lines and Hanja annotations. Report lettering that still needs review.
- Use Gemma 4 for contextual translation and keep processing locally when the daily allowance runs out. Compatible browsers can use their built-in translator before downloading larger offline packs.
- Activate the refreshed web cache on install. Reload the reader and choose **Reprocess chapter** on older saved chapters.

## 2.10.5 release notes

- Fit translations inside the original speech bubbles. Preserve the artwork around the replaced lettering, including shaded and translucent backgrounds.
- Improve Korean OCR with overlapping tiles and targeted rereads. Update the detected dialogue count as the chapter is scanned.
- Use GPT‑OSS‑120B for Context AI text translation. Preserve successful lines in partial cloud results and translate the remaining lines on the device when possible.
- Use optional cloud image recognition on panels that the local scanner flags for review. Cloud requests stay within the free allowance.

Open **Reprocess chapter** to apply the updated scanner to a saved chapter.

## 2.10.4 release notes

- Add opt-in cloud image recognition and contextual translation to the shared web, Android, and iOS reader.
- Keep on-device recognition and translation available when the cloud service reaches its daily allowance.

## 2.10.3 release notes

- Add a Context AI mode that keeps failed lines in the original language and shows why. Automatic identifies any on-device fallback.
- Batch nearby dialogue, preserve Korean open questions, and improve recognition of the Korean test chapter.
- Load relayed web catalog covers and make the original link and file import available when browser import fails.

## 2.10.2 release notes

- Build Android, iOS and web from the same commit.
- Preserve scene order in translation context and identify unfinished sections for review.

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

## Store listing and pricing

The [English and Russian listing](GOOGLE-PLAY.md) describes the free reading plan, ads, Plus subscription, and regional pricing.
