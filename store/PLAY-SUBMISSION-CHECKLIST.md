# Google Play submission checklist

Panel Ferry 2.15.14 (version code 63), package `studio.panelferry.reader` · local preflight on December 21, 2026

This is a release-readiness checklist, not proof of Play Console approval. The repository has no Play Console access and no private signing credentials.

## Release artifact (blocking)

- [ ] Review the signed build, final listing and supported content against the current [ML Kit translation terms](https://developers.google.com/ml-kit/language/translation/translation-terms) and [Google attribution guidelines](https://cloud.google.com/translate/attribution). Include the provider notice and links in both store languages. Verify credit, disclaimer access and provider identification on mixed, cached and exported results.
- [ ] Build a **release** Android App Bundle with the authorized upload key. The current CI test bundle is unsigned and cannot be uploaded to Play.
- [ ] Enable or confirm Play App Signing for `studio.panelferry.reader`. Keep the upload certificate and the Play app-signing certificate recorded separately.
- [ ] Confirm that version code 63 is greater than the highest code already in the Play record. If the record already contains 63 or higher, increment `android/app/build.gradle` before building.
- [ ] Keep the R8 mapping file for the exact bundle that is uploaded.
- [ ] Decide the ads state before completing App content and Data safety. Release builds with no `PANELFERRY_ADMOB_APP_ID` and `PANELFERRY_ADMOB_BANNER_ID` make no ad requests; if ads are enabled, supply production IDs, complete UMP consent configuration and declare the corresponding data collection.

The signing build reads `PANELFERRY_KEYSTORE` and `PANELFERRY_STORE_PASSWORD`; none of these credentials are in the repository. Never commit the keystore, passwords, Play service-account JSON or AdMob secrets.

## Store listing materials

The bilingual copy and URLs are in [GOOGLE-PLAY.md](GOOGLE-PLAY.md). The current copy is within the normal Play limits: app names are 26–29 characters, short descriptions are 75 characters, and full descriptions are under 4,000 characters.

- [ ] Enter the public developer name, support email and category in Play Console.
- [ ] Complete the developer identity and Android developer verification steps shown in Play Console before distributing the app outside testing.
- [ ] Upload the 512 × 512 icon, 1024 × 500 feature graphic and phone screenshots. Local provisional files are under `outputs/2.13.1/play/` (four English and four Russian 1080 × 1920 PNGs). `outputs/` is ignored by Git, and these screenshots were captured for 2.13.1; recapture or visually verify them against the final signed 2.15.x build before submission.
- [ ] Do not upload the supplied example PDF or screenshots containing material for which distribution rights are not confirmed. Use the bundled Panel Ferry sample or artwork that you are allowed to publish.
- [ ] Add Russian as a store-listing translation only after checking the final English listing and localized screenshots.

## Public policy and account links

These pages are generated in `outputs/pages/` and currently return HTTP 200 on the deployed Pages site:

- Privacy: `https://kotruta123.github.io/PanelFerry/privacy/` (Russian: `/privacy/ru.html`)
- Terms: `https://kotruta123.github.io/PanelFerry/terms/` (Russian: `/terms/ru.html`)
- Account deletion: `https://kotruta123.github.io/PanelFerry/account-deletion/` (Russian: `/account-deletion/ru.html`)

- [ ] Recheck all URLs from an external browser immediately before submitting.
- [ ] Test deletion with a disposable verified account in the signed build and from the public account-deletion page. Confirm cloud chapters, sync metadata, purchase linkage and sessions behave as described; local chapters and exported files require separate device cleanup.
- [ ] Provide a monitored support address in Play Console. The public GitHub issue link is not a substitute for keeping personal or payment details private.

## Play Console declarations

- [ ] Complete the App content questionnaire: target audience, content rating, ads, privacy policy and any reviewer access instructions. Base answers on the actual release, not the debug APK.
- [ ] Complete Data safety from [PRIVACY.md](PRIVACY.md) and the final dependency/configuration set. Review account email, cloud-synced reading data, optional submitted text/artwork, diagnostics, Google ML Kit telemetry, purchase records and advertising identifiers when ads are enabled. Mark optional collection and sharing accurately.
- [ ] If the release keeps `TranslationService` as a foreground data-sync service, complete the foreground-service declaration and provide the requested start/stop demonstration. Do not claim a foreground service that is not present in the uploaded build.
- [ ] Create and activate the exact Play subscription only when the membership Worker, Google Play Developer API, Pub/Sub notifications and refund/restore handling are ready. Verify purchase, acknowledgment, pending payment, cancellation, renewal, expiry, refund and restore with license testers.
- [ ] Provide a reviewer account that does not require a one-time code and has access to a permitted sample. Keep administrator credentials out of the listing and review notes.
- [ ] Review publisher/catalog permissions and imported-content rights before production distribution.

## Test gate before rollout

- [ ] Install the signed bundle from the internal track and test a fresh install and an update over the previous Android release.
- [ ] Test guest offline scanning/translation, language-pack download and retry behavior with Japanese, Korean, Chinese, English and Spanish source pages.
- [ ] Test Prepare Next with multiple chapters, cancellation, retry, app restart, offline reopen and cloud sync isolation between two accounts.
- [ ] Test original/translated/compare modes, tiny text and sound effects, lettering cleanup, page-text fallback, loading popup/no spoiler scroll, dark mode, reduced motion and accessibility labels.
- [ ] Test cloud-first/AI consent, quota exhaustion and local fallback without sending artwork when cloud image recognition is disabled.
- [ ] Run release lint, APK/AAB/package verification, 16 KiB alignment checks and the Android emulator smoke tests. Then review Play pre-launch results on the signed bundle.
- [ ] Complete any Play-required closed-test period and tester count before requesting production access; the Console determines whether this applies to the developer account.

