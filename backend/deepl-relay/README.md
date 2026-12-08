# Shared DeepL for Panel Ferry

This optional HTTPS relay keeps the publisher’s DeepL key in the Cloudflare Worker secret store. The application uses a personal key when a reader has saved one. Verified Firebase readers can use the shared key when the relay endpoint is configured. Automatic on-device translation stays available.

1. Obtain an API key from the account that owns the DeepL plan. Select the Developer plan for a one-time free character allowance.
2. Sign in to Cloudflare and select the Workers Free plan. Change the Firebase project and character limits in wrangler.toml if needed. The default 900,000-character lifetime cap and 6,000-character daily reader cap preserve some of the Developer allowance for testing.
3. From this directory, install dependencies with `npm ci` and run `npm test`. Deploy with `npx wrangler deploy` and add `DEEPL_KEY` using `npx wrangler secret put DEEPL_KEY`. Enter the value at the private prompt. Future rotations use the same command.
4. Put the deployed HTTPS `workers.dev` origin in reader/deepl-relay.js and rebuild. Test as a verified reader and test a replacement personal key from Settings.

The distributed source ships with an empty relay origin. Its Firebase project is used for account verification. The relay validates time, audience and signature before reserving characters in a SQLite-backed Durable Object. A failed request can still count toward the relay’s local quota. Upstream usage is visible in the DeepL account.

[DeepL API Developer](https://www.deepl.com/en/developers)  
[Cloudflare Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/)  
[Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
