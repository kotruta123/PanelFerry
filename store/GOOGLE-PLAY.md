# Panel Ferry on Google Play

Build 2.15.15 (64) · Android package `studio.panelferry.reader` · Ad-free testing candidate

Use the [submission checklist](PLAY-SUBMISSION-CHECKLIST.md) for the current blockers and final preflight. Build 63 was published to Internal testing. Check Play Console for the current rollout of build 64. The upload keystore remains outside the repository.

## Developer and app profiles

1. Open [Play Console](https://play.google.com/console/). Use your existing developer account if you have one. A new developer account has a one-time US$25 registration fee. Select the account type matching your legal status, complete identity and device verification as prompted, and set up your payments profile for subscriptions. The public developer name suggested here is **Panel Ferry**. Choose a public support mailbox you monitor. Keep the administrator login private. [Registration](https://support.google.com/googleplay/android-developer/answer/6112435?hl=en)
2. Open the existing entry for `studio.panelferry.reader` or select **Create app**. Choose **App**, **Free**, English (United States) and the **Comics** category. Add Russian as a store listing translation. Enter the support email and publisher details, review the declarations and enable Play App Signing. [Create an app](https://support.google.com/googleplay/android-developer/answer/9859152?hl=en)
3. Under **Grow users → Store presence → Main store listing**, paste the matching text below. Use the 512 × 512 icon, 1024 × 500 feature graphic and each language's four 1080 × 1920 PNGs in the supplied graphics archive. The phone previews show the shared reader's Android layout in Chromium with the original sample chapter. Compare each screen with the signed Play build before submission. [Graphic requirements](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en)

| Field | Value |
| --- | --- |
| Website | [Panel Ferry](https://kotruta123.github.io/PanelFerry/) |
| Privacy policy | [English](https://kotruta123.github.io/PanelFerry/privacy/) · [Русский](https://kotruta123.github.io/PanelFerry/privacy/ru.html) |
| Rules and appeals | [English](https://kotruta123.github.io/PanelFerry/terms/) · [Русский](https://kotruta123.github.io/PanelFerry/terms/ru.html) |
| Account deletion | [English](https://kotruta123.github.io/PanelFerry/account-deletion/) · [Русский](https://kotruta123.github.io/PanelFerry/account-deletion/ru.html) |
| Store product name | Panel Ferry Plus |
| Subscription ID | `panel_ferry_plus_monthly` |
| Base plan ID | `monthly` |
| Billing | Auto-renewing, monthly, USD 7.00 in the United States |
| Benefits | Unlimited chapter starts and removal of Panel Ferry ads. Translation service capacity still applies. |

## English listing

**App name**

Panel Ferry: Manga Translator

**Short description**

Translate manga and webtoons, compare dialogue and save chapters for later.

**Full description**

Open a comic from your device or paste a supported chapter link. Panel Ferry finds dialogue in the artwork and places the translation inside speech bubbles. Tap a line to compare it with the original, edit a word or add a missed bubble.

Google Translate powers on-device translation with ML Kit on Android. Tap its badge for information about automatic translations. [Google Translate information](https://cloud.google.com/translate)

Choose a reading language, switch between the original and translation, and adjust the appearance for day or night. Add names and story notes to help online translation follow the conversation. Recognition and translation quality depend on the page and language.

Save chapters for offline reading, bookmark your place and follow series for updates. Export a PDF or transcript of material you have permission to share.

Translate offline for free without an account or daily chapter limit. Download the language packs once while online. Opening websites also needs the internet. Sign in for AI translation that uses story context, with up to two free chapters per day. AI requires the internet and a plan check. The AI allowance resets at midnight UTC. Retrying the same chapter or changing languages that day uses the same slot.

Panel Ferry Plus removes the daily chapter limit and app ads. Online services have separate capacity limits. Google Play shows the local price before purchase. The subscription renews monthly until canceled in Google Play. Access continues through the paid period.

## Русское описание

**Название**

Panel Ferry: Перевод манги

**Краткое описание**

Переводите мангу и вебтуны, сверяйте реплики и сохраняйте главы для чтения.

**Полное описание**

Выберите комикс на устройстве или вставьте ссылку на главу с поддерживаемого сайта. Panel Ferry распознаёт диалоги и размещает перевод в речевых облачках. Нажмите на реплику, чтобы увидеть оригинал, исправить слово или добавить пропущенный текст.

На Android для перевода на устройстве через ML Kit используется Google Переводчик. Нажмите на его логотип, чтобы узнать об автоматическом переводе. [О Google Переводчике](https://cloud.google.com/translate)

Выберите язык чтения, переключайтесь между оригиналом и переводом, настройте светлую или тёмную тему. Укажите имена героев и детали сюжета, чтобы онлайн-перевод точнее передавал смысл разговора. Качество распознавания и перевода зависит от изображения и языка.

Сохраняйте главы для чтения без интернета, ставьте закладки и подписывайтесь на обновления серий. Материалы, которыми вы вправе делиться, можно экспортировать в PDF или текстовый файл.

Переводите офлайн бесплатно, без регистрации и дневного лимита глав. Сначала загрузите языковые пакеты через интернет. Для загрузки сайтов тоже нужен интернет. Войдите для перевода с ИИ, который учитывает сюжет: до двух глав в день бесплатно. Для ИИ нужны интернет и проверка тарифа. Лимит ИИ обновляется в 00:00 UTC. Повторный перевод той же главы и смена языка в течение дня не расходуют ещё одну попытку.

Panel Ferry Plus снимает дневное ограничение на число глав и отключает рекламу приложения. У онлайн-сервисов есть собственные лимиты. Перед покупкой Google Play покажет цену для вашего региона. Подписка продлевается ежемесячно до отмены в Google Play. Доступ сохраняется до конца оплаченного периода.

## Build and sign for later releases

The current internal test release uses a signed AAB and Play App Signing. Later releases need a new version code and the same protected upload identity. Keep the PKCS12 file, password and Google service account key outside this public repository.

The production listing above assumes production AdMob IDs are configured in the release build. If you publish with the IDs empty, ads are disabled; change the ads declaration and remove the ad-removal claim from the listing until a later release with the consent and AdMob setup completed.

1. Prepare JDK 17 and Android SDK 36 with build tools 36.0.0. Set `PANELFERRY_KEYSTORE` to the absolute path to the authorized PKCS12 file with alias `panelferry`. Supply `PANELFERRY_STORE_PASSWORD` through a private local environment or secret manager. The release build uses the same password for the key and store.
2. To activate ads, register this package in AdMob, create a banner unit, disable automatic refresh and publish the applicable consent messages under Privacy & messaging. Supply `PANELFERRY_ADMOB_APP_ID` and `PANELFERRY_ADMOB_BANNER_ID` from the same account. Leaving both empty disables release ad requests. Default debug and unconfigured release builds omit the ad libraries and advertising ID. Use -PpanelFerryTestAds=true only for dedicated debug ad QA. [AdMob privacy setup](https://developers.google.com/admob/android/privacy)
3. After Play App Signing setup, copy the **app signing key certificate** SHA-256 from App integrity into `PANELFERRY_PLAY_SIGNER_SHA256` for the optional signer check. Play uses that certificate on installs. The upload key signs submissions. If you also distribute direct APKs, include each approved signing certificate in the comma-separated list. Retain the appropriate certificates during rotation. A mismatch prevents startup. [App signing](https://developer.android.com/studio/publish/app-signing)
4. From the repository root in PowerShell, run the commands below. Inspect `android/app/build/outputs/bundle/release/app-release.aab` and confirm the upload certificate. Keep the R8 mapping from `android/app/build/outputs/mapping/release/` for this build. Upload the signed AAB to **Testing → Internal testing**. Increase the Android version code after every upload.

```powershell
Set-Location android
.\gradlew.bat :app:lintRelease :app:assembleRelease :app:bundleRelease
keytool -printcert -jarfile app/build/outputs/bundle/release/app-release.aab
```

## Activate paid access

1. Under **Monetize with Play → Products → Subscriptions**, create the exact subscription and plan IDs in the table. Select monthly auto-renewal, enter USD 7.00 for the US, review regional prices and taxes, then save and activate the base plan. This reader selects the standard monthly phase. [Manage subscriptions](https://support.google.com/googleplay/android-developer/answer/140504?hl=en)
2. Enable the Google Play Developer API. Grant a dedicated service account the app-level permissions for financial data and subscription management. Add its JSON and the encryption key as `PLAY_SERVICE_ACCOUNT` and `PLAY_TOKEN_KEY` in the membership Worker's encrypted secrets. Configure authenticated Pub/Sub notifications for renewals and refunds. The purchase option appears on Android for verified free accounts after billing configuration. [Exact backend instructions](../backend/membership/README.md) · [Google API setup](https://developers.google.com/android-publisher/getting_started)
3. Install from the internal track with a license tester. Check the price, purchase, acknowledgment, pending payment, cancellation, renewal, expiry, refund, restore on a second device and rejection under another account. Check that Plus suppresses app ads. Verify the third distinct chapter is blocked across devices on a free account. [Billing tests](https://developer.android.com/google/play/billing/test)
4. Sign in and verify the designated address through **Settings → Account**. Open **Reading plan → Admin dashboard**, select 1, 3 or 6 months and create a code. Copy the full code while it is visible. You can revoke unused codes. A verified recipient chooses **Reading plan → Redeem a code** in the web or Android reader. The gift starts on redemption and extends existing gift time by calendar months. Distribute these as complimentary gifts only. All sales use Play Billing. [Payments policy](https://support.google.com/googleplay/android-developer/answer/9858738?hl=en)

## Review and release

- **Authorized distribution.** Under **Test and release → App integrity**, enable automatic protection for the Play distribution and test a Play-installed build. It adds a check for unofficial installation. Additional anti-tamper options depend on eligibility. R8 hardens Android bytecode. The shared reader and this repository are public, so their contents can be copied. Protect signing material and service credentials, and keep privileged decisions in the backend. [Automatic protection](https://support.google.com/googleplay/android-developer/answer/10183279?hl=en)
- **App access.** Provide Google reviewers with a separate verified test login that works without a one-time code. Give the review account a complimentary term long enough for review. In the review notes include the sign-in path, the included sample and a permitted test page. Keep the administrator account reserved for the publisher.
- **App content.** Complete the rating and audience questionnaires for the actual content available through the catalogs and imported sites. Declare ads and advertising ID use for the monetized build. Describe the dataSync foreground service with an example of a reader starting and pausing translation and include the demonstration requested by Play. Verify account deletion using a disposable account and both public URLs.
- **Data safety.** Review account emails, hashed reader IDs, moderation status and reason, activity, reading and sync data, chapter hashes, purchase history, optional online text and artwork, and device diagnostics. For ads, include identifiers, interactions, diagnostics and approximate location inferred from IP. Check each SDK and provider's collection and sharing in the final build. [Privacy inventory](PRIVACY.md) · [Google Mobile Ads disclosures](https://developers.google.com/admob/android/next-gen/privacy/play-data-disclosure)
- **Distribution rights.** Confirm the commercial terms for publisher catalogs, models and cloud services before enabling paid access. The optional community translation service requests contributions of compute commensurate with commercial use. [Community service guidance](https://haidra.net/what-about-paid-services-on-top-of-the-ai-horde/) · [Third-party notices](NOTICES.md)
- **Production access.** Personal accounts created after November 13, 2023 need at least 12 testers continuously opted into a closed test for 14 days before applying for production access. Record tester feedback and what changed. Review the pre-launch report and sign-in, purchase, renewal and ad consent results before rollout. [Testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)
