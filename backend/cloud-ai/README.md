# Context AI

The Panel Ferry web and mobile readers can use this optional Cloudflare Worker for contextual translation. The worker receives extracted text, adjacent dialogue, language codes and a short-lived Firebase ID token. It does not receive original panel images, publisher links, cookies or passwords. It stores daily request counts keyed by a hash of the Firebase UID and discards earlier counts on the next successful reservation. Keep request-body, model-prompt and response logging disabled.

## Deployment

1. Sign in to an authorized Cloudflare Workers Free account with `npx wrangler login`. Keep the account on Free to avoid metered overage. Enable the free Workers AI binding in your account if prompted.
2. Confirm `FIREBASE_PROJECT` in `wrangler.toml`. Add your production web origin to `CORS_ORIGINS` when you move GitHub Pages to a custom domain. The app uses the same verified Firebase identities for web and native. The `null` origin supports the iOS custom URL scheme. Requests with that origin still require the same bearer token. Omit it if you deploy for web only.
3. Run `npm ci`, `npm test`, then `npx wrangler deploy` from this directory. Put the resulting HTTPS origin in `FERRY_WEB_CONFIG.aiOrigin` for the target build. The default empty origin keeps the provider disabled.
4. Sign into the reader with a verified account. Enable Context AI in translation settings or choose it for a chapter. Check that the indicator identifies Context AI on eligible translations. Verify Korean questions, stutters and names against the original text on a licensed test chapter.

The model is `@cf/openai/gpt-oss-20b`. The Free plan includes 10,000 Neurons per UTC day across the Cloudflare account. The deployment adds separate limits of 30 requests per verified reader and 150 per Worker per UTC day. Request counts include errors after a reservation. Model usage can hit Cloudflare’s separate neuron limit earlier. The reader falls back to normal on-device translation for unavailable or invalid AI results and displays the original where no result passes checks.

The model translates indexed source lines with neighboring lines as contextual evidence. The worker validates the returned structure, IDs, and count. The reader validates language script and explicit questions and Korean stutters in English and Russian. Grammar, names, subject and tone still require bilingual review. Package tests use mocked model responses to verify the protocol.

[Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
[Workers AI model reference](https://developers.cloudflare.com/workers-ai/models/gpt-oss-20b/)
[Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
