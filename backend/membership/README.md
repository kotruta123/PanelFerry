# Panel Ferry membership

This Cloudflare Worker manages chapter reservations, complimentary Plus codes and Google Play subscriptions for all Panel Ferry clients. A single SQLite Durable Object serializes reservations and code redemption across devices.

## Deploy and enable the administrator

Use Node.js 22.13 or later for the SQLite tests. Run these commands from this directory in the Cloudflare account that hosts the translation Worker.

    npm ci
    npm test
    npx wrangler deploy
    npx wrangler secret put ADMIN_EMAIL

Enter the designated owner's email at the secret prompt. Sign in through the reader's usual login form and verify that address in Firebase. Open **Settings → Reading plan → Admin dashboard**. The Worker checks the signed Firebase email and verified status on each request. Keeping this secret unset disables administration.

To grant a verified test account unlimited Panel Ferry access during testing, set the encrypted `TESTER_EMAILS` secret to a comma-separated list of exact email addresses, for example `tester@example.com,qa@example.com`. These addresses receive the `tester` plan, which has unlimited chapter reservations and bypasses Panel Ferry's Cloud AI quota. Upstream AI provider capacity, errors and safety limits still apply. Keep the list limited to trusted testers and remove an address when testing ends. The administrator remains protected and unlimited through the separate `ADMIN_EMAIL` role.

### Shared tester invitation

The optional Worker secret `TESTER_INVITE_SHA256` contains the lowercase SHA-256 digest of one reusable invitation, uppercased with whitespace and hyphens removed before hashing. The organizer shares the full `/PanelFerry/testers/#PF-T-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` link privately. Use 16 random bytes as four groups of eight hex digits. Never commit the live link. The page reads the fragment locally. The tester chooses to redeem that code through the same verified, throttled path as a gift, on Android or web. The service stores the invitation digest and the reader hash, keeping subscriptions and single-use gifts separate. A verified account with the link can join even without Google Group membership.

Rotate or remove the Worker secret to end invitation access for all accounts at the next server check. Use a fresh code for each round. The existing email allowlist remains separate. Reader blocking takes priority and account deletion removes the enrollment. Cloud AI still depends on upstream capacity. Keep the Cloud AI service bound to this same membership deployment.

On the first verified match, the Durable Object pins the SHA-256 hash of that Firebase UID. Subsequent administrator requests require both the verified address and the same UID. Recreating an account under the same email produces a different UID and ordinary access. The pin survives account inactivity, Worker restarts and deployments. An operator can preselect or recover the owner by placing the intended Firebase UID's SHA-256 hash in the encrypted `ADMIN_UID_SHA256` secret as 64 lowercase hexadecimal characters. Verify ownership in Firebase first. The next verified sign-in matching both secrets replaces the pin. A malformed override disables administrator access until corrected.

The membership service refuses both deletion preflight and final deletion for the pinned account. Firebase operators and Firebase Authentication's own account lifecycle remain separate from this app-level protection. Keep the Firebase project and Cloudflare operator accounts secured with multi-factor authentication.

The deployed reader uses `https://panelferry-membership.panelferry.workers.dev`. The translation Worker sends the reader's bearer token and the SHA-256 chapter digest from `X-Panel-Chapter` over the `READER_ACCESS` service binding to `panelferry-membership`. Deploy membership first. Keep the Firebase project, the web and Android origins and the iOS WebView origins (`panelferry://app` and `null`) in sync with the reader.

## Activate Android subscriptions

1. Link the payments profile in Google Play Console and publish an internal test build with billing for `studio.panelferry.reader`. Create subscription `panel_ferry_plus_monthly` and activate the auto-renewing one-month base plan `monthly` at USD 7.00. Review regional prices and availability. The reader displays the price returned by Google Play.
2. Enable the Google Play Developer API in Google Cloud. Create a dedicated service account and invite its email in Play Console under **Users and permissions**. For this app grant **View financial data, orders, and cancellation survey responses** and **Manage orders and subscriptions**.
3. In the membership Worker's **Settings → Variables and Secrets**, create two encrypted secrets. Set `PLAY_TOKEN_KEY` to 32 cryptographically random bytes encoded as 64 lowercase hexadecimal characters. Keep a secure backup of that key for decrypting stored purchases. Set `PLAY_SERVICE_ACCOUNT` to the complete service account JSON key. Keep both values out of the reader, source tree and build logs.
4. Sign in on Android with a verified test account. The billing flow supplies the lowercase SHA-256 digest of the Firebase UID as the obfuscated account ID. The Worker checks that identity, package, subscription, plan and expiry against the Google Play Developer API. It stores the purchase token encrypted with AES-GCM, then acknowledges the purchase before returning Plus access. An interrupted acknowledgment is retried on restore or the next plan check.

[Google Play billing setup](https://developer.android.com/google/play/billing/getting-ready) · [API permissions](https://developers.google.com/android-publisher/getting_started) · [Subscription lifecycle](https://developer.android.com/google/play/billing/lifecycle/subscriptions)

## Receive cancellations, renewals and refunds

1. Enable Pub/Sub in Google Cloud. Create a topic and grant `google-play-developer-notifications@system.gserviceaccount.com` the **Pub/Sub Publisher** role on that topic.
2. Create an authenticated push subscription with the default wrapped message format and a dedicated push service account. Set both the endpoint and audience to `https://panelferry-membership.panelferry.workers.dev/v1/google-play-notifications`. Set the Worker secret `PLAY_PUSH_EMAIL` to the push service account's email. For a custom audience, also set `PLAY_PUSH_AUDIENCE` to match.
3. In Play Console, open **Monetize → Monetization setup** and enable real-time notifications for subscriptions and voided purchases. Enter the full topic path `projects/PROJECT_ID/topics/TOPIC_ID`. Send a test message, confirm HTTP 204 delivery in Pub/Sub and save the settings.

The app registers the initial purchase through checkout or restore. Signed notifications trigger a fresh Publisher API check for existing purchases and linked replacements. On reader activity the Worker caches subscription checks for at most 15 minutes, bounded by active expiry. Active, grace-period and canceled subscriptions retain access through the verified expiry. Pending, paused, on-hold and expired purchases confer no access. A temporary verification failure returns an unavailable state.

[Authenticated Pub/Sub push](https://cloud.google.com/pubsub/docs/authenticate-push-subscriptions) · [Google Play notifications](https://developer.android.com/google/play/billing/getting-ready#configure-rtdn)

## Reader requests

Send JSON to `POST /v1/membership` with a Firebase ID token in the Bearer authorization header. Response times are Unix milliseconds.

- `status` returns the account hash, admin/tester flags, plan, billing readiness and daily allowance. A signed-in account can translate two distinct chapters per UTC day. Plus, configured testers and the administrator have unlimited chapter reservations. Configured testers also bypass Panel Ferry's Cloud AI quota. Each upstream translation service still has its own capacity.
- `claim` reserves a chapter by its lowercase SHA-256 `chapter` digest. Concurrent retries and language changes on the same UTC day share one slot. Check the returned `allowed` boolean. `check` authorizes an existing reservation without consuming a slot. Through 01:59 UTC it also accepts the prior day's reservations for translations crossing midnight.
- `verify` accepts a Google Play purchase `token` for a verified user. A purchase belongs to the original Firebase UID.
- `admin` returns aggregate statistics and up to 100 masked codes, with unused codes first. Subscription statistics reflect the last successful checks. `create` takes `months` of 1, 3 or 6 and an optional unique `requestId` such as a UUID to prevent duplicate creation on retry. Copy the full code at issuance. Only a hash and hint are retained. For a lost response, refresh the dashboard, revoke the unused code by `id` with `revoke` and create a replacement.
- `readers` returns up to 50 recent account hashes, approximate activity times in 15-minute intervals and moderation status to the administrator. Search by full hash or hexadecimal prefix in `query` and optionally set `blockedOnly` to true. Use `block` with the full `accountId` and a reason of `spam`, `abuse`, `fraud`, `rights` or `other`. Use `unblock` with the full ID to restore access. These actions return the updated reader list. The service refuses changes to the administrator's own account.
- A block denies chapter reservations, previously reserved cloud translation requests, receipt verification and gift redemption. The account can check its status, manage Google Play billing and delete its own data. Blocking leaves the existing billing agreement in place. The service clears unblocked activity records after 90 days of inactivity during cleanup. A block persists until the owner lifts it or the reader deletes the account.
- `redeem` accepts a complimentary `code` from the web or Android reader with a verified account. Issue these codes as free gifts only. Redemption adds calendar months in UTC to the later of today, existing gift expiry or remaining canceled subscription time, clamped to the last day of the target month. A renewing or recoverable Play subscription blocks redemption. A retry by the same reader keeps the original expiry.
- Call `protectDeletion` with a fresh ID token before closing the Firestore sync document. Continue only on a successful `canDelete: true` for the expected account. After closing sync, use `delete` to clear membership records and detach spent codes before removing the Firebase account. Both requests require reauthentication within ten minutes and can be retried after interruption. The service blocks stale sessions for one hour. Google Play manages billing cancellation separately.

## Check before release

The automated suite uses signed test identities, local SQLite and simulated Publisher API responses. On the internal track, use a Google Play license tester to check checkout, acknowledgment, restore on a second device, pending payment, renewal, cancellation, refund with revocation and expiry. Verify that only the original account receives Plus, ads disappear for Plus, and a free reader's third distinct chapter is blocked across devices. Test a separate free account for deletion.

[Google Play billing testing](https://developer.android.com/google/play/billing/test)
