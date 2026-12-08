# Shared DeepL for Panel Ferry

This optional HTTPS relay keeps the publisher’s DeepL key in the Cloudflare Worker secret store. The application uses a personal key when a reader has saved one. Verified Firebase readers can use the shared key when the relay endpoint is configured. Automatic on-device translation stays available.

1. Sign up for DeepL API Developer and open **Account → API Keys & Limits** to create a key. DeepL lists a one-time allowance of 1,000,000 characters and no credit-card requirement. The allowance does not renew. An account owner must accept the provider's terms. Check the plan and remaining usage in the DeepL account before enabling shared translation.
2. Sign in to Cloudflare and select the Workers Free plan. Change the Firebase project and character limits in wrangler.toml if needed. The default 900,000-character lifetime cap and 6,000-character daily reader cap preserve some of the Developer allowance for testing.
3. Verify that a personal key from this plan works in Panel Ferry Settings. The relay uses DeepL's free endpoint for keys ending in `:fx` by default. If DeepL assigns the key to the other documented endpoint, set `DEEPL_HOST` in `wrangler.toml` to `free` or `standard` as appropriate. From this directory, install dependencies with `npm ci` and run `npm test`. Deploy with `npx wrangler deploy` and add `DEEPL_KEY` using `npx wrangler secret put DEEPL_KEY`. Enter the value at the private prompt. Future rotations use the same command.
4. Put the deployed HTTPS `workers.dev` origin in reader/deepl-relay.js and rebuild. Test as a verified reader and test a replacement personal key from Settings.

The distributed source ships with an empty relay origin. Its Firebase project is used for account verification. The relay validates time, audience and signature before reserving characters in a SQLite-backed Durable Object. A failed request can still count toward the relay’s local quota. Upstream usage is visible in the DeepL account. The app sends recognized text and adjacent dialogue to DeepL only after the reader enables that provider. It processes chapter images on-device.

[DeepL API Developer](https://www.deepl.com/en/developers)  
[DeepL API plans](https://support.deepl.com/hc/en-us/articles/360021200939-DeepL-API-plans)

[DeepL authentication and endpoints](https://developers.deepl.com/docs/getting-started/auth)

[Cloudflare Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/)  
[Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
