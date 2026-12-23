# Google Play submission checklist

Panel Ferry 2.15.15 (version code 64), package `studio.panelferry.reader` · local preflight and Play Console audit on December 23, 2026

This is a release-readiness checklist, not proof of Play Console approval. The Play Console account `hero.devour@gmail.com` is signed in, has no policy issues, and contains the app. The signed bundle was built locally with a new upload key kept outside the repository. On December 23, 2026, version `64 (2.15.15)` was published to the active Internal testing track. The track has one configured tester in the `Panel Ferry core testers` email list.

## Release artifact (blocking)

- [ ] Review the signed build, final listing and supported content against the current [ML Kit translation terms](https://developers.google.com/ml-kit/language/translation/translation-terms) and [Google attribution guidelines](https://cloud.google.com/translate/attribution). Include the provider notice and links in both store languages. Verify credit, disclaimer access and provider identification on mixed, cached and exported results.
- [x] Build a **release** Android App Bundle with the authorized upload key. The archived build 63 artifact is `outputs/2.15.14/play63/app-release.aab`, SHA-256 `3D17E7A63BD5BFA637D4F8B8D43F5B0DCFE71F9A5E5FDD4BBB5F614B666AB87C`. Its upload certificate SHA-256 is `5A:73:34:20:29:33:68:E6:08:C2:A5:50:05:BE:89:08:50:6E:5C:2C:3F:AA:94:96:01:79:CE:80:FC:70:3C:08`.
- [x] Accept Play App Signing terms during app creation. Play App Signing is enabled for the new app. Keep the local upload certificate and the Play app-signing certificate recorded separately after the first upload.
- [x] Confirm that version code 64 is greater than the highest code in the new Play record. Increment `android/app/build.gradle` before any later upload if Play reports a higher code.
- [x] Keep the R8 mapping file for the exact bundle that is uploaded. The archived build 63 mapping file is `outputs/2.15.14/play63/mapping.txt`.
- [x] Upload and publish version 64 to the active Internal testing track. Play Console reports the release as available to internal testers.
- [ ] Upload native debug symbols. Play Console currently shows this as a warning because the bundle contains native code.
- [x] Keep advertising disabled throughout the Android test rollout. Release builds with no `PANELFERRY_ADMOB_APP_ID` and `PANELFERRY_ADMOB_BANNER_ID` make no ad requests; if ads are enabled, supply production IDs, complete UMP consent configuration and declare the corresponding data collection.

### Tester distribution

- [x] Create the self-join [Panel Ferry Testers group](https://groups.google.com/g/panelferry-testers) and select it for Closed testing – Alpha. Internal testing remains a separate email list.
- [x] Verify the local signed build 64 and matching release APK. The AAB SHA-256 is `34B3C9BA5B873D469DF3550454EB27A419DD8096661B18E3A0B3AF74946A5697`. Keep the versioned AAB and mapping under `outputs/2.15.15/`. The prior signed build and mapping were archived under `outputs/2.15.14/play63/`.
- [x] Check both Android test packages for ad libraries, AdMob IDs and the advertising ID permission. They are absent in build 64. Use the ad-free declaration for this release. Review declarations before introducing ads on another track.
- [ ] Verify rollout of build 64 in Play Console. The active internal track and the draft closed test require separate rollouts. Use only a published closed opt-in URL for the group.

The signing build reads `PANELFERRY_KEYSTORE` and `PANELFERRY_STORE_PASSWORD`; none of these credentials are in the repository. Never commit the keystore, passwords, Play service-account JSON or AdMob secrets.

## Store listing materials

The bilingual copy and URLs are in [GOOGLE-PLAY.md](GOOGLE-PLAY.md). The current copy is within the normal Play limits: app names are 26–29 characters, short descriptions are 75 characters, and full descriptions are under 4,000 characters.

- [ ] Enter the public developer name, support email and category in Play Console.
- [ ] Complete the Android developer verification package-name registration shown in Play Console before distributing the app outside testing. The account audit still showed this step as available.
- [ ] Upload the 512 × 512 icon, 1024 × 500 feature graphic and phone screenshots. Local provisional files are under `outputs/2.13.1/play/` (four English and four Russian 1080 × 1920 PNGs). `outputs/` is ignored by Git, and these screenshots were captured for 2.13.1; recapture or visually verify them against the final signed 2.15.x build before submission.
- [ ] Do not upload the supplied example PDF or screenshots containing material for which distribution rights are not confirmed. Use the bundled Panel Ferry sample or artwork that you are allowed to publish.
- [ ] Add Russian as a store-listing translation only after checking the final English listing and localized screenshots.

## Public policy and account links

These pages are generated in `outputs/pages/` and currently return HTTP 200 on the deployed Pages site:

- Privacy: `https://kotruta123.github.io/PanelFerry/privacy/` (Russian: `/privacy/ru.html`)
- Terms: `https://kotruta123.github.io/PanelFerry/terms/` (Russian: `/terms/ru.html`)
- Account deletion: `https://kotruta123.github.io/PanelFerry/account-deletion/` (Russian: `/account-deletion/ru.html`)

- [x] Recheck all URLs from an external browser immediately before submitting. The deployed privacy, terms and account-deletion pages returned HTTP 200 in the prior release audit.
- [ ] Test deletion with a disposable verified account in the signed build and from the public account-deletion page. Confirm cloud chapters, sync metadata, purchase linkage and sessions behave as described; local chapters and exported files require separate device cleanup.
- [ ] Provide a monitored support address in Play Console. The public GitHub issue link is not a substitute for keeping personal or payment details private.

## Play Console declarations

- [ ] Complete the App content questionnaire: target audience, content rating, ads, privacy policy and any reviewer access instructions. Base answers on the actual release, not the debug APK.
- [ ] Complete Data safety from [PRIVACY.md](PRIVACY.md) and the final dependency/configuration set. Review account email, cloud-synced reading data, optional submitted text/artwork, diagnostics, Google ML Kit telemetry, purchase records and advertising identifiers when ads are enabled. Mark optional collection and sharing accurately.
- [ ] If the release keeps `TranslationService` as a foreground data-sync service, complete the foreground-service declaration and provide the requested start/stop demonstration. The Pages deployment for this commit will expose `videos/translation-pause.mp4` and `videos/translation-network.mp4` as public demonstrations. Do not claim a foreground service that is not present in the uploaded build.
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
- [x] Upload the bundle to Internal testing and create the `Panel Ferry core testers` list with `hero.devour@gmail.com`.
- [ ] Have the configured tester opt in and run the required closed test. The new personal Play account requires at least 12 testers opted in continuously for 14 days before production access. For in-app tester access, use the organizer’s invitation code or the backend email allowlist. Google Group membership alone grants no in-app role.

