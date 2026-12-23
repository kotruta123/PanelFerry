# Panel Ferry privacy policy

Updated December 23, 2026

## Reading and importing

You can read as a guest. Panel Ferry requests the websites and publisher catalogs you choose. The original chapters feed requests recent titles, links and thumbnails from public listings. The publisher and its image hosts may see your IP address and use cookies in the publisher browser. If a web import uses the import service, the service receives the public URL and requests the content.

## Recognition and translation

The default scanner and translator run on your device. The device may download language packs from the platform provider or model delivery servers. Those providers see the pack requested and your IP address.

On Android, the recognition and translation components supplied by Google collect device and app details, installation identifiers, language selections, recognized languages, input and output sizes, model events, performance and error data over HTTPS for diagnostics and usage analytics.

## Optional online AI

After signing in, choose a translation method in **Settings → Translation** or in the chapter’s translation options. The chapter screen explains text sharing alongside the online choices. Selecting **AI translation** or **Multiple AI checks** and starting translation sends text using that choice, without a second confirmation. You can change the choice before your next translation.

AI translation sends text to external AI services. **Multiple AI checks** can send the same passage to more than one AI service to compare results. These services receive the chapter title, recognized text, nearby dialogue, previous translations, language choices and any chapter notes or text corrections you submit for translation. AI service operators can read the text you send. Your account password is never included in translation requests.

Enabling **Cloud image recognition** also sends cropped artwork to an AI service for recognition and translation. Review these choices in **Settings → Translation**.

The AI service checks your sign-in and chapter access. It keeps daily request counts under a hash of your account ID and clears older counts on the next accepted request after midnight UTC. During controlled testing, named verified tester accounts may bypass the Panel Ferry Cloud AI request allowance, while the upstream provider still controls capacity and processing. The relay processes text, translations and crops in memory. External AI services manage their own systems and processing.

## Account and sync

**Cloud first** sends text for online AI translation before trying local fallback. It is an opt-in for a verified account on this device. It does not enable artwork sharing or chapter backup.

**Enable chapter sync** automatically backs up new translations, prepared chapters and subsequent corrections from this account and device, including chapters translated offline. Pending saves retry after reconnection, sign-in or manual sync. **Save translation to cloud** backs up just one edition. The chapter cloud service stores the title, language, chapter and artwork fingerprints, original text, text positions, final translations (including applied phrases), corrections and revision times under an account-specific identifier. No image files, publisher links, private dictionary or chapter notes are included as separate fields. Text in a chapter or title can itself be personal. Copies are compressed, not end-to-end encrypted.

Cloud copies expire 90 days after the last save. The shelf allows 50 editions or 5 MiB of encoded chapter data per account. Turning off sync stops automatic backups; deleting a local chapter does not remove its cloud copy. Use **Shelf → Cloud chapters → Remove** to delete it. Account deletion in this reader also clears chapter backups and leaves a closed marker to prevent stale writes. Use the updated reader to delete your account; older versions may leave backups until expiry.

The account service supplied by Google processes your email address and password for sign-in, verification and recovery. Once verified, your account can sync reading settings, followed built-in titles, positions and bookmarks for catalog chapters. Cloud storage in Belgium stores this data under your user ID until account deletion. The membership service identifies the administrator using the verified email in the sign-in token and an account ID hash. It keeps the owner’s hash until the service operator changes the designated owner.

Panel Ferry sends account requests over HTTPS. The mobile app protects the sign-in token with device storage. The web reader uses browser storage for its session, artwork, offline files and reading data. Sign out before giving someone else access to your device.

## Device storage and sharing

Panel Ferry keeps local copies of imported images, website links, saved corrections, offline chapters and translation history until you remove them or clear storage. Use **Shelf → Remove** for a chapter or **Settings → Clear translation & OCR cache** for cached results. Your device may display chapter titles in notifications. When you save or share a chapter, the chosen destination receives the exported file.

Translation presets and saved phrase translations stay on this device and are not synced to your account. They are available in **Settings → Reader tools** while signed in. Remove them there or clear app or site storage. Saved phrases are applied locally to matching original lines.

If you select **Remember this translation** when editing dialogue, the app stores that original line, translation and language pair in a local dictionary for your verified account. The dictionary is not sent to translation services. An applied translation is part of the chapter and can be included when you share, export or back up that chapter. Clear remembered entries before deleting your account or clear app or site storage afterwards.

## Reading plans and payments

Offline translation does not require an account or an online plan check and does not count toward the AI chapter allowance. When you start online AI translation, including AI assistance or cloud image recognition, Panel Ferry checks your plan online. The membership service uses hashes of your account ID and the chapter URL or imported page contents to count distinct AI chapters across devices. A free account can start two AI chapters per UTC day. Retries and language changes for the same chapter on that day count once. Routine cleanup on service use keeps chapter records for the current and previous UTC day.

Email verification is required for Plus. For a complimentary code, the service stores a code hash, its last five characters, duration, issue and usage dates, and a link to the redeeming account. This allows one redemption and records when access expires. The administrator sees aggregate usage counts and a list of masked codes with their status. The service briefly counts verification and code attempts per account to prevent misuse.

Google Play handles Android payments and payment details. To match a purchase to your account, Panel Ferry sends Google Play a hash of your account ID and checks the purchase token with Google. The membership service stores the encrypted token, a token hash, subscription status, renewal and expiry details, and the last check time. Checks remove inactive purchases once recovery ends. Cleanup also removes stale purchase records 60 days after the later of expiry or the last check. Google keeps its own transaction records.

## Reader activity, moderation and appeals

The membership service records a hash of your account ID and the time of your most recent activity with that service, rounded down to a 15-minute interval. The administrator can search these records and see the block status, reason and date. **Settings → Reading plan** shows the first 16 characters of your hash as your **Reader ID**.

Routine cleanup removes the activity record for an unblocked account after 90 days of inactivity. A block for spam, abuse, fraud, rights violations or other misuse keeps the record until the administrator lifts the block or you delete the account. Lifting a block clears the reason and block date. The ordinary activity retention period then applies.

A block stops online AI translation, gift redemption and purchase verification. Offline translation remains available without an account. You can still check your status, manage Google Play billing and delete your reader account. To appeal, use **Public support** below and include only your reader ID and a brief explanation. GitHub issues are public. Posting your ID links it to your public GitHub profile. Keep personal details and payment information private.

When you redeem a tester invitation, we store a hash of the invitation and your account ID hash to recognize tester access across devices. Enrollment is removed on account deletion or during routine cleanup after invitation rotation or 90 days of inactivity for an unblocked account. Android test builds exclude the advertising libraries.

## Advertising

Free accounts may see a banner outside the reader. In ad-enabled Android builds, Panel Ferry requests non-personalized ads from Google AdMob. Google’s User Messaging Platform checks whether a consent form is required. Where available, use **Settings → Reading plan → Ad privacy choices** to review your selection.

When ads run, Google Mobile Ads collects and shares your IP address, device or account identifiers such as the Android advertising ID and app set ID, app interactions and diagnostics for advertising, measurement and fraud prevention. Google may estimate your approximate location from the IP address. Android settings let you reset or delete your advertising ID. Web and iOS may display a Panel Ferry Plus message generated on your device.

# Delete your Panel Ferry account

You can delete your cloud account from a web browser or the app. Open **Settings → Account** and sign in with the email you used for Panel Ferry. Choose **Sign in → Forgot password?** to request a password reset.

Select **Delete account**, enter your password again and confirm **Delete account**. If the connection breaks during deletion, sign in again and repeat those steps to finish.

Blocked readers can delete their own accounts. Only the protected account used to administer the service has self-deletion disabled.

To stop renewal, open **Google Play → Payments & subscriptions → Subscriptions**, select **Panel Ferry** and choose **Cancel subscription**. An active Google Play subscription continues to bill after account deletion. Deletion removes the account link used to restore Plus. A new account with the same email has a different ID.

## What gets deleted

On successful deletion, Panel Ferry erases synced settings, bookmarks, followed titles, reading positions, chapter reservations, reader activity and block records, purchase tokens and subscription records, complimentary access and code attempt counts. It removes the sign-in account and detaches your account from any redeemed codes. The service keeps the code inventory and dates to prevent reuse.

To block older sessions, the membership service flags a hash of your account ID for one hour and removes it during the next cleanup after that period. For accounts with sync, an empty closed record with the former user ID stays in cloud storage indefinitely to prevent older sessions from restoring deleted data. The separate translation request counts expire at the daily reset described in the privacy policy.

## What stays on your device

Local chapters, corrections and downloads stay on each device. Remove chapters from **Shelf**, clear app or site storage and delete exported files separately where you saved them.
